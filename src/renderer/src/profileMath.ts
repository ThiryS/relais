import { locale, t, tn } from '@shared/i18n'
import type { Game, GameStatus, PlayHistory, ProfileSettings } from '@shared/types'

const DAY_MS = 86_400_000
const nf = (n: number): string => n.toLocaleString(locale())

/** Ce que le profil compte : bibliothèque, suivi, mesures de Relais, captures. */
export interface ProfileInput {
  games: readonly Game[]
  status: Readonly<Record<string, GameStatus>>
  history: PlayHistory | null
  captureCount: number | null
  collectionCount: number
  now?: number
}

export interface ProfileFigures {
  playMinutes: number
  owned: number
  installed: number
  /** Jeux lancés au moins une fois (temps de jeu connu). */
  played: number
  /** Jeux possédés jamais lancés, parmi ceux dont la plateforme donne le temps de jeu. */
  neverPlayed: number
  finished: number
  /** Jeu le plus joué, avec ses minutes. */
  topGameMinutes: number
  platforms: number
  playedDays: number
  relaisDays: number
}

export function profileFigures(input: ProfileInput): ProfileFigures {
  const { games, status, history } = input
  const now = input.now ?? Date.now()
  const timed = games.filter((g) => g.playtimeMinutes !== null)
  return {
    playMinutes: games.reduce((n, g) => n + (g.playtimeMinutes ?? 0), 0),
    owned: games.length,
    installed: games.filter((g) => g.installed).length,
    played: timed.filter((g) => (g.playtimeMinutes ?? 0) > 0).length,
    neverPlayed: timed.filter((g) => g.playtimeMinutes === 0).length,
    finished: games.filter((g) => status[g.id] === 'done').length,
    topGameMinutes: games.reduce((m, g) => Math.max(m, g.playtimeMinutes ?? 0), 0),
    platforms: new Set(games.map((g) => g.platform)).size,
    playedDays: history ? Object.values(history.days).filter((day) => Object.values(day).some((s) => s >= 300)).length : 0,
    relaisDays: history ? Math.max(0, Math.floor((now - history.since) / DAY_MS)) : 0
  }
}

/** Un badge à paliers : chaque seuil franchi monte d'un niveau. */
interface BadgeDef {
  id: string
  /** Nom traduit (getter : lu au moment de l'affichage). */
  readonly name: string
  /** Seuils croissants. */
  steps: readonly number[]
  value: (f: ProfileFigures, input: ProfileInput) => number | null
  /** « 100 h de jeu », « 5 jeux finis ». */
  label: (n: number) => string
}

export const BADGES: readonly BadgeDef[] = [
  {
    id: 'heures',
    get name() {
      return t('Temps de jeu')
    },
    steps: [10, 100, 500, 1000, 2500, 5000],
    value: (f) => Math.floor(f.playMinutes / 60),
    label: (n) => t('{n} h de jeu', { n: nf(n) })
  },
  {
    id: 'bibliotheque',
    get name() {
      return t('Bibliothèque')
    },
    steps: [10, 50, 100, 250, 500, 1000],
    value: (f) => f.owned,
    label: (n) => tn(n, '{n} jeu possédé', '{n} jeux possédés', { n: nf(n) })
  },
  {
    id: 'explorateur',
    get name() {
      return t('Explorateur')
    },
    steps: [10, 25, 50, 100, 250],
    value: (f) => f.played,
    label: (n) => tn(n, '{n} jeu lancé', '{n} jeux lancés', { n: nf(n) })
  },
  {
    id: 'finis',
    get name() {
      return t('Jusqu’au bout')
    },
    steps: [1, 5, 10, 25, 50, 100],
    value: (f) => f.finished,
    label: (n) => tn(n, '{n} jeu fini', '{n} jeux finis', { n: nf(n) })
  },
  {
    id: 'passionne',
    get name() {
      return t('Passionné')
    },
    steps: [100, 500, 1000, 2500],
    value: (f) => Math.floor(f.topGameMinutes / 60),
    label: (n) => t('{n} h sur un même jeu', { n: nf(n) })
  },
  {
    id: 'plateformes',
    get name() {
      return t('Touche-à-tout')
    },
    steps: [2, 3, 4],
    value: (f) => f.platforms,
    label: (n) => t('Des jeux sur {n} plateformes', { n })
  },
  {
    id: 'assidu',
    get name() {
      return t('Assidu')
    },
    steps: [7, 30, 100, 365],
    value: (f) => f.playedDays,
    label: (n) => tn(n, '{n} journée de jeu', '{n} journées de jeu', { n: nf(n) })
  },
  {
    id: 'fidele',
    get name() {
      return t('Fidèle à Relais')
    },
    steps: [30, 180, 365, 730],
    value: (f) => f.relaisDays,
    label: (n) =>
      n >= 365 && n % 365 === 0
        ? tn(n / 365, '{n} an avec Relais', '{n} ans avec Relais', { n: nf(n / 365) })
        : tn(n, '{n} jour avec Relais', '{n} jours avec Relais', { n: nf(n) })
  },
  {
    id: 'photographe',
    get name() {
      return t('Photographe')
    },
    steps: [10, 50, 100, 500, 1000],
    value: (_f, i) => i.captureCount,
    label: (n) => tn(n, '{n} capture', '{n} captures', { n: nf(n) })
  },
  {
    id: 'curateur',
    get name() {
      return t('Curateur')
    },
    steps: [1, 3, 5, 10],
    value: (_f, i) => i.collectionCount,
    label: (n) => tn(n, '{n} collection', '{n} collections', { n: nf(n) })
  }
]

export interface BadgeState {
  id: string
  name: string
  /** Palier atteint : 0 si aucun. */
  tier: number
  maxTier: number
  value: number
  /** Où l'on en est (« 1 234 h de jeu »), null au palier 0. */
  reached: string | null
  /** Prochain palier, null au maximum. */
  next: string | null
  /** Avancée vers le prochain palier, de 0 à 1. */
  progress: number
}

/** Badges dont la valeur est connue (captures pas encore lues : absent). */
export function profileBadges(input: ProfileInput, figures = profileFigures(input)): BadgeState[] {
  const out: BadgeState[] = []
  for (const def of BADGES) {
    const value = def.value(figures, input)
    if (value === null) continue
    const tier = def.steps.filter((s) => value >= s).length
    const prev = tier > 0 ? def.steps[tier - 1] : 0
    const nextStep = def.steps[tier] ?? null
    out.push({
      id: def.id,
      name: def.name,
      tier,
      maxTier: def.steps.length,
      value,
      reached: tier > 0 ? def.label(value) : null,
      next: nextStep === null ? null : def.label(nextStep),
      progress: nextStep === null ? 1 : Math.max(0, Math.min(1, (value - prev) / (nextStep - prev)))
    })
  }
  return out
}

/** Expérience : une par heure de jeu, 50 par jeu fini, 100 par palier de badge. */
export function profileXp(figures: ProfileFigures, badges: readonly BadgeState[]): number {
  return Math.floor(figures.playMinutes / 60) + figures.finished * 50 + badges.reduce((n, b) => n + b.tier, 0) * 100
}

/** Comme Steam : 100 points par niveau jusqu'au 10, 200 jusqu'au 20, et ainsi de suite. */
export function levelOf(xp: number): { level: number; into: number; needed: number } {
  let level = 0
  let rest = Math.max(0, Math.floor(xp))
  for (;;) {
    const cost = 100 * (Math.floor(level / 10) + 1)
    if (rest < cost) return { level, into: rest, needed: cost }
    rest -= cost
    level++
  }
}

/** Badge mis en avant : celui choisi s'il est gagné, sinon celui au palier le plus haut. */
export function featuredBadge(badges: readonly BadgeState[], chosen: string | null): BadgeState | null {
  const won = badges.filter((b) => b.tier > 0)
  return won.find((b) => b.id === chosen) ?? [...won].sort((a, b) => b.tier / b.maxTier - a.tier / a.maxTier || b.tier - a.tier)[0] ?? null
}

/**
 * Activité des deux dernières semaines : le chiffre de Steam pour ses jeux, la mesure de Relais pour
 * les autres (et pour Steam quand elle est plus haute). Du plus joué au moins joué.
 */
export function recentActivity(games: readonly Game[], history: PlayHistory | null, now = Date.now()): { game: Game; seconds: number }[] {
  const measured = new Map<string, number>()
  if (history) {
    for (let i = 0; i < 14; i++) {
      const d = new Date(now - i * DAY_MS)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      for (const [id, s] of Object.entries(history.days[key] ?? {})) measured.set(id, (measured.get(id) ?? 0) + s)
    }
  }
  return games
    .map((game) => ({ game, seconds: Math.max((game.playtimeRecentMinutes ?? 0) * 60, measured.get(game.id) ?? 0) }))
    .filter((r) => r.seconds >= 60)
    .sort((a, b) => b.seconds - a.seconds)
}

/** Jeux les plus joués de tous les temps. */
export function mostPlayed(games: readonly Game[], count: number): Game[] {
  return games
    .filter((g) => (g.playtimeMinutes ?? 0) > 0)
    .sort((a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0))
    .slice(0, count)
}

/** Jeu favori : celui choisi s'il est encore là, sinon le plus joué. */
export function favoriteGame(games: readonly Game[], settings: Pick<ProfileSettings, 'favoriteGame'>): Game | null {
  return games.find((g) => g.id === settings.favoriteGame) ?? mostPlayed(games, 1)[0] ?? null
}

/** Pseudo affiché : celui choisi, sinon celui de Steam, puis d'Epic. */
export function displayName(settings: Pick<ProfileSettings, 'name'>, steamName: string | null, epicName: string | null): string {
  return settings.name.trim() || steamName?.trim() || epicName?.trim() || t('Joueur')
}

/** Deux initiales au plus : « Simon Thiry » → « ST », « Joueur » → « J ». */
export function initials(name: string): string {
  const words = name.trim().split(/[\s_.-]+/).filter(Boolean)
  const letters = words.length > 1 ? [...words[0]][0] + [...words[words.length - 1]][0] : ([...(words[0] ?? '?')][0] ?? '?')
  return letters.toLocaleUpperCase(locale())
}

/** Ordre des vitrines : `kind` monte ou descend d'une place. */
export function moveShowcase<T>(list: readonly T[], item: T, step: -1 | 1): T[] {
  const i = list.indexOf(item)
  const j = i + step
  if (i < 0 || j < 0 || j >= list.length) return [...list]
  const next = [...list]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}
