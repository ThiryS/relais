import { locale } from '@shared/i18n'
import { PLATFORMS, type Game, type GameStatus, type Platform, type PlayHistory } from '@shared/types'

const DAY_MS = 86_400_000
/** Temps mesuré à partir duquel le jeu de l'année se décide sur l'année elle-même (sinon : temps total). */
const MEASURED_ENOUGH_S = 5 * 3600

/** Année du bilan : en janvier, celle qui vient de finir. */
export function recapYear(now: number): number {
  const d = new Date(now)
  return d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear()
}

/** Le bilan est proposé sur l'accueil du 1er décembre au 15 janvier. */
export function recapSeason(now: number): boolean {
  const d = new Date(now)
  return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 15)
}

export interface YearRecapData {
  year: number
  /** Jeux lancés pendant l'année, du plus joué (temps total) au moins joué. */
  played: Game[]
  byPlatform: { platform: Platform; count: number }[]
  /** Temps mesuré par Relais pendant l'année. */
  measuredSeconds: number
  /** Début de la mesure dans l'année (ms). */
  measuredSince: number
  topMeasured: { game: Game; seconds: number }[]
  bestDay: { day: string; seconds: number } | null
  activeDays: number
  longestStreak: number
  finished: Game[]
  gameOfYear: { game: Game; basis: 'measured' | 'total'; seconds: number } | null
  owned: number
  installed: number
  installedBytes: number
}

/** Plus longue suite de jours consécutifs parmi des clés « AAAA-MM-JJ ». */
export function longestStreak(days: readonly string[]): number {
  const times = [...new Set(days)].map((k) => new Date(`${k}T12:00:00`).getTime()).sort((a, b) => a - b)
  let best = 0
  let run = 0
  for (let i = 0; i < times.length; i++) {
    run = i > 0 && Math.round((times[i] - times[i - 1]) / DAY_MS) === 1 ? run + 1 : 1
    best = Math.max(best, run)
  }
  return best
}

export function yearRecap(
  games: readonly Game[],
  history: PlayHistory | null,
  finishedAt: Readonly<Record<string, number>>,
  year: number,
  hidden: ReadonlySet<string> = new Set()
): YearRecapData {
  const visible = games.filter((g) => !hidden.has(g.id))
  const byId = new Map(visible.map((g) => [g.id, g]))
  const start = new Date(year, 0, 1).getTime()
  const end = new Date(year + 1, 0, 1).getTime()
  const inYear = (ms: number | null): boolean => ms !== null && ms >= start && ms < end

  // Temps mesuré : jours de l'année, jeux encore dans la bibliothèque.
  const perGame = new Map<string, number>()
  const perDay: { day: string; seconds: number }[] = []
  for (const [day, entries] of Object.entries(history?.days ?? {})) {
    if (!day.startsWith(`${year}-`)) continue
    let total = 0
    for (const [id, s] of Object.entries(entries)) {
      if (!byId.has(id) || !(s > 0)) continue
      perGame.set(id, (perGame.get(id) ?? 0) + s)
      total += s
    }
    if (total > 0) perDay.push({ day, seconds: total })
  }
  const topMeasured = [...perGame]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, seconds]) => ({ game: byId.get(id)!, seconds }))

  // Un jeu mesuré dans l'année compte comme lancé, même si la plateforme ne donne pas la date.
  const played = visible
    .filter((g) => inYear(g.lastPlayed) || perGame.has(g.id))
    .sort(
      (a, b) =>
        (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0) ||
        (perGame.get(b.id) ?? 0) - (perGame.get(a.id) ?? 0) ||
        (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) ||
        a.name.localeCompare(b.name, locale())
    )

  const measuredSeconds = perDay.reduce((n, d) => n + d.seconds, 0)
  const top = topMeasured[0]
  // Jeu de l'année : le plus mesuré s'il y a assez de données, sinon le plus joué au total,
  // sinon le plus mesuré, sinon (aucun temps connu) le dernier lancé.
  const gameOfYear =
    top && top.seconds >= MEASURED_ENOUGH_S
      ? { game: top.game, basis: 'measured' as const, seconds: top.seconds }
      : played[0]?.playtimeMinutes
        ? { game: played[0], basis: 'total' as const, seconds: played[0].playtimeMinutes * 60 }
        : top
          ? { game: top.game, basis: 'measured' as const, seconds: top.seconds }
          : played.length
            ? { game: [...played].sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))[0], basis: 'total' as const, seconds: 0 }
            : null

  const installedGames = visible.filter((g) => g.installed)
  return {
    year,
    played,
    byPlatform: PLATFORMS.map((platform) => ({ platform, count: played.filter((g) => g.platform === platform).length })).filter((p) => p.count > 0),
    measuredSeconds,
    measuredSince: Math.max(history?.since ?? start, start),
    topMeasured,
    bestDay: perDay.length ? perDay.reduce((a, b) => (b.seconds > a.seconds ? b : a)) : null,
    activeDays: perDay.length,
    longestStreak: longestStreak(perDay.map((d) => d.day)),
    finished: Object.entries(finishedAt)
      .filter(([id, at]) => inYear(at) && byId.has(id))
      .sort((a, b) => a[1] - b[1])
      .map(([id]) => byId.get(id)!),
    gameOfYear,
    owned: visible.length,
    installed: installedGames.length,
    installedBytes: installedGames.reduce((n, g) => n + (g.sizeBytes ?? 0), 0)
  }
}

export type PickPool = 'unfinished' | 'never' | 'installed'

/** Jeux proposés au tirage au sort : installés, visibles, pas déjà en cours. */
export function pickPool(
  games: readonly Game[],
  pool: PickPool,
  status: Readonly<Record<string, GameStatus>>,
  hidden: ReadonlySet<string>,
  playing: ReadonlySet<string>
): Game[] {
  const base = games.filter((g) => g.installed && !hidden.has(g.id) && !playing.has(g.id))
  if (pool === 'unfinished') return base.filter((g) => status[g.id] === 'todo' || status[g.id] === 'playing')
  if (pool === 'never') return base.filter((g) => g.lastPlayed === null && !(g.playtimeMinutes && g.playtimeMinutes > 0) && status[g.id] !== 'done' && status[g.id] !== 'dropped')
  return base.filter((g) => status[g.id] !== 'dropped')
}

/** Tire un jeu au hasard, différent du précédent quand c'est possible. */
export function drawGame(pool: readonly Game[], previous: string | null, random: () => number = Math.random): Game | null {
  if (pool.length === 0) return null
  const choices = pool.length > 1 && previous ? pool.filter((g) => g.id !== previous) : pool
  return choices[Math.floor(random() * choices.length) % choices.length]
}
