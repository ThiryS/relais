import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { readDownloadStates, readyTransitions, SteamDownloadWatcher, type DownloadState } from '../src/main/steamDownloads'

const s = (name: string, installed: boolean, ready: boolean): DownloadState => ({ name, installed, ready })

describe('« Ton jeu est prêt »', () => {
  it('annonce une installation ou une mise à jour terminée, une seule fois', () => {
    const before = new Map([
      ['1', s('Palworld', false, false)],
      ['2', s('Warframe', true, false)],
      ['3', s('Blender', true, true)]
    ])
    const now = new Map([
      ['1', s('Palworld', true, true)],
      ['2', s('Warframe', true, true)],
      ['3', s('Blender', true, true)],
      ['4', s('Nouveau', true, true)]
    ])
    expect(readyTransitions(before, now)).toEqual([
      { appId: '1', name: 'Palworld', kind: 'install' },
      { appId: '2', name: 'Warframe', kind: 'update' }
    ])
    expect(readyTransitions(now, now)).toEqual([])
  })

  it('ne dit rien au premier relevé ni pendant le téléchargement', async () => {
    const reads = [new Map([['1', s('Palworld', false, false)]]), new Map([['1', s('Palworld', false, false)]]), new Map([['1', s('Palworld', true, true)]])]
    const ready: string[] = []
    const watcher = new SteamDownloadWatcher(
      () => 'C:\\Steam',
      (g) => ready.push(`${g.name} ${g.kind}`),
      async () => reads.shift()!
    )
    await watcher.poll()
    await watcher.poll()
    expect(ready).toEqual([])
    await watcher.poll()
    expect(ready).toEqual(['Palworld install'])
  })

  const dir = mkdtempSync(join(tmpdir(), 'relais-steam-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('lit les manifestes : prêt, mise à jour en cours, outils ignorés', async () => {
    mkdirSync(join(dir, 'steamapps'))
    const manifest = (id: string, name: string, flags: number, extra = ''): void =>
      writeFileSync(join(dir, 'steamapps', `appmanifest_${id}.acf`), `"AppState"\n{\n"appid" "${id}"\n"name" "${name}"\n"StateFlags" "${flags}"\n${extra}}\n`)
    manifest('10', 'Prêt', 4)
    manifest('11', 'En mise à jour', 1030)
    manifest('12', 'En installation', 1026, '"BytesToDownload" "100"\n"BytesDownloaded" "40"\n')
    manifest('228980', 'Steamworks Common Redistributables', 4)
    const states = await readDownloadStates(dir)
    expect([...states.keys()].sort()).toEqual(['10', '11', '12'])
    expect(states.get('10')).toEqual(s('Prêt', true, true))
    expect(states.get('11')).toEqual(s('En mise à jour', true, false))
    expect(states.get('12')).toEqual(s('En installation', false, false))
  })
})
