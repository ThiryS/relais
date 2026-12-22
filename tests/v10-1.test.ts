import { describe, expect, it } from 'vitest'
import { battlenetArt } from '../src/main/platforms/battlenet'
import { heroArt } from '../src/renderer/src/art'
import type { Game } from '../src/shared/types'

describe('Images des jeux Battle.net', () => {
  it('prend les images Steam pour les jeux vendus aussi sur Steam', () => {
    const art = battlenetArt('auks')
    expect(art.artAppId).toBe('1938090')
    expect(art.artwork).toMatch(/1938090\/library_600x900\.jpg$/)
  })

  it('prend la jaquette de Wikipédia pour les autres, et rien pour un jeu inconnu', () => {
    expect(battlenetArt('s2')).toEqual({ artwork: expect.stringMatching(/^https:\/\/upload\.wikimedia\.org\//), artAppId: null })
    expect(battlenetArt('inconnu')).toEqual({ artwork: null, artAppId: null })
  })

  it('donne une image de fond et un logo Steam, sans passer par le cache local de Steam', () => {
    const game = { id: 'battlenet:auks', platform: 'battlenet', artAppId: '1938090' } as Game
    const art = heroArt(game)
    expect(art.hero).toEqual(['https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/1938090/library_hero.jpg'])
    expect(art.logo[0]).toMatch(/1938090\/logo\.png$/)
  })
})
