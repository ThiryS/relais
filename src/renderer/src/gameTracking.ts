import type { Game, GameStatus, PlayHistory } from '@shared/types'
import { locale } from '@shared/i18n'

const DAY_MS = 86_400_000

/** Clé d'un jour local, au même format que l'historique (« 2026-12-17 »). */
export function localDay(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Lundi 0 h de la semaine qui contient `ms`. */
export function weekStart(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

/** Temps de jeu d'un jeu, semaine par semaine (lundi → dimanche), de la plus ancienne à la semaine en cours. */
export function weeklyPlaytime(history: PlayHistory, gameId: string, now: number, weeks = 12): { start: number; seconds: number }[] {
  const current = weekStart(now)
  const out: { start: number; seconds: number }[] = []
  for (let w = weeks - 1; w >= 0; w--) {
    // Midi évite les décalages d'une heure aux changements d'heure.
    const start = weekStart(current - w * 7 * DAY_MS + DAY_MS / 2)
    let seconds = 0
    for (let d = 0; d < 7; d++) seconds += history.days[localDay(start + d * DAY_MS + DAY_MS / 2)]?.[gameId] ?? 0
    out.push({ start, seconds })
  }
  return out
}

/** « À finir » : les jeux en cours d'abord (les plus récemment joués en tête), puis ceux à faire. */
export function toFinish(games: readonly Game[], status: Readonly<Record<string, GameStatus>>): Game[] {
  const rank = (g: Game): number => (status[g.id] === 'playing' ? 0 : 1)
  return games
    .filter((g) => status[g.id] === 'playing' || status[g.id] === 'todo')
    .sort((a, b) => rank(a) - rank(b) || (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || a.name.localeCompare(b.name, locale()))
}

/** Au-delà, un jeu déjà lancé compte comme oublié. */
const FORGOTTEN_AFTER_MS = 365 * DAY_MS

/**
 * Le rayon des oubliés : les jeux possédés jamais lancés, ou pas touchés depuis plus d'un an (ni finis
 * ni abandonnés). L'ordre change chaque jour, toujours le même dans la journée : le premier est le jeu
 * que le robot ressort aujourd'hui.
 */
export function forgottenGames(games: readonly Game[], status: Readonly<Record<string, GameStatus>>, playing: ReadonlySet<string>, now = Date.now()): Game[] {
  const day = localDay(now)
  const forgotten = games.filter((g) => {
    if (playing.has(g.id) || status[g.id] === 'done' || status[g.id] === 'dropped') return false
    if (g.lastPlayed === null) return !(g.playtimeMinutes && g.playtimeMinutes > 0)
    return now - g.lastPlayed >= FORGOTTEN_AFTER_MS
  })
  return forgotten.map((g) => ({ g, key: hash(`${day}|${g.id}`) })).sort((a, b) => a.key - b.key).map((x) => x.g)
}

/** Empreinte FNV-1a : un mélange stable, sans hasard. */
function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}
