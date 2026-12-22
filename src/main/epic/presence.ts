import { randomBytes } from 'node:crypto'
import type { FriendState } from '@shared/types'
import type { EpicTokens } from './api'
import { XMPP_DOMAIN, XMPP_URL } from './constants'

/**
 * Présence des amis Epic. Epic ne la donne que par son serveur de discussion (XMPP sur
 * WebSocket, RFC 7395) : on s'y connecte comme le launcher, en lecture seule, sans jamais
 * envoyer de message. Se connecter fait apparaître le compte « en ligne » auprès des amis,
 * comme quand le launcher Epic est ouvert.
 */

export interface Presence {
  state: Exclude<FriendState, 'offline'>
  game: string | null
}

/** Ce dont on a besoin d'une WebSocket : celle de Node/Electron en production, une fausse en test. */
export interface SocketLike {
  send(data: string): void
  close(): void
  onopen: (() => void) | null
  onmessage: ((event: { data: unknown }) => void) | null
  onclose: (() => void) | null
  onerror: (() => void) | null
}

export type SocketFactory = (url: string, protocol: string) => SocketLike

export type PresenceStatus = 'idle' | 'connecting' | 'connected' | 'error'

const RETRY_DELAYS_MS = [5_000, 15_000, 60_000, 300_000]
const PING_INTERVAL_MS = 60_000

const RANK: Record<Presence['state'], number> = { playing: 0, online: 1, busy: 2, away: 3 }

export class EpicPresence {
  private socket: SocketLike | null = null
  private running = false
  private attempt = 0
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private pingTimer: ReturnType<typeof setInterval> | null = null
  private accountId = ''
  /** Présences par compte, puis par connexion (un ami peut être sur le launcher et dans un jeu). */
  private readonly presences = new Map<string, Map<string, Presence>>()
  status: PresenceStatus = 'idle'

  constructor(
    private readonly getTokens: () => Promise<EpicTokens | null>,
    private readonly createSocket: SocketFactory,
    private readonly onChange: () => void = () => {}
  ) {}

  start(): void {
    if (this.running) return
    this.running = true
    this.attempt = 0
    void this.connect()
  }

  stop(): void {
    this.running = false
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = null
    this.teardown()
    this.presences.clear()
    this.status = 'idle'
  }

  /** Meilleure présence connue d'un ami ; `null` s'il est hors ligne. */
  get(accountId: string): Presence | null {
    const resources = this.presences.get(accountId)
    if (!resources || resources.size === 0) return null
    return [...resources.values()].sort((a, b) => RANK[a.state] - RANK[b.state])[0]
  }

  private async connect(): Promise<void> {
    if (!this.running) return
    this.status = 'connecting'
    let tokens: EpicTokens | null
    try {
      tokens = await this.getTokens()
    } catch {
      tokens = null
    }
    if (!this.running) return
    if (!tokens) {
      this.fail()
      return
    }
    this.accountId = tokens.accountId
    const resource = `V2:launcher:WIN::${randomBytes(16).toString('hex').toUpperCase()}`
    let socket: SocketLike
    try {
      socket = this.createSocket(XMPP_URL, 'xmpp')
    } catch {
      this.fail()
      return
    }
    this.socket = socket
    let bound = false

    const send = (xml: string): void => {
      try {
        socket.send(xml)
      } catch {
        // La fermeture qui suit relancera la connexion.
      }
    }
    const open = (): void => send(`<open xmlns="urn:ietf:params:xml:ns:xmpp-framing" to="${XMPP_DOMAIN}" version="1.0"/>`)

    socket.onopen = open
    socket.onmessage = (event) => {
      const xml = typeof event.data === 'string' ? event.data : String(event.data)
      if (!bound && /<stream:features|<features/.test(xml)) {
        if (xml.includes('xmpp-sasl')) {
          const credentials = Buffer.from(`\0${tokens.accountId}\0${tokens.accessToken}`).toString('base64')
          send(`<auth xmlns="urn:ietf:params:xml:ns:xmpp-sasl" mechanism="PLAIN">${credentials}</auth>`)
        } else if (xml.includes('xmpp-bind')) {
          send(
            `<iq type="set" id="bind"><bind xmlns="urn:ietf:params:xml:ns:xmpp-bind"><resource>${resource}</resource></bind></iq>`
          )
        }
        return
      }
      if (/^<success\b/.test(xml.trim())) {
        open()
        return
      }
      if (/^<failure\b/.test(xml.trim())) {
        this.teardown()
        this.fail()
        return
      }
      if (!bound && /<iq\b[^>]*id="bind"/.test(xml) && /type="result"/.test(xml)) {
        bound = true
        this.attempt = 0
        this.status = 'connected'
        send(`<iq type="set" id="session"><session xmlns="urn:ietf:params:xml:ns:xmpp-session"/></iq>`)
        send(`<presence><status>${escapeXml(JSON.stringify(ONLINE_STATUS))}</status></presence>`)
        this.pingTimer = setInterval(
          () => send(`<iq type="get" id="ping-${Date.now()}" to="${XMPP_DOMAIN}"><ping xmlns="urn:xmpp:ping"/></iq>`),
          PING_INTERVAL_MS
        )
        this.onChange()
        return
      }
      // Le serveur vérifie qu'on est toujours là : on répond à ses « ping ».
      const ping = /<iq\b([^>]*)>\s*<ping xmlns="urn:xmpp:ping"/.exec(xml)
      if (ping && /type="get"/.test(ping[1])) {
        const id = attr(ping[1], 'id')
        const from = attr(ping[1], 'from')
        send(`<iq type="result"${id ? ` id="${escapeXml(id)}"` : ''}${from ? ` to="${escapeXml(from)}"` : ''}/>`)
        return
      }
      if (xml.includes('<presence')) {
        if (this.applyPresences(xml)) this.onChange()
      }
    }
    socket.onerror = () => {}
    socket.onclose = () => {
      if (this.socket !== socket) return
      this.teardown()
      this.fail()
    }
  }

  /** Lit les éléments `<presence>` d'un message et met à jour la table. Renvoie `true` si elle a changé. */
  applyPresences(xml: string): boolean {
    let changed = false
    for (const stanza of parsePresences(xml)) {
      const accountId = stanza.from.split('@')[0]
      if (!accountId || accountId === this.accountId) continue
      const resource = stanza.from.split('/').slice(1).join('/') || '-'
      const resources = this.presences.get(accountId) ?? new Map<string, Presence>()
      if (stanza.unavailable) resources.delete(resource)
      else resources.set(resource, toPresence(stanza, resource))
      this.presences.set(accountId, resources)
      changed = true
    }
    return changed
  }

  private fail(): void {
    this.status = 'error'
    this.onChange()
    if (!this.running) return
    const delay = RETRY_DELAYS_MS[Math.min(this.attempt, RETRY_DELAYS_MS.length - 1)]
    this.attempt++
    this.retryTimer = setTimeout(() => void this.connect(), delay)
  }

  private teardown(): void {
    if (this.pingTimer) clearInterval(this.pingTimer)
    this.pingTimer = null
    const socket = this.socket
    this.socket = null
    if (socket) {
      socket.onclose = null
      socket.onmessage = null
      try {
        socket.close()
      } catch {
        // Déjà fermée.
      }
    }
    // Sans connexion, les présences ne sont plus fiables.
    this.presences.clear()
  }
}

/** Statut annoncé par le compte : en ligne, sans jeu. Même format que le launcher. */
const ONLINE_STATUS = {
  Status: '',
  bIsPlaying: false,
  bIsJoinable: false,
  bHasVoiceSupport: false,
  SessionId: '',
  Properties: {}
}

interface PresenceStanza {
  from: string
  unavailable: boolean
  show: string | null
  status: string | null
}

export function parsePresences(xml: string): PresenceStanza[] {
  const result: PresenceStanza[] = []
  const re = /<presence\b([^>]*?)(?:\/>|>([\s\S]*?)<\/presence>)/g
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const attrs = m[1]
    const body = m[2] ?? ''
    const from = attr(attrs, 'from')
    if (!from) continue
    result.push({
      from,
      unavailable: attr(attrs, 'type') === 'unavailable',
      show: /<show>([^<]*)<\/show>/.exec(body)?.[1] ?? null,
      status: unescapeXml(/<status>([\s\S]*?)<\/status>/.exec(body)?.[1] ?? '') || null
    })
  }
  return result
}

export function toPresence(stanza: Pick<PresenceStanza, 'show' | 'status'>, resource: string): Presence {
  let info: { Status?: unknown; bIsPlaying?: unknown } = {}
  try {
    info = stanza.status ? JSON.parse(stanza.status) : {}
  } catch {
    // Statut en texte libre : on l'ignore.
  }
  // La connexion se nomme « V2:<application>:<plateforme>::<identifiant> ».
  const app = resource.startsWith('V2:') ? (resource.split(':')[1] ?? '') : ''
  const inGame = info.bIsPlaying === true || (app !== '' && app.toLowerCase() !== 'launcher')
  const text = typeof info.Status === 'string' ? info.Status.trim() : ''
  if (inGame) {
    const readableApp = /^[A-Za-z][A-Za-z0-9 ]+$/.test(app) && !/^[0-9a-f]{20,}$/i.test(app) ? app : null
    return { state: 'playing', game: text || readableApp }
  }
  const state = stanza.show === 'dnd' ? 'busy' : stanza.show === 'away' || stanza.show === 'xa' ? 'away' : 'online'
  return { state, game: null }
}

function attr(attrs: string, name: string): string | null {
  const m = new RegExp(`\\b${name}=(?:"([^"]*)"|'([^']*)')`).exec(attrs)
  return m ? unescapeXml(m[1] ?? m[2] ?? '') : null
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

function unescapeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}
