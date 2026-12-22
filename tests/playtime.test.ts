import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { PlaytimeTracker, findExecutables, type ProcessProbe } from '../src/main/playtime'

const dir = mkdtempSync(join(tmpdir(), 'centralisation-temps-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

// Faux dossier de jeu : l'exécutable est rangé dans un sous-dossier, comme souvent chez Blizzard.
const game = join(dir, 'Call of Duty')
mkdirSync(join(game, '_retail_'), { recursive: true })
writeFileSync(join(game, '_retail_', 'cod.exe'), '')
writeFileSync(join(game, 'Launcher.exe'), '')

/** Fausse sonde : le test décide quels processus tournent, avec quels chemins. */
function probe(processes: () => string[]): ProcessProbe & { pathCalls: number } {
  const p = {
    pathCalls: 0,
    names: async () => new Set(processes().map((path) => path.split(/[\\/]/).at(-1)!.toLowerCase())),
    paths: async (names: string[]) => {
      p.pathCalls++
      return processes().filter((path) => names.includes(path.split(/[\\/]/).at(-1)!.toLowerCase()))
    }
  }
  return p
}

const MIN = 60_000

describe('temps de jeu mesuré', () => {
  it('trouve les exécutables du dossier, sous-dossiers compris', async () => {
    expect([...(await findExecutables(game))].sort()).toEqual(['cod.exe', 'launcher.exe'])
  })

  it('compte le temps pendant que le jeu tourne, et seulement depuis ce dossier', async () => {
    let running: string[] = []
    const p = probe(() => running)
    const updates: string[] = []
    const file = join(dir, 'temps.json')
    const tracker = new PlaytimeTracker(file, p, (id) => updates.push(id))
    await tracker.setTargets([{ id: 'battlenet:auks', folder: game }])

    // Rien ne tourne : PowerShell n'est même pas appelé, mais le début de la mesure est déjà noté.
    await tracker.tick(0)
    expect(p.pathCalls).toBe(0)
    const since = JSON.parse(readFileSync(file, 'utf8')).since
    expect(since).toBe(tracker.since)

    // Un « launcher.exe » d'un autre programme ne compte pas.
    running = ['C:\\Autre\\Launcher.exe']
    await tracker.tick(MIN)
    expect(tracker.get('battlenet:auks')).toBeNull()

    running = [join(game, '_retail_', 'cod.exe')]
    await tracker.tick(2 * MIN) // vu pour la première fois : pas encore de durée
    await tracker.tick(3 * MIN)
    await tracker.tick(4 * MIN)
    expect(tracker.get('battlenet:auks')).toEqual({ seconds: 120, lastPlayed: 4 * MIN })
    expect(updates).toHaveLength(3)

    // Mise en veille du PC : l'écart de deux heures n'est pas compté.
    await tracker.tick(4 * MIN + 2 * 3600_000)
    expect(tracker.get('battlenet:auks')?.seconds).toBe(120)

    const saved = JSON.parse(readFileSync(file, 'utf8'))
    expect(saved.games['battlenet:auks'].seconds).toBe(120)

    // Relu depuis le disque par une nouvelle instance.
    const again = new PlaytimeTracker(file, p)
    await again.load()
    expect(again.get('battlenet:auks')?.seconds).toBe(120)
    expect(again.since).toBe(saved.since)
  })
})
