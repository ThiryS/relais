import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { t } from '@shared/i18n'
import { errorText } from '../netError'
import type { EpicAccount, EpicLoginResult, Friend, FriendsResult, OnlineStatus } from '@shared/types'
import type { EncryptedJsonStore } from '../secureStore'
import { compareFriends } from '../steam/online'
import {
  AUTH_CODE,
  EpicApi,
  EpicApiError,
  exchangeAuthCode,
  isGame,
  killSession,
  pickArtwork,
  pickBackdrop,
  refreshTokens,
  type EpicTokens,
  type FetchLike,
  type LibraryRecord
} from './api'
import type { EpicPresence } from './presence'

/** Le catalogue (titres, images) change rarement : on le redemande au bout de deux semaines. */
const CATALOG_TTL = 14 * 24 * 60 * 60 * 1000
const FRIENDS_TTL = 30 * 1000
/** On rafraîchit le jeton d'accès cinq minutes avant son expiration. */
const REFRESH_MARGIN_MS = 5 * 60 * 1000
const CATALOG_CONCURRENCY = 6

export interface OwnedEpicGame {
  appName: string
  namespace: string
  catalogItemId: string
  title: string
  artwork: string | null
  artworkFallback: string | null
  /** Image horizontale pour l'affiche de l'accueil. */
  backdrop: string | null
  /** `null` si Epic ne donne pas de temps de jeu pour ce jeu. */
  playtimeMinutes: number | null
}

interface CatalogEntry {
  title: string | null
  game: boolean
  artwork: string | null
  fallback: string | null
  /** Absent des entrées enregistrées avant la 0.7.0. */
  backdrop?: string | null
  at: number
}

interface CacheFile {
  accountId: string
  records: LibraryRecord[]
  playtime: Record<string, number>
  fetchedAt: number
  catalog: Record<string, CatalogEntry>
}

export interface EpicLibrary {
  status: OnlineStatus
  owned: OwnedEpicGame[]
}

export class EpicOnline {
  private friendsCache: { at: number; result: FriendsResult } | null = null
  private refreshing: Promise<EpicTokens | null> | null = null

  constructor(
    private readonly store: EncryptedJsonStore<EpicTokens>,
    private readonly cacheFile: string,
    private readonly fetchFn: FetchLike,
    private readonly encryptionAvailable: () => boolean,
    private readonly presence: EpicPresence | null = null
  ) {}

  async account(): Promise<EpicAccount> {
    const tokens = await this.store.get()
    return {
      configured: !!tokens,
      accountId: tokens?.accountId ?? null,
      displayName: tokens?.displayName || null,
      encryptionAvailable: this.encryptionAvailable()
    }
  }

  /** Échange le code d'autorisation obtenu sur la page de connexion d'Epic contre des jetons. */
  async login(rawCode: unknown): Promise<EpicLoginResult> {
    const code = extractCode(rawCode)
    if (!code) return { ok: false, error: t('Le code de connexion Epic compte 32 caractères (chiffres et lettres de a à f).') }
    if (!this.encryptionAvailable()) {
      return {
        ok: false,
        error:
          process.platform === 'linux'
            ? t('Aucun trousseau de clés (GNOME Keyring ou KWallet) n’est disponible\u00a0: la connexion ne peut pas être enregistrée.')
            : t('Le chiffrement de Windows n’est pas disponible\u00a0: la connexion ne peut pas être enregistrée.')
      }
    }
    try {
      const tokens = await exchangeAuthCode(this.fetchFn, code)
      await this.store.save(tokens)
      this.friendsCache = null
      this.presence?.stop()
      this.presence?.start()
      return { ok: true, account: await this.account() }
    } catch (err) {
      return { ok: false, error: errorText(err) }
    }
  }

  async remove(): Promise<EpicAccount> {
    const tokens = await this.store.get()
    this.presence?.stop()
    await this.store.remove()
    await rm(this.cacheFile, { force: true })
    this.friendsCache = null
    if (tokens) await killSession(this.fetchFn, tokens.accessToken)
    return this.account()
  }

  /**
   * Jetons valides, rafraîchis si besoin. `null` si aucun compte n'est connecté.
   * Si Epic refuse le rafraîchissement, la session est oubliée et une erreur l'explique.
   */
  async tokens(): Promise<EpicTokens | null> {
    const stored = await this.store.get()
    if (!stored) return null
    if (stored.accessExpiresAt - Date.now() > REFRESH_MARGIN_MS) return stored
    this.refreshing ??= (async () => {
      try {
        if (stored.refreshExpiresAt <= Date.now()) throw new EpicApiError('auth', t('La connexion à Epic Games a expiré. Reconnecte ton compte.'))
        const fresh = await refreshTokens(this.fetchFn, stored.refreshToken)
        await this.store.save({ ...fresh, displayName: fresh.displayName || stored.displayName })
        return fresh
      } catch (err) {
        if (err instanceof EpicApiError && err.kind === 'auth') {
          this.presence?.stop()
          await this.store.remove()
        }
        throw err
      }
    })().finally(() => {
      this.refreshing = null
    })
    return this.refreshing
  }

  /** Lance la présence des amis si un compte est connecté. */
  async startPresence(): Promise<void> {
    if (this.presence && (await this.store.get())) this.presence.start()
  }

  /**
   * Jeux possédés, jaquettes et temps de jeu. Hors ligne, on retombe sur la dernière
   * réponse enregistrée pour garder une bibliothèque complète.
   */
  async library(): Promise<EpicLibrary> {
    const stored = await this.store.get()
    if (!stored) return { status: { state: 'not-configured' }, owned: [] }
    const cache = await this.readCache(stored.accountId)

    let records: LibraryRecord[]
    let playtime: Record<string, number>
    let fetchedAt: number
    let stale = false
    let warning: string | null = null
    let catalog = cache?.catalog ?? {}

    try {
      const tokens = await this.tokens()
      if (!tokens) return { status: { state: 'not-configured' }, owned: [] }
      const api = new EpicApi(tokens, this.fetchFn)
      records = await api.getLibrary()
      playtime = cache?.playtime ?? {}
      try {
        playtime = Object.fromEntries((await api.getPlaytime()).map((e) => [e.artifactId, Math.round(e.totalTime / 60)]))
      } catch {
        // Le temps de jeu est un bonus : la bibliothèque reste utile sans lui.
      }
      fetchedAt = Date.now()
      catalog = await this.updateCatalog(api, records, catalog)
      await this.writeCache({ accountId: stored.accountId, records, playtime, fetchedAt, catalog })
    } catch (err) {
      const message = errorText(err)
      if (!cache || (err instanceof EpicApiError && err.kind === 'auth')) {
        return { status: { state: 'error', error: message }, owned: [] }
      }
      records = cache.records
      playtime = cache.playtime
      fetchedAt = cache.fetchedAt
      stale = true
      warning = message
    }

    const owned = toOwned(records, catalog, playtime)
    return { status: { state: 'ok', ownedCount: owned.length, fetchedAt, stale, warning }, owned }
  }

  private async updateCatalog(api: EpicApi, records: LibraryRecord[], catalog: Record<string, CatalogEntry>): Promise<Record<string, CatalogEntry>> {
    const now = Date.now()
    const next = { ...catalog }
    const missing = records.filter((r) => {
      const entry = catalog[catalogKey(r)]
      // Une fiche lue avant la 0.7.0 n'a pas d'image horizontale : elle est relue une fois.
      return !entry || now - entry.at > CATALOG_TTL || entry.backdrop === undefined
    })
    const byNamespace = new Map<string, string[]>()
    for (const r of missing) byNamespace.set(r.namespace, [...(byNamespace.get(r.namespace) ?? []), r.catalogItemId])

    const jobs = [...byNamespace.entries()]
    const worker = async (): Promise<void> => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const [namespace, ids] = job
        try {
          const items = await api.getCatalogItems(namespace, ids)
          for (const id of ids) {
            const item = items.find((i) => i.id === id)
            const { artwork, fallback } = item ? pickArtwork(item) : { artwork: null, fallback: null }
            const backdrop = item ? pickBackdrop(item) : null
            next[`${namespace}:${id}`] = { title: item?.title ?? null, game: item ? isGame(item) : true, artwork, fallback, backdrop, at: now }
          }
        } catch (err) {
          // Un jeton expiré doit remonter ; une fiche introuvable, non.
          if (err instanceof EpicApiError && err.kind === 'auth') throw err
        }
      }
    }
    await Promise.all(Array.from({ length: CATALOG_CONCURRENCY }, worker))
    return next
  }

  async friends(force = false): Promise<FriendsResult> {
    if (!force && this.friendsCache && Date.now() - this.friendsCache.at < FRIENDS_TTL) return this.withPresence(this.friendsCache.result)
    const result = await this.fetchFriends()
    this.friendsCache = { at: Date.now(), result }
    return this.withPresence(result)
  }

  private async fetchFriends(): Promise<FriendsResult> {
    try {
      const tokens = await this.tokens()
      if (!tokens) return { state: 'not-configured' }
      const api = new EpicApi(tokens, this.fetchFn)
      const entries = await api.getFriends()
      const accounts = entries.length > 0 ? await api.getAccounts(entries.map((e) => e.accountId)) : []
      const names = new Map(accounts.map((a) => [a.id, displayNameOf(a)]))
      const friends: Friend[] = entries.map((e) => ({
        id: e.accountId,
        platform: 'epic',
        name: e.alias?.trim() || names.get(e.accountId) || t('Joueur Epic'),
        avatar: null,
        state: 'offline',
        game: null,
        lastOnline: null
      }))
      return { state: 'ok', friends, fetchedAt: Date.now(), notice: null }
    } catch (err) {
      if (err instanceof EpicApiError && err.kind === 'auth' && !(await this.store.get())) return { state: 'not-configured' }
      return { state: 'error', error: errorText(err) }
    }
  }

  /** Ajoute la présence en direct (XMPP) à la liste lue par l'API. */
  private withPresence(result: FriendsResult): FriendsResult {
    if (result.state !== 'ok' || !this.presence) return result
    const friends = result.friends
      .map((f): Friend => {
        const p = this.presence!.get(f.id)
        return p ? { ...f, state: p.state, game: p.game } : f
      })
      .sort(compareFriends)
    const notice =
      this.presence.status === 'connected'
        ? null
        : this.presence.status === 'error'
          ? t('Le statut en ligne de tes amis Epic est momentanément indisponible.')
          : t('Connexion au statut en ligne de tes amis…')
    return { ...result, friends, notice }
  }

  private async readCache(accountId: string): Promise<CacheFile | null> {
    try {
      const data = JSON.parse(await readFile(this.cacheFile, 'utf8')) as CacheFile
      return data.accountId === accountId && Array.isArray(data.records) ? data : null
    } catch {
      return null
    }
  }

  private async writeCache(data: CacheFile): Promise<void> {
    try {
      const tmp = `${this.cacheFile}.tmp`
      await writeFile(tmp, JSON.stringify(data), 'utf8')
      await rename(tmp, this.cacheFile)
    } catch {
      // Le cache n'est qu'un confort.
    }
  }
}

function catalogKey(r: LibraryRecord): string {
  return `${r.namespace}:${r.catalogItemId}`
}

export function toOwned(records: LibraryRecord[], catalog: Record<string, CatalogEntry>, playtime: Record<string, number>): OwnedEpicGame[] {
  return records.flatMap((r): OwnedEpicGame[] => {
    const entry = catalog[catalogKey(r)]
    if (entry && !entry.game) return []
    return [
      {
        appName: r.appName,
        namespace: r.namespace,
        catalogItemId: r.catalogItemId,
        title: entry?.title ?? r.appName,
        artwork: entry?.artwork ?? null,
        artworkFallback: entry?.fallback ?? null,
        backdrop: entry?.backdrop ?? null,
        playtimeMinutes: playtime[r.appName] ?? null
      }
    ]
  })
}

function displayNameOf(a: { displayName?: string; externalAuths?: Record<string, { externalDisplayName?: string }> }): string | null {
  if (a.displayName) return a.displayName
  // Les comptes créés depuis une console n'ont parfois que leur pseudo de console.
  for (const ext of Object.values(a.externalAuths ?? {})) if (ext.externalDisplayName) return ext.externalDisplayName
  return null
}

/** Accepte le code seul, ou la réponse JSON complète de la page d'Epic collée telle quelle. */
export function extractCode(raw: unknown): string | null {
  const text = String(raw ?? '').trim()
  if (AUTH_CODE.test(text)) return text
  const fromJson = /"authorizationCode"\s*:\s*"([0-9a-f]{32})"/i.exec(text)
  return fromJson ? fromJson[1] : null
}
