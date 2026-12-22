import { describe, expect, it } from 'vitest'
import type { Game } from '@shared/types'
import { launchRequest, recentGames } from '../src/main/jumpList'

const game = (id: string, lastPlayed: number | null, installed = true): Game => ({
  id,
  platform: id.split(':')[0] as Game['platform'],
  name: id,
  installed,
  installPath: installed ? 'G:\\jeu' : null,
  sizeBytes: null,
  lastPlayed,
  playtimeMinutes: null,
  playtimeRecentMinutes: null,
  artwork: null,
  artworkFallback: null,
  icon: null
})

describe('liste de raccourcis', () => {
  it('garde les derniers jeux joués, installés et non masqués', () => {
    const games = [game('steam:1', 10), game('steam:2', 30), game('steam:3', 20, false), game('epic:a', 40), game('steam:4', null)]
    expect(recentGames(games, new Set(['epic:a'])).map((g) => g.id)).toEqual(['steam:2', 'steam:1'])
    expect(recentGames(games, new Set(), 1).map((g) => g.id)).toEqual(['epic:a'])
  })

  it('ne lance qu’un identifiant de jeu bien formé', () => {
    expect(launchRequest(['app.exe', '--lancer=steam:230410'])).toBe('steam:230410')
    expect(launchRequest(['app.exe', '--lancer=battlenet:fen'])).toBe('battlenet:fen')
    expect(launchRequest(['app.exe', '--lancer=cmd:/c calc'])).toBeNull()
    expect(launchRequest(['app.exe', '--au-demarrage'])).toBeNull()
  })
})
