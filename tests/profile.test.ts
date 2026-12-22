import { describe, expect, it } from 'vitest'
import { DEFAULT_PROFILE, type Game, type PlayHistory } from '@shared/types'
import { profile } from '../src/main/preferences'
import { toSteamProfile } from '../src/main/steam/online'
import {
  displayName,
  favoriteGame,
  featuredBadge,
  initials,
  levelOf,
  moveShowcase,
  profileBadges,
  profileFigures,
  profileXp,
  recentActivity
} from '../src/renderer/src/profileMath'

const DAY = 86_400_000
const NOW = new Date(2026, 11, 19, 20).getTime()

const game = (id: string, extra: Partial<Game> = {}): Game => ({
  id,
  platform: id.split(':')[0] as Game['platform'],
  name: id,
  installed: true,
  installPath: null,
  sizeBytes: null,
  lastPlayed: null,
  playtimeMinutes: null,
  playtimeRecentMinutes: null,
  artwork: null,
  artworkFallback: null,
  icon: null,
  ...extra
})

const dayKey = (ms: number): string => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

describe('profil : chiffres et badges', () => {
  const games = [
    game('steam:1', { playtimeMinutes: 120 * 60, playtimeRecentMinutes: 90 }),
    game('steam:2', { playtimeMinutes: 0 }),
    game('epic:Fortnite', { playtimeMinutes: 30 }),
    game('battlenet:cod')
  ]
  const history: PlayHistory = { since: NOW - 40 * DAY, days: { [dayKey(NOW - DAY)]: { 'battlenet:cod': 3600, 'steam:1': 600 } } }
  const input = { games, status: { 'steam:2': 'done' as const }, history, captureCount: 12, collectionCount: 0, now: NOW }

  it('compte heures, jeux lancés, jamais lancés et plateformes', () => {
    expect(profileFigures(input)).toEqual({
      playMinutes: 120 * 60 + 30,
      owned: 4,
      installed: 4,
      played: 2,
      neverPlayed: 1,
      finished: 1,
      topGameMinutes: 7200,
      platforms: 3,
      playedDays: 1,
      relaisDays: 40
    })
  })

  it('donne le palier atteint, la valeur réelle et le prochain palier', () => {
    const badges = profileBadges(input)
    const heures = badges.find((b) => b.id === 'heures')!
    expect(heures).toMatchObject({ tier: 2, reached: '120 h de jeu', next: '500 h de jeu' })
    expect(heures.progress).toBeCloseTo(20 / 400)
    expect(badges.find((b) => b.id === 'plateformes')).toMatchObject({ tier: 2, next: 'Des jeux sur 4 plateformes' })
    expect(badges.find((b) => b.id === 'photographe')).toMatchObject({ tier: 1, reached: '12 captures' })
    // Captures pas encore lues : pas de badge ; un badge au maximum n'a plus de prochain palier.
    expect(profileBadges({ ...input, captureCount: null }).some((b) => b.id === 'photographe')).toBe(false)
    const max = profileBadges({ ...input, captureCount: 1_000_000 }).find((b) => b.id === 'photographe')!
    expect(max).toMatchObject({ tier: max.maxTier, next: null, progress: 1 })
    expect(badges.find((b) => b.id === 'fidele')!.reached).toBe('40 jours avec Relais')
  })

  it('monte de niveau comme Steam et met en avant le badge choisi s’il est gagné', () => {
    expect(levelOf(0)).toEqual({ level: 0, into: 0, needed: 100 })
    expect(levelOf(1050)).toEqual({ level: 10, into: 50, needed: 200 })
    const badges = profileBadges(input)
    expect(profileXp(profileFigures(input), badges)).toBe(120 + 50 + badges.reduce((n, b) => n + b.tier, 0) * 100)
    expect(featuredBadge(badges, 'photographe')?.id).toBe('photographe')
    // Un badge qui n'existe plus (l'ancien badge Warframe) : on retombe sur un autre.
    expect(featuredBadge(badges, 'tenno')?.id).not.toBe('tenno')
    expect(featuredBadge([], null)).toBeNull()
  })

  it('activité récente : Steam pour ses jeux, la mesure de Relais pour les autres', () => {
    expect(recentActivity(games, history, NOW).map((r) => [r.game.id, r.seconds])).toEqual([
      ['steam:1', 5400],
      ['battlenet:cod', 3600]
    ])
  })

  it('jeu favori, pseudo et initiales', () => {
    expect(favoriteGame(games, { favoriteGame: null })?.id).toBe('steam:1')
    expect(favoriteGame(games, { favoriteGame: 'epic:Fortnite' })?.id).toBe('epic:Fortnite')
    expect(favoriteGame(games, { favoriteGame: 'steam:retiré' })?.id).toBe('steam:1')
    expect(displayName({ name: '  ' }, 'Stigm', null)).toBe('Stigm')
    expect(displayName({ name: '' }, null, null)).toBe('Joueur')
    expect(initials('Simon Thiry')).toBe('ST')
    expect(initials('élise')).toBe('É')
    expect(moveShowcase(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b'])
    expect(moveShowcase(['a', 'b'], 'a', -1)).toEqual(['a', 'b'])
  })
})

describe('profil : réglages enregistrés', () => {
  it('garde des valeurs sûres', () => {
    expect(profile(undefined)).toEqual(DEFAULT_PROFILE)
    const p = profile({
      name: 'Simon\nThiry'.padEnd(60, '!'),
      avatar: { kind: 'jeu', gameId: 'steam:230410' },
      accent: 'fluo',
      showcases: ['badges', 'badges', 'inconnue', 'stats'],
      shelf: ['steam:1', 'steam:1', 42, 'pas-un-jeu', ...Array.from({ length: 12 }, (_, i) => `steam:${i + 2}`)],
      captures: ['abc', '../../etc'],
      featuredBadge: 'heures',
      collection: 'c1'
    })
    expect(p.name).toBe('Simon Thiry!!!!!!!!!!!!!!!!!!!!!')
    expect(p.name).toHaveLength(32)
    expect(p.avatar).toEqual({ kind: 'jeu', gameId: 'steam:230410' })
    expect(p.accent).toBe('relais')
    expect(p.showcases).toEqual(['badges', 'stats'])
    expect(p.shelf).toHaveLength(8)
    expect(p.shelf[0]).toBe('steam:1')
    expect(p.captures).toEqual(['abc'])
    expect(profile({ avatar: { kind: 'jeu' } }).avatar).toEqual({ kind: 'steam' })
    expect(profile({ showcases: [] }).showcases).toEqual([])
  })
})

describe('profil Steam', () => {
  it('lit niveau, expérience du niveau, badges et ancienneté', () => {
    const p = toSteamProfile(
      { steamid: '76561198000000000', personaname: 'Stigm', personastate: 1, avatarfull: 'https://avatars/a.jpg', timecreated: 1_300_000_000, loccountrycode: 'BE' },
      { player_level: 42, player_xp: 5150, player_xp_needed_current_level: 5000, player_xp_needed_to_level_up: 350, badges: [{}, {}, {}] }
    )
    expect(p).toEqual({
      personaName: 'Stigm',
      avatar: 'https://avatars/a.jpg',
      memberSince: 1_300_000_000_000,
      level: 42,
      levelXp: 150,
      levelXpNeeded: 500,
      badgeCount: 3,
      country: 'BE',
      items: { background: null, animatedAvatar: null, frame: null }
    })
    expect(toSteamProfile({ steamid: '1', personaname: 'X', personastate: 0 }, {})).toMatchObject({ level: null, levelXp: null, badgeCount: null, memberSince: null, country: null })
  })
})
