import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { epicV2Games, parseEpicInstallations, scanEpic } from '../src/main/platforms/epic'

const FORTNITE = {
  installationId: '29C6',
  complete: false,
  dir: 'E:\\Games\\Fortnite',
  platform: 'Windows',
  namespace: 'fn',
  itemId: '4fe75bbc5a674f4f9b356b5c90567da5',
  artifactId: 'Fortnite',
  launchExecutable: 'FortniteGame/Binaries/Win64/FortniteBootstrapper.exe'
}

const CATALOG = {
  '4fe75bbc5a674f4f9b356b5c90567da5': {
    item: {
      title: 'Fortnite',
      categories: [{ path: 'games' }, { path: 'applications' }],
      keyImages: [
        { type: 'DieselGameBoxTall', url: 'https://cdn1.epicgames.com/item/fn/haut' },
        { type: 'DieselGameBox', url: 'https://cdn1.epicgames.com/item/fn/large' }
      ]
    }
  },
  bcb2: { item: { title: 'Unreal Engine', categories: [{ path: 'engines' }] } }
}

/** Le journal tel que le nouveau launcher l'écrit : en-tête, puis une ligne par changement. */
const JOURNAL = [
  { version: 1, writtenAt: '2026-12-13T18:33:22Z', entries: 4 },
  FORTNITE,
  { ...FORTNITE, installationId: '2DDB', itemId: '0b41', artifactId: 'aa31', parentInstallationId: '29C6' },
  { installationId: '3F87', complete: true, dir: 'E:\\UE_5.9', platform: 'Windows', namespace: 'ue', itemId: 'bcb2', artifactId: 'UE_5.9' },
  { installationId: '7700', complete: true, dir: 'E:\\UE_5.7', namespace: 'ue', itemId: 'c5c3', artifactId: 'FabPlugin_5.7', isFab: true },
  // La vérification terminée réécrit la ligne de Fortnite : c'est elle qui compte.
  { ...FORTNITE, complete: true }
]
  .map((l) => JSON.stringify(l))
  .join('\r\n')

describe('nouveau launcher Epic (EGL v2)', () => {
  it('garde le dernier état de chaque installation', () => {
    const installs = parseEpicInstallations(JOURNAL + '\r\n{"installationId": "coupé')
    expect(installs.map((i) => i.installationId)).toEqual(['29C6', '2DDB', '3F87', '7700'])
    expect(installs[0].complete).toBe(true)
  })

  it('ne garde que les jeux complets, sans moteur, plugin ni contenu rattaché', () => {
    const games = epicV2Games(parseEpicInstallations(JOURNAL), CATALOG)
    expect(games).toHaveLength(1)
    expect(games[0].game).toMatchObject({
      id: 'epic:Fortnite',
      name: 'Fortnite',
      installPath: 'E:\\Games\\Fortnite',
      artwork: 'https://cdn1.epicgames.com/item/fn/haut',
      backdrop: 'https://cdn1.epicgames.com/item/fn/large'
    })
    expect(games[0].launch).toEqual({
      kind: 'uri',
      uri: 'com.epicgames.launcher://apps/fn%3A4fe75bbc5a674f4f9b356b5c90567da5%3AFortnite?action=launch&silent=true'
    })
    expect(games[0].iconSource).toBe(join('E:\\Games\\Fortnite', 'FortniteGame/Binaries/Win64/FortniteBootstrapper.exe'))
    // Une installation encore à vérifier ne se lance pas : elle n'apparaît pas.
    expect(epicV2Games([FORTNITE], CATALOG)).toEqual([])
    // Sans catalogue, le jeu garde son identifiant pour nom ; un moteur Unreal reste exclu.
    const bare = epicV2Games(parseEpicInstallations(JOURNAL), {})
    expect(bare.map((g) => g.game.name)).toEqual(['Fortnite'])
  })

  describe('avec les fichiers', () => {
    let dir: string
    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), 'relais-eglv2-'))
    })
    afterEach(async () => {
      await rm(dir, { recursive: true, force: true })
    })

    it('lit le nouveau launcher même quand l’ancien dossier de fiches a été vidé', async () => {
      const manifests = join(dir, 'Manifests')
      const v2 = join(dir, 'com.epicgames.eglv2')
      await mkdir(manifests, { recursive: true })
      await mkdir(join(v2, 'cache', 'prod'), { recursive: true })
      await writeFile(join(v2, 'installations.jsonl'), JOURNAL)
      await writeFile(join(v2, 'cache', 'prod', 'catalog-cache.json'), JSON.stringify({ items: CATALOG }))
      const scan = await scanEpic(manifests, v2)
      expect(scan.detected).toBe(true)
      expect(scan.games.map((g) => g.game.name)).toEqual(['Fortnite'])
      expect((await scanEpic(join(dir, 'absent'), join(dir, 'absent'))).detected).toBe(false)
    })
  })
})
