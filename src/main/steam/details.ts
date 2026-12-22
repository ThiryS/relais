import { language, t } from '@shared/i18n'
import type { AchievementInfo, GameDetails, GamePageInfo } from '@shared/types'
import type { FetchLike } from './api'

const NEWS_TTL_MS = 3 * 60 * 60 * 1000
const TRAILER_TTL_MS = 24 * 60 * 60 * 1000
const ACHIEVEMENTS_TTL_MS = 30 * 60 * 1000
const SCHEMA_TTL_MS = 24 * 60 * 60 * 1000
/** Images de la boutique et des succès : seulement le CDN de Steam. */
const IMAGE_HOST = /(^|\.)steamstatic\.com$/
const TIMEOUT_MS = 12_000

/** Langue des textes de Steam (fiche de la boutique, succès) : celle de l'interface. */
function steamLanguage(): 'english' | 'french' {
  return language() === 'en' ? 'english' : 'french'
}

/** Adresses d'annonces Steam que l'application accepte d'ouvrir dans le navigateur. */
const NEWS_HOSTS = ['store.steampowered.com', 'steamcommunity.com', 'steamstore-a.akamaihd.net']
/** Les bandes-annonces viennent du CDN vidéo de Steam. */
const TRAILER_HOST = 'video.akamai.steamstatic.com'

interface NewsItem {
  title: string
  url: string
  date: number
}

interface Cached<T> {
  at: number
  value: T
}

/** Clé API et compte Steam enregistrés, s'il y en a. */
export type SteamCredentials = () => Promise<{ apiKey: string; steamId: string } | null>

/**
 * Actualités, bande-annonce et succès d'un jeu Steam, pour l'affiche de l'accueil.
 * Les actualités et les bandes-annonces sont publiques ; les succès demandent la clé API.
 * Tout est gardé en mémoire un moment : l'affiche change souvent de jeu.
 */
export class SteamGameDetails {
  private readonly news = new Map<string, Cached<NewsItem[]>>()
  private readonly store = new Map<string, Cached<RawStoreData | null>>()
  private readonly achievements = new Map<string, Cached<RawPlayerAchievement[] | null>>()
  private readonly schemas = new Map<string, Cached<RawSchemaAchievement[] | null>>()

  constructor(
    private readonly fetchFn: FetchLike,
    private readonly credentials: SteamCredentials,
    private readonly now: () => number = Date.now
  ) {}

  async get(appId: string): Promise<GameDetails> {
    if (!/^\d+$/.test(appId)) return { news: null, trailer: null, achievements: null }
    const [news, store, achievements] = await Promise.all([this.getNews(appId), this.getStore(appId), this.getPlayerAchievements(appId)])
    const first = news[0]
    return {
      news: first ? { title: first.title, date: first.date } : null,
      trailer: pickTrailer(store?.movies ?? []),
      achievements: countAchievements(achievements ? { success: true, achievements } : undefined)
    }
  }

  /** Bande-annonce seule (boutique publique) : pour la veille du mode télé, sans annonces ni succès. */
  async trailer(appId: string): Promise<string | null> {
    if (!/^\d+$/.test(appId)) return null
    return pickTrailer((await this.getStore(appId))?.movies ?? [])
  }

  /** Fiche complète : boutique, annonces et succès un par un. */
  async page(appId: string): Promise<GamePageInfo | null> {
    if (!/^\d+$/.test(appId)) return null
    const [news, store, achievements, schema, creds] = await Promise.all([
      this.getNews(appId),
      this.getStore(appId),
      this.getPlayerAchievements(appId),
      this.getSchema(appId),
      this.credentials()
    ])
    return {
      description: store?.short_description ? decodeEntities(store.short_description) : null,
      genres: (store?.genres ?? []).map((g) => g.description).filter((g): g is string => !!g),
      developers: (store?.developers ?? []).filter((d) => typeof d === 'string'),
      releaseDate: store?.release_date?.date ?? null,
      screenshots: (store?.screenshots ?? [])
        .filter((s) => isImage(s.path_thumbnail) && isImage(s.path_full))
        .slice(0, 12)
        .map((s) => ({ thumb: s.path_thumbnail!, full: s.path_full! })),
      dlcCount: Array.isArray(store?.dlc) ? store.dlc.length : 0,
      news: news.map((n) => ({ title: n.title, date: n.date })),
      achievements: mergeAchievements(schema, achievements),
      achievementsNeedKey: !creds
    }
  }

  /** Adresse d'une annonce déjà lue (la plus récente par défaut), seulement si elle pointe vers Steam. */
  newsUrl(appId: string, index = 0): string | null {
    return this.news.get(appId)?.value?.[index]?.url ?? null
  }

  private async getNews(appId: string): Promise<NewsItem[]> {
    const list = await this.cached(this.news, appId, NEWS_TTL_MS, async () => {
      const data = await this.json<{ appnews?: { newsitems?: RawNews[] } }>(
        `https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${appId}&count=15&maxlength=1&format=json`
      )
      return pickNewsList(data?.appnews?.newsitems ?? [])
    })
    return list ?? []
  }

  /** Fiche de la boutique, gardée par langue : un changement de langue ne ressert pas l'ancienne. */
  private async getStore(appId: string): Promise<RawStoreData | null> {
    const lang = steamLanguage()
    return this.cached(this.store, `${lang}:${appId}`, TRAILER_TTL_MS, async () => {
      const data = await this.json<Record<string, { success?: boolean; data?: RawStoreData }>>(
        `https://store.steampowered.com/api/appdetails?appids=${appId}&l=${lang}`
      )
      return data?.[appId]?.data ?? null
    })
  }

  private async getPlayerAchievements(appId: string): Promise<RawPlayerAchievement[] | null> {
    const creds = await this.credentials()
    if (!creds) return null
    return this.cached(this.achievements, appId, ACHIEVEMENTS_TTL_MS, async () => {
      const data = await this.json<{ playerstats?: { success?: boolean; achievements?: RawPlayerAchievement[] } }>(
        `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?appid=${appId}&steamid=${creds.steamId}&key=${encodeURIComponent(creds.apiKey)}`
      )
      return data?.playerstats?.success && data.playerstats.achievements?.length ? data.playerstats.achievements : null
    })
  }

  /** Noms, descriptions et icônes des succès, dans la langue de l'interface (gardés par langue). */
  private async getSchema(appId: string): Promise<RawSchemaAchievement[] | null> {
    const creds = await this.credentials()
    if (!creds) return null
    const lang = steamLanguage()
    return this.cached(this.schemas, `${lang}:${appId}`, SCHEMA_TTL_MS, async () => {
      const data = await this.json<{ game?: { availableGameStats?: { achievements?: RawSchemaAchievement[] } } }>(
        `https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?appid=${appId}&l=${lang}&key=${encodeURIComponent(creds.apiKey)}`
      )
      return data?.game?.availableGameStats?.achievements ?? null
    })
  }

  private async cached<T>(map: Map<string, Cached<T>>, key: string, ttl: number, load: () => Promise<T>): Promise<T> {
    const hit = map.get(key)
    if (hit && this.now() - hit.at < ttl) return hit.value
    try {
      const value = await load()
      map.set(key, { at: this.now(), value })
      return value
    } catch {
      // Hors ligne : la dernière valeur connue, sinon rien.
      return hit?.value ?? (null as T)
    }
  }

  /** Réponse JSON, ou `null` si Steam répond une erreur (jeu sans succès, page absente…). */
  private async json<T>(url: string): Promise<T | null> {
    const res = await this.fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) {
      // 400 et 403 : le jeu n'a pas de succès, ou le profil les cache. Pas une panne.
      if (res.status >= 400 && res.status < 500 && res.status !== 429) return null
      throw new Error(t('Steam a répondu {code}', { code: res.status }))
    }
    return (await res.json()) as T
  }
}

interface RawNews {
  title?: string
  url?: string
  date?: number
  feed_type?: number
}

interface RawStoreData {
  short_description?: string
  genres?: { description?: string }[]
  developers?: string[]
  release_date?: { date?: string }
  screenshots?: { path_thumbnail?: string; path_full?: string }[]
  dlc?: number[]
  movies?: RawMovie[]
}

export interface RawPlayerAchievement {
  apiname?: string
  achieved: number
  unlocktime?: number
}

export interface RawSchemaAchievement {
  name?: string
  displayName?: string
  description?: string
  icon?: string
  icongray?: string
  hidden?: number
}

interface RawMovie {
  hls_h264?: string
  highlight?: boolean
}

/** Dernière annonce officielle (flux des annonces de la communauté), avec une adresse Steam. */
export function pickNews(items: RawNews[]): NewsItem | null {
  return pickNewsList(items)[0] ?? null
}

/** Les 5 dernières annonces officielles, de la plus récente à la plus ancienne. */
export function pickNewsList(items: RawNews[], max = 5): NewsItem[] {
  return items
    .filter((n) => n.feed_type === 1 && typeof n.title === 'string' && n.title.trim() && typeof n.date === 'number' && isHost(n.url, NEWS_HOSTS))
    .sort((a, b) => b.date! - a.date!)
    .slice(0, max)
    .map((n) => ({ title: n.title!.trim(), url: n.url!, date: n.date! * 1000 }))
}

/**
 * Succès un par un : nom et icône de la fiche du jeu, état du joueur. Débloqués d'abord (les plus
 * récents en tête), puis les autres ; un succès caché encore verrouillé garde son secret.
 */
export function mergeAchievements(schema: RawSchemaAchievement[] | null, player: RawPlayerAchievement[] | null): AchievementInfo[] | null {
  if (!schema?.length || !player?.length) return null
  const state = new Map(player.map((p) => [p.apiname, p]))
  const list = schema.map((a): AchievementInfo => {
    const p = state.get(a.name)
    const unlocked = p?.achieved === 1
    const hiddenLocked = !unlocked && a.hidden === 1
    const icon = unlocked ? a.icon : a.icongray
    return {
      name: hiddenLocked ? t('Succès caché') : (a.displayName ?? a.name ?? t('Succès')),
      description: hiddenLocked ? t('Il se dévoile une fois débloqué.') : a.description?.trim() || null,
      icon: isImage(icon) ? icon! : null,
      unlocked,
      unlockedAt: unlocked && p?.unlocktime ? p.unlocktime * 1000 : null
    }
  })
  return list.sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0))
}

/** Texte de la boutique : les entités HTML courantes, et aucune balise. */
export function decodeEntities(text: string): string {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, '’')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .trim()
}

function isImage(url: string | undefined): boolean {
  if (!url) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && IMAGE_HOST.test(parsed.hostname)
  } catch {
    return false
  }
}

/** Première bande-annonce mise en avant par la boutique, sinon la première tout court. */
export function pickTrailer(movies: RawMovie[]): string | null {
  const usable = movies.filter((m) => isHost(m.hls_h264, [TRAILER_HOST]))
  return (usable.find((m) => m.highlight) ?? usable[0])?.hls_h264 ?? null
}

export function countAchievements(stats: { success?: boolean; achievements?: { achieved: number }[] } | undefined): GameDetails['achievements'] {
  const list = stats?.success ? (stats.achievements ?? []) : []
  if (list.length === 0) return null
  return { unlocked: list.filter((a) => a.achieved === 1).length, total: list.length }
}

function isHost(url: string | undefined, hosts: string[]): boolean {
  if (!url) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && hosts.includes(parsed.hostname)
  } catch {
    return false
  }
}
