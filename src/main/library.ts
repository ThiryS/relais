import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { Game, GameUpdate, Library, Platform, PlatformStatus } from '@shared/types'
import { folderSize } from './dirSize'
import { battlenetConfigPath, findBattlenetLauncher, readBattlenetConfig, scanBattlenet } from './platforms/battlenet'
import { epicManifestsDir, epicV2Dir, scanEpic } from './platforms/epic'
import { findLocalArtwork, scanSteam } from './platforms/steam'
import { findUbisoftLauncher, readUbisoftConfigurations, scanUbisoft, ubisoftConfigPath, ubisoftIdOf } from './platforms/ubisoft'
import type { SteamMatch } from './ubisoft/steamMatch'
import { mergeEpic } from './epic/merge'
import type { EpicOnline } from './epic/online'
import type { NowPlayingService } from './nowPlaying'
import type { PlaytimeTracker } from './playtime'
import { mergeSteam } from './steam/merge'
import type { SteamOnline } from './steam/online'
import type { DetectedGame, LaunchSpec, PlatformScan } from './platforms/types'
import { readWindowsInfo, type WindowsInfo } from './windows'
import { findLinuxSteam } from './linux'
import { heroicConfigDirs, scanHeroic } from './platforms/heroic'
import { lutrisDatabases, scanLutris } from './platforms/lutris'

/** Une taille mesurée reste valable une journée. */
const SIZE_CACHE_TTL = 24 * 60 * 60 * 1000

export class LibraryService {
  private launchSpecs = new Map<string, LaunchSpec>()
  private last: Library | null = null
  private iconSources = new Map<string, string>()
  private scanning: Promise<Library> | null = null
  private readonly scannedListeners: ((library: Library) => void)[] = []
  private steamPath: string | null = null
  private battlenetLaunch: LaunchSpec | null = null
  private ubisoftLaunch: LaunchSpec | null = null
  private lutrisDb: string | null = null
  private measuring: Promise<void> | null = null

  private readonly onUpdate: (update: GameUpdate) => void

  constructor(
    onUpdate: (update: GameUpdate) => void,
    private readonly steamOnline: SteamOnline,
    private readonly epicOnline: EpicOnline,
    private readonly playtime: PlaytimeTracker,
    private readonly nowPlaying?: NowPlayingService,
    private readonly ubisoftSteam?: SteamMatch
  ) {
    // Les changements arrivés après coup (taille, temps de jeu) sont aussi reportés dans le dernier relevé.
    this.onUpdate = (update) => {
      if (this.last) {
        this.last = {
          ...this.last,
          games: this.last.games.map((g) => (g.id === update.gameId ? { ...g, ...update.changes } : g))
        }
      }
      onUpdate(update)
    }
  }

  /** Dernier relevé, sans relancer la recherche (lanceur rapide, liste de raccourcis). */
  snapshot(): Library | null {
    return this.last
  }

  /** Dernier relevé, ou un nouveau s'il n'y en a pas encore. */
  async current(): Promise<Library> {
    return this.last ?? this.scan()
  }

  /** Exécutable ou icône du jeu, quand la plateforme le donne (pas Steam). */
  iconSource(gameId: string): string | undefined {
    return this.iconSources.get(gameId)
  }

  game(gameId: string): Game | undefined {
    return this.last?.games.find((g) => g.id === gameId)
  }

  /** Les jeux en cours deviennent « joués aujourd'hui » sans attendre le prochain relevé. */
  markPlayed(gameIds: readonly string[], at = Date.now()): void {
    for (const gameId of gameIds) if (this.game(gameId)) this.onUpdate({ gameId, changes: { lastPlayed: at } })
  }

  onScanned(listener: (library: Library) => void): void {
    this.scannedListeners.push(listener)
  }

  get steamRoot(): string | null {
    return this.steamPath
  }

  /** Ouvre Battle.net : son programme sous Windows, sa fiche Lutris sous Linux. */
  get battlenetLauncher(): LaunchSpec | null {
    return this.battlenetLaunch
  }

  get ubisoftLauncher(): LaunchSpec | null {
    return this.ubisoftLaunch
  }

  /** Base de Lutris lue au dernier relevé (ses jaquettes sont à côté). */
  get lutrisDatabase(): string | null {
    return this.lutrisDb
  }

  launchSpec(gameId: string): LaunchSpec | undefined {
    return this.launchSpecs.get(gameId)
  }

  /** Relève tous les jeux ; deux demandes simultanées partagent le même relevé. */
  scan(): Promise<Library> {
    this.scanning ??= this.doScan().finally(() => (this.scanning = null))
    return this.scanning
  }

  private async doScan(): Promise<Library> {
    if (process.platform === 'linux') return this.finish(await this.scanLinux())
    const windows = await readWindowsInfo().catch((): WindowsInfo => ({ steamPath: null, uninstallEntries: [] }))
    this.steamPath = windows.steamPath

    const ubisoftIds = new Set(windows.uninstallEntries.map(ubisoftIdOf).filter((id): id is string => id !== null))
    const [steam, epic, battlenet, ubisoft, steamOnline, epicOnline] = await Promise.all([
      scanSteam(windows.steamPath),
      scanEpic(epicManifestsDir(), epicV2Dir()),
      readBattlenetConfig(battlenetConfigPath()).then((config) => scanBattlenet(windows.uninstallEntries, config)),
      Promise.all([readUbisoftConfigurations(ubisoftConfigPath(), ubisoftIds), this.ubisoftSteam?.load()]).then(([products]) =>
        scanUbisoft(windows.uninstallEntries, products, (id) => this.ubisoftSteam?.get(id) ?? null)
      ),
      this.steamOnline.library(),
      this.epicOnline.library()
    ])
    const scans: Record<Platform, PlatformScan> = { steam, epic, battlenet, ubisoft }

    const battlenetExe = findBattlenetLauncher(windows.uninstallEntries)
    const ubisoftExe = findUbisoftLauncher(windows.uninstallEntries)
    this.battlenetLaunch = battlenetExe ? { kind: 'exec', exe: battlenetExe, args: [] } : null
    this.ubisoftLaunch = ubisoftExe ? { kind: 'exec', exe: ubisoftExe, args: [] } : null
    return this.finish({ scans, steamOnline, epicOnline, epicInstalled: epic.games, measured: [...battlenet.games, ...ubisoft.games], measure: true, ubisoftGames: ubisoft.games })
  }

  /**
   * Linux : Steam natif ; Epic par Heroic et Lutris ; Battle.net et Ubisoft Connect par Lutris,
   * qui donne lui-même le temps de jeu (pas de mesure par Relais, le préfixe Wine étant partagé).
   */
  private async scanLinux(): Promise<ScanParts> {
    const home = homedir()
    this.steamPath = findLinuxSteam(home)
    const [steam, heroic, lutris, steamOnline, epicOnline] = await Promise.all([
      scanSteam(this.steamPath),
      scanHeroic(heroicConfigDirs(home)),
      scanLutris(lutrisDatabases(home)),
      this.steamOnline.library(),
      this.epicOnline.library()
    ])
    this.lutrisDb = lutris.database
    this.battlenetLaunch = lutris.launchers.battlenet ?? null
    this.ubisoftLaunch = lutris.launchers.ubisoft ?? null
    const fromLutris = (p: 'epic' | 'battlenet' | 'ubisoft'): PlatformScan => {
      const games = lutris.games[p] ?? []
      const detected = games.length > 0 || (p !== 'epic' && !!lutris.launchers[p])
      return { detected, games, error: detected ? lutris.error : null }
    }
    // Un jeu Epic présent dans Heroic et dans Lutris n'apparaît qu'une fois (Heroic d'abord).
    const epicLutris = fromLutris('epic')
    const epicIds = new Set(heroic.games.map((g) => g.game.id))
    const epic: PlatformScan = {
      detected: heroic.detected || epicLutris.detected,
      games: [...heroic.games, ...epicLutris.games.filter((g) => !epicIds.has(g.game.id))],
      error: heroic.error ?? epicLutris.error
    }
    const battlenet = fromLutris('battlenet')
    const ubisoft = fromLutris('ubisoft')
    return {
      scans: { steam, epic, battlenet, ubisoft },
      steamOnline,
      epicOnline,
      epicInstalled: epic.games,
      measured: [...battlenet.games, ...ubisoft.games],
      measure: false,
      ubisoftGames: ubisoft.games
    }
  }

  /** Suite commune aux deux systèmes : fusion avec les comptes en ligne, temps mesuré, tailles, images. */
  private async finish({ scans, steamOnline, epicOnline, epicInstalled, measured: measuredGames, measure, ubisoftGames }: ScanParts): Promise<Library> {
    const { steam } = scans
    const steamPath = this.steamPath
    const steamGames = mergeSteam({
      installed: steam.games,
      owned: steamOnline.owned,
      capsules: steamOnline.capsules,
      localArtwork: (appId) => (steamPath ? findLocalArtwork(steamPath, appId) : null)
    })

    // Battle.net et Ubisoft Connect ne donnent pas de temps de jeu : on affiche celui que l'application a mesuré.
    await this.playtime.load()
    const withMeasure = measuredGames.map((d): DetectedGame => {
      const measured = this.playtime.get(d.game.id)
      if (!measured) return d
      return {
        ...d,
        game: {
          ...d.game,
          playtimeMinutes: Math.max(Math.round(measured.seconds / 60), d.game.playtimeMinutes ?? 0),
          lastPlayed: Math.max(d.game.lastPlayed ?? 0, measured.lastPlayed) || null
        }
      }
    })
    void this.playtime.setTargets(
      measure ? measuredGames.filter((d) => d.game.installPath).map((d) => ({ id: d.game.id, folder: d.game.installPath! })) : []
    )
    const detected = [...steamGames, ...mergeEpic(epicInstalled, epicOnline.owned), ...withMeasure]
    this.launchSpecs = new Map(detected.map((d) => [d.game.id, d.launch]))
    this.iconSources = new Map(detected.filter((d) => d.iconSource).map((d) => [d.game.id, d.iconSource!]))
    // Steam signale lui-même son jeu en cours ; pour Epic et Battle.net, on surveille les dossiers installés.
    void this.nowPlaying?.setTargets(
      detected
        .filter((d) => d.game.platform !== 'steam' && d.game.installed && d.game.installPath && !(d.launch.kind === 'uri' && d.launch.uri.startsWith('lutris:')))
        .map((d) => ({ id: d.game.id, folder: d.game.installPath! }))
    )

    const cache = await this.readSizeCache()
    const games: Game[] = await Promise.all(
      detected.map(async (d) => ({
        ...d.game,
        sizeBytes: d.game.sizeBytes ?? cachedSize(cache, d.measureFolder),
        // Une jaquette venue d'Internet peut manquer (hors ligne) : l'icône du jeu reste prête en secours.
        icon: d.game.artwork && d.game.platform === 'steam' ? null : await iconFor(d.iconSource)
      }))
    )

    const platforms = Object.fromEntries(
      (Object.keys(scans) as Platform[]).map((p): [Platform, PlatformStatus] => [
        p,
        {
          detected: scans[p].detected,
          gameCount: scans[p].games.length,
          error: scans[p].error,
          online: p === 'steam' ? steamOnline.status : p === 'epic' ? epicOnline.status : null
        }
      ])
    ) as Record<Platform, PlatformStatus>

    this.measureInBackground(detected, cache)
    const library: Library = { games, platforms, scannedAt: Date.now() }
    this.last = library
    for (const listener of this.scannedListeners) listener(library)
    // Jeux Ubisoft vendus aussi sur Steam : leurs images arrivent après coup, une recherche par jeu.
    void this.ubisoftSteam?.resolve(
      ubisoftGames.map((d) => ({ key: d.game.id.slice('ubisoft:'.length), name: d.game.name })),
      (key, appId) => {
        const game = this.game(`ubisoft:${key}`)
        if (!game) return
        this.onUpdate({
          gameId: game.id,
          changes: {
            artwork: `https://shared.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900.jpg`,
            artworkFallback: game.artwork,
            artAppId: appId
          }
        })
      }
    )
    return library
  }

  /** Mesure, un par un, les dossiers dont le launcher ne donne pas la taille. */
  private measureInBackground(detected: DetectedGame[], cache: SizeCache): void {
    if (this.measuring) return
    const todo = detected.filter((d) => d.game.sizeBytes === null && d.measureFolder && isStale(cache, d.measureFolder))
    if (todo.length === 0) return

    this.measuring = (async () => {
      for (const d of todo) {
        const folder = d.measureFolder!
        if (!existsSync(folder)) continue
        try {
          const size = await folderSize(folder)
          cache[folder.toLowerCase()] = { size, measuredAt: Date.now() }
          await this.writeSizeCache(cache)
          this.onUpdate({ gameId: d.game.id, changes: { sizeBytes: size } })
        } catch {
          // Dossier illisible : la taille reste inconnue.
        }
      }
    })().finally(() => {
      this.measuring = null
    })
  }

  private get sizeCacheFile(): string {
    return join(app.getPath('userData'), 'tailles.json')
  }

  private async readSizeCache(): Promise<SizeCache> {
    try {
      return JSON.parse(await readFile(this.sizeCacheFile, 'utf8')) as SizeCache
    } catch {
      return {}
    }
  }

  private async writeSizeCache(cache: SizeCache): Promise<void> {
    await writeFile(this.sizeCacheFile, JSON.stringify(cache, null, 2), 'utf8')
  }
}

type SizeCache = Record<string, { size: number; measuredAt: number }>

/** Ce qu'un relevé propre à un système passe à la suite commune. */
interface ScanParts {
  scans: Record<Platform, PlatformScan>
  steamOnline: Awaited<ReturnType<SteamOnline['library']>>
  epicOnline: Awaited<ReturnType<EpicOnline['library']>>
  /** Jeux Epic installés, avant fusion avec le compte. */
  epicInstalled: DetectedGame[]
  /** Jeux dont la plateforme ne donne pas de temps de jeu (Battle.net, Ubisoft Connect). */
  measured: DetectedGame[]
  /** Relais mesure lui-même leur temps de jeu (Windows) ; sous Linux, Lutris le donne. */
  measure: boolean
  ubisoftGames: DetectedGame[]
}

function cachedSize(cache: SizeCache, folder: string | null): number | null {
  return folder ? (cache[folder.toLowerCase()]?.size ?? null) : null
}

function isStale(cache: SizeCache, folder: string): boolean {
  const entry = cache[folder.toLowerCase()]
  return !entry || Date.now() - entry.measuredAt > SIZE_CACHE_TTL
}

async function iconFor(exe: string | null): Promise<string | null> {
  if (!exe || !existsSync(exe)) return null
  try {
    const icon = await app.getFileIcon(exe, { size: 'large' })
    return icon.isEmpty() ? null : icon.toDataURL()
  } catch {
    return null
  }
}
