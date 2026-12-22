import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { NowPlayingEntry } from '@shared/types'
import { NowPlayingService, parseRunningAppId } from '../src/main/nowPlaying'
import type { ProcessProbe } from '../src/main/playtime'

const root = mkdtempSync(join(tmpdir(), 'centralisation-en-jeu-'))
const diablo = join(root, 'Diablo IV')
mkdirSync(join(diablo, 'x64'), { recursive: true })
writeFileSync(join(diablo, 'x64', 'Diablo IV.exe'), '')
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('jeu en cours', () => {
  it('lit RunningAppID de Steam', () => {
    expect(parseRunningAppId('\r\nHKEY_CURRENT_USER\\Software\\Valve\\Steam\r\n    RunningAppID    REG_DWORD    0x3840a\r\n')).toBe(230410)
    expect(parseRunningAppId('    RunningAppID    REG_DWORD    0x0\r\n')).toBeNull()
    expect(parseRunningAppId('')).toBeNull()
  })

  it('réunit Steam et les dossiers surveillés, garde l’heure de début et ne prévient qu’aux changements', async () => {
    let steam: number | null = 230410
    let processes: string[] = []
    let pathCalls = 0
    const probe: ProcessProbe = {
      names: async () => new Set(processes.map((p) => p.split(/[\\/]/).pop()!.toLowerCase())),
      paths: async () => {
        pathCalls++
        return processes
      }
    }
    let clock = 1000
    const seen: NowPlayingEntry[][] = []
    const service = new NowPlayingService(probe, async () => steam, (e) => seen.push(e), () => clock)
    await service.setTargets([{ id: 'battlenet:fen', folder: diablo }])

    expect(await service.tick()).toEqual([{ gameId: 'steam:230410', since: 1000 }])

    // Même nom d'exécutable ailleurs sur le disque : ce n'est pas le jeu.
    processes = ['D:\\Autre\\Diablo IV.exe']
    clock = 2000
    expect((await service.tick()).map((e) => e.gameId)).toEqual(['steam:230410'])

    processes = [join(diablo, 'x64', 'Diablo IV.exe')]
    clock = 3000
    expect(await service.tick()).toEqual([
      { gameId: 'steam:230410', since: 1000 },
      { gameId: 'battlenet:fen', since: 3000 }
    ])
    const callsBefore = pathCalls
    await service.tick()
    // Mêmes programmes : les chemins complets ne sont pas redemandés.
    expect(pathCalls).toBe(callsBefore)

    steam = null
    processes = []
    expect(await service.tick()).toEqual([])
    expect(seen.map((e) => e.map((x) => x.gameId))).toEqual([['steam:230410'], ['steam:230410', 'battlenet:fen'], []])
  })
})
