import { t } from '@shared/i18n'

/**
 * Client de l'API Web officielle de Steam (https://api.steampowered.com).
 * La fonction `fetch` est injectée : `net.fetch` d'Electron en production (proxy système),
 * une fausse fonction dans les tests.
 */
export type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>

export type SteamErrorKind = 'invalid-key' | 'private' | 'not-found' | 'rate-limit' | 'network' | 'unknown'

export class SteamApiError extends Error {
  constructor(
    readonly kind: SteamErrorKind,
    message: string
  ) {
    super(message)
    this.name = 'SteamApiError'
  }
}

export interface OwnedGame {
  appid: number
  name: string
  playtime_forever: number
  playtime_2weeks?: number
  rtime_last_played?: number
}

export interface PlayerSummary {
  steamid: string
  personaname: string
  avatarfull?: string
  avatarmedium?: string
  personastate: number
  gameextrainfo?: string
  gameid?: string
  lastlogoff?: number
  communityvisibilitystate?: number
  timecreated?: number
  loccountrycode?: string
}

/** Un objet de la boutique des points équipé sur le profil (chemins relatifs au CDN de la communauté). */
export interface SteamEquippedItem {
  name?: string
  item_title?: string
  image_small?: string
  image_large?: string
  movie_webm?: string
  movie_mp4?: string
}

export interface SteamEquippedItems {
  profile_background?: SteamEquippedItem
  animated_avatar?: SteamEquippedItem
  avatar_frame?: SteamEquippedItem
}

export interface SteamBadges {
  player_level?: number
  player_xp?: number
  player_xp_needed_to_level_up?: number
  player_xp_needed_current_level?: number
  badges?: unknown[]
}

const API = 'https://api.steampowered.com'
const STORE_ASSETS = 'https://shared.cloudflare.steamstatic.com/store_item_assets/'
const TIMEOUT_MS = 12_000

export const STEAM_ID64 = /^7656119\d{10}$/

export class SteamApi {
  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: FetchLike
  ) {}

  /** Accepte un SteamID64, un nom de profil personnalisé ou l'adresse d'un profil. */
  async resolveProfile(input: string): Promise<string> {
    const text = input.trim()
    const fromUrl = /steamcommunity\.com\/(profiles|id)\/([^/?#\s]+)/i.exec(text)
    if (fromUrl?.[1].toLowerCase() === 'profiles') return assertSteamId(fromUrl[2])
    const candidate = fromUrl ? fromUrl[2] : text
    if (STEAM_ID64.test(candidate)) return candidate
    if (!/^[\w-]{2,32}$/.test(candidate)) {
      throw new SteamApiError('not-found', t('Ce profil Steam n’est pas reconnu. Indique ton SteamID64, ton nom de profil ou l’adresse de ton profil.'))
    }
    const data = await this.call<{ response: { success: number; steamid?: string } }>(
      `/ISteamUser/ResolveVanityURL/v1/?vanityurl=${encodeURIComponent(candidate)}`
    )
    if (data.response.success !== 1 || !data.response.steamid) {
      throw new SteamApiError('not-found', t('Aucun profil Steam ne s’appelle «\u00a0{nom}\u00a0».', { nom: candidate }))
    }
    return data.response.steamid
  }

  async getOwnedGames(steamId: string): Promise<OwnedGame[]> {
    const data = await this.call<{ response: { game_count?: number; games?: OwnedGame[] } }>(
      `/IPlayerService/GetOwnedGames/v1/?steamid=${steamId}&include_appinfo=1&include_played_free_games=1`
    )
    // Steam répond `{}` sans erreur quand les détails de jeu du profil sont privés.
    if (data.response.game_count === undefined) {
      throw new SteamApiError(
        'private',
        t('Les détails de jeu de ton profil Steam sont privés\u00a0: Steam ne donne pas la liste de tes jeux.')
      )
    }
    return data.response.games ?? []
  }

  /** Liste d'amis. Lève une erreur `private` si elle n'est pas publique. */
  async getFriendIds(steamId: string): Promise<string[]> {
    try {
      const data = await this.call<{ friendslist?: { friends?: { steamid: string }[] } }>(
        `/ISteamUser/GetFriendList/v1/?steamid=${steamId}&relationship=friend`
      )
      return (data.friendslist?.friends ?? []).map((f) => f.steamid)
    } catch (err) {
      // Pour cette route, 401 signifie « liste d'amis privée », pas « clé refusée ».
      if (err instanceof SteamApiError && err.kind === 'invalid-key') {
        throw new SteamApiError('private', t('Ta liste d’amis Steam est privée.'))
      }
      throw err
    }
  }

  async getPlayerSummaries(steamIds: string[]): Promise<PlayerSummary[]> {
    const players: PlayerSummary[] = []
    for (const chunk of chunks(steamIds, 100)) {
      const data = await this.call<{ response: { players: PlayerSummary[] } }>(
        `/ISteamUser/GetPlayerSummaries/v2/?steamids=${chunk.join(',')}`
      )
      players.push(...data.response.players)
    }
    return players
  }

  /** Niveau, expérience et badges du profil (réponse vide si le profil est privé). */
  async getBadges(steamId: string): Promise<SteamBadges> {
    const data = await this.call<{ response?: SteamBadges }>(`/IPlayerService/GetBadges/v1/?steamid=${steamId}`)
    return data.response ?? {}
  }

  /** Fond, avatar animé et cadre équipés sur le profil (vide si le profil est privé). */
  async getEquippedItems(steamId: string): Promise<SteamEquippedItems> {
    const data = await this.call<{ response?: SteamEquippedItems }>(`/IPlayerService/GetProfileItemsEquipped/v1/?steamid=${steamId}`)
    return data.response ?? {}
  }

  /** Adresse de la jaquette verticale officielle de chaque jeu, d'après la boutique Steam. */
  async getLibraryCapsules(appIds: number[]): Promise<Map<number, string>> {
    const result = new Map<number, string>()
    for (const chunk of chunks(appIds, 100)) {
      const input = {
        ids: chunk.map((appid) => ({ appid })),
        context: { language: 'french', country_code: 'FR' },
        data_request: { include_assets: true }
      }
      const data = await this.call<{
        response: {
          store_items?: {
            appid?: number
            assets?: { asset_url_format?: string; library_capsule?: string; library_capsule_2x?: string }
          }[]
        }
      }>(`/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`)
      for (const item of data.response.store_items ?? []) {
        const format = item.assets?.asset_url_format
        // La version « 2x » fait 600×900 ; la simple, 300×450, serait floue sur un écran courant.
        const capsule = item.assets?.library_capsule_2x ?? item.assets?.library_capsule
        if (item.appid && format && capsule) result.set(item.appid, STORE_ASSETS + format.replace('${FILENAME}', capsule))
      }
    }
    return result
  }

  private async call<T>(path: string): Promise<T> {
    const url = `${API}${path}${path.includes('?') ? '&' : '?'}key=${encodeURIComponent(this.apiKey)}`
    let res: Response
    try {
      res = await this.fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    } catch {
      throw new SteamApiError('network', t('Steam est injoignable. Vérifie ta connexion Internet.'))
    }
    if (res.status === 401 || res.status === 403) {
      throw new SteamApiError('invalid-key', t('Steam refuse la clé API. Vérifie-la sur steamcommunity.com/dev/apikey.'))
    }
    if (res.status === 429) {
      throw new SteamApiError('rate-limit', t('Steam limite le nombre de requêtes. Réessaie dans quelques minutes.'))
    }
    if (!res.ok) throw new SteamApiError('unknown', t('Steam a répondu par une erreur ({code}).', { code: res.status }))
    try {
      return (await res.json()) as T
    } catch {
      throw new SteamApiError('unknown', t('Steam a renvoyé une réponse illisible.'))
    }
  }
}

function assertSteamId(id: string): string {
  if (!STEAM_ID64.test(id)) throw new SteamApiError('not-found', t('Cette adresse de profil Steam n’est pas valide.'))
  return id
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

export function isValidApiKey(key: string): boolean {
  return /^[0-9A-F]{32}$/i.test(key.trim())
}
