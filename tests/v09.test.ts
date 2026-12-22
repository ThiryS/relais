import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { PlayHistory } from '@shared/types'
import { BackupStore } from '../src/main/backup'
import { dayKey } from '../src/main/playHistory'
import { sanitize } from '../src/main/preferences'
import { decodeEntities, mergeAchievements, pickNewsList } from '../src/main/steam/details'
import { commonGames } from '../src/main/steam/online'
import { newSales, toItem } from '../src/main/steam/wishlist'
import { hoursLabel, recapDue, recapMessage, weekSummary } from '../src/main/weeklyRecap'

const dir = mkdtempSync(join(tmpdir(), 'relais-v09-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('Sauvegardes', () => {
  it('sauvegarde une fois par jour, sans les comptes, et restaure', async () => {
    const data = join(dir, 'donnees')
    mkdirSync(data)
    writeFileSync(join(data, 'preferences.json'), '{"v":1}')
    writeFileSync(join(data, 'historique-jeu.json'), '{}')
    writeFileSync(join(data, 'compte-steam.json'), 'secret')
    let now = new Date(2026, 11, 17, 12).getTime()
    const store = new BackupStore(data, () => now)
    expect(await store.daily()).toBe(true)
    expect(await store.daily()).toBe(false)
    const [entry] = await store.list()
    expect(entry).toMatchObject({ id: '2026-12-17', files: 2, beforeRestore: false })
    expect(() => readFileSync(join(data, 'sauvegardes', '2026-12-17', 'compte-steam.json'))).toThrow()

    writeFileSync(join(data, 'preferences.json'), '{"v":2}')
    now += 86_400_000
    expect(await store.restore('2026-12-17')).toBe(true)
    expect(readFileSync(join(data, 'preferences.json'), 'utf8')).toBe('{"v":1}')
    expect(readFileSync(join(data, 'sauvegardes', '2026-12-18-avant-restauration', 'preferences.json'), 'utf8')).toBe('{"v":2}')
    expect(await store.restore('../../etc')).toBe(false)
  })
})

describe('Bilan de la semaine', () => {
  const now = new Date(2026, 11, 20, 20).getTime() // un dimanche, 20 h
  const history: PlayHistory = {
    since: 0,
    days: {
      [dayKey(now)]: { 'steam:230410': 3600 * 3 },
      [dayKey(now - 2 * 86_400_000)]: { 'steam:230410': 3600 * 4, 'steam:1623730': 5400 },
      [dayKey(now - 9 * 86_400_000)]: { 'steam:1623730': 99_999 }
    }
  }

  it('additionne les 7 derniers jours et classe les jeux', () => {
    const s = weekSummary(history, now)
    expect(s.total).toBe(3600 * 7 + 5400)
    expect(s.games.map((g) => g.gameId)).toEqual(['steam:230410', 'steam:1623730'])
  })

  it('écrit un message lisible', () => {
    const names: Record<string, string> = { 'steam:230410': 'Warframe', 'steam:1623730': 'Palworld' }
    expect(recapMessage(weekSummary(history, now), (id) => names[id] ?? null)).toEqual({
      title: 'Ta semaine : 8 h 30 de jeu',
      body: 'Surtout Warframe (7 h), puis Palworld (1 h 30).'
    })
    expect(recapMessage({ total: 120, games: [] }, () => null)).toBeNull()
    expect(hoursLabel(45 * 60)).toBe('45 min')
  })

  it('part le dimanche soir, une seule fois', () => {
    expect(recapDue(now, null)).toBe(true)
    expect(recapDue(now, dayKey(now))).toBe(false)
    expect(recapDue(new Date(2026, 11, 20, 10).getTime(), null)).toBe(false)
    expect(recapDue(new Date(2026, 11, 19, 21).getTime(), null)).toBe(false)
  })
})

describe('Steam : fiche, souhaits, amis', () => {
  it('garde les 5 dernières annonces officielles', () => {
    const url = 'https://store.steampowered.com/news/app/1/view/2'
    const items = Array.from({ length: 8 }, (_, i) => ({ title: `A${i}`, url, date: i, feed_type: 1 }))
    expect(pickNewsList(items).map((n) => n.title)).toEqual(['A7', 'A6', 'A5', 'A4', 'A3'])
  })

  it('réunit les succès, débloqués d’abord, sans dévoiler les succès cachés', () => {
    const icon = 'https://cdn.akamai.steamstatic.com/steamcommunity/public/images/apps/1/a.jpg'
    const list = mergeAchievements(
      [
        { name: 'A', displayName: 'Premier pas', description: 'Jouer', icon, icongray: icon },
        { name: 'B', displayName: 'Secret', description: 'Révélation', icon, icongray: icon, hidden: 1 },
        { name: 'C', displayName: 'Récent', icon: 'https://exemple.com/x.jpg' }
      ],
      [
        { apiname: 'A', achieved: 1, unlocktime: 100 },
        { apiname: 'B', achieved: 0 },
        { apiname: 'C', achieved: 1, unlocktime: 200 }
      ]
    )!
    expect(list.map((a) => a.name)).toEqual(['Récent', 'Premier pas', 'Succès caché'])
    expect(list[0].icon).toBeNull()
    expect(list[2]).toMatchObject({ unlocked: false, description: 'Il se dévoile une fois débloqué.' })
    expect(mergeAchievements(null, [])).toBeNull()
  })

  it('nettoie le texte de la boutique', () => {
    expect(decodeEntities('L&#39;univers <b>infini</b> &amp; &quot;libre&quot;')).toBe('L’univers infini & "libre"')
  })

  it('lit les prix et ne signale une solde qu’une fois', () => {
    const item = toItem(1623730, { name: 'Palworld', art: null }, { discount_percent: 30, initial_formatted: '28,99€', final_formatted: '20,29€' })
    expect(item).toEqual({ appId: '1623730', name: 'Palworld', art: null, price: '20,29 €', initialPrice: '28,99 €', discount: 30 })
    expect(toItem(5, undefined, undefined)).toMatchObject({ name: 'Jeu Steam 5', price: null, discount: 0 })
    expect(newSales([item], {})).toEqual([item])
    expect(newSales([item], { '1623730': 30 })).toEqual([])
    expect(newSales([{ ...item, discount: 50 }], { '1623730': 30 })).toHaveLength(1)
  })

  it('trouve les jeux en commun, les plus joués par l’ami d’abord', () => {
    const g = (appid: number, name: string, playtime_forever = 0) => ({ appid, name, playtime_forever })
    expect(commonGames([g(1, 'A'), g(2, 'B'), g(3, 'C')], [g(2, 'B', 10), g(3, 'C', 500), g(4, 'D', 999)])).toEqual([
      { id: 'steam:3', name: 'C' },
      { id: 'steam:2', name: 'B' }
    ])
  })
})

describe('Suivi des jeux', () => {
  it('ne garde que des statuts et des notes valides', () => {
    const p = sanitize({ gameStatus: { 'steam:1': 'done', 'steam:2': 'pif', bidon: 'todo' }, gameNotes: { 'steam:1': 'x'.repeat(3000), 'steam:2': '   ' } })
    expect(p.gameStatus).toEqual({ 'steam:1': 'done' })
    expect(p.gameNotes['steam:1']).toHaveLength(2000)
    expect(p.gameNotes['steam:2']).toBeUndefined()
    expect(p).toMatchObject({ weeklyRecap: true, wishlistAlerts: true, mascot: true })
  })
})

describe('Page de jeu et « À finir »', () => {
  it('additionne le temps par semaine, lundi à dimanche', async () => {
    const { weeklyPlaytime, weekStart, localDay } = await import('../src/renderer/src/gameTracking')
    const now = new Date(2026, 11, 17, 15).getTime() // jeudi
    expect(new Date(weekStart(now)).getDate()).toBe(14)
    const days: Record<string, Record<string, number>> = {
      [localDay(new Date(2026, 11, 14, 12).getTime())]: { a: 100 },
      [localDay(new Date(2026, 11, 13, 12).getTime())]: { a: 50, b: 999 },
      [localDay(new Date(2026, 11, 7, 12).getTime())]: { a: 25 }
    }
    const weeks = weeklyPlaytime({ since: 0, days }, 'a', now, 3)
    expect(weeks.map((w) => w.seconds)).toEqual([0, 75, 100])
    expect(new Date(weeks[1].start).getDate()).toBe(7)
  })

  it('classe les jeux à finir', async () => {
    const { toFinish } = await import('../src/renderer/src/gameTracking')
    const g = (id: string, lastPlayed: number | null) => ({ id, name: id, lastPlayed }) as never
    const list = toFinish([g('a', 5), g('b', 9), g('c', 1), g('d', 99)], { a: 'todo', b: 'todo', c: 'playing', d: 'done' })
    expect(list.map((x: { id: string }) => x.id)).toEqual(['c', 'b', 'a'])
  })
})
