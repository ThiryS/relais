import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { Game, NowPlayingEntry, PlayHistory } from '@shared/types'
import { breakMessage, breaksDue, sessionLabel } from '../src/main/breakReminder'
import { captureId, gameBarTitle, matchGame, normalizeName, publicCapture, scanCaptures, steamDate } from '../src/main/captures'
import { sanitize } from '../src/main/preferences'
import { drawGame, longestStreak, pickPool, recapSeason, recapYear, yearRecap } from '../src/renderer/src/recapMath'

const dir = mkdtempSync(join(tmpdir(), 'relais-v10-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function game(id: string, name: string, extra: Partial<Game> = {}): Game {
  return {
    id,
    platform: id.split(':')[0] as Game['platform'],
    name,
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
  }
}

describe('Rappel de pause', () => {
  const t0 = new Date(2026, 11, 17, 20).getTime()
  it('rappelle une fois par palier, puis oublie la session terminée', () => {
    const reminded = new Map<string, number>()
    const entries: NowPlayingEntry[] = [{ gameId: 'steam:1', since: t0 }]
    expect(breaksDue(entries, t0 + 119 * 60_000, 120, reminded)).toEqual([])
    expect(breaksDue(entries, t0 + 120 * 60_000, 120, reminded)).toEqual([{ gameId: 'steam:1', minutes: 120 }])
    expect(breaksDue(entries, t0 + 130 * 60_000, 120, reminded)).toEqual([])
    expect(breaksDue(entries, t0 + 241 * 60_000, 120, reminded)).toEqual([{ gameId: 'steam:1', minutes: 240 }])
    breaksDue([], t0 + 250 * 60_000, 120, reminded)
    expect(reminded.size).toBe(0)
  })
  it('ne rappelle rien quand il est désactivé', () => {
    expect(breaksDue([{ gameId: 'steam:1', since: t0 }], t0 + 10 * 3600_000, 0, new Map())).toEqual([])
  })
  it('écrit un message lisible', () => {
    expect(sessionLabel(90)).toBe('1 h 30')
    expect(sessionLabel(120)).toBe('2 h')
    const m = breakMessage('Hades II', 120, 0)
    expect(m.title).toBe('2 h sur Hades II')
    expect(m.body).toMatch(/^Une petite pause\u202f\?/)
  })
})

describe('Captures : noms et dates', () => {
  it('lit le titre de fenêtre des captures de la Game Bar', () => {
    expect(gameBarTitle('Hades II 17_12_2026 21_04_33.png')).toBe('Hades II')
    expect(gameBarTitle('Warframe 2026-12-17 21-04-33.png')).toBe('Warframe')
    expect(gameBarTitle('Diablo IV Screenshot 2026.12.17 - 21.04.33.12.png')).toBe('Diablo IV')
    expect(gameBarTitle('sans date.png')).toBe('sans date')
  })
  it('rapproche un titre de fenêtre du bon jeu', () => {
    const games = [game('steam:1', 'Hades'), game('steam:2', 'Hades II'), game('epic:x', 'Fortnite®')]
    expect(matchGame('Hades II', games)?.id).toBe('steam:2')
    expect(matchGame('Hades', games)?.id).toBe('steam:1')
    expect(matchGame('FORTNITE', games)?.id).toBe('epic:x')
    expect(matchGame('Bureau', games)).toBeNull()
    expect(normalizeName('Pokémon™: Écarlate')).toBe('pokemonecarlate')
  })
  it('lit la date dans le nom des captures Steam', () => {
    expect(steamDate('20261217210433_1.jpg')).toBe(new Date(2026, 11, 17, 21, 4, 33).getTime())
    expect(steamDate('capture.jpg')).toBeNull()
  })
})

describe('Captures : recherche sur le disque', () => {
  it('trouve Steam, la Game Bar et les dossiers des jeux, sans exposer les chemins', async () => {
    const steam = join(dir, 'steam')
    const shots = join(steam, 'userdata', '123', '760', 'remote', '230410', 'screenshots')
    mkdirSync(join(shots, 'thumbnails'), { recursive: true })
    writeFileSync(join(shots, '20261216200000_1.jpg'), 'x')
    writeFileSync(join(shots, 'thumbnails', '20261216200000_1.jpg'), 'x')
    writeFileSync(join(shots, 'notes.txt'), 'x')
    const videos = join(dir, 'videos')
    mkdirSync(join(videos, 'Captures'), { recursive: true })
    const bar = join(videos, 'Captures', 'Overwatch 17_12_2026 21_00_00.png')
    writeFileSync(bar, 'x')
    const later = new Date(2026, 11, 17, 21).getTime() / 1000
    utimesSync(bar, later, later)
    const install = join(dir, 'jeux', 'Diablo IV')
    mkdirSync(join(install, 'Screenshots'), { recursive: true })
    writeFileSync(join(install, 'Screenshots', 'a.png'), 'x')
    const documents = join(dir, 'documents')
    mkdirSync(join(documents, 'Overwatch', 'ScreenShots', 'Overwatch'), { recursive: true })
    writeFileSync(join(documents, 'Overwatch', 'ScreenShots', 'Overwatch', 'b.jpg'), 'x')

    const games = [
      game('steam:230410', 'Warframe'),
      game('battlenet:pro', 'Overwatch'),
      game('battlenet:fen', 'Diablo IV', { installPath: install })
    ]
    const list = await scanCaptures({ steamRoot: steam, videosDir: videos, documentsDir: documents, games })
    const bySource = (s: string): number => list.filter((c) => c.source === s).length
    expect(bySource('steam')).toBe(1)
    expect(bySource('gamebar')).toBe(1)
    expect(bySource('jeu')).toBe(2)
    const steamShot = list.find((c) => c.source === 'steam')!
    expect(steamShot).toMatchObject({ gameId: 'steam:230410', takenAt: new Date(2026, 11, 16, 20).getTime() })
    expect(steamShot.thumb).toContain('thumbnails')
    expect(list.find((c) => c.source === 'gamebar')!.gameId).toBe('battlenet:pro')
    expect(list[0].takenAt).toBeGreaterThanOrEqual(list[list.length - 1].takenAt)
    const pub = publicCapture(steamShot)
    expect(Object.keys(pub).sort()).toEqual(['gameId', 'id', 'label', 'source', 'takenAt'])
    expect(captureId('C:\\A.png')).toBe(captureId('c:\\a.png'))
  })
  it('ne plante pas sans Steam ni dossiers', async () => {
    expect(await scanCaptures({ steamRoot: join(dir, 'absent'), videosDir: join(dir, 'absent'), documentsDir: join(dir, 'absent'), games: [] })).toEqual([])
  })
})

describe('Bilan de l’année', () => {
  const y = 2026
  const at = (m: number, d: number): number => new Date(y, m, d, 20).getTime()
  const games = [
    game('steam:1', 'Warframe', { lastPlayed: at(11, 16), playtimeMinutes: 60_000 }),
    game('steam:2', 'Hades II', { lastPlayed: at(5, 1), playtimeMinutes: 1200 }),
    game('epic:3', 'Alan Wake 2', { lastPlayed: at(0, 3), playtimeMinutes: 900 }),
    game('battlenet:4', 'Diablo IV', { lastPlayed: null, playtimeMinutes: null }),
    game('steam:5', 'Vieux jeu', { lastPlayed: new Date(2024, 3, 1).getTime(), playtimeMinutes: 5000, installed: false })
  ]
  const history: PlayHistory = {
    since: at(11, 16),
    days: {
      '2026-12-16': { 'battlenet:4': 3600, 'steam:1': 1800 },
      '2026-12-17': { 'battlenet:4': 1200 },
      '2026-12-19': { 'steam:1': 600, 'steam:999': 99_999 },
      '2025-12-31': { 'steam:1': 50_000 }
    }
  }
  it('rassemble les jeux, le temps mesuré et les jeux finis de l’année', () => {
    const r = yearRecap(games, history, { 'steam:2': at(6, 1), 'epic:3': new Date(2025, 5, 1).getTime() }, y)
    expect(r.played.map((g) => g.id)).toEqual(['steam:1', 'steam:2', 'epic:3', 'battlenet:4'])
    expect(r.byPlatform).toEqual([
      { platform: 'steam', count: 2 },
      { platform: 'epic', count: 1 },
      { platform: 'battlenet', count: 1 }
    ])
    expect(r.measuredSeconds).toBe(3600 + 1800 + 1200 + 600)
    expect(r.topMeasured[0]).toMatchObject({ seconds: 4800 })
    expect(r.topMeasured[0].game.id).toBe('battlenet:4')
    expect(r.activeDays).toBe(3)
    expect(r.longestStreak).toBe(2)
    expect(r.bestDay).toEqual({ day: '2026-12-16', seconds: 5400 })
    expect(r.finished.map((g) => g.id)).toEqual(['steam:2'])
    // Peu de temps mesuré : le jeu de l'année se décide sur le temps total.
    expect(r.gameOfYear).toMatchObject({ basis: 'total', seconds: 60_000 * 60 })
    expect(r.gameOfYear!.game.id).toBe('steam:1')
    expect(r.owned).toBe(5)
    expect(r.installed).toBe(4)
  })
  it('choisit le jeu le plus mesuré quand il y a assez de données', () => {
    const big: PlayHistory = { since: at(0, 1), days: { '2026-03-01': { 'steam:2': 6 * 3600 } } }
    expect(yearRecap(games, big, {}, y).gameOfYear).toMatchObject({ basis: 'measured', seconds: 6 * 3600 })
  })
  it('écarte les jeux masqués et tient sans historique', () => {
    const r = yearRecap(games, null, {}, y, new Set(['steam:1']))
    expect(r.played.some((g) => g.id === 'steam:1')).toBe(false)
    expect(r.measuredSeconds).toBe(0)
    expect(r.measuredSince).toBe(new Date(y, 0, 1).getTime())
  })
  it('compte les jours d’affilée et choisit la bonne année', () => {
    expect(longestStreak(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-03'])).toBe(3)
    expect(longestStreak([])).toBe(0)
    expect(recapYear(new Date(2027, 0, 10).getTime())).toBe(2026)
    expect(recapYear(new Date(2026, 11, 17).getTime())).toBe(2026)
    expect(recapSeason(new Date(2026, 11, 1).getTime())).toBe(true)
    expect(recapSeason(new Date(2027, 0, 15).getTime())).toBe(true)
    expect(recapSeason(new Date(2027, 0, 16).getTime())).toBe(false)
    expect(recapSeason(new Date(2026, 10, 30).getTime())).toBe(false)
  })
})

describe('Tirage au sort', () => {
  const games = [
    game('steam:1', 'A', { lastPlayed: 1 }),
    game('steam:2', 'B'),
    game('steam:3', 'C', { installed: false }),
    game('steam:4', 'D'),
    game('steam:5', 'E', { playtimeMinutes: 30 })
  ]
  const status = { 'steam:1': 'playing', 'steam:2': 'todo', 'steam:3': 'todo', 'steam:4': 'dropped' } as const
  it('compose les groupes', () => {
    const ids = (pool: Parameters<typeof pickPool>[1], playing = new Set<string>()): string[] => pickPool(games, pool, status, new Set(), playing).map((g) => g.id)
    expect(ids('unfinished')).toEqual(['steam:1', 'steam:2'])
    expect(ids('never')).toEqual(['steam:2'])
    expect(ids('installed')).toEqual(['steam:1', 'steam:2', 'steam:5'])
    expect(ids('installed', new Set(['steam:1']))).toEqual(['steam:2', 'steam:5'])
  })
  it('ne retire pas deux fois de suite le même jeu', () => {
    const pool = games.slice(0, 2)
    for (let i = 0; i < 20; i++) expect(drawGame(pool, 'steam:1', Math.random)?.id).toBe('steam:2')
    expect(drawGame([games[0]], 'steam:1')?.id).toBe('steam:1')
    expect(drawGame([], null)).toBeNull()
    expect(drawGame(games, null, () => 0.999999)?.id).toBe('steam:5')
  })
})

describe('Préférences 0.10', () => {
  it('valide le rappel de pause, les dates de fin et le bilan fermé', () => {
    const p = sanitize({ breakReminder: 45, finishedAt: { 'steam:1': 123, 'x': 5, 'steam:2': 'non' }, yearRecapDismissed: 2026 })
    expect(p.breakReminder).toBe(120)
    expect(p.finishedAt).toEqual({ 'steam:1': 123 })
    expect(p.yearRecapDismissed).toBe(2026)
    expect(sanitize({ breakReminder: 0 }).breakReminder).toBe(0)
    expect(sanitize({ view: 'captures' }).view).toBe('captures')
  })
})

describe('Dates en français', () => {
  it('écrit « 1er » le premier du mois, et seulement lui', async () => {
    const { firstOfMonth } = await import('../src/renderer/src/format')
    expect(firstOfMonth('1 décembre 2026')).toBe('1er décembre 2026')
    expect(firstOfMonth('mardi 1 décembre')).toBe('mardi 1er décembre')
    expect(firstOfMonth('11 décembre')).toBe('11 décembre')
    expect(firstOfMonth('21 décembre')).toBe('21 décembre')
  })
})
