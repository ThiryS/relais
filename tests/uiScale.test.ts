import { describe, expect, it } from 'vitest'
import { uiZoom } from '../src/main/uiScale'

describe('Taille de l’interface', () => {
  it('ne change rien dans une fenêtre ordinaire', () => {
    expect(uiZoom(1320, 860)).toBe(1)
    expect(uiZoom(960, 600)).toBe(1)
    expect(uiZoom(1600, 800)).toBe(1)
  })
  it('grandit avec un grand écran, au vingtième, sans dépasser la hauteur disponible', () => {
    expect(uiZoom(1920, 1032)).toBe(1.2)
    expect(uiZoom(2560, 1392)).toBe(1.6)
    expect(uiZoom(3840, 2088)).toBe(1.75)
    expect(uiZoom(3440, 1392)).toBe(1.6)
  })
  it('résiste aux tailles absurdes', () => {
    expect(uiZoom(0, 0)).toBe(1)
    expect(uiZoom(Number.NaN, 900)).toBe(1)
  })
})
