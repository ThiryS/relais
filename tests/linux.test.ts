import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { autostartEntry, cleanAppImageEnv, findLinuxSteam, linuxProbe, parseSteamRegistry, unixPathOf } from '../src/main/linux'
import { heroicGames, scanHeroic } from '../src/main/platforms/heroic'
import { lutrisGames, type LutrisRow } from '../src/main/platforms/lutris'
import { detectRunning, findExecutables } from '../src/main/playtime'

const row = (r: Partial<LutrisRow>): LutrisRow => ({
  id: 1,
  name: 'Jeu',
  slug: 'jeu',
  directory: '/home/u/Games/jeu',
  installed: 1,
  playtime: null,
  lastplayed: null,
  service: null,
  service_id: null,
  ...r
})

describe('Lutris', () => {
  it('range les jeux par boutique et garde l’identifiant de la boutique', () => {
    const scan = lutrisGames(
      [
        row({ id: 3, name: 'Overwatch 2', slug: 'overwatch-2', service: 'battlenet', service_id: 'prometheus', playtime: 1.5, lastplayed: 1_700_000_000 }),
        row({ id: 4, name: 'Anno 1800', slug: 'anno-1800', service: 'ubisoft', service_id: '4553' }),
        row({ id: 5, name: 'Fortnite', slug: 'fortnite', service: 'egs', service_id: 'Fortnite' }),
        row({ id: 6, name: 'Jeu GOG', slug: 'jeu-gog', service: 'gog', service_id: '1' })
      ],
      (slug) => slug === 'overwatch-2'
    )
    expect(scan.games.battlenet?.map((d) => d.game)).toMatchObject([
      { id: 'battlenet:prometheus', name: 'Overwatch 2', playtimeMinutes: 90, lastPlayed: 1_700_000_000_000, artwork: 'jaquette://lutris/overwatch-2' }
    ])
    expect(scan.games.battlenet?.[0].launch).toEqual({ kind: 'uri', uri: 'lutris:rungameid/3' })
    expect(scan.games.ubisoft?.[0].game.id).toBe('ubisoft:4553')
    expect(scan.games.epic?.[0].game).toMatchObject({ id: 'epic:Fortnite', artwork: null })
    // GOG n'est pas une plateforme de Relais : ignoré.
    expect(Object.keys(scan.games).sort()).toEqual(['battlenet', 'epic', 'ubisoft'])
  })

  it('reconnaît les launchers installés dans Lutris, sans les compter comme des jeux', () => {
    const scan = lutrisGames([row({ id: 9, slug: 'battlenet', name: 'Battle.net', service: 'battlenet' }), row({ id: 10, slug: 'ubisoft-connect' })], () => false)
    expect(scan.launchers).toEqual({ battlenet: { kind: 'uri', uri: 'lutris:rungameid/9' }, ubisoft: { kind: 'uri', uri: 'lutris:rungameid/10' } })
    expect(scan.games).toEqual({})
  })

  it('ignore les jeux désinstallés', () => {
    expect(lutrisGames([row({ installed: 0, service: 'egs' })], () => false).games).toEqual({})
  })
})

describe('Heroic', () => {
  it('lit les jeux Epic installés et leurs images', () => {
    const games = heroicGames(
      {
        Fortnite: { app_name: 'Fortnite', title: 'Fortnite', install_path: '/home/u/Games/Heroic/Fortnite', install_size: 1000, executable: 'x.exe' },
        DLC1: { app_name: 'DLC1', title: 'Un DLC', is_dlc: true }
      },
      [{ app_name: 'Fortnite', art_square: 'https://cdn1.epicgames.com/tall.jpg', art_cover: 'https://cdn1.epicgames.com/wide.jpg', art_logo: 'fallback' }]
    )
    expect(games).toHaveLength(1)
    expect(games[0].game).toMatchObject({
      id: 'epic:Fortnite',
      platform: 'epic',
      installPath: '/home/u/Games/Heroic/Fortnite',
      sizeBytes: 1000,
      artwork: 'https://cdn1.epicgames.com/tall.jpg',
      backdrop: 'https://cdn1.epicgames.com/wide.jpg',
      logo: null
    })
    expect(games[0].launch).toEqual({ kind: 'uri', uri: 'heroic://launch?appName=Fortnite&runner=legendary' })
  })

  it('trouve la configuration de Heroic et son catalogue', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'heroic-'))
    mkdirSync(join(dir, 'legendaryConfig', 'legendary'), { recursive: true })
    mkdirSync(join(dir, 'store_cache'), { recursive: true })
    writeFileSync(join(dir, 'legendaryConfig', 'legendary', 'installed.json'), JSON.stringify({ A: { app_name: 'A', title: 'Jeu A', install_path: '/g/a' } }))
    writeFileSync(join(dir, 'store_cache', 'legendary_library.json'), JSON.stringify({ library: [{ app_name: 'A', art_square: 'https://cdn1.epicgames.com/a.jpg' }] }))
    const scan = await scanHeroic([join(dir, 'absent'), dir])
    expect(scan.detected).toBe(true)
    expect(scan.games[0].game).toMatchObject({ name: 'Jeu A', artwork: 'https://cdn1.epicgames.com/a.jpg' })
    expect((await scanHeroic([join(dir, 'absent')])).detected).toBe(false)
  })
})

describe('Linux', () => {
  it('traduit les chemins vus par Wine', () => {
    expect(unixPathOf('Z:\\home\\u\\Games\\Jeu\\jeu.exe')).toBe('/home/u/Games/Jeu/jeu.exe')
    expect(unixPathOf('C:\\Program Files\\Jeu\\jeu.exe')).toBe('C:\\Program Files\\Jeu\\jeu.exe')
    expect(unixPathOf('/usr/bin/steam')).toBe('/usr/bin/steam')
  })

  it('lit le jeu Steam en cours dans registry.vdf', () => {
    const vdf = (id: string): string =>
      `"Registry"\n{\n "HKCU"\n {\n  "Software"\n  {\n   "Valve"\n   {\n    "Steam"\n    {\n     "RunningAppID"\t\t"${id}"\n    }\n   }\n  }\n }\n}\n`
    expect(parseSteamRegistry(vdf('730'))).toBe(730)
    expect(parseSteamRegistry(vdf('0'))).toBeNull()
    expect(parseSteamRegistry('')).toBeNull()
  })

  it('trouve Steam dans les dossiers connus', () => {
    const home = mkdtempSync(join(tmpdir(), 'home-'))
    expect(findLinuxSteam(home)).toBeNull()
    mkdirSync(join(home, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam', 'steamapps'), { recursive: true })
    expect(findLinuxSteam(home)).toBe(join(home, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam'))
  })

  it('repère un jeu en cours par son chemin, sous Wine comme en natif', async () => {
    const probe = linuxProbe(async () => ['/usr/bin/bash', '/home/u/Games/Heroic/Jeu/Binaries/Jeu.exe', '/home/u/Games/Natif/jeu.x86_64'])
    const targets = [
      { id: 'epic:Jeu', folder: '\\home\\u\\games\\heroic\\jeu\\', exes: new Set(['jeu.exe']) },
      { id: 'epic:Natif', folder: '\\home\\u\\games\\natif\\', exes: new Set(['jeu.x86_64']) },
      { id: 'epic:Autre', folder: '\\home\\u\\games\\autre\\', exes: new Set(['jeu.exe']) }
    ]
    expect([...(await detectRunning(probe, targets))].sort()).toEqual(['epic:Jeu', 'epic:Natif'])
  })

  // Sous Windows, les fichiers n'ont pas de bit d'exécution : ce test tourne sous Linux (WSL).
  it.skipIf(process.platform === 'win32')('compte les programmes Linux natifs parmi les exécutables d’un jeu', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jeu-'))
    writeFileSync(join(dir, 'jeu.x86_64'), '', { mode: 0o755 })
    writeFileSync(join(dir, 'donnees.pak'), '', { mode: 0o755 })
    writeFileSync(join(dir, 'lisezmoi'), '', { mode: 0o644 })
    writeFileSync(join(dir, 'outil.exe'), '')
    expect([...(await findExecutables(dir, 4, true))].sort()).toEqual(['jeu.x86_64', 'outil.exe'])
    expect([...(await findExecutables(dir, 4, false))]).toEqual(['outil.exe'])
  })

  it('relance une AppImage sans les chemins de l’image montée en cours', () => {
    const env = cleanAppImageEnv({
      APPDIR: '/tmp/.mount_RelaisAB',
      APPIMAGE: '/home/u/Relais.AppImage',
      OWD: '/home/u',
      LD_LIBRARY_PATH: '/tmp/.mount_RelaisAB/usr/lib',
      PATH: '/tmp/.mount_RelaisAB:/tmp/.mount_RelaisAB/usr/sbin:/usr/local/bin:/usr/bin',
      HOME: '/home/u'
    })
    expect(env).toEqual({ PATH: '/usr/local/bin:/usr/bin', HOME: '/home/u' })
  })

  it('écrit un fichier de démarrage avec le chemin entre guillemets', () => {
    expect(autostartEntry('/home/u/Applications/Relais "1".AppImage', ['--au-demarrage'])).toBe(
      '[Desktop Entry]\nType=Application\nName=Relais\nExec="/home/u/Applications/Relais \\"1\\".AppImage" --au-demarrage\nX-GNOME-Autostart-enabled=true\n'
    )
  })
})
