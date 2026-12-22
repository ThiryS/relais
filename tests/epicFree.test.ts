import { describe, expect, it } from 'vitest'
import { parseFreeGames } from '../src/main/epicFree'

const now = Date.parse('2026-12-17T01:00:00Z')
const offer = (start: string, end: string, pct = 0) => ({ startDate: start, endDate: end, discountSetting: { discountPercentage: pct } })
const raw = {
  data: {
    Catalog: {
      searchStore: {
        elements: [
          {
            id: 'mystery',
            title: 'Mystery Game 2 - Holiday Sale 2026',
            productSlug: '[]',
            keyImages: [{ type: 'OfferImageTall', url: 'https://cdn1.epicgames.com/offer/x.jpg' }],
            promotions: { promotionalOffers: [], upcomingPromotionalOffers: [{ promotionalOffers: [offer('2026-12-17T16:00:00Z', '2026-12-18T16:00:00Z')] }] }
          },
          {
            id: 'skull',
            title: 'Skull and Bones Deluxe Edition',
            productSlug: 'skull-and-bones--deluxe-edition',
            keyImages: [
              { type: 'OfferImageWide', url: 'https://cdn1.epicgames.com/offer/wide.jpg' },
              { type: 'OfferImageTall', url: 'https://cdn1.epicgames.com/offer/tall.jpg' }
            ],
            promotions: { promotionalOffers: [{ promotionalOffers: [offer('2026-12-10T16:00:00Z', '2026-12-17T16:00:00Z')] }] }
          },
          {
            id: 'promo',
            title: 'Jeu à -50 %',
            productSlug: 'promo',
            promotions: { promotionalOffers: [{ promotionalOffers: [offer('2026-12-10T16:00:00Z', '2026-12-20T16:00:00Z', 50)] }] }
          },
          { id: 'fini', title: 'Offre finie', promotions: { promotionalOffers: [{ promotionalOffers: [offer('2026-12-01T16:00:00Z', '2026-12-08T16:00:00Z')] }] } },
          { id: 'piege', title: 'Lien piégé', productSlug: '../../evil', promotions: { promotionalOffers: [{ promotionalOffers: [offer('2026-12-10T16:00:00Z', '2026-12-30T16:00:00Z')] }] } }
        ]
      }
    }
  }
}

describe('jeux offerts par Epic', () => {
  it('garde les offres gratuites en cours puis annoncées, avec la bonne page et la jaquette verticale', () => {
    const games = parseFreeGames(raw, now)
    expect(games.map((g) => [g.id, g.current])).toEqual([
      ['skull', true],
      ['piege', true],
      ['mystery', false]
    ])
    expect(games[0]).toMatchObject({ url: 'https://store.epicgames.com/fr/p/skull-and-bones--deluxe-edition', image: 'https://cdn1.epicgames.com/offer/tall.jpg' })
    // Un nom de page douteux renvoie vers la page des jeux offerts ; le jeu mystère n'a ni nom ni image.
    expect(games[1].url).toBe('https://store.epicgames.com/fr/free-games')
    expect(games[2]).toMatchObject({ title: 'Jeu mystère', image: null, url: 'https://store.epicgames.com/fr/free-games' })
  })

  it('refuse une réponse inattendue', () => {
    expect(() => parseFreeGames({ oups: true })).toThrow()
  })
})
