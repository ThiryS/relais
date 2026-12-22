import { describe, expect, it } from 'vitest'
import { gridMove, sectionStep, TV_SECTIONS } from '../src/renderer/src/tvMath'

describe('rubriques du mode télé', () => {
  it('passe d’une rubrique à la voisine sans boucler', () => {
    expect(TV_SECTIONS.map((s) => s.id)).toEqual(['jeux', 'stats', 'captures', 'profil', 'reglages'])
    expect(sectionStep('jeux', 1)).toBe('stats')
    expect(sectionStep('stats', -1)).toBe('jeux')
    expect(sectionStep('jeux', -1)).toBeNull()
    expect(sectionStep('reglages', 1)).toBeNull()
  })
})

describe('grille des captures', () => {
  // 10 captures sur 4 colonnes : 0-3, 4-7, 8-9.
  it('se déplace sur la grille et s’arrête aux bords', () => {
    expect(gridMove(0, 10, 4, 'right')).toBe(1)
    expect(gridMove(3, 10, 4, 'right')).toBe(-1)
    expect(gridMove(4, 10, 4, 'left')).toBe(-1)
    expect(gridMove(5, 10, 4, 'up')).toBe(1)
    expect(gridMove(1, 10, 4, 'up')).toBe(-1)
    expect(gridMove(1, 10, 4, 'down')).toBe(5)
    expect(gridMove(9, 10, 4, 'right')).toBe(-1)
  })

  it('descend sur la dernière case d’une rangée incomplète', () => {
    expect(gridMove(7, 10, 4, 'down')).toBe(9)
    expect(gridMove(6, 10, 4, 'down')).toBe(9)
    expect(gridMove(9, 10, 4, 'down')).toBe(-1)
  })

  it('ne bouge pas dans une grille vide', () => {
    expect(gridMove(0, 0, 4, 'right')).toBe(-1)
  })
})
