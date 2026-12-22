import { describe, expect, it } from 'vitest'
import type { Game } from '@shared/types'
import { buildView, matches, normalize, type View } from '../src/renderer/src/filter'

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

const games = [
  game('steam:1', 'Warframe', { sizeBytes: 50, lastPlayed: 300 }),
  game('steam:2', "Assassin's Creed Black Flag", { sizeBytes: 70, lastPlayed: 100 }),
  game('battlenet:auks', 'Call of Duty', { sizeBytes: 170, lastPlayed: 200 }),
  game('steam:3', 'Call of Duty: Black Ops III', { sizeBytes: 120 }),
  game('epic:x', 'Éclipse', { lastPlayed: 50 })
]
const none = new Set<string>()
const fav = (v: View): Game[] => v.sections.find((s) => s.key === 'favorites')?.games ?? []
const others = (v: View): Game[] => v.sections.filter((s) => s.key !== 'favorites').flatMap((s) => s.games)

describe('recherche', () => {
  it('ignore les accents, la casse et la ponctuation', () => {
    expect(normalize("Assassin's Creed®")).toBe('assassin s creed')
    expect(matches('Éclipse', 'eclip')).toBe(true)
    expect(matches("Assassin's Creed", 'assassins')).toBe(true)
    expect(matches('Call of Duty: Black Ops III', 'black duty')).toBe(true)
    expect(matches('Warframe', 'war ops')).toBe(false)
    expect(matches('Warframe', '   ')).toBe(true)
  })
})

describe('buildView', () => {
  const names = (gs: Game[]): string[] => gs.map((g) => g.name)

  it('trie par nom en français', () => {
    const v = buildView(games, { query: '', platform: 'all', show: 'all', sort: 'name', favorites: none })
    expect(names(others(v))).toEqual([
      "Assassin's Creed Black Flag",
      'Call of Duty',
      'Call of Duty: Black Ops III',
      'Éclipse',
      'Warframe'
    ])
  })

  it('trie par dernière partie et par taille, les inconnus en dernier', () => {
    const recent = buildView(games, { query: '', platform: 'all', show: 'all', sort: 'lastPlayed', favorites: none })
    expect(names(others(recent))).toEqual([
      'Warframe',
      'Call of Duty',
      "Assassin's Creed Black Flag",
      'Éclipse',
      'Call of Duty: Black Ops III'
    ])
    const size = buildView(games, { query: '', platform: 'all', show: 'all', sort: 'size', favorites: none })
    expect(names(others(size)).at(0)).toBe('Call of Duty')
    expect(names(others(size)).at(-1)).toBe('Éclipse')
  })

  it('filtre par plateforme et par recherche, et met les favoris à part', () => {
    const v = buildView(games, {
      query: 'call',
      platform: 'all',
      show: 'all',
      sort: 'name',
      favorites: new Set(['steam:3'])
    })
    expect(names(fav(v))).toEqual(['Call of Duty: Black Ops III'])
    expect(names(others(v))).toEqual(['Call of Duty'])
    expect(v.count).toBe(2)

    const owned = [...games, game('steam:9', 'Portal 2', { installed: false, playtimeMinutes: 900 })]
    const installedOnly = buildView(owned, { query: '', platform: 'all', show: 'installed', sort: 'name', favorites: none })
    expect(names(others(installedOnly))).not.toContain('Portal 2')
    const withPlaytime = owned.map((g) => (g.name === 'Warframe' ? { ...g, playtimeMinutes: 60 } : g))
    const byPlaytime = buildView(withPlaytime, { query: '', platform: 'all', show: 'all', sort: 'playtime', favorites: none })
    // Les jeux installés passent avant les jeux seulement possédés, chaque section triée à part.
    expect(byPlaytime.sections.map((s) => s.key)).toEqual(['installed', 'notInstalled'])
    expect(names(byPlaytime.sections[0].games)[0]).toBe('Warframe')
    expect(names(byPlaytime.sections[1].games)).toEqual(['Portal 2'])

    const bnet = buildView(games, { query: '', platform: 'battlenet', show: 'all', sort: 'name', favorites: none })
    expect(names(others(bnet))).toEqual(['Call of Duty'])
  })
})
