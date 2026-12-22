import { language, locale, t } from '@shared/i18n'
import type { Collection, Game, GameStatus } from '@shared/types'
import { forgottenGames, toFinish } from './gameTracking'

/** Une rangée de l'accueil télé : un titre et des jeux, dans l'ordre d'affichage. */
export interface Shelf {
  id: string
  title: string
  games: Game[]
}

const RECENT_MAX = 15

/**
 * Rangées du mode télé, de la plus utile à la moins utile : ce qui tourne et les derniers joués,
 * puis le suivi, les favoris, les collections, et toute la bibliothèque. Une rangée vide n'apparaît pas.
 */
export function buildShelves(
  games: readonly Game[],
  opts: {
    hidden: ReadonlySet<string>
    favorites: readonly string[]
    status: Readonly<Record<string, GameStatus>>
    collections: readonly Collection[]
    playing: ReadonlySet<string>
  }
): Shelf[] {
  const visible = games.filter((g) => !opts.hidden.has(g.id))
  const byName = (a: Game, b: Game): number => a.name.localeCompare(b.name, locale())
  const byId = new Map(visible.map((g) => [g.id, g]))
  const pick = (ids: readonly string[]): Game[] => ids.map((id) => byId.get(id)).filter((g): g is Game => !!g)

  const recent = visible
    .filter((g) => opts.playing.has(g.id) || (g.installed && g.lastPlayed))
    .sort((a, b) => Number(opts.playing.has(b.id)) - Number(opts.playing.has(a.id)) || (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
    .slice(0, RECENT_MAX)
  const installed = visible.filter((g) => g.installed).sort(byName)
  const others = visible
    .filter((g) => !g.installed)
    .sort((a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0) || byName(a, b))

  const shelves: Shelf[] = [
    { id: 'recent', title: t('Joués récemment'), games: recent },
    { id: 'finish', title: t('À finir'), games: toFinish(visible, opts.status) },
    { id: 'favorites', title: t('Favoris'), games: pick(opts.favorites) },
    ...opts.collections.map((c) => ({ id: `collection:${c.id}`, title: c.name, games: pick(c.games) })),
    { id: 'installed', title: t('Tous les jeux installés'), games: installed },
    { id: 'forgotten', title: t('Le rayon des oubliés'), games: forgottenGames(visible, opts.status, opts.playing) },
    { id: 'others', title: t('À installer'), games: others }
  ]
  return shelves.filter((s) => s.games.length > 0)
}

/** Position de la sélection : une rangée, et pour chaque rangée la colonne où on l'a laissée. */
export interface TvFocus {
  row: number
  cols: Record<string, number>
}

export type TvMove = 'up' | 'down' | 'left' | 'right' | 'page-left' | 'page-right'

/** Colonnes sautées par LT / RT. */
export const PAGE = 6

/** Déplacement dans les rangées. Chaque rangée retient sa colonne, comme sur une console. */
export function moveFocus(focus: TvFocus, move: TvMove, shelves: readonly Shelf[]): TvFocus {
  if (shelves.length === 0) return focus
  const row = Math.min(focus.row, shelves.length - 1)
  const shelf = shelves[row]
  const col = clampCol(focus.cols[shelf.id] ?? 0, shelf)
  const setCol = (c: number): TvFocus => ({ row, cols: { ...focus.cols, [shelf.id]: clampCol(c, shelf) } })
  switch (move) {
    case 'up':
      return { ...focus, row: Math.max(0, row - 1) }
    case 'down':
      return { ...focus, row: Math.min(shelves.length - 1, row + 1) }
    case 'left':
      return setCol(col - 1)
    case 'right':
      return setCol(col + 1)
    case 'page-left':
      return setCol(col - PAGE)
    case 'page-right':
      return setCol(col + PAGE)
  }
}

function clampCol(col: number, shelf: Shelf): number {
  return Math.max(0, Math.min(shelf.games.length - 1, col))
}

/** Jeu sélectionné, ou `null` s'il n'y a aucune rangée. */
export function focusedGame(focus: TvFocus, shelves: readonly Shelf[]): Game | null {
  const shelf = shelves[Math.min(focus.row, shelves.length - 1)]
  if (!shelf) return null
  return shelf.games[clampCol(focus.cols[shelf.id] ?? 0, shelf)] ?? null
}

/** Ce qui pilote l'interface, pour dessiner les bons symboles : boutons Xbox ou touches du clavier. */
export type PadStyle = 'xbox' | 'clavier'

export function padStyle(id: string | null | undefined): PadStyle {
  // Toutes les manettes sont présentées avec les boutons Xbox (A, B, X, Y), quelle que soit leur marque.
  return id ? 'xbox' : 'clavier'
}

/** Clavier virtuel : AZERTY, chiffres au-dessus, et une dernière ligne d'actions. */
export const KEYBOARD_ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['A', 'Z', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['Q', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'M'],
  ['W', 'X', 'C', 'V', 'B', 'N', '-', '’', ':', '.'],
  ['espace', 'effacer', 'ok']
]

/** Le même clavier en QWERTY, pour l'interface en anglais : mêmes largeurs de lignes, mêmes touches d'action. */
const QWERTY_ROWS: readonly (readonly string[])[] = [
  KEYBOARD_ROWS[0],
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ':'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M', '-', '’', '.'],
  KEYBOARD_ROWS[4]
]

/** Clavier virtuel affiché : AZERTY en français, QWERTY en anglais. */
export function keyboardRows(): readonly (readonly string[])[] {
  return language() === 'en' ? QWERTY_ROWS : KEYBOARD_ROWS
}

/** Touche voisine sur le clavier virtuel ; la dernière ligne a des touches larges. */
export function moveKey(pos: { row: number; col: number }, dir: 'up' | 'down' | 'left' | 'right'): { row: number; col: number } {
  const rows = KEYBOARD_ROWS
  const width = (r: number): number => rows[r].length
  // Les 10 colonnes d'une ligne normale se répartissent sur les touches larges de la dernière ligne.
  const toRow = (r: number, fromRow: number, col: number): number => {
    if (width(r) === width(fromRow)) return col
    const ratio = (col + 0.5) / width(fromRow)
    return Math.min(width(r) - 1, Math.floor(ratio * width(r)))
  }
  switch (dir) {
    case 'left':
      return { row: pos.row, col: (pos.col - 1 + width(pos.row)) % width(pos.row) }
    case 'right':
      return { row: pos.row, col: (pos.col + 1) % width(pos.row) }
    case 'up': {
      const row = (pos.row - 1 + rows.length) % rows.length
      return { row, col: toRow(row, pos.row, pos.col) }
    }
    case 'down': {
      const row = (pos.row + 1) % rows.length
      return { row, col: toRow(row, pos.row, pos.col) }
    }
  }
}

/** Rubriques du mode télé, dans l'ordre de la barre du haut (LB / RB passent de l'une à l'autre). */
export type TvSection = 'jeux' | 'stats' | 'captures' | 'profil' | 'reglages'
// Libellés lus à l'affichage (getters) : ils suivent la langue de l'interface.
export const TV_SECTIONS: readonly { readonly id: TvSection; readonly label: string }[] = [
  {
    id: 'jeux',
    get label() {
      return t('Jeux')
    }
  },
  {
    id: 'stats',
    get label() {
      return t('Statistiques')
    }
  },
  {
    id: 'captures',
    get label() {
      return t('Captures')
    }
  },
  {
    id: 'profil',
    get label() {
      return t('Profil')
    }
  },
  {
    id: 'reglages',
    get label() {
      return t('Réglages')
    }
  }
]

/** Rubrique voisine dans l'ordre de la barre ; null au bout (la barre ne boucle pas). */
export function sectionStep(current: TvSection, step: 1 | -1): TvSection | null {
  const i = TV_SECTIONS.findIndex((s) => s.id === current)
  return TV_SECTIONS[i + step]?.id ?? null
}

/** Déplacement dans une grille de `count` éléments sur `cols` colonnes ; rend -1 au-delà des bords. */
export function gridMove(index: number, count: number, cols: number, dir: 'up' | 'down' | 'left' | 'right'): number {
  if (count === 0) return -1
  const col = index % cols
  switch (dir) {
    case 'left':
      return col === 0 ? -1 : index - 1
    case 'right':
      return col === cols - 1 || index + 1 >= count ? -1 : index + 1
    case 'up':
      return index - cols < 0 ? -1 : index - cols
    case 'down':
      // Dernière rangée incomplète : on descend sur sa dernière case.
      if (index + cols < count) return index + cols
      return Math.floor(index / cols) < Math.floor((count - 1) / cols) ? count - 1 : -1
  }
}
