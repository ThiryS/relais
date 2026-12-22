import { t } from '@shared/i18n'
import {
  CATALOG_HOST,
  FRIENDS_HOST,
  LAUNCHER_BASIC_AUTH,
  LAUNCHER_USER_AGENT,
  LIBRARY_HOST,
  OAUTH_HOST
} from './constants'

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export type EpicErrorKind = 'auth' | 'rate-limit' | 'network' | 'unknown'

export class EpicApiError extends Error {
  constructor(
    readonly kind: EpicErrorKind,
    message: string
  ) {
    super(message)
  }
}

const TIMEOUT_MS = 15_000

/** Jetons d'une session Epic, tels que le serveur OAuth les renvoie. */
export interface EpicTokens {
  accessToken: string
  /** Fin de validité du jeton d'accès (ms). */
  accessExpiresAt: number
  refreshToken: string
  refreshExpiresAt: number
  accountId: string
  displayName: string
}

export interface LibraryRecord {
  namespace: string
  catalogItemId: string
  appName: string
}

export interface CatalogItem {
  id: string
  title: string
  keyImages?: { type: string; url: string; width?: number; height?: number }[]
  categories?: { path: string }[]
  /** Présent pour les contenus additionnels (DLC) : ils désignent leur jeu principal. */
  mainGameItem?: unknown
}

export interface PlaytimeEntry {
  artifactId: string
  totalTime: number
}

export interface FriendEntry {
  accountId: string
  alias?: string
}

export interface AccountInfo {
  id: string
  displayName?: string
  externalAuths?: Record<string, { externalDisplayName?: string }>
}

/** Un code d'autorisation Epic : 32 caractères hexadécimaux. */
export const AUTH_CODE = /^[0-9a-f]{32}$/i
/** Identifiant de compte Epic : 32 caractères hexadécimaux. */
export const EPIC_ACCOUNT_ID = /^[0-9a-f]{32}$/i

async function call<T>(fetchFn: FetchLike, url: string, init: RequestInit & { headers?: Record<string, string> }): Promise<T> {
  let res: Response
  try {
    res = await fetchFn(url, {
      ...init,
      headers: { 'User-Agent': LAUNCHER_USER_AGENT, ...init.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
  } catch {
    throw new EpicApiError('network', t('Epic Games ne répond pas. Vérifie ta connexion Internet.'))
  }
  if (res.status === 401 || res.status === 400) {
    const body = (await res.json().catch(() => null)) as { errorCode?: string } | null
    throw new EpicApiError('auth', authMessage(body?.errorCode))
  }
  if (res.status === 429) throw new EpicApiError('rate-limit', t('Epic Games limite les requêtes. Réessaie dans quelques minutes.'))
  if (!res.ok) throw new EpicApiError('unknown', t('Epic Games a répondu par une erreur ({code}).', { code: res.status }))
  try {
    return (await res.json()) as T
  } catch {
    throw new EpicApiError('unknown', t('Epic Games a envoyé une réponse illisible.'))
  }
}

function authMessage(code: string | undefined): string {
  if (code?.includes('authorization_code_not_found') || code?.includes('invalid_grant')) {
    return t('Ce code de connexion Epic n’est plus valable. Recommence la connexion.')
  }
  return t('La connexion à Epic Games a expiré. Reconnecte ton compte.')
}

interface TokenResponse {
  access_token: string
  expires_at: string
  refresh_token: string
  refresh_expires_at: string
  account_id: string
  displayName?: string
}

async function requestToken(fetchFn: FetchLike, form: Record<string, string>): Promise<EpicTokens> {
  const data = await call<TokenResponse>(fetchFn, `${OAUTH_HOST}/account/api/oauth/token`, {
    method: 'POST',
    headers: { Authorization: LAUNCHER_BASIC_AUTH, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...form, token_type: 'eg1' }).toString()
  })
  if (!data.access_token || !data.refresh_token || !data.account_id) {
    throw new EpicApiError('unknown', t('Epic Games a envoyé une réponse de connexion incomplète.'))
  }
  return {
    accessToken: data.access_token,
    accessExpiresAt: Date.parse(data.expires_at),
    refreshToken: data.refresh_token,
    refreshExpiresAt: Date.parse(data.refresh_expires_at),
    accountId: data.account_id,
    displayName: data.displayName ?? ''
  }
}

export function exchangeAuthCode(fetchFn: FetchLike, code: string): Promise<EpicTokens> {
  return requestToken(fetchFn, { grant_type: 'authorization_code', code })
}

export function refreshTokens(fetchFn: FetchLike, refreshToken: string): Promise<EpicTokens> {
  return requestToken(fetchFn, { grant_type: 'refresh_token', refresh_token: refreshToken })
}

/** Ferme la session côté Epic. Sans réseau, tant pis : les jetons locaux sont de toute façon effacés. */
export async function killSession(fetchFn: FetchLike, accessToken: string): Promise<void> {
  try {
    await fetchFn(`${OAUTH_HOST}/account/api/oauth/sessions/kill/${encodeURIComponent(accessToken)}`, {
      method: 'DELETE',
      headers: { 'User-Agent': LAUNCHER_USER_AGENT, Authorization: `bearer ${accessToken}` },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
  } catch {
    // Rien à faire.
  }
}

/** Client des API qui demandent un compte connecté. */
export class EpicApi {
  constructor(
    private readonly tokens: EpicTokens,
    private readonly fetchFn: FetchLike
  ) {}

  private get<T>(url: string): Promise<T> {
    return call<T>(this.fetchFn, url, { headers: { Authorization: `bearer ${this.tokens.accessToken}` } })
  }

  /** Toute la bibliothèque, page par page. Les contenus Unreal Engine et les bacs à sable privés sont écartés. */
  async getLibrary(): Promise<LibraryRecord[]> {
    const records: LibraryRecord[] = []
    const seen = new Set<string>()
    let cursor: string | undefined
    for (let page = 0; page < 50; page++) {
      const query = new URLSearchParams({ includeMetadata: 'true' })
      if (cursor) query.set('cursor', cursor)
      const data = await this.get<{
        responseMetadata?: { nextCursor?: string }
        records?: { namespace?: string; catalogItemId?: string; appName?: string; sandboxType?: string }[]
      }>(`${LIBRARY_HOST}/library/api/public/items?${query}`)
      for (const r of data.records ?? []) {
        if (!r.namespace || !r.catalogItemId || !r.appName) continue
        if (r.namespace === 'ue' || r.sandboxType === 'PRIVATE') continue
        if (seen.has(r.appName)) continue
        seen.add(r.appName)
        records.push({ namespace: r.namespace, catalogItemId: r.catalogItemId, appName: r.appName })
      }
      cursor = data.responseMetadata?.nextCursor
      if (!cursor) break
    }
    return records
  }

  /** Fiches du catalogue d'un espace de noms (titre, images, catégories), en français. */
  async getCatalogItems(namespace: string, ids: string[]): Promise<CatalogItem[]> {
    const query = new URLSearchParams({ includeDLCDetails: 'true', includeMainGameDetails: 'true', country: 'FR', locale: 'fr' })
    for (const id of ids) query.append('id', id)
    const data = await this.get<Record<string, CatalogItem>>(
      `${CATALOG_HOST}/catalog/api/shared/namespace/${encodeURIComponent(namespace)}/bulk/items?${query}`
    )
    return Object.values(data ?? {}).filter((item) => item && typeof item.title === 'string')
  }

  async getPlaytime(): Promise<PlaytimeEntry[]> {
    const data = await this.get<PlaytimeEntry[]>(
      `${LIBRARY_HOST}/library/api/public/playtime/account/${encodeURIComponent(this.tokens.accountId)}/all`
    )
    return Array.isArray(data) ? data.filter((e) => typeof e.artifactId === 'string' && typeof e.totalTime === 'number') : []
  }

  async getFriends(): Promise<FriendEntry[]> {
    const data = await this.get<{ friends?: FriendEntry[] }>(
      `${FRIENDS_HOST}/friends/api/v1/${encodeURIComponent(this.tokens.accountId)}/summary`
    )
    return (data.friends ?? []).filter((f) => typeof f.accountId === 'string')
  }

  /** Noms d'affichage, par lots de 100 comptes. */
  async getAccounts(ids: string[]): Promise<AccountInfo[]> {
    const result: AccountInfo[] = []
    for (let i = 0; i < ids.length; i += 100) {
      const query = new URLSearchParams()
      for (const id of ids.slice(i, i + 100)) query.append('accountId', id)
      result.push(...(await this.get<AccountInfo[]>(`${OAUTH_HOST}/account/api/public/account?${query}`)))
    }
    return result
  }
}

/** Jaquette verticale d'une fiche, redimensionnée en 600×900 par le CDN d'Epic, puis l'originale en secours. */
export function pickArtwork(item: CatalogItem): { artwork: string | null; fallback: string | null } {
  const images = item.keyImages ?? []
  const tall = ['DieselGameBoxTall', 'OfferImageTall', 'DieselStoreFrontTall', 'Thumbnail']
    .map((type) => images.find((i) => i.type === type))
    .find((i) => i?.url?.startsWith('https://'))
  if (!tall) return { artwork: null, fallback: null }
  const sized = new URL(tall.url)
  sized.searchParams.set('h', '900')
  sized.searchParams.set('w', '600')
  sized.searchParams.set('resize', '1')
  return { artwork: sized.toString(), fallback: tall.url }
}

/** Grande image horizontale d'une fiche (affiche de l'accueil), redimensionnée à 1920 px de large. */
export function pickBackdrop(item: CatalogItem): string | null {
  const images = item.keyImages ?? []
  const wide = ['DieselGameBox', 'OfferImageWide', 'DieselStoreFrontWide', 'featuredMedia']
    .map((type) => images.find((i) => i.type === type))
    .find((i) => i?.url?.startsWith('https://'))
  if (!wide) return null
  const sized = new URL(wide.url)
  sized.searchParams.set('w', '1920')
  sized.searchParams.set('resize', '1')
  return sized.toString()
}

/** Les DLC et les contenus additionnels ne sont pas des jeux à afficher. */
export function isGame(item: CatalogItem): boolean {
  if (item.mainGameItem) return false
  const paths = (item.categories ?? []).map((c) => c.path)
  return !paths.some((p) => p === 'addons' || p.startsWith('addons/') || p === 'digitalextras')
}
