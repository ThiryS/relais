import { readFile, rename, writeFile } from 'node:fs/promises'
import { LANGUAGE_CHOICES, type LanguageChoice } from '@shared/i18n'
import {
  APP_VIEWS,
  BREAK_REMINDER_CHOICES,
  TV_AUTO_CHOICES,
  TV_SAVER_CHOICES,
  TV_SAVER_MODES,
  type TvSaverMode,
  ROBOT_ACCESSORIES,
  type RobotAccessory,
  type TvAuto,
  DEFAULT_PREFERENCES,
  FRIEND_ALERTS,
  GAME_STATUSES,
  NOTE_MAX,
  PLATFORMS,
  SHOW_FILTERS,
  SORT_KEYS,
  type Collection,
  DEFAULT_PROFILE,
  PROFILE_ACCENTS,
  PROFILE_BACKDROP_KINDS,
  PROFILE_MEDIA_NAME,
  PROFILE_LIMITS,
  SHOWCASE_KINDS,
  type ProfileAvatar,
  type ProfileSettings,
  type ShowcaseKind,
  type GameStatus,
  type Preferences
} from '@shared/types'

/**
 * Préférences stockées dans un petit fichier JSON. L'écriture passe par un fichier temporaire
 * renommé ensuite, pour ne jamais laisser un fichier à moitié écrit si l'application est coupée.
 */
export class PreferencesStore {
  private current: Preferences | null = null
  private writing: Promise<void> = Promise.resolve()

  constructor(private readonly file: string) {}

  async get(): Promise<Preferences> {
    if (!this.current) {
      try {
        this.current = sanitize(JSON.parse(await readFile(this.file, 'utf8')))
      } catch {
        this.current = { ...DEFAULT_PREFERENCES }
      }
    }
    return this.current
  }

  async update(changes: unknown): Promise<Preferences> {
    const next = sanitize({ ...(await this.get()), ...(isObject(changes) ? changes : {}) })
    this.current = next
    // Les écritures sont mises en file pour que la dernière gagne toujours.
    this.writing = this.writing.catch(() => undefined).then(() => this.write(next))
    await this.writing
    return next
  }

  private async write(prefs: Preferences): Promise<void> {
    const tmp = `${this.file}.tmp`
    await writeFile(tmp, JSON.stringify(prefs, null, 2), 'utf8')
    await rename(tmp, this.file)
  }
}

/** Ne garde que des valeurs valides : un fichier abîmé ou modifié à la main ne casse rien. */
export function sanitize(raw: unknown): Preferences {
  const obj = isObject(raw) ? raw : {}
  const sort = SORT_KEYS.includes(obj.sort as never) ? (obj.sort as Preferences['sort']) : DEFAULT_PREFERENCES.sort
  const platform =
    obj.platform === 'all' || PLATFORMS.includes(obj.platform as never)
      ? (obj.platform as Preferences['platform'])
      : DEFAULT_PREFERENCES.platform
  const show = SHOW_FILTERS.includes(obj.show as never) ? (obj.show as Preferences['show']) : DEFAULT_PREFERENCES.show
  const flag = (
    key: 'startWithWindows' | 'closeToTray' | 'trayHintShown' | 'quickLauncher' | 'notifyEpicFree' | 'heroTrailers' | 'weeklyRecap' | 'wishlistAlerts' | 'mascot' | 'glass' | 'tvSounds' | 'tvSaverSound' | 'downloadAlerts' | 'previously'
  ): boolean =>
    typeof obj[key] === 'boolean' ? (obj[key] as boolean) : DEFAULT_PREFERENCES[key]
  const ids = (key: 'favorites' | 'hidden' | 'followedFriends'): string[] =>
    Array.isArray(obj[key])
      ? [...new Set((obj[key] as unknown[]).filter((f): f is string => typeof f === 'string' && /^[a-z]+:.+/.test(f)))]
      : DEFAULT_PREFERENCES[key]
  return {
    favorites: ids('favorites'),
    sort,
    platform,
    show,
    startWithWindows: flag('startWithWindows'),
    closeToTray: flag('closeToTray'),
    trayHintShown: flag('trayHintShown'),
    view: APP_VIEWS.includes(obj.view as never) ? (obj.view as Preferences['view']) : DEFAULT_PREFERENCES.view,
    hidden: ids('hidden'),
    quickLauncher: flag('quickLauncher'),
    notifyEpicFree: flag('notifyEpicFree'),
    downloadAlerts: flag('downloadAlerts'),
    previously: flag('previously'),
    epicFreeDismissed: typeof obj.epicFreeDismissed === 'string' ? obj.epicFreeDismissed.slice(0, 2000) : '',
    friendAlerts: FRIEND_ALERTS.includes(obj.friendAlerts as never) ? (obj.friendAlerts as Preferences['friendAlerts']) : DEFAULT_PREFERENCES.friendAlerts,
    followedFriends: ids('followedFriends'),
    collections: collections(obj.collections),
    heroTrailers: flag('heroTrailers'),
    gameStatus: perGame(obj.gameStatus, (v) => (GAME_STATUSES.includes(v as GameStatus) ? (v as GameStatus) : null)),
    gameNotes: perGame(obj.gameNotes, (v) => (typeof v === 'string' && v.trim() ? v.slice(0, NOTE_MAX) : null)),
    weeklyRecap: flag('weeklyRecap'),
    wishlistAlerts: flag('wishlistAlerts'),
    mascot: flag('mascot'),
    glass: flag('glass'),
    robotWear: accessories(obj.robotWear),
    robotSeen: accessories(obj.robotSeen),
    breakReminder: BREAK_REMINDER_CHOICES.includes(obj.breakReminder as number) ? (obj.breakReminder as number) : DEFAULT_PREFERENCES.breakReminder,
    finishedAt: perGame(obj.finishedAt, (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)),
    yearRecapDismissed: Number.isInteger(obj.yearRecapDismissed) ? (obj.yearRecapDismissed as number) : 0,
    tvSounds: flag('tvSounds'),
    tvAuto: TV_AUTO_CHOICES.includes(obj.tvAuto as TvAuto) ? (obj.tvAuto as TvAuto) : DEFAULT_PREFERENCES.tvAuto,
    tvSaver: TV_SAVER_CHOICES.includes(obj.tvSaver as number) ? (obj.tvSaver as number) : DEFAULT_PREFERENCES.tvSaver,
    tvSaverMode: TV_SAVER_MODES.includes(obj.tvSaverMode as TvSaverMode) ? (obj.tvSaverMode as TvSaverMode) : DEFAULT_PREFERENCES.tvSaverMode,
    tvSaverSound: flag('tvSaverSound'),
    profile: profile(obj.profile),
    language: LANGUAGE_CHOICES.includes(obj.language as LanguageChoice) ? (obj.language as LanguageChoice) : DEFAULT_PREFERENCES.language
  }
}

const GAME_ID = /^[a-z]+:.{1,200}$/

/** Profil : textes bornés, choix connus, listes sans doublon. */
export function profile(raw: unknown): ProfileSettings {
  if (!isObject(raw)) return { ...DEFAULT_PROFILE }
  const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').slice(0, max) : '')
  const gameId = (v: unknown): string | null => (typeof v === 'string' && GAME_ID.test(v) ? v : null)
  const list = (v: unknown, valid: (x: unknown) => x is string, max: number): string[] =>
    Array.isArray(v) ? [...new Set(v.filter(valid))].slice(0, max) : []
  const isGameId = (x: unknown): x is string => typeof x === 'string' && GAME_ID.test(x)
  const isCapture = (x: unknown): x is string => typeof x === 'string' && /^[\w-]{1,80}$/.test(x)
  const a = isObject(raw.avatar) ? raw.avatar : {}
  const media = (v: unknown, slot: 'avatar' | 'fond'): string | null =>
    typeof v === 'string' && PROFILE_MEDIA_NAME.test(v) && v.startsWith(`${slot}-`) ? v : null
  const avatar: ProfileAvatar =
    a.kind === 'jeu' && gameId(a.gameId)
      ? { kind: 'jeu', gameId: a.gameId as string }
      : a.kind === 'fichier' && media(a.file, 'avatar')
        ? { kind: 'fichier', file: a.file as string }
      : a.kind === 'robot' || a.kind === 'initiales' || a.kind === 'steam'
        ? { kind: a.kind }
        : DEFAULT_PROFILE.avatar
  return {
    name: text(raw.name, PROFILE_LIMITS.name).replace(/\n/g, ' '),
    tagline: text(raw.tagline, PROFILE_LIMITS.tagline).replace(/\n/g, ' '),
    about: text(raw.about, PROFILE_LIMITS.about),
    avatar,
    background: gameId(raw.background),
    // Un fond « fichier » sans fichier valide retombe sur l'image d'un jeu.
    backdrop:
      PROFILE_BACKDROP_KINDS.includes(raw.backdrop as never) && (raw.backdrop !== 'fichier' || media(raw.backdropFile, 'fond'))
        ? (raw.backdrop as ProfileSettings['backdrop'])
        : DEFAULT_PROFILE.backdrop,
    backdropFile: media(raw.backdropFile, 'fond'),
    avatarFrame: typeof raw.avatarFrame === 'boolean' ? raw.avatarFrame : DEFAULT_PROFILE.avatarFrame,
    accent: PROFILE_ACCENTS.includes(raw.accent as never) ? (raw.accent as ProfileSettings['accent']) : DEFAULT_PROFILE.accent,
    featuredBadge: typeof raw.featuredBadge === 'string' && /^[\w-]{1,40}$/.test(raw.featuredBadge) ? raw.featuredBadge : null,
    showcases: Array.isArray(raw.showcases)
      ? [...new Set(raw.showcases.filter((k): k is ShowcaseKind => SHOWCASE_KINDS.includes(k as ShowcaseKind)))]
      : [...DEFAULT_PROFILE.showcases],
    favoriteGame: gameId(raw.favoriteGame),
    shelf: list(raw.shelf, isGameId, PROFILE_LIMITS.shelf),
    captures: list(raw.captures, isCapture, PROFILE_LIMITS.captures),
    collection: typeof raw.collection === 'string' && /^[\w-]{1,40}$/.test(raw.collection) ? raw.collection : null
  }
}

/** Accessoires du robot connus, sans doublon. */
function accessories(raw: unknown): RobotAccessory[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((a): a is RobotAccessory => ROBOT_ACCESSORIES.includes(a as RobotAccessory)))] : []
}

/** Valeur par jeu (statut, note) : identifiants de jeu valides, valeurs acceptées par `valid`, 5 000 au plus. */
function perGame<T>(raw: unknown, valid: (v: unknown) => T | null): Record<string, T> {
  const out: Record<string, T> = {}
  if (!isObject(raw)) return out
  for (const [id, value] of Object.entries(raw).slice(0, 5000)) {
    const v = valid(value)
    if (/^[a-z]+:.{1,200}$/.test(id) && v !== null) out[id] = v
  }
  return out
}

/** Collections valides : identifiant et nom non vides, jeux sans doublon ; 50 au plus. */
function collections(raw: unknown): Collection[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: Collection[] = []
  for (const c of raw) {
    if (!isObject(c) || typeof c.id !== 'string' || typeof c.name !== 'string') continue
    const id = c.id.slice(0, 40)
    const name = c.name.trim().slice(0, 40)
    if (!/^[\w-]+$/.test(id) || !name || seen.has(id)) continue
    seen.add(id)
    const games = Array.isArray(c.games) ? [...new Set(c.games.filter((g): g is string => typeof g === 'string' && /^[a-z]+:.+/.test(g)))] : []
    result.push({ id, name, games })
    if (result.length >= 50) break
  }
  return result
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}
