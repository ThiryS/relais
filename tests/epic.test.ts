import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { isGame, pickArtwork, pickBackdrop, type EpicTokens, type FetchLike } from '../src/main/epic/api'
import { LAUNCHER_USER_AGENT } from '../src/main/epic/constants'
import { mergeEpic } from '../src/main/epic/merge'
import { EpicOnline, extractCode } from '../src/main/epic/online'
import { EpicPresence, parsePresences, toPresence, type SocketLike } from '../src/main/epic/presence'
import { toGame } from '../src/main/platforms/epic'
import { EncryptedJsonStore, type Cipher } from '../src/main/secureStore'

const dir = mkdtempSync(join(tmpdir(), 'centralisation-epic-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const ME = 'a'.repeat(32)
const FRIEND = 'b'.repeat(32)
const CODE = '0123456789abcdef0123456789abcdef'

/** Faux chiffrement : inverse le texte, pour vérifier que rien n'est écrit en clair. */
const cipher: Cipher = {
  isAvailable: () => true,
  encrypt: (text) => Buffer.from([...text].reverse().join(''), 'utf8'),
  decrypt: (data) => [...data.toString('utf8')].reverse().join('')
}

type Route = { status?: number; body?: unknown } | 'network' | ((url: URL, init?: RequestInit) => { status?: number; body?: unknown })

/** Faux serveur Epic : routes par chemin, avec le corps JSON de chaque réponse. */
function fakeEpic(routes: Record<string, Route>): FetchLike & { calls: { url: string; init?: RequestInit }[] } {
  const calls: { url: string; init?: RequestInit }[] = []
  const fn = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    const u = new URL(url)
    const route = routes[u.pathname] ?? Object.entries(routes).find(([p]) => p.endsWith('*') && u.pathname.startsWith(p.slice(0, -1)))?.[1]
    if (route === 'network') throw new TypeError('fetch failed')
    if (!route) return new Response('{}', { status: 404 })
    const r = typeof route === 'function' ? route(u, init) : route
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200 })
  }) as FetchLike & { calls: { url: string; init?: RequestInit }[] }
  fn.calls = calls
  return fn
}

const inHours = (h: number): string => new Date(Date.now() + h * 3600_000).toISOString()

const TOKEN = {
  '/account/api/oauth/token': (_u: URL, init?: RequestInit) => {
    const form = new URLSearchParams(String(init?.body))
    if (form.get('grant_type') === 'authorization_code' && form.get('code') !== CODE) {
      return { status: 400, body: { errorCode: 'errors.com.epicgames.account.oauth.authorization_code_not_found' } }
    }
    return {
      body: {
        access_token: form.get('grant_type') === 'refresh_token' ? 'acces-neuf' : 'acces',
        expires_at: inHours(2),
        refresh_token: 'rafraichissement',
        refresh_expires_at: inHours(24 * 20),
        account_id: ME,
        displayName: 'Simon'
      }
    }
  }
}

const LIBRARY = {
  '/library/api/public/items': (u: URL) =>
    u.searchParams.get('cursor')
      ? { body: { responseMetadata: {}, records: [{ namespace: 'ns2', catalogItemId: 'c2', appName: 'Dlc' }] } }
      : {
          body: {
            responseMetadata: { nextCursor: 'page2' },
            records: [
              { namespace: 'ns1', catalogItemId: 'c1', appName: 'Hades' },
              { namespace: 'ns1', catalogItemId: 'c1', appName: 'Hades' },
              { namespace: 'ue', catalogItemId: 'x', appName: 'Plugin' },
              { namespace: 'ns3', catalogItemId: 'c3', appName: 'Prive', sandboxType: 'PRIVATE' },
              { namespace: 'ns4', catalogItemId: 'c4', appName: 'Control' }
            ]
          }
        },
  '/library/api/public/playtime/account/*': { body: [{ artifactId: 'Hades', totalTime: 7260 }] },
  '/catalog/api/shared/namespace/*': (u: URL) => {
    const ns = u.pathname.split('/')[5]
    const items: Record<string, unknown> = {
      ns1: { c1: { id: 'c1', title: 'Hades', categories: [{ path: 'games' }], keyImages: [{ type: 'DieselGameBoxTall', url: 'https://cdn1.epicgames.com/hades.jpg' }] } },
      ns2: { c2: { id: 'c2', title: 'Pack bonus', mainGameItem: { id: 'c1' } } },
      ns4: { c4: { id: 'c4', title: 'Control', keyImages: [{ type: 'DieselGameBox', url: 'https://cdn1.epicgames.com/large.jpg' }] } }
    }
    return { body: items[ns] ?? {} }
  }
}

function online(name: string, routes: Record<string, Route>, presence: EpicPresence | null = null) {
  const fetchFn = fakeEpic(routes)
  const store = new EncryptedJsonStore<EpicTokens>(join(dir, `${name}.bin`), cipher)
  return { fetchFn, store, epic: new EpicOnline(store, join(dir, `${name}.json`), fetchFn, () => true, presence) }
}

describe('connexion Epic', () => {
  it('accepte le code seul ou la réponse JSON collée telle quelle', () => {
    expect(extractCode(CODE)).toBe(CODE)
    expect(extractCode(`{"redirectUrl":"x","authorizationCode":"${CODE}","sid":null}`)).toBe(CODE)
    expect(extractCode('abc')).toBeNull()
  })

  it('échange le code contre des jetons, chiffrés sur le disque, en se présentant comme le launcher', async () => {
    const { epic, fetchFn } = online('login', TOKEN)
    const result = await epic.login(CODE)
    expect(result).toEqual({ ok: true, account: { configured: true, accountId: ME, displayName: 'Simon', encryptionAvailable: true } })
    expect(readFileSync(join(dir, 'login.bin'), 'utf8')).not.toContain('acces')
    const headers = fetchFn.calls[0].init?.headers as Record<string, string>
    expect(headers['User-Agent']).toBe(LAUNCHER_USER_AGENT)
    expect(headers.Authorization).toMatch(/^basic /)
  })

  it('explique un code périmé', async () => {
    const { epic } = online('perime', TOKEN)
    const result = await epic.login('f'.repeat(32))
    expect(result.ok).toBe(false)
    expect(!result.ok && 'error' in result && result.error).toContain('plus valable')
  })

  it('rafraîchit un jeton expiré, et oublie la session si Epic la refuse', async () => {
    const { epic, store } = online('refresh', TOKEN)
    await store.save({ accessToken: 'vieux', accessExpiresAt: Date.now() - 1000, refreshToken: 'r', refreshExpiresAt: Date.now() + 1e9, accountId: ME, displayName: 'Simon' })
    expect((await epic.tokens())?.accessToken).toBe('acces-neuf')

    const refused = online('refus', { '/account/api/oauth/token': { status: 400, body: { errorCode: 'errors.com.epicgames.account.auth_token.invalid_refresh_token' } } })
    await refused.store.save({ accessToken: 'vieux', accessExpiresAt: 0, refreshToken: 'r', refreshExpiresAt: Date.now() + 1e9, accountId: ME, displayName: '' })
    await expect(refused.epic.tokens()).rejects.toThrow('expiré')
    expect((await refused.epic.account()).configured).toBe(false)
  })
})

describe('bibliothèque Epic', () => {
  it('lit toutes les pages, écarte Unreal, les bacs à sable privés et les DLC, et ajoute jaquettes et temps de jeu', async () => {
    const { epic } = online('lib', { ...TOKEN, ...LIBRARY })
    await epic.login(CODE)
    const lib = await epic.library()
    expect(lib.status).toMatchObject({ state: 'ok', ownedCount: 2, stale: false })
    expect(lib.owned.map((g) => g.title)).toEqual(['Hades', 'Control'])
    const hades = lib.owned[0]
    expect(hades.playtimeMinutes).toBe(121)
    expect(hades.artwork).toBe('https://cdn1.epicgames.com/hades.jpg?h=900&w=600&resize=1')
    expect(hades.artworkFallback).toBe('https://cdn1.epicgames.com/hades.jpg')
    // Pas d'image verticale : pas de jaquette plutôt qu'une image paysage déformée.
    expect(lib.owned[1].artwork).toBeNull()
  })

  it('garde la dernière liste connue quand Epic ne répond pas', async () => {
    const routes: Record<string, Route> = { ...TOKEN, ...LIBRARY }
    const { epic } = online('horsligne', routes)
    await epic.login(CODE)
    await epic.library()
    routes['/library/api/public/items'] = 'network'
    const lib = await epic.library()
    expect(lib.status).toMatchObject({ state: 'ok', stale: true })
    expect(lib.owned).toHaveLength(2)
  })

  it('fusionne avec les jeux installés et propose l’installation des autres', () => {
    const installed = toGame({ DisplayName: 'Hades', AppName: 'Hades', CatalogNamespace: 'ns1', CatalogItemId: 'c1', InstallLocation: 'D:\\Hades' })!
    const merged = mergeEpic(
      [installed],
      [
        { appName: 'Hades', namespace: 'ns1', catalogItemId: 'c1', title: 'Hades', artwork: 'https://a/h.jpg', artworkFallback: null, backdrop: 'https://a/w.jpg', playtimeMinutes: 121 },
        { appName: 'Control', namespace: 'ns4', catalogItemId: 'c4', title: 'Control', artwork: null, artworkFallback: null, backdrop: null, playtimeMinutes: null }
      ]
    )
    expect(merged[0].game).toMatchObject({ installed: true, playtimeMinutes: 121, artwork: 'https://a/h.jpg', backdrop: 'https://a/w.jpg' })
    expect(merged[1].game).toMatchObject({ id: 'epic:Control', installed: false })
    expect(merged[1].launch).toEqual({ kind: 'uri', uri: 'com.epicgames.launcher://apps/ns4%3Ac4%3AControl?action=install' })
  })

  it('reconnaît les DLC et choisit l’image verticale', () => {
    expect(isGame({ id: '1', title: 'x', mainGameItem: {} })).toBe(false)
    expect(isGame({ id: '1', title: 'x', categories: [{ path: 'addons/durable' }] })).toBe(false)
    expect(isGame({ id: '1', title: 'x', categories: [{ path: 'games' }] })).toBe(true)
    const art = pickArtwork({ id: '1', title: 'x', keyImages: [{ type: 'Thumbnail', url: 'https://c/t.png' }, { type: 'DieselGameBoxTall', url: 'https://c/tall.jpg?x=1' }] })
    expect(art.fallback).toBe('https://c/tall.jpg?x=1')
  })

  it('choisit l’image horizontale pour l’affiche', () => {
    const backdrop = pickBackdrop({ id: '1', title: 'x', keyImages: [{ type: 'DieselGameBoxTall', url: 'https://c/tall.jpg' }, { type: 'DieselGameBox', url: 'https://c/wide.jpg' }] })
    expect(backdrop).toBe('https://c/wide.jpg?w=1920&resize=1')
    expect(pickBackdrop({ id: '1', title: 'x', keyImages: [{ type: 'DieselGameBoxTall', url: 'https://c/tall.jpg' }] })).toBeNull()
  })
})

/** Fausse WebSocket : garde ce que l'application envoie et laisse le test répondre comme le serveur. */
class FakeSocket implements SocketLike {
  sent: string[] = []
  closed = false
  onopen: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  send(data: string): void {
    this.sent.push(data)
  }
  close(): void {
    this.closed = true
  }
  receive(xml: string): void {
    this.onmessage?.({ data: xml })
  }
}

const tokens: EpicTokens = { accessToken: 'acces', accessExpiresAt: Date.now() + 1e7, refreshToken: 'r', refreshExpiresAt: Date.now() + 1e9, accountId: ME, displayName: 'Simon' }

async function connectedPresence(onChange = vi.fn()): Promise<{ presence: EpicPresence; socket: FakeSocket; onChange: typeof onChange }> {
  const socket = new FakeSocket()
  const presence = new EpicPresence(async () => tokens, () => socket, onChange)
  presence.start()
  await vi.waitFor(() => expect(socket.onopen).not.toBeNull())
  socket.onopen!()
  socket.receive('<open xmlns="urn:ietf:params:xml:ns:xmpp-framing" from="prod.ol.epicgames.com" version="1.0"/>')
  socket.receive('<stream:features><mechanisms xmlns="urn:ietf:params:xml:ns:xmpp-sasl"><mechanism>PLAIN</mechanism></mechanisms></stream:features>')
  socket.receive('<success xmlns="urn:ietf:params:xml:ns:xmpp-sasl"/>')
  socket.receive('<stream:features><bind xmlns="urn:ietf:params:xml:ns:xmpp-bind"/></stream:features>')
  socket.receive('<iq type="result" id="bind"><bind xmlns="urn:ietf:params:xml:ns:xmpp-bind"><jid>x</jid></bind></iq>')
  return { presence, socket, onChange }
}

describe('présence des amis Epic', () => {
  it('s’authentifie, se lie à une ressource « launcher » puis s’annonce en ligne', async () => {
    const { presence, socket } = await connectedPresence()
    expect(presence.status).toBe('connected')
    const auth = socket.sent.find((s) => s.startsWith('<auth'))!
    const decoded = Buffer.from(/>([^<]+)</.exec(auth)![1], 'base64').toString()
    expect(decoded).toBe(`\0${ME}\0acces`)
    expect(socket.sent.filter((s) => s.startsWith('<open'))).toHaveLength(2)
    expect(socket.sent.some((s) => /<resource>V2:launcher:WIN::[0-9A-F]{32}<\/resource>/.test(s))).toBe(true)
    expect(socket.sent.at(-1)).toMatch(/^<presence><status>/)
    presence.stop()
  })

  it('suit les amis en jeu, en ligne ou partis, et répond aux ping du serveur', async () => {
    const { presence, socket, onChange } = await connectedPresence()
    const status = JSON.stringify({ Status: 'Battle Royale - 2 / 4', bIsPlaying: true }).replace(/"/g, '&quot;')
    socket.receive(`<presence from="${FRIEND}@prod.ol.epicgames.com/V2:Fortnite:WIN::ABC" to="${ME}@prod.ol.epicgames.com"><status>${status}</status></presence>`)
    expect(presence.get(FRIEND)).toEqual({ state: 'playing', game: 'Battle Royale - 2 / 4' })
    expect(onChange).toHaveBeenCalled()

    socket.receive(`<presence from="${FRIEND}@prod.ol.epicgames.com/V2:launcher:WIN::DEF"><show>away</show><status>{}</status></presence>`)
    expect(presence.get(FRIEND)?.state).toBe('playing')
    socket.receive(`<presence from="${FRIEND}@prod.ol.epicgames.com/V2:Fortnite:WIN::ABC" type="unavailable"/>`)
    expect(presence.get(FRIEND)).toEqual({ state: 'away', game: null })

    socket.receive('<iq type="get" id="p1" from="prod.ol.epicgames.com"><ping xmlns="urn:xmpp:ping"/></iq>')
    expect(socket.sent.at(-1)).toBe('<iq type="result" id="p1" to="prod.ol.epicgames.com"/>')
    presence.stop()
    expect(socket.closed).toBe(true)
    expect(presence.get(FRIEND)).toBeNull()
  })

  it('se reconnecte après une coupure', async () => {
    vi.useFakeTimers()
    try {
      const sockets: FakeSocket[] = []
      const presence = new EpicPresence(async () => tokens, () => {
        const s = new FakeSocket()
        sockets.push(s)
        return s
      })
      presence.start()
      await vi.advanceTimersByTimeAsync(0)
      expect(sockets).toHaveLength(1)
      sockets[0].onclose!()
      expect(presence.status).toBe('error')
      await vi.advanceTimersByTimeAsync(5_000)
      expect(sockets).toHaveLength(2)
      presence.stop()
    } finally {
      vi.useRealTimers()
    }
  })

  it('lit les présences et devine l’état', () => {
    const [p] = parsePresences(`<presence from="x@d/V2:launcher:WIN::1" to="y"><show>dnd</show><status>{&quot;Status&quot;:&quot;&quot;}</status></presence>`)
    expect(p).toMatchObject({ from: 'x@d/V2:launcher:WIN::1', unavailable: false, show: 'dnd', status: '{"Status":""}' })
    expect(toPresence(p, 'V2:launcher:WIN::1')).toEqual({ state: 'busy', game: null })
    expect(toPresence({ show: null, status: null }, 'V2:Fortnite:WIN::1')).toEqual({ state: 'playing', game: 'Fortnite' })
    expect(toPresence({ show: null, status: null }, `V2:${'c'.repeat(32)}:WIN::1`)).toEqual({ state: 'playing', game: null })
  })

  it('donne les amis avec leur nom et leur présence', async () => {
    const { presence, socket } = await connectedPresence()
    socket.receive(`<presence from="${FRIEND}@prod.ol.epicgames.com/V2:launcher:WIN::1"><status>{}</status></presence>`)
    const { epic, store } = online(
      'amis',
      {
        ...TOKEN,
        '/friends/api/v1/*': { body: { friends: [{ accountId: FRIEND }, { accountId: 'c'.repeat(32), alias: 'Surnom' }] } },
        '/account/api/public/account': { body: [{ id: FRIEND, displayName: 'Ami' }, { id: 'c'.repeat(32), displayName: 'Autre' }] }
      },
      presence
    )
    // Session déjà enregistrée : on garde la présence déjà connectée.
    await store.save(tokens)
    const result = await epic.friends()
    expect(result).toMatchObject({ state: 'ok', notice: null })
    expect(result.state === 'ok' && result.friends.map((f) => [f.name, f.state])).toEqual([
      ['Ami', 'online'],
      ['Surnom', 'offline']
    ])
    presence.stop()
    const offline = await epic.friends()
    expect(offline.state === 'ok' && offline.notice).toContain('Connexion')
  })
})