import { describe, expect, it } from 'vitest'
import type { Game, PlayHistory } from '../src/shared/types'
import { forgottenGames } from '../src/renderer/src/gameTracking'
import { fitsIn, formatSession, lastSession, needsRecap, typicalSessions, unlockedOn } from '../src/renderer/src/sessionMath'
import { accessoryState, listNames, newAccessories, robotProgress, toggleWear, unlockedAccessories } from '../src/renderer/src/wardrobe'

const DAY = 86_400_000
const NOW = new Date(2026, 11, 17, 20, 0).getTime()
const game = (id: string, extra: Partial<Game> = {}): Game => ({ id, name: id, platform: 'steam', installed: true, lastPlayed: null, playtimeMinutes: null, ...extra }) as Game

describe('« J’ai devant moi… » : durée habituelle des sessions', () => {
  const history: PlayHistory = {
    since: NOW - 30 * DAY,
    days: {
      '2026-12-01': { a: 1800, b: 7200, c: 2400 },
      '2026-12-02': { a: 2400, b: 60 },
      '2026-12-03': { a: 3600, b: 5400 }
    }
  }
  const typical = typicalSessions(history)

  it('prend la médiane des journées, en ignorant celles de moins de 5 minutes', () => {
    expect(typical.get('a')).toBe(40)
    expect(typical.get('b')).toBe(105)
  })

  it('attend deux journées de jeu avant d’estimer', () => {
    expect(typical.has('c')).toBe(false)
  })

  it('garde un jeu qui tient dans le temps, à 10 % près ; un jeu inconnu ne tient jamais', () => {
    expect(fitsIn('a', 45, typical)).toBe(true)
    expect(fitsIn('b', 90, typical)).toBe(false)
    expect(fitsIn('a', 20, typical)).toBe(false)
    expect(fitsIn('c', 90, typical)).toBe(false)
    expect(fitsIn('c', 0, typical)).toBe(true)
  })

  it('écrit les durées simplement', () => {
    expect(formatSession(40)).toBe('40 min')
    expect(formatSession(60)).toBe('1 h')
    expect(formatSession(105)).toBe('1 h 45')
  })
})

describe('« Précédemment dans… »', () => {
  it('ne s’affiche que pour un jeu délaissé depuis au moins deux semaines', () => {
    expect(needsRecap(null, NOW)).toBe(false)
    expect(needsRecap(NOW - 13 * DAY, NOW)).toBe(false)
    expect(needsRecap(NOW - 14 * DAY, NOW)).toBe(true)
  })

  it('retrouve la dernière journée de jeu et les succès de ce jour-là, du plus récent au plus ancien', () => {
    const history: PlayHistory = { since: 0, days: { '2026-10-01': { a: 3000 }, '2026-10-04': { a: 1200, b: 50 }, '2026-10-09': { b: 900 } } }
    expect(lastSession(history, 'a')).toEqual({ day: '2026-10-04', seconds: 1200 })
    expect(lastSession(history, 'z')).toBeNull()
    const at = (h: number): number => new Date(2026, 9, 4, h).getTime()
    const achievements = [
      { id: 1, unlocked: true, unlockedAt: at(10) },
      { id: 2, unlocked: true, unlockedAt: at(22) },
      { id: 3, unlocked: true, unlockedAt: at(10) + DAY },
      { id: 4, unlocked: false, unlockedAt: null }
    ]
    expect(unlockedOn(achievements, '2026-10-04').map((a) => a.id)).toEqual([2, 1])
  })
})

describe('Le rayon des oubliés', () => {
  const games = [
    game('jamais'),
    game('ancien', { lastPlayed: NOW - 400 * DAY, playtimeMinutes: 300 }),
    game('recent', { lastPlayed: NOW - 20 * DAY, playtimeMinutes: 60 }),
    game('joue-ailleurs', { playtimeMinutes: 120 }),
    game('fini', { lastPlayed: NOW - 500 * DAY }),
    game('abandonne'),
    game('en-cours', { lastPlayed: NOW - 400 * DAY })
  ]

  it('garde les jeux jamais lancés et ceux délaissés depuis plus d’un an, sauf finis, abandonnés ou en cours', () => {
    const ids = forgottenGames(games, { fini: 'done', abandonne: 'dropped' }, new Set(['en-cours']), NOW).map((g) => g.id)
    expect(ids.sort()).toEqual(['ancien', 'jamais'])
  })

  it('mélange l’ordre une fois par jour, sans le changer dans la journée', () => {
    const many = Array.from({ length: 12 }, (_, i) => game(`j${i}`))
    const order = (t: number): string => forgottenGames(many, {}, new Set(), t).map((g) => g.id).join()
    expect(order(NOW)).toBe(order(NOW + 60_000))
    expect([1, 2, 3, 4].some((d) => order(NOW + d * DAY) !== order(NOW))).toBe(true)
  })
})

describe('La garde-robe du robot', () => {
  const history: PlayHistory = {
    since: NOW - 400 * DAY,
    days: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`2026-11-0${i + 1}`, { a: i === 0 ? 60 : 1800 }]))
  }

  it('mesure les paliers', () => {
    const p = robotProgress([game('a', { playtimeMinutes: 6000 }), game('b', { playtimeMinutes: 30 })], { b: 'done' }, history, NOW)
    expect(p).toEqual({ playMinutes: 6030, playedDays: 7, finished: true, relaisDays: 400 })
    expect(unlockedAccessories(p)).toEqual(['casque', 'casquette', 'echarpe', 'couronne'])
    expect(accessoryState('manette-or', p)).toEqual({ unlocked: false, remaining: 'encore 900 h' })
  })

  it('dit ce qu’il reste à faire', () => {
    const p = { playMinutes: 0, playedDays: 6, finished: false, relaisDays: 10 }
    expect(accessoryState('casque', p).remaining).toBe('encore une journée')
    expect(accessoryState('couronne', p).remaining).toBe('encore 355 jours')
    expect(accessoryState('manette-or', p).remaining).toBe('encore 1\u202f000 h')
    expect(accessoryState('echarpe', p)).toEqual({ unlocked: false, remaining: null })
  })

  it('un seul accessoire par emplacement', () => {
    expect(toggleWear(['casque', 'echarpe'], 'casquette')).toEqual(['echarpe', 'casquette'])
    expect(toggleWear(['casque', 'echarpe'], 'casque')).toEqual(['echarpe'])
    expect(toggleWear([], 'manette-or')).toEqual(['manette-or'])
  })

  it('annonce les nouveaux accessoires et les met si leur place est libre', () => {
    expect(newAccessories(['casque', 'casquette', 'echarpe'], ['casque'], ['casque'])).toEqual({ fresh: ['casquette', 'echarpe'], worn: ['casque', 'echarpe'] })
    expect(newAccessories(['casque'], ['casque'], [])).toEqual({ fresh: [], worn: [] })
    expect(listNames(['casquette', 'echarpe', 'couronne'])).toBe('la casquette, l’écharpe et la couronne')
  })
})
