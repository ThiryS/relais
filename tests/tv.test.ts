import { describe, expect, it } from 'vitest'
import type { Collection, Game } from '@shared/types'
import { shouldReturnToTv } from '../src/main/tvReturn'
import { sanitize } from '../src/main/preferences'
import { buildShelves, focusedGame, KEYBOARD_ROWS, moveFocus, moveKey, padStyle, PAGE, type TvFocus } from '../src/renderer/src/tvMath'

const game = (id: string, name: string, extra: Partial<Game> = {}): Game => ({
  id,
  platform: id.split(':')[0] as Game['platform'],
  name,
  installed: true,
  installPath: null,
  sizeBytes: null,
  lastPlayed: null,
  playtimeMinutes: null,
  playtimeRecentMinutes: null,
  artwork: null,
  artworkFallback: null,
  icon: null,
  ...extra
})

const NOW = Date.now()
const games = [
  game('steam:1', 'Warframe', { lastPlayed: NOW - 1000 }),
  game('steam:2', 'Blender', { lastPlayed: NOW - 3000 }),
  game('battlenet:auks', 'Call of Duty', { lastPlayed: NOW - 2000 }),
  game('steam:3', 'Palworld'),
  game('epic:a', 'Alan Wake 2', { installed: false, playtimeMinutes: 30 }),
  game('epic:b', 'Fortnite', { installed: false, playtimeMinutes: 900 }),
  game('steam:4', 'Jeu caché', { lastPlayed: NOW })
]
const none = { hidden: new Set(['steam:4']), favorites: [] as string[], status: {}, collections: [] as Collection[], playing: new Set<string>() }
const titles = (s: { title: string }[]): string[] => s.map((x) => x.title)
const names = (g: Game[]): string[] => g.map((x) => x.name)

describe('rangées du mode télé', () => {
  it('range les jeux du plus utile au moins utile, sans rangée vide ni jeu caché', () => {
    const shelves = buildShelves(games, none)
    expect(titles(shelves)).toEqual(['Joués récemment', 'Tous les jeux installés', 'Le rayon des oubliés', 'À installer'])
    expect(names(shelves[0].games)).toEqual(['Warframe', 'Call of Duty', 'Blender'])
    expect(names(shelves[1].games)).toEqual(['Blender', 'Call of Duty', 'Palworld', 'Warframe'])
    // Jamais lancé (les jeux Epic non installés ont du temps de jeu : ils ne sont pas oubliés).
    expect(names(shelves[2].games)).toEqual(['Palworld'])
    // À installer : les plus joués d'abord.
    expect(names(shelves[3].games)).toEqual(['Fortnite', 'Alan Wake 2'])
  })

  it('met le jeu en cours en tête, puis le suivi, les favoris et les collections', () => {
    const shelves = buildShelves(games, {
      ...none,
      playing: new Set(['steam:3']),
      status: { 'steam:2': 'playing', 'steam:1': 'todo' },
      favorites: ['epic:b', 'steam:4', 'steam:1'],
      collections: [{ id: 'c1', name: 'Entre amis', games: ['battlenet:auks', 'inconnu'] } as Collection]
    })
    expect(titles(shelves)).toEqual(['Joués récemment', 'À finir', 'Favoris', 'Entre amis', 'Tous les jeux installés', 'À installer'])
    expect(shelves[0].games[0].name).toBe('Palworld')
    expect(names(shelves[1].games)).toEqual(['Blender', 'Warframe'])
    expect(names(shelves[2].games)).toEqual(['Fortnite', 'Warframe'])
    expect(names(shelves[3].games)).toEqual(['Call of Duty'])
  })
})

describe('sélection du mode télé', () => {
  const shelves = buildShelves(games, none)
  const start: TvFocus = { row: 0, cols: {} }

  it('chaque rangée retient sa colonne', () => {
    let f = moveFocus(start, 'right', shelves)
    f = moveFocus(f, 'down', shelves)
    f = moveFocus(f, 'right', shelves)
    f = moveFocus(f, 'right', shelves)
    expect(focusedGame(f, shelves)?.name).toBe('Palworld')
    f = moveFocus(f, 'up', shelves)
    expect(focusedGame(f, shelves)?.name).toBe('Call of Duty')
  })

  it('ne sort jamais des rangées', () => {
    expect(moveFocus(start, 'up', shelves).row).toBe(0)
    expect(moveFocus(start, 'left', shelves)).toEqual({ row: 0, cols: { recent: 0 } })
    const end = moveFocus({ row: 3, cols: {} }, 'down', shelves)
    expect(end.row).toBe(3)
    expect(moveFocus(start, 'page-right', shelves).cols.recent).toBe(Math.min(PAGE, 2))
    expect(focusedGame({ row: 9, cols: { others: 9 } }, shelves)?.name).toBe('Alan Wake 2')
    expect(focusedGame(start, [])).toBeNull()
    expect(moveFocus(start, 'down', [])).toBe(start)
  })
})

describe('clavier virtuel', () => {
  it('fait le tour des lignes et des colonnes', () => {
    expect(moveKey({ row: 1, col: 0 }, 'left')).toEqual({ row: 1, col: 9 })
    expect(moveKey({ row: 1, col: 9 }, 'right')).toEqual({ row: 1, col: 0 })
    expect(moveKey({ row: 0, col: 3 }, 'up')).toEqual({ row: 4, col: 1 })
    expect(moveKey({ row: 4, col: 2 }, 'down')).toEqual({ row: 0, col: 8 })
  })

  it('répartit les dix colonnes sur les touches larges de la dernière ligne', () => {
    const last = KEYBOARD_ROWS.length - 1
    expect(KEYBOARD_ROWS[last]).toEqual(['espace', 'effacer', 'ok'])
    expect(moveKey({ row: 3, col: 0 }, 'down')).toEqual({ row: last, col: 0 })
    expect(moveKey({ row: 3, col: 5 }, 'down')).toEqual({ row: last, col: 1 })
    expect(moveKey({ row: 3, col: 9 }, 'down')).toEqual({ row: last, col: 2 })
    expect(moveKey({ row: last, col: 1 }, 'up')).toEqual({ row: 3, col: 5 })
  })
})

describe('mode télé : manette, retour au premier plan, réglages', () => {
  it('présente toutes les manettes avec les boutons Xbox', () => {
    expect(padStyle('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox')
    expect(padStyle('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('xbox')
    expect(padStyle(null)).toBe('clavier')
  })

  it('revient au premier plan quand la dernière partie se termine', () => {
    expect(shouldReturnToTv(new Set(['steam:1']), [], true, false)).toBe(true)
    expect(shouldReturnToTv(new Set(['steam:1']), [], false, false)).toBe(false)
    expect(shouldReturnToTv(new Set(['steam:1']), [], true, true)).toBe(false)
    expect(shouldReturnToTv(new Set(['steam:1', 'steam:2']), ['steam:2'], true, false)).toBe(false)
    expect(shouldReturnToTv(new Set(), [], true, false)).toBe(false)
  })

  it('valide les réglages du mode télé', () => {
    expect(sanitize({}).tvAuto).toBe('jamais')
    expect(sanitize({}).tvSounds).toBe(true)
    expect(sanitize({ tvAuto: 'manette', tvSounds: false })).toMatchObject({ tvAuto: 'manette', tvSounds: false })
    expect(sanitize({ tvAuto: 'toujours', tvSounds: 'oui' })).toMatchObject({ tvAuto: 'jamais', tvSounds: true })
  })
})
