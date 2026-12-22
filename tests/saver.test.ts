import { describe, expect, it } from 'vitest'
import type { Game, WishlistItem } from '../src/shared/types'
import { clipLabel, saverClips, steamAppId } from '../src/renderer/src/saverMath'

const game = (id: string, extra: Partial<Game> = {}): Game =>
  ({ id, name: id, platform: id.split(':')[0], installed: true, lastPlayed: null, playtimeMinutes: null, ...extra }) as Game
const wish = (appId: string, discount = 0): WishlistItem => ({ appId, name: `souhait ${appId}`, art: null, price: null, initialPrice: null, discount })
const noShuffle = (): number => 0.999

describe('Veille en bandes-annonces', () => {
  it('trouve l’identifiant Steam d’un jeu, y compris d’un jeu Battle.net vendu sur Steam', () => {
    expect(steamAppId(game('steam:620'))).toBe('620')
    expect(steamAppId(game('battlenet:auks', { artAppId: '1938090' }))).toBe('1938090')
    expect(steamAppId(game('epic:abc'))).toBeNull()
  })

  it('prend les favoris puis la liste de souhaits, sans doublon, sans jeu masqué ni jeu absent de Steam', () => {
    const games = [game('steam:1'), game('steam:2'), game('epic:x'), game('battlenet:y', { artAppId: '3' })]
    const clips = saverClips(games, ['steam:1', 'steam:2', 'epic:x', 'battlenet:y', 'steam:inconnu'], new Set(['steam:2']), [wish('1'), wish('4', 40)], noShuffle)
    expect(clips.map((c) => [c.appId, c.origin])).toEqual([
      ['1', 'favori'],
      ['3', 'favori'],
      ['4', 'souhait']
    ])
    expect(clips[2].hero[0]).toMatch(/apps\/4\/library_hero\.jpg$/)
  })

  it('mélange la liste', () => {
    const many = Array.from({ length: 10 }, (_, i) => wish(String(i + 1)))
    const order = saverClips([], [], new Set(), many, () => 0).map((c) => c.appId)
    expect(order).not.toEqual(many.map((w) => w.appId))
    expect([...order].sort()).toEqual(many.map((w) => w.appId).sort())
  })

  it('dit d’où vient le jeu, avec la promotion du moment', () => {
    const [fav] = saverClips([game('steam:1')], ['steam:1'], new Set(), [])
    expect(clipLabel(fav)).toBe('Dans tes favoris')
    const [sale] = saverClips([], [], new Set(), [wish('5', 40)])
    expect(clipLabel(sale)).toBe('Dans ta liste de souhaits · −40\u00a0%')
    const [full] = saverClips([], [], new Set(), [wish('6')])
    expect(clipLabel(full)).toBe('Dans ta liste de souhaits')
  })
})
