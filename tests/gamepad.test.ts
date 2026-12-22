import { describe, expect, it } from 'vitest'
import { nextInDirection, type Box } from '../src/renderer/src/spatialNav'

const rect = (left: number, top: number, width = 100, height = 150): Box => ({ left, top, width, height })

describe('Navigation à la manette', () => {
  // Une rangée de trois jaquettes, et un bouton au-dessus de la deuxième.
  const a = { el: 'a', rect: rect(0, 300) }
  const b = { el: 'b', rect: rect(120, 300) }
  const c = { el: 'c', rect: rect(240, 300) }
  const play = { el: 'jouer', rect: rect(130, 100, 80, 40) }
  const all = [a, b, c, play]
  const others = (from: typeof a): typeof all => all.filter((x) => x.rect !== from.rect)

  it('va à la jaquette voisine sur la même rangée', () => {
    expect(nextInDirection(a.rect, others(a), 'right')).toBe('b')
    expect(nextInDirection(c.rect, others(c), 'left')).toBe('b')
    expect(nextInDirection(a.rect, others(a), 'left')).toBeNull()
  })

  it('monte vers le bouton le plus aligné', () => {
    expect(nextInDirection(c.rect, others(c), 'up')).toBe('jouer')
    expect(nextInDirection(play.rect, others(play), 'down')).toBe('b')
  })
})
