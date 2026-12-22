import { describe, expect, it } from 'vitest'
import { formatLastPlayed, formatSize, shortFrom, shortUntil } from '../src/renderer/src/format'

const nbsp = (s: string): string => s.replace(/[  ]/g, ' ')

describe('formatSize', () => {
  it('utilise les unités françaises de Windows', () => {
    expect(formatSize(null)).toBeNull()
    expect(nbsp(formatSize(512)!)).toBe('512 o')
    expect(nbsp(formatSize(1536 * 1024 * 1024)!)).toBe('1,5 Go')
    expect(nbsp(formatSize(55_236_457_682)!)).toBe('51,4 Go')
  })
})

describe('formatLastPlayed', () => {
  const now = new Date(2026, 11, 16, 18, 0).getTime()
  const daysAgo = (d: number): number => new Date(2026, 11, 16 - d, 12, 0).getTime()

  it('donne une durée relative lisible', () => {
    expect(formatLastPlayed(null, now)).toBeNull()
    expect(formatLastPlayed(daysAgo(0), now)).toBe('aujourd’hui')
    expect(formatLastPlayed(daysAgo(1), now)).toBe('hier')
    expect(formatLastPlayed(daysAgo(3), now)).toBe('il y a 3 jours')
    expect(formatLastPlayed(daysAgo(14), now)).toBe('il y a 2 semaines')
    expect(formatLastPlayed(daysAgo(400), now)).toBe('l’année dernière')
  })
})

describe('shortUntil', () => {
  const now = new Date(2026, 11, 17, 9, 0).getTime()
  it('dit « aujourd’hui » et « demain » plutôt que le nom du jour', () => {
    expect(shortUntil(new Date(2026, 11, 17, 17, 0).getTime(), now)).toBe('jusqu’à 17:00 aujourd’hui')
    expect(shortUntil(new Date(2026, 11, 18, 17, 0).getTime(), now)).toBe('jusqu’à demain 17:00')
    expect(shortUntil(new Date(2026, 11, 21, 17, 0).getTime(), now)).toBe('jusqu’à lundi 17:00')
    expect(shortUntil(new Date(2027, 0, 2, 17, 0).getTime(), now)).toBe('jusqu’au 2 janvier')
    expect(shortFrom(new Date(2026, 11, 17, 17, 0).getTime(), now)).toBe('aujourd’hui à 17:00')
    expect(shortFrom(new Date(2026, 11, 21, 17, 0).getTime(), now)).toBe('lundi à 17:00')
  })
})
