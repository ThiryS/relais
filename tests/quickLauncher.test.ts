import { describe, expect, it } from 'vitest'
import type { Game } from '@shared/types'
import { rankGames } from '../src/renderer/src/filter'

const game = (name: string): Game => ({
  id: `steam:${name}`,
  platform: 'steam',
  name,
  installed: true,
  installPath: null,
  sizeBytes: null,
  lastPlayed: null,
  playtimeMinutes: null,
  playtimeRecentMinutes: null,
  artwork: null,
  artworkFallback: null,
  icon: null
})

describe('lanceur rapide', () => {
  const games = ['Call of Duty: Black Ops III', 'Warframe', 'Subnautica 2', 'No Man’s Sky', 'Star Wars Outlaws'].map(game)

  it('sans recherche, garde l’ordre reçu (les plus récents d’abord)', () => {
    expect(rankGames(games, '', 3).map((g) => g.name)).toEqual(['Call of Duty: Black Ops III', 'Warframe', 'Subnautica 2'])
  })

  it('place le début du nom avant un mot, puis le reste', () => {
    expect(rankGames(games, 'warf').map((g) => g.name)).toEqual(['Warframe'])
    expect(rankGames(games, 'wa').map((g) => g.name)).toEqual(['Warframe', 'Star Wars Outlaws'])
    expect(rankGames(games, 'nomans').map((g) => g.name)).toEqual(['No Man’s Sky'])
    expect(rankGames(games, 'ops').map((g) => g.name)).toEqual(['Call of Duty: Black Ops III'])
  })
})
