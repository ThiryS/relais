import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Game } from '@shared/types'
import { scanCaptures } from '../src/main/captures'
import {
  UBISOFT_ASSETS,
  parseProductYaml,
  parseUbisoftConfigurations,
  scanUbisoft,
  ubisoftIdOf
} from '../src/main/platforms/ubisoft'
import { SteamMatch, normalizeTitle, pickSteamApp } from '../src/main/ubisoft/steamMatch'
import type { UninstallEntry } from '../src/main/windows'

/** Encode un entier varint de protobuf. */
function varint(n: number): number[] {
  const out: number[] = []
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80)
    n = Math.floor(n / 128)
  }
  out.push(n)
  return out
}

/** Un message du catalogue : identifiant (champ 1), parent (champ 2), YAML (champ 3). */
function product(id: number, yaml: string): number[] {
  const text = [...Buffer.from(yaml, 'utf8')]
  const body = [0x08, ...varint(id), 0x10, ...varint(id), 0x1a, ...varint(text.length), ...text]
  return [0x0a, ...varint(body.length), ...body]
}

const DIVISION = [
  'version: 2.0',
  'root:',
  '  name: l1',
  "  sort_string: Tom Clancy's The Division 03",
  '  background_image: 417345ad37eaa76ab466a433a83507bd.png',
  '  thumb_image: l2',
  '  logo_image: 542e159dfea48f5a2a17a30e34c7d6b8.png',
  '  start_game:',
  '    online:',
  '      executables:',
  "      - shortcut_name: Tom Clancy's The Division 2",
  '        name: ne doit pas compter',
  'localizations:',
  '  default:',
  "    l1: Tom Clancy's The Division® 2",
  '    l2: 514a93a313459529a69a1019e2b31ed0.jpg',
  '  zh-CN:',
  '    l1: 全境封锁2',
  '    l2: 5cd86dcd6386a6434df5afeb0fce4cdb.jpg',
  ''
].join('\r\n')

const LAUNCHER = 'C:\\Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher\\UbisoftConnect.exe'

function entry(overrides: Partial<UninstallEntry>): UninstallEntry {
  return { displayName: null, installLocation: null, uninstallString: null, displayIcon: null, estimatedSizeKb: null, ...overrides }
}

describe('Ubisoft Connect', () => {
  it('lit le nom et les images d’un produit, traduits par défaut', () => {
    expect(parseProductYaml(DIVISION)).toEqual({
      name: "Tom Clancy's The Division® 2",
      thumb: `${UBISOFT_ASSETS}/514a93a313459529a69a1019e2b31ed0.jpg`,
      background: `${UBISOFT_ASSETS}/417345ad37eaa76ab466a433a83507bd.png`,
      logo: `${UBISOFT_ASSETS}/542e159dfea48f5a2a17a30e34c7d6b8.png`
    })
    // Pas d'image inventée à partir d'une valeur douteuse.
    expect(parseProductYaml('root:\r\n  name: Jeu\r\n  thumb_image: ../../x.exe\r\n').thumb).toBeNull()
  })

  it('décode le catalogue protobuf et ne garde que les produits demandés', () => {
    const data = Uint8Array.from([
      ...product(66088, 'version: 2.0\r\nroot:\r\n  name: DLC\r\n'),
      ...product(4932, DIVISION),
      ...product(20000, 'version: 2.0\r\nroot:\r\n  name: Autre\r\n')
    ])
    const products = parseUbisoftConfigurations(data, new Set(['4932', '66088']))
    expect([...products.keys()]).toEqual(['66088', '4932'])
    expect(products.get('4932')!.logo).toContain('542e159d')
    // Un fichier tronqué garde ce qui a été lu.
    expect(parseUbisoftConfigurations(data.subarray(0, data.length - 30), new Set(['66088', '20000'])).size).toBe(1)
  })

  it('relève les jeux installés depuis les entrées de désinstallation', () => {
    const entries = [
      entry({ displayName: 'Ubisoft Connect', uninstallString: 'C:\\Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher\\Uninstall.exe', displayIcon: LAUNCHER }),
      entry({
        displayName: "Tom Clancy's The Division 2",
        installLocation: "G:/Games/Tom Clancy's The Division 2/",
        uninstallString: `"${LAUNCHER}" uplay://uninstall/4932`,
        estimatedSizeKb: null
      }),
      // Entrée sans dossier (jeu désinstallé) : ignorée.
      entry({ displayName: 'Ancien jeu', uninstallString: `"${LAUNCHER}" uplay://uninstall/635` })
    ]
    expect(ubisoftIdOf(entries[1])).toBe('4932')
    const products = new Map([['4932', parseProductYaml(DIVISION)]])
    // Sans Ubisoft Connect, rien n'est détecté.
    expect(scanUbisoft(entries, products, () => null, null)).toEqual({ detected: false, games: [], error: null })
    const scan = scanUbisoft(entries, products, () => null, LAUNCHER)
    expect(scan.games).toHaveLength(1)
    const [d] = scan.games
    expect(d.game).toMatchObject({
      id: 'ubisoft:4932',
      platform: 'ubisoft',
      name: "Tom Clancy's The Division 2",
      installPath: "G:\\Games\\Tom Clancy's The Division 2",
      artwork: `${UBISOFT_ASSETS}/514a93a313459529a69a1019e2b31ed0.jpg`,
      backdrop: `${UBISOFT_ASSETS}/417345ad37eaa76ab466a433a83507bd.png`
    })
    expect(d.launch).toEqual({ kind: 'uri', uri: 'uplay://launch/4932/0' })
    expect(d.measureFolder).toBe("G:\\Games\\Tom Clancy's The Division 2")

    // Vendu aussi sur Steam : la grande jaquette de Steam passe devant la vignette d'Ubisoft.
    const withSteam = scanUbisoft(entries, products, () => '2221490', LAUNCHER).games[0].game
    expect(withSteam.artwork).toBe('https://shared.steamstatic.com/store_item_assets/steam/apps/2221490/library_600x900.jpg')
    expect(withSteam.artworkFallback).toContain('514a93a3')
    expect(withSteam.artAppId).toBe('2221490')
  })
})

describe('jeu Steam du même nom', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'relais-ubisoft-'))
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('compare les noms sans marques, apostrophes ni accents', () => {
    expect(normalizeTitle('Tom Clancy’s The Division® 2')).toBe(normalizeTitle("Tom Clancy's The Division 2"))
    expect(normalizeTitle('Assassin’s Creed® Mirage')).toBe('assassins creed mirage')
    const items = [
      { type: 'app', id: 5333250, name: 'Tom Clancy’s The Division 2 – Spearfall Supply Drop' },
      { type: 'app', id: 2221490, name: 'Tom Clancy’s The Division® 2' }
    ]
    expect(pickSteamApp(items, "Tom Clancy's The Division 2")).toBe('2221490')
    expect(pickSteamApp(items, 'Anno 1800')).toBeNull()
    expect(pickSteamApp(null, 'x')).toBeNull()
  })

  it('cherche une fois, garde la réponse et réessaie un jeu absent au bout d’une semaine', async () => {
    let now = 1_000
    const calls: string[] = []
    const fetchFn = async (url: string): Promise<Response> => {
      calls.push(url)
      const term = new URL(url).searchParams.get('term')
      const items = term === "Tom Clancy's The Division 2" ? [{ type: 'app', id: 2221490, name: 'Tom Clancy’s The Division® 2' }] : []
      return new Response(JSON.stringify({ items }))
    }
    const file = join(dir, 'ubisoft-sur-steam.json')
    const match = new SteamMatch(file, fetchFn, () => now)
    const found: [string, string][] = []
    const games = [
      { key: '4932', name: "Tom Clancy's The Division 2" },
      { key: '635', name: 'Jeu sans Steam' }
    ]
    await match.resolve(games, (k, a) => found.push([k, a]))
    expect(found).toEqual([['4932', '2221490']])
    expect(match.get('4932')).toBe('2221490')

    // Relu depuis le fichier : plus aucune recherche tant que la semaine n'est pas passée.
    const again = new SteamMatch(file, fetchFn, () => now)
    await again.resolve(games, () => {})
    expect(again.get('4932')).toBe('2221490')
    expect(calls).toHaveLength(2)
    now += 8 * 24 * 60 * 60 * 1000
    await again.resolve(games, () => {})
    expect(calls).toHaveLength(3)
    expect(calls[2]).toContain('Jeu%20sans%20Steam')
  })

  it('ne retient rien quand la boutique est injoignable', async () => {
    const match = new SteamMatch(join(dir, 'm.json'), async () => {
      throw new Error('hors ligne')
    })
    await match.resolve([{ key: '1', name: 'X' }], () => {})
    expect(match.get('1')).toBeNull()
  })

  it('range les captures de l’overlay Ubisoft avec leur jeu', async () => {
    const pictures = join(dir, 'Images')
    const folder = join(pictures, 'UbisoftConnect', "Tom Clancy's The Division 2")
    await mkdir(folder, { recursive: true })
    await writeFile(join(folder, 'capture 1.png'), 'x')
    await writeFile(join(pictures, 'UbisoftConnect', 'Inconnu 2026-12-19 10-00-00.png'), 'x')
    const games = [{ id: 'ubisoft:4932', name: "Tom Clancy's The Division 2", platform: 'ubisoft', installed: true } as Game]
    const list = await scanCaptures({ steamRoot: null, videosDir: join(dir, 'v'), documentsDir: join(dir, 'd'), picturesDir: pictures, games })
    expect(list.map((c) => [c.source, c.gameId, c.label]).sort()).toEqual([
      ['ubisoft', null, 'Inconnu'],
      ['ubisoft', 'ubisoft:4932', null]
    ])
  })
})
