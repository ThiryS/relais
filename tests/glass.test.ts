import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sanitize } from '../src/main/preferences'

describe('Effet verre', () => {
  it('est actif par défaut et se désactive', () => {
    expect(sanitize({}).glass).toBe(true)
    expect(sanitize({ glass: false }).glass).toBe(false)
    expect(sanitize({ glass: 'oui' }).glass).toBe(true)
  })

  it('ne touche à rien hors de html.glass', () => {
    // L'option désactivée doit rendre l'habillage d'origine : chaque règle du verre est sous `html.glass`.
    const css = readFileSync('src/renderer/src/glass.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const selectors = [...css.matchAll(/(^|})\s*([^{}@]+?)\s*\{/g)].map((m) => m[2].trim()).filter((s) => !/^(from|to|\d+%)$/.test(s))
    const loose = selectors.filter((s) => s.split(/,(?![^(]*\))/).some((part) => !part.trim().startsWith('html.glass') && part.trim() !== '.glass-ambient'))
    expect(selectors.length).toBeGreaterThan(30)
    expect(loose).toEqual([])
  })
})
