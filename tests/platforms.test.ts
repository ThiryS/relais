import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { parseVdf } from '../src/main/platforms/vdf'
import { findLocalArtwork, scanSteam } from '../src/main/platforms/steam'
import { scanEpic, toGame } from '../src/main/platforms/epic'
import { findBattlenetLauncher, scanBattlenet, uidOf } from '../src/main/platforms/battlenet'
import { folderSize } from '../src/main/dirSize'
import type { UninstallEntry } from '../src/main/windows'

const root = mkdtempSync(join(tmpdir(), 'centralisation-tests-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

function write(path: string, content: string | Buffer): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content)
}

describe('parseVdf', () => {
  it('lit les objets imbriqués, les échappements et ignore les commentaires', () => {
    const data = parseVdf(`
      // commentaire
      "AppState"
      {
        "appid"   "730"
        "Name"    "Jeu \\"spécial\\""
        "Depots" { "731" { "size" "42" } }
      }`)
    expect(data).toEqual({ appstate: { appid: '730', name: 'Jeu "spécial"', depots: { '731': { size: '42' } } } })
  })

  it('signale un fichier tronqué', () => {
    expect(() => parseVdf('"a"')).toThrow()
  })
})

describe('scanSteam', () => {
  const steam = join(root, 'Steam')
  const extra = join(root, 'SteamLibrary')
  const manifest = (id: string, name: string, flags = '4', extraFields = ''): string =>
    `"AppState"\n{\n"appid" "${id}"\n"name" "${name}"\n"StateFlags" "${flags}"\n"installdir" "${name}"\n"SizeOnDisk" "1000"\n"LastPlayed" "1700000000"\n${extraFields}}`

  write(
    join(steam, 'steamapps', 'libraryfolders.vdf'),
    `"libraryfolders" { "0" { "path" "${steam.replace(/\\/g, '\\\\')}" } "1" { "path" "${extra.replace(/\\/g, '\\\\')}" } "2" { "path" "Z:\\\\absent" } }`
  )
  write(join(steam, 'steamapps', 'appmanifest_730.acf'), manifest('730', 'Counter-Strike 2'))
  write(join(steam, 'steamapps', 'appmanifest_228980.acf'), manifest('228980', 'Steamworks Common Redistributables'))
  write(join(steam, 'steamapps', 'appmanifest_999.acf'), manifest('999', 'En téléchargement', '1026'))
  write(join(steam, 'steamapps', 'appmanifest_998.acf'), '"AppState" { "appid" ') // fichier en cours d'écriture
  write(join(extra, 'steamapps', 'appmanifest_311210.acf'), manifest('311210', 'Call of Duty: Black Ops III'))
  write(join(steam, 'appcache', 'librarycache', '730', 'library_600x900.jpg'), Buffer.from([0xff, 0xd8]))
  write(join(steam, 'appcache', 'librarycache', '311210', 'a1b2c3', 'library_hero.jpg'), Buffer.from([0xff, 0xd8]))

  it('trouve les jeux de toutes les bibliothèques et écarte les outils et les installations en cours', async () => {
    const scan = await scanSteam(steam)
    expect(scan.detected).toBe(true)
    expect(scan.error).toBeNull()
    expect(scan.games.map((g) => g.game.name).sort()).toEqual(['Call of Duty: Black Ops III', 'Counter-Strike 2'])
  })

  it('utilise la jaquette locale, puis celle du CDN', async () => {
    const scan = await scanSteam(steam)
    const cs = scan.games.find((g) => g.game.id === 'steam:730')!
    expect(cs.game.artwork).toBe('jaquette://steam/730')
    expect(cs.game.artworkFallback).toContain('/730/library_600x900.jpg')
    expect(cs.game.lastPlayed).toBe(1_700_000_000_000)
    expect(cs.launch).toEqual({ kind: 'uri', uri: 'steam://rungameid/730' })

    const cod = scan.games.find((g) => g.game.id === 'steam:311210')!
    expect(cod.game.artwork).toContain('steamstatic.com')
    expect(cod.game.installPath).toBe(join(extra, 'steamapps', 'common', 'Call of Duty: Black Ops III'))
  })

  it('trouve la jaquette rangée par le client Steam actuel dans un sous-dossier', () => {
    const file = join(steam, 'appcache', 'librarycache', '311210', 'f00d', 'library_capsule.jpg')
    write(file, Buffer.from([0xff, 0xd8]))
    expect(findLocalArtwork(steam, '311210')).toBe(file)
    expect(findLocalArtwork(steam, '..\\..\\secret')).toBeNull()
  })

  it('trouve l’image de fond et le logo, chacun dans son sous-dossier', () => {
    const hero = join(steam, 'appcache', 'librarycache', '230410', 'a1', 'library_hero.jpg')
    const logo = join(steam, 'appcache', 'librarycache', '230410', 'b2', 'logo.png')
    write(hero, Buffer.from([0xff, 0xd8]))
    write(logo, Buffer.from([0x89, 0x50]))
    expect(findLocalArtwork(steam, '230410', 'hero')).toBe(hero)
    expect(findLocalArtwork(steam, '230410', 'logo')).toBe(logo)
    expect(findLocalArtwork(steam, '230410')).toBeNull()
  })

  it('indique Steam absent quand le dossier n’existe pas', async () => {
    expect((await scanSteam(join(root, 'nulle-part'))).detected).toBe(false)
    expect((await scanSteam(null)).detected).toBe(false)
  })
})

describe('Epic', () => {
  const base = {
    DisplayName: 'Fortnite',
    AppName: 'Fortnite',
    CatalogNamespace: 'fn',
    CatalogItemId: '4fe75bbc5a674f4f9b356b5c90567da5',
    InstallLocation: 'D:\\Epic\\Fortnite',
    InstallSize: 5000,
    LaunchExecutable: 'FortniteLauncher.exe',
    AppCategories: ['public', 'games', 'applications']
  }

  it('construit l’URI de lancement du launcher Epic', () => {
    const game = toGame(base)!
    expect(game.launch).toEqual({
      kind: 'uri',
      uri: 'com.epicgames.launcher://apps/fn%3A4fe75bbc5a674f4f9b356b5c90567da5%3AFortnite?action=launch&silent=true'
    })
    expect(game.game.sizeBytes).toBe(5000)
    expect(game.iconSource).toBe(join('D:\\Epic\\Fortnite', 'FortniteLauncher.exe'))
  })

  it('écarte les installations incomplètes et les contenus qui ne sont pas des jeux', () => {
    expect(toGame({ ...base, bIsIncompleteInstall: true })).toBeNull()
    expect(toGame({ ...base, AppCategories: ['plugins', 'engine'] })).toBeNull()
  })

  it('lit un dossier de manifestes et ignore les fichiers illisibles', async () => {
    const dir = join(root, 'Manifests')
    write(join(dir, 'a.item'), JSON.stringify(base))
    write(join(dir, 'b.item'), '{ pas du json')
    const scan = await scanEpic(dir)
    expect(scan.detected).toBe(true)
    expect(scan.games).toHaveLength(1)
    expect((await scanEpic(join(root, 'absent'))).detected).toBe(false)
  })
})

describe('Battle.net', () => {
  const launcherDir = join(root, 'Battle.net')
  const exe = join(launcherDir, 'Battle.net.exe')
  write(exe, 'exe')
  const uninstaller = '"C:\\ProgramData\\Battle.net\\Agent\\Blizzard Uninstaller.exe" --lang=frFR'
  const entry = (uid: string, name: string, extra: Partial<UninstallEntry> = {}): UninstallEntry => ({
    displayName: name,
    installLocation: `G:\\Games\\${name}`,
    uninstallString: `${uninstaller} --uid=${uid} --displayname="${name}"`,
    displayIcon: null,
    estimatedSizeKb: null,
    ...extra
  })
  const entries = [
    entry('battle.net', 'Battle.net', { installLocation: launcherDir, displayIcon: exe }),
    entry('auks', 'Call of Duty'),
    entry('prometheus', 'Overwatch', { estimatedSizeKb: 2 }),
    { ...entry('x', 'Autre éditeur'), uninstallString: 'C:\\autre\\uninstall.exe' }
  ]

  it('lit l’uid du désinstalleur', () => {
    expect(uidOf(entries[1])).toBe('auks')
  })

  it('trouve Battle.net.exe et les jeux, avec leur code de lancement', () => {
    expect(findBattlenetLauncher(entries)).toBe(exe)
    const scan = scanBattlenet(entries, { Games: { auks: { LastPlayed: '1796805869' } } })
    expect(scan.games.map((g) => g.game.name)).toEqual(['Call of Duty', 'Overwatch'])

    const cod = scan.games[0]
    expect(cod.launch).toEqual({ kind: 'exec', exe, args: ['--exec=launch AUKS'] })
    expect(cod.game.lastPlayed).toBe(1_796_805_869_000)
    expect(cod.measureFolder).toBe('G:\\Games\\Call of Duty')

    const ow = scan.games[1]
    expect(ow.launch).toEqual({ kind: 'exec', exe, args: ['--exec=launch Pro'] })
    expect(ow.game.sizeBytes).toBe(2048)
    expect(ow.measureFolder).toBeNull()
  })

  it('indique Battle.net absent sans son exécutable', () => {
    expect(scanBattlenet(entries.slice(1)).detected).toBe(false)
  })
})

describe('folderSize', () => {
  it('additionne les fichiers de tous les sous-dossiers', async () => {
    const dir = join(root, 'taille')
    write(join(dir, 'a.bin'), Buffer.alloc(100))
    write(join(dir, 'sous', 'b.bin'), Buffer.alloc(50))
    write(join(dir, 'sous', 'plus', 'c.bin'), Buffer.alloc(25))
    expect(await folderSize(dir)).toBe(175)
  })

  it('échoue si le dossier racine n’existe pas', async () => {
    await expect(folderSize(join(root, 'absent'))).rejects.toThrow()
  })
})
