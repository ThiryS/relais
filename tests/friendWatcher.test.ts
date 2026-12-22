import { describe, expect, it } from 'vitest'
import type { Friend, FriendAlerts, FriendsResult } from '@shared/types'
import { FriendWatcher, detectLaunches, launchMessage, type FriendLaunch } from '../src/main/friendWatcher'

const friend = (id: string, name: string, game: string | null, platform: Friend['platform'] = 'steam'): Friend => ({
  id,
  platform,
  name,
  avatar: null,
  state: game ? 'playing' : 'online',
  game,
  lastOnline: null
})
const ok = (friends: Friend[]): FriendsResult => ({ state: 'ok', friends, fetchedAt: 0, notice: null })

describe('amis qui lancent un jeu', () => {
  it('ne signale rien au premier passage, puis seulement les nouveaux jeux', () => {
    const prev = new Map<string, string | null>()
    expect(detectLaunches(prev, [friend('1', 'Léa', 'Warframe')], 'all', new Set(), true)).toEqual([])
    expect(detectLaunches(prev, [friend('1', 'Léa', 'Warframe'), friend('2', 'Tom', 'Dota 2')], 'all', new Set(), false)).toEqual([
      { key: 'steam:2', name: 'Tom', game: 'Dota 2' }
    ])
    // Changement de jeu : signalé ; fin de partie : rien.
    expect(detectLaunches(prev, [friend('1', 'Léa', 'Hades II'), friend('2', 'Tom', null)], 'all', new Set(), false)).toEqual([
      { key: 'steam:1', name: 'Léa', game: 'Hades II' }
    ])
  })

  it('respecte le réglage « seulement ceux que je suis »', () => {
    const prev = new Map<string, string | null>([
      ['steam:1', null],
      ['epic:2', null]
    ])
    const list = [friend('1', 'Léa', 'Warframe'), friend('2', 'Tom', 'Fortnite', 'epic')]
    expect(detectLaunches(prev, list, 'followed', new Set(['epic:2']), false).map((l) => l.name)).toEqual(['Tom'])
  })

  it('regroupe les lancements simultanés', () => {
    expect(launchMessage([{ key: 'a', name: 'Léa', game: 'Warframe' }]).title).toBe('Léa joue à Warframe')
    const many = launchMessage([
      { key: 'a', name: 'Léa', game: 'Warframe' },
      { key: 'b', name: 'Tom', game: 'Dota 2' }
    ])
    expect(many).toEqual({ title: '2 amis viennent de lancer un jeu', body: 'Léa : Warframe · Tom : Dota 2' })
  })

  it('ne répète pas un ami qui relance le même jeu dans la demi-heure, et repart de zéro après « Jamais »', async () => {
    let steam = ok([friend('1', 'Léa', null)])
    let mode: FriendAlerts = 'all'
    let now = 0
    const shown: FriendLaunch[][] = []
    const w = new FriendWatcher(
      { steam: async () => steam, epic: async () => ({ state: 'not-configured' }) },
      () => ({ mode, followed: [] }),
      (l) => shown.push(l),
      () => now
    )
    await w.check()
    steam = ok([friend('1', 'Léa', 'Warframe')])
    await w.check()
    steam = ok([friend('1', 'Léa', null)])
    now += 60_000
    await w.check()
    steam = ok([friend('1', 'Léa', 'Warframe')])
    now += 60_000
    await w.check()
    expect(shown.map((s) => s.map((l) => l.game))).toEqual([['Warframe']])

    mode = 'off'
    await w.check()
    mode = 'all'
    now += 60 * 60_000
    // Après réactivation, la partie déjà en cours n'est pas annoncée.
    await w.check()
    expect(shown).toHaveLength(1)
  })
})
