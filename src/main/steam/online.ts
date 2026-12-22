import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { locale, t } from '@shared/i18n'
import { errorText } from '../netError'
import type {
  CommonGamesResult,
  Friend,
  FriendState,
  FriendsResult,
  OnlineStatus,
  SaveAccountResult,
  SteamAccount,
  SteamAccountInput,
  SteamProfile,
  SteamProfileItems,
  SteamProfileResult
} from '@shared/types'
import type { SteamAccountStore } from './account'
import { SteamApi, SteamApiError, isValidApiKey, type FetchLike, type OwnedGame, type PlayerSummary, type SteamBadges, type SteamEquippedItem, type SteamEquippedItems } from './api'

/** Les jaquettes changent rarement : on les redemande au bout de deux semaines. */
const CAPSULE_TTL = 14 * 24 * 60 * 60 * 1000
/** Évite de réinterroger Steam à chaque ouverture du panneau des amis. */
const FRIENDS_TTL = 30 * 1000
/** Le niveau et les badges bougent peu : une demi-heure. */
const PROFILE_TTL = 30 * 60 * 1000

interface CacheFile {
  steamId: string
  owned: OwnedGame[]
  fetchedAt: number
  capsules: Record<string, { url: string | null; at: number }>
}

export interface OnlineLibrary {
  status: OnlineStatus
  owned: OwnedGame[]
  capsules: Map<number, string>
}

export class SteamOnline {
  private friendsCache: { at: number; result: FriendsResult } | null = null
  private profileCache: { at: number; result: SteamProfileResult } | null = null

  constructor(
    private readonly store: SteamAccountStore,
    private readonly cacheFile: string,
    private readonly fetchFn: FetchLike,
    private readonly encryptionAvailable: () => boolean
  ) {}

  async account(detectedSteamId: string | null): Promise<SteamAccount> {
    const stored = await this.store.get()
    return {
      configured: !!stored,
      steamId: stored?.steamId ?? null,
      personaName: stored?.personaName ?? null,
      avatar: stored?.avatar ?? null,
      detectedSteamId,
      encryptionAvailable: this.encryptionAvailable()
    }
  }

  /** Vérifie la clé et le profil auprès de Steam avant de les enregistrer. */
  async save(input: SteamAccountInput, detectedSteamId: string | null): Promise<SaveAccountResult> {
    const apiKey = String(input?.apiKey ?? '').trim()
    const profile = String(input?.profile ?? '').trim()
    if (!isValidApiKey(apiKey)) {
      return { ok: false, error: t('La clé API Steam compte 32 caractères (chiffres et lettres de A à F).') }
    }
    if (!profile) return { ok: false, error: t('Indique ton profil Steam.') }
    try {
      const api = new SteamApi(apiKey, this.fetchFn)
      const steamId = await api.resolveProfile(profile)
      const [me] = await api.getPlayerSummaries([steamId])
      if (!me) return { ok: false, error: t('Ce profil Steam n’existe pas.') }
      await this.store.save({ apiKey, steamId, personaName: me.personaname, avatar: me.avatarfull ?? null })
      this.friendsCache = null
      this.profileCache = null
      return { ok: true, account: await this.account(detectedSteamId) }
    } catch (err) {
      return { ok: false, error: errorText(err) }
    }
  }

  async remove(detectedSteamId: string | null): Promise<SteamAccount> {
    await this.store.remove()
    this.profileCache = null
    await rm(this.cacheFile, { force: true })
    this.friendsCache = null
    return this.account(detectedSteamId)
  }

  /**
   * Jeux possédés et jaquettes. En cas d'échec réseau, on retombe sur la dernière réponse
   * enregistrée pour que la bibliothèque reste complète hors ligne.
   */
  async library(): Promise<OnlineLibrary> {
    const stored = await this.store.get()
    if (!stored) return { status: { state: 'not-configured' }, owned: [], capsules: new Map() }

    const api = new SteamApi(stored.apiKey, this.fetchFn)
    const cache = await this.readCache(stored.steamId)
    let owned: OwnedGame[]
    let fetchedAt: number
    let stale = false
    let warning: string | null = null

    try {
      owned = await api.getOwnedGames(stored.steamId)
      fetchedAt = Date.now()
    } catch (err) {
      const message = errorText(err)
      if (!cache || (err instanceof SteamApiError && (err.kind === 'invalid-key' || err.kind === 'private'))) {
        return { status: { state: 'error', error: message }, owned: [], capsules: new Map() }
      }
      owned = cache.owned
      fetchedAt = cache.fetchedAt
      stale = true
      warning = message
    }

    const capsules = cache?.capsules ?? {}
    if (!stale) {
      const now = Date.now()
      const missing = owned.map((g) => g.appid).filter((id) => !capsules[id] || now - capsules[id].at > CAPSULE_TTL)
      if (missing.length > 0) {
        try {
          const found = await api.getLibraryCapsules(missing)
          for (const id of missing) capsules[id] = { url: found.get(id) ?? null, at: now }
        } catch {
          // Sans jaquettes officielles, l'interface se rabat sur le cache local et l'ancien CDN.
        }
      }
      await this.writeCache({ steamId: stored.steamId, owned, fetchedAt, capsules })
    }

    const capsuleMap = new Map<number, string>()
    for (const [id, entry] of Object.entries(capsules)) if (entry.url) capsuleMap.set(Number(id), entry.url)
    return { status: { state: 'ok', ownedCount: owned.length, fetchedAt, stale, warning }, owned, capsules: capsuleMap }
  }

  /**
   * Profil public : niveau, badges, ancienneté. Le pseudo et l'avatar enregistrés suivent ceux de Steam.
   * Une erreur garde la dernière réponse si elle existe.
   */
  async profile(force = false): Promise<SteamProfileResult> {
    if (!force && this.profileCache && Date.now() - this.profileCache.at < PROFILE_TTL) return this.profileCache.result
    const stored = await this.store.get()
    if (!stored) return { state: 'not-configured' }
    const api = new SteamApi(stored.apiKey, this.fetchFn)
    let result: SteamProfileResult
    try {
      const [[me], badges, items] = await Promise.all([
        api.getPlayerSummaries([stored.steamId]),
        api.getBadges(stored.steamId).catch(() => ({}) as SteamBadges),
        api.getEquippedItems(stored.steamId).catch(() => ({}) as SteamEquippedItems)
      ])
      if (!me) return { state: 'error', error: t('Ce profil Steam n’existe plus.') }
      result = { state: 'ok', profile: toSteamProfile(me, badges, items) }
      const avatar = me.avatarfull ?? null
      if (me.personaname !== stored.personaName || avatar !== stored.avatar) await this.store.save({ ...stored, personaName: me.personaname, avatar })
    } catch (err) {
      if (this.profileCache?.result.state === 'ok') return this.profileCache.result
      return { state: 'error', error: errorText(err) }
    }
    this.profileCache = { at: Date.now(), result }
    return result
  }

  /** Jeux Steam en commun avec un ami (son profil doit montrer ses jeux). */
  async commonGames(friendId: string): Promise<CommonGamesResult> {
    const stored = await this.store.get()
    if (!stored) return { state: 'not-configured' }
    const api = new SteamApi(stored.apiKey, this.fetchFn)
    try {
      // Mes jeux : le cache de la bibliothèque suffit, sans redemander toute la liste à Steam.
      const cached = await this.readCache(stored.steamId)
      const [mine, theirs] = await Promise.all([cached ? cached.owned : api.getOwnedGames(stored.steamId), api.getOwnedGames(friendId)])
      return { state: 'ok', games: commonGames(mine, theirs), theirCount: theirs.length }
    } catch (err) {
      if (err instanceof SteamApiError && err.kind === 'private') return { state: 'private' }
      return { state: 'error', error: errorText(err) }
    }
  }

  async friends(force = false): Promise<FriendsResult> {
    if (!force && this.friendsCache && Date.now() - this.friendsCache.at < FRIENDS_TTL) return this.friendsCache.result
    const result = await this.fetchFriends()
    this.friendsCache = { at: Date.now(), result }
    return result
  }

  private async fetchFriends(): Promise<FriendsResult> {
    const stored = await this.store.get()
    if (!stored) return { state: 'not-configured' }
    const api = new SteamApi(stored.apiKey, this.fetchFn)
    try {
      const ids = await api.getFriendIds(stored.steamId)
      const players = ids.length > 0 ? await api.getPlayerSummaries(ids) : []
      return { state: 'ok', friends: players.map(toFriend).sort(compareFriends), fetchedAt: Date.now(), notice: null }
    } catch (err) {
      if (err instanceof SteamApiError && err.kind === 'private') return { state: 'private' }
      return { state: 'error', error: errorText(err) }
    }
  }

  private async readCache(steamId: string): Promise<CacheFile | null> {
    try {
      const data = JSON.parse(await readFile(this.cacheFile, 'utf8')) as CacheFile
      return data.steamId === steamId && Array.isArray(data.owned) ? data : null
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
      // Le cache n'est qu'un confort : une écriture ratée ne doit rien bloquer.
    }
  }
}

/** Profil Steam lisible par l'interface, d'après le résumé du joueur et ses badges. */
const COMMUNITY_IMAGES = 'https://cdn.akamai.steamstatic.com/steamcommunity/public/images/'

/** Adresse complète d'un fichier d'objet (« items/<appid>/<empreinte>.<ext> »), ou null s'il est suspect. */
export function itemUrl(path: string | undefined): string | null {
  return typeof path === 'string' && /^items\/\d+\/[\w-]+\.(jpg|png|gif|webm|mp4)$/i.test(path) ? COMMUNITY_IMAGES + path : null
}

/** Objets équipés lisibles par l'interface. */
export function toProfileItems(raw: SteamEquippedItems): SteamProfileItems {
  const name = (i: SteamEquippedItem): string => (i.item_title || i.name || '').trim().slice(0, 80)
  const bg = raw.profile_background
  const bgImage = bg ? itemUrl(bg.image_large) : null
  const av = raw.animated_avatar
  const avImage = av ? itemUrl(av.image_small) : null
  const fr = raw.avatar_frame
  const frImage = fr ? (itemUrl(fr.image_large) ?? itemUrl(fr.image_small)) : null
  return {
    background: bg && bgImage ? { name: name(bg), image: bgImage, webm: itemUrl(bg.movie_webm), mp4: itemUrl(bg.movie_mp4) } : null,
    animatedAvatar: av && avImage ? { name: name(av), image: avImage, still: itemUrl(av.image_large) } : null,
    frame: fr && frImage ? { name: name(fr), image: frImage } : null
  }
}

export function toSteamProfile(me: PlayerSummary, badges: SteamBadges, items: SteamEquippedItems = {}): SteamProfile {
  const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
  const level = num(badges.player_level)
  const xp = num(badges.player_xp)
  const current = num(badges.player_xp_needed_current_level)
  const toNext = num(badges.player_xp_needed_to_level_up)
  return {
    personaName: me.personaname,
    avatar: me.avatarfull ?? null,
    memberSince: num(me.timecreated) ? (me.timecreated as number) * 1000 : null,
    level,
    levelXp: xp !== null && current !== null ? Math.max(0, xp - current) : null,
    levelXpNeeded: xp !== null && current !== null && toNext !== null ? Math.max(0, xp - current) + toNext : null,
    badgeCount: Array.isArray(badges.badges) ? badges.badges.length : null,
    country: typeof me.loccountrycode === 'string' && /^[A-Z]{2}$/.test(me.loccountrycode) ? me.loccountrycode : null,
    items: toProfileItems(items)
  }
}

/** Jeux possédés des deux côtés, les plus joués par l'ami d'abord. */
export function commonGames(mine: OwnedGame[], theirs: OwnedGame[]): { id: string; name: string }[] {
  const owned = new Set(mine.map((g) => g.appid))
  return theirs
    .filter((g) => owned.has(g.appid))
    .sort((a, b) => (b.playtime_forever ?? 0) - (a.playtime_forever ?? 0) || (a.name ?? '').localeCompare(b.name ?? '', locale()))
    .map((g) => ({ id: `steam:${g.appid}`, name: g.name ?? t('Jeu Steam {id}', { id: g.appid }) }))
}

/** États de présence Steam : 0 hors ligne, 1 en ligne, 2 occupé, 3 absent, 4 en veille, 5-6 en ligne. */
export function toFriend(p: PlayerSummary): Friend {
  const state: FriendState = p.gameextrainfo
    ? 'playing'
    : p.personastate === 0
      ? 'offline'
      : p.personastate === 2
        ? 'busy'
        : p.personastate === 3 || p.personastate === 4
          ? 'away'
          : 'online'
  return {
    id: p.steamid,
    platform: 'steam',
    name: p.personaname,
    avatar: p.avatarmedium ?? p.avatarfull ?? null,
    state,
    game: p.gameextrainfo ?? null,
    lastOnline: p.lastlogoff ? p.lastlogoff * 1000 : null
  }
}

const STATE_ORDER: Record<FriendState, number> = { playing: 0, online: 1, busy: 2, away: 3, offline: 4 }
/** Tri des noms selon la langue de l'interface (refait si elle change). */
let collator: { locale: string; compare: Intl.Collator['compare'] } | null = null

export function compareFriends(a: Friend, b: Friend): number {
  if (collator?.locale !== locale()) collator = { locale: locale(), compare: new Intl.Collator(locale(), { sensitivity: 'base' }).compare }
  return STATE_ORDER[a.state] - STATE_ORDER[b.state] || collator.compare(a.name, b.name)
}
