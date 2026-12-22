import type { Game, PlatformFilter, ShowFilter, SortKey } from '@shared/types'
import { locale } from '@shared/i18n'

export interface ViewOptions {
  query: string
  platform: PlatformFilter
  show: ShowFilter
  sort: SortKey
  favorites: ReadonlySet<string>
}

export type SectionKey = 'favorites' | 'installed' | 'notInstalled'

export interface Section {
  key: SectionKey
  games: Game[]
}

export interface View {
  /** Favoris, puis jeux installés, puis jeux seulement possédés ; les sections vides sont omises. */
  sections: Section[]
  /** Nombre de jeux affichés. */
  count: number
}

/** Tri des noms selon la langue de l'interface (créé au premier usage, une fois la langue connue). */
let collator: Intl.Collator | null = null
const collate = (a: string, b: string): number => (collator ??= new Intl.Collator(locale(), { sensitivity: 'base', numeric: true })).compare(a, b)

/**
 * Ramène un texte à ses lettres et chiffres, sans accents ni casse :
 * « Assassin's Creed® » → « assassin s creed ».
 */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Chaque mot de la recherche doit apparaître dans le nom, dans n'importe quel ordre. */
export function matches(name: string, query: string): boolean {
  const words = normalize(query).split(' ').filter(Boolean)
  if (words.length === 0) return true
  const haystack = normalize(name)
  const compact = haystack.replace(/ /g, '')
  // « assassins » doit trouver « Assassin's » : on compare aussi le nom sans espaces.
  return words.every((w) => haystack.includes(w) || compact.includes(w))
}

const byName = (a: Game, b: Game): number => collate(a.name, b.name)

/** Les valeurs inconnues vont toujours en fin de liste, quel que soit le tri. */
function descendingNullsLast(get: (g: Game) => number | null) {
  return (a: Game, b: Game): number => {
    const va = get(a)
    const vb = get(b)
    if (va === null && vb === null) return byName(a, b)
    if (va === null) return 1
    if (vb === null) return -1
    return vb - va || byName(a, b)
  }
}

const COMPARATORS: Record<SortKey, (a: Game, b: Game) => number> = {
  name: byName,
  lastPlayed: descendingNullsLast((g) => g.lastPlayed),
  // Un jeu jamais lancé (0 minute) compte comme inconnu : il part en fin de liste.
  playtime: descendingNullsLast((g) => (g.playtimeMinutes ? g.playtimeMinutes : null)),
  size: descendingNullsLast((g) => g.sizeBytes)
}

/** Jeux retenus par le filtre « installés / tous », avant plateforme et recherche. */
export function byShow(games: readonly Game[], show: ShowFilter): Game[] {
  return show === 'installed' ? games.filter((g) => g.installed) : [...games]
}

export function buildView(games: readonly Game[], options: ViewOptions): View {
  const visible = byShow(games, options.show)
    .filter((g) => options.platform === 'all' || g.platform === options.platform)
    .filter((g) => matches(g.name, options.query))
    .sort(COMPARATORS[options.sort])
  const others = visible.filter((g) => !options.favorites.has(g.id))
  const sections: Section[] = [
    { key: 'favorites', games: visible.filter((g) => options.favorites.has(g.id)) },
    { key: 'installed', games: others.filter((g) => g.installed) },
    { key: 'notInstalled', games: others.filter((g) => !g.installed) }
  ]
  return { sections: sections.filter((s) => s.games.length > 0), count: visible.length }
}

/** Lanceur rapide : nombre de propositions. */
const MAX_RESULTS = 7

/** Classement : nom qui commence par la recherche, puis mot qui commence par elle, puis le reste (récents d'abord). */
export function rankGames(games: readonly Game[], query: string, max = MAX_RESULTS): Game[] {
  const q = normalize(query)
  if (!q) return games.slice(0, max)
  const score = (g: Game): number => {
    const name = normalize(g.name)
    if (name.startsWith(q) || name.replace(/ /g, '').startsWith(q.replace(/ /g, ''))) return 0
    if (name.split(' ').some((w) => w.startsWith(q))) return 1
    return 2
  }
  return games
    .filter((g) => matches(g.name, query))
    .map((g, i) => ({ g, s: score(g), i }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .slice(0, max)
    .map((x) => x.g)
}
