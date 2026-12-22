import { spawn } from 'node:child_process'
import { existsSync, unlinkSync } from 'node:fs'
import { statfs, writeFile } from 'node:fs/promises'
import { homedir, release } from 'node:os'
import { join } from 'node:path'
import { APP_USER_MODEL_ID, DEV_APP_USER_MODEL_ID, removeStaleShortcuts } from './shortcuts'
import { language, locale, resolveLanguage, setLanguage, t, tn } from '@shared/i18n'
import { pathToFileURL } from 'node:url'
import { BrowserWindow, ClipboardItem, Menu, app, clipboard, dialog, ipcMain, nativeImage, net, protocol, safeStorage, session, shell } from 'electron'
import { APP_DISPLAY_NAME, DEFAULT_PREFERENCES } from '@shared/types'
import type {
  PickMediaResult,
  AppInfo,
  CommonGamesResult,
  EpicLoginResult,
  ExternalPage,
  FriendsOverview,
  GameDetails,
  GamePageInfo,
  GameUpdate,
  LaunchResult,
  Preferences,
  SteamAccountInput,
  UpdateStatus
} from '@shared/types'
import { ambientColor } from './artColor'
import { breakMessage, breaksDue } from './breakReminder'
import { publicCapture, scanCaptures, type CaptureFile } from './captures'
import { focusGameWindow } from './focusWindow'
import { launchError, missingFolderError } from './gameFolder'
import { shouldReturnToTv } from './tvReturn'
import { SteamDownloadWatcher } from './steamDownloads'
import { SteamGameDetails } from './steam/details'
import type { EpicTokens } from './epic/api'
import { LOGIN_URL } from './epic/constants'
import { openEpicLogin } from './epic/loginWindow'
import { EpicOnline } from './epic/online'
import { EpicPresence, type SocketLike } from './epic/presence'
import { LAUNCH_ARG, launchRequest, recentGames } from './jumpList'
import { LAUNCHER_PARTITION, QuickLauncher } from './launcherWindow'
import { EpicFreeGames } from './epicFree'
import { LibraryService } from './library'
import { notify } from './notify'
import { AppLog } from './logger'
import { PlayHistoryStore } from './playHistory'
import { NowPlayingService, windowsSteamRunning } from './nowPlaying'
import { PlaytimeTracker, windowsProbe } from './playtime'
import { EncryptedJsonStore, type Cipher } from './secureStore'
import { findLocalArtwork } from './platforms/steam'
import type { LaunchSpec } from './platforms/types'
import { PreferencesStore } from './preferences'
import { uiZoom } from './uiScale'
import { importProfileMedia, mediaFilters, pruneProfileMedia, serveProfileMedia } from './profileMedia'
import { SteamAccountStore } from './steam/account'
import { STEAM_ID64 } from './steam/api'
import { detectLocalSteamId } from './steam/localUser'
import { SteamOnline } from './steam/online'
import { SteamWishlist } from './steam/wishlist'
import { BackupStore } from './backup'
import { WeeklyRecap } from './weeklyRecap'
import { AppTray, appIcon } from './tray'
import { SteamMatch } from './ubisoft/steamMatch'
import { UpdateService, cleanDownloads, folderSource, webSource, type FetchFn, type UpdateSource } from './updater'
import { FriendWatcher, launchMessage } from './friendWatcher'
import { readWindowsInfo } from './windows'
import { cleanAppImageEnv, findLinuxSteam, linuxProbe, linuxSteamRunning, replaceAppImage, setLinuxAutostart } from './linux'
import { lutrisCoverFile } from './platforms/lutris'

const isDev = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL

/** Images distantes dont l'application peut lire la couleur : les mêmes CDN que les jaquettes (voir la CSP). */
function artHostAllowed(address: string): boolean {
  try {
    const url = new URL(address)
    return url.protocol === 'https:' && (/(^|\.)(steamstatic\.com|epicgames\.com|unrealengine\.com)$/.test(url.hostname) || url.hostname === 'upload.wikimedia.org' || url.hostname === 'ubistatic3-a.akamaihd.net')
  } catch {
    return false
  }
}

/** Seules ces pages peuvent être ouvertes dans le navigateur, à la demande de l'interface. */
const EXTERNAL_PAGES: Record<ExternalPage, string> = {
  'steam-api-key': 'https://steamcommunity.com/dev/apikey',
  'steam-privacy': 'https://steamcommunity.com/my/edit/settings',
  'epic-login': LOGIN_URL,
  'steam-downloads': 'steam://open/downloads',
  'steam-profile': 'https://steamcommunity.com/my/'
}

// Les jaquettes locales passent par un protocole dédié : l'interface n'a jamais accès au disque.
protocol.registerSchemesAsPrivileged([{ scheme: 'jaquette', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])

/** Argument ajouté au démarrage avec Windows : l'application s'ouvre alors dans la zone de notification. */
const AT_LOGIN = '--au-demarrage'
const IS_LINUX = process.platform === 'linux'
/**
 * Relance après une mise à jour Linux. Chromium garde des fichiers de l'image montée ouverts sans les
 * fermer au lancement d'un autre programme (app.asar, icudtl.dat…) : le shell les ferme d'abord, sans
 * quoi la nouvelle AppImage les garderait et l'ancienne image ne pourrait plus se démonter.
 * Les descripteurs au-delà de 9 ne se ferment pas en `sh` POSIX : on passe par /proc et `exec N>&-`
 * sous bash quand il existe, ce qui est le cas des bureaux Linux courants.
 */
const RELAUNCH_SCRIPT = [
  'if [ -n "$BASH_VERSION" ] || command -v bash >/dev/null 2>&1; then',
  '  exec bash -c \'for f in /proc/$$/fd/*; do n=${f##*/}; [ "$n" -gt 2 ] && eval "exec $n>&-"; done 2>/dev/null; while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; exec "$2"\' relais "$1" "$2"',
  'fi',
  'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; exec "$2"'
].join('\n')
/**
 * Chiffrement des secrets disponible. Sous Linux, sans trousseau (GNOME Keyring, KWallet), Electron
 * se rabat sur un mot de passe écrit dans son code (« basic_text ») : ce n'est pas un chiffrement, on refuse.
 */
const encryptionAvailable = (): boolean =>
  safeStorage.isEncryptionAvailable() && !(IS_LINUX && safeStorage.getSelectedStorageBackend() === 'basic_text')
/** Sonde des programmes en cours et lecture du jeu Steam en cours, selon le système. */
const processProbe = IS_LINUX ? linuxProbe() : windowsProbe
const steamRunning = IS_LINUX ? linuxSteamRunning() : windowsSteamRunning
/** Les mises à jour sont vérifiées au démarrage, puis toutes les 30 minutes. */
const UPDATE_INTERVAL = 30 * 60_000
/** Annonce publiée sur le site de téléchargement (Raspberry Pi) à chaque `npm run dist`. */
const UPDATE_URL = 'https://relais.tawnygames.com/mise-a-jour.json'

/**
 * D'où viennent les mises à jour. Sur le PC où l'application est construite, le dossier des
 * installeurs ; sur tout autre PC, le site de téléchargement ; aucune en développement.
 * CENTRALISATION_MAJ (dossier) et CENTRALISATION_MAJ_URL (annonce) permettent d'essayer la fonction.
 */
function updateSource(downloads: string, fetchFn: FetchFn): UpdateSource | null {
  if (process.env.CENTRALISATION_MAJ_URL) return webSource(process.env.CENTRALISATION_MAJ_URL, downloads, fetchFn)
  if (process.env.CENTRALISATION_MAJ) return folderSource(process.env.CENTRALISATION_MAJ)
  if (!app.isPackaged) return null
  // Sous Linux, seule l'AppImage sait se remplacer : un paquet installé autrement se met à jour par son système.
  if (IS_LINUX) return process.env.APPIMAGE ? webSource(UPDATE_URL, downloads, fetchFn) : null
  return existsSync(__UPDATE_DIR__) ? folderSource(__UPDATE_DIR__) : webSource(UPDATE_URL, downloads, fetchFn)
}
/** Arguments de l'installeur NSIS : silencieux, mise à jour sur place, puis relance de l'application. */
const SILENT_INSTALL = ['/S', '--updated', '--force-run']

/** Hauteur de la barre de titre, identique à `--titlebar-h` dans styles.css. */
const TITLEBAR_HEIGHT = 38

let mainWindow: BrowserWindow | null = null
let quitting = false
let tray: AppTray | null = null
let preferences: PreferencesStore | null = null
/** Lance le jeu demandé dans une ligne de commande (liste de raccourcis) ; vrai s'il y en avait un. */
let launchFromArgs: (argv: readonly string[]) => boolean = () => false
/** Capture connue de la dernière lecture (protocole jaquette://capture/<id>). */
let captureFile: (id: string) => CaptureFile | undefined = () => undefined
/** Journal de l'application (dossier « journaux » de ses données), créé au démarrage. */
let appLog: AppLog | null = null

// Une erreur que rien n'a rattrapée est notée au journal, sans la boîte d'erreur d'Electron.
process.on('uncaughtException', (err) => void appLog?.error('application', err))
process.on('unhandledRejection', (reason) => void appLog?.error('application', reason))

/** Messages de Chromium sans intérêt : une image absente du CDN, que l'interface remplace déjà. */
const CONSOLE_NOISE = /^(Failed to load resource|net::ERR_|Refused to load the image)/

function showWindow(): void {
  if (!mainWindow) createWindow(true)
  else {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  }
}

function quit(): void {
  quitting = true
  app.quit()
}

function createWindow(visible: boolean): void {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: '#08090b',
    title: APP_DISPLAY_NAME,
    autoHideMenuBar: true,
    icon: appIcon(),
    // Barre de titre dessinée par l'application, avec les vrais boutons de Windows 11 (ancrage au survol compris).
    titleBarStyle: 'hidden',
    // Boutons de Windows transparents : sur l'accueil, l'affiche du jeu passe dessous.
    titleBarOverlay: { color: '#00000000', symbolColor: '#d4d6dc', height: TITLEBAR_HEIGHT },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })

  // L'interface grandit avec la fenêtre (grand écran, fenêtre agrandie) ; les boutons de Windows suivent
  // la hauteur de la barre de titre agrandie.
  const win = mainWindow
  let zoom = 1
  const fitZoom = (): void => {
    if (win.isDestroyed() || win.isFullScreen()) return
    const [width, height] = win.getContentSize()
    const next = uiZoom(width, height)
    if (next === zoom && win.webContents.getZoomFactor() === next) return
    zoom = next
    win.webContents.setZoomFactor(next)
    win.setTitleBarOverlay({ color: '#00000000', symbolColor: '#d4d6dc', height: Math.round(TITLEBAR_HEIGHT * next) })
  }
  let fitTimer: NodeJS.Timeout | undefined
  const fitSoon = (): void => {
    clearTimeout(fitTimer)
    fitTimer = setTimeout(fitZoom, 120)
  }
  win.on('resize', fitSoon)
  win.on('maximize', fitZoom)
  win.on('unmaximize', fitZoom)
  win.webContents.on('did-finish-load', fitZoom)

  // Grand écran : plein écran et interface agrandie, lisible depuis un canapé.
  mainWindow.on('enter-full-screen', () => {
    mainWindow?.webContents.setZoomFactor(1.3)
    mainWindow?.webContents.send('fullscreen:changed', true)
  })
  mainWindow.on('leave-full-screen', () => {
    zoom = 0
    fitZoom()
    mainWindow?.webContents.send('fullscreen:changed', false)
  })

  mainWindow.once('ready-to-show', () => {
    if (visible) mainWindow?.show()
  })
  mainWindow.on('closed', () => {
    mainWindow = null
    // Le lanceur rapide reste ouvert en coulisse : sans zone de notification, c'est ici que l'application s'arrête.
    if (!tray?.active) quit()
  })

  // Avec la zone de notification, fermer la fenêtre la cache seulement : la mesure du temps de jeu continue.
  mainWindow.on('close', (event) => {
    if (quitting || !tray?.active) return
    event.preventDefault()
    mainWindow?.hide()
    void preferences?.get().then(async (prefs) => {
      if (prefs.trayHintShown) return
      tray?.notify(
        t('L’application reste ouverte'),
        IS_LINUX
          ? t('Elle continue dans la zone de notification pour suivre tes parties et tes amis. Clic droit sur son icône pour la quitter.')
          : t('Elle continue dans la zone de notification pour mesurer le temps de jeu Battle.net et Ubisoft Connect. Clic droit sur son icône pour la quitter.')
      )
      await preferences?.update({ trayHintShown: true })
    })
  })

  // Aucune navigation ni fenêtre secondaire : l'application ne doit afficher que sa propre page.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  // Les erreurs JavaScript de l'interface vont au journal.
  mainWindow.webContents.on('console-message', (event) => {
    if (event.level !== 'error' || CONSOLE_NOISE.test(event.message)) return
    const where = event.sourceId ? ` (${event.sourceId.split('/').pop()}:${event.lineNumber})` : ''
    void appLog?.write('erreur', 'interface', `${event.message}${where}`)
  })
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault())

  if (isDev) mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL!)
  else mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
}

async function launch(spec: LaunchSpec): Promise<LaunchResult> {
  try {
    if (spec.kind === 'uri') {
      await shell.openExternal(spec.uri)
    } else {
      await new Promise<void>((resolve, reject) => {
        const child = spawn(spec.exe, spec.args, { detached: true, stdio: 'ignore', windowsHide: false })
        child.once('error', reject)
        child.once('spawn', () => {
          child.unref()
          resolve()
        })
      })
    }
    return { ok: true }
  } catch (err) {
    void appLog?.warn('lancement', err)
    return { ok: false, error: launchError(spec, err) }
  }
}

function setup(): void {
  const userData = app.getPath('userData')
  const log = new AppLog(join(userData, 'journaux'))
  appLog = log
  void log.info('démarrage', `${APP_DISPLAY_NAME} ${app.getVersion()} (Electron ${process.versions.electron}, Windows ${release()})`)
  if (app.isPackaged) {
    const removed = removeStaleShortcuts(join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'), {
      readShortcutLink: (path) => shell.readShortcutLink(path),
      unlink: (path) => unlinkSync(path)
    })
    if (removed.length) void log.info('démarrage', `Raccourcis périmés retirés du menu Démarrer : ${removed.join(', ')}`)
  }

  /**
   * Comme `ipcMain.handle`, en notant au journal les exceptions et les échecs rendus à l'interface
   * (`{ ok: false, error }`) : c'est là qu'on cherchera pourquoi un jeu ne s'est pas lancé.
   */
  const handle = (channel: string, listener: Parameters<typeof ipcMain.handle>[1]): void =>
    ipcMain.handle(channel, async (event, ...args) => {
      try {
        const result: unknown = await listener(event, ...args)
        if (result && typeof result === 'object') {
          const error = 'error' in result && typeof result.error === 'string' ? result.error : null
          if ('ok' in result && result.ok === false && error) void log.write('avertissement', channel, error)
          // Services relus régulièrement (état du monde, amis, souhaits) : noté quand la panne commence et quand elle cesse.
          if ('state' in result) void log.change(channel, 'avertissement', result.state === 'error' ? error : null)
        }
        return result
      } catch (err) {
        void log.error(channel, err)
        throw err
      }
    })

  app.on('render-process-gone', (_event, _contents, details) => {
    void log.write('erreur', 'interface', `La page s'est arrêtée (${details.reason}, code ${details.exitCode}).`)
  })
  app.on('child-process-gone', (_event, details) => {
    if (details.reason !== 'clean-exit') void log.write('avertissement', 'processus', `${details.type} arrêté (${details.reason}, code ${details.exitCode}).`)
  })
  ipcMain.on('log:renderer-error', (_event, message: unknown) => {
    if (typeof message === 'string') void log.write('erreur', 'interface', message.slice(0, 4000))
  })
  // L'écran de secours recharge la page par ici : « will-navigate » bloque toute navigation lancée par la page.
  ipcMain.on('window:reload', (event) => {
    void log.info('interface', 'Page rechargée depuis l’écran de secours.')
    event.sender.reload()
  })
  handle('log:info', () => log.summary())
  // Le fichier existe toujours : la ligne de démarrage l'a créé.
  handle('log:open', async () => {
    await log.summary()
    await shell.openPath(log.file)
  })
  const cipher: Cipher = {
    isAvailable: () => encryptionAvailable(),
    encrypt: (text) => safeStorage.encryptString(text),
    decrypt: (data) => safeStorage.decryptString(data)
  }
  const fetchFn = (url: string, init?: RequestInit): Promise<Response> => net.fetch(url, init)
  const steamAccounts = new SteamAccountStore(join(userData, 'compte-steam.json'), cipher)
  const gameDetails = new SteamGameDetails(fetchFn, async () => {
    const stored = await steamAccounts.get().catch(() => null)
    return stored ? { apiKey: stored.apiKey, steamId: stored.steamId } : null
  })
  const steamOnline = new SteamOnline(
    steamAccounts,
    join(userData, 'cache-steam.json'),
    fetchFn,
    () => encryptionAvailable()
  )

  // Les changements de présence des amis Epic arrivent en direct : l'interface est prévenue, au plus une fois par seconde.
  let friendsTimer: ReturnType<typeof setTimeout> | null = null
  const notifyFriends = (): void => {
    friendsTimer ??= setTimeout(() => {
      friendsTimer = null
      mainWindow?.webContents.send('friends:changed')
    }, 1000)
  }
  let epicOnline: EpicOnline | null = null
  const presence = new EpicPresence(
    () => epicOnline?.tokens().catch(() => null) ?? Promise.resolve(null),
    (url, protocol) => new WebSocket(url, protocol) as unknown as SocketLike,
    notifyFriends
  )
  epicOnline = new EpicOnline(
    new EncryptedJsonStore<EpicTokens>(join(userData, 'compte-epic.bin'), cipher),
    join(userData, 'cache-epic.json'),
    fetchFn,
    () => encryptionAvailable(),
    presence
  )
  const epic = epicOnline
  void epic.startPresence()
  app.on('before-quit', () => presence.stop())

  const sendUpdate = (update: GameUpdate): void => mainWindow?.webContents.send('library:update', update)
  const playtime = new PlaytimeTracker(join(userData, 'temps-de-jeu.json'), processProbe, (gameId, measured) =>
    sendUpdate({ gameId, changes: { playtimeMinutes: Math.round(measured.seconds / 60), lastPlayed: measured.lastPlayed } })
  )
  playtime.start()
  app.on('before-quit', () => playtime.stop())

  let onPlayingChanged: (gameIds: string[]) => void = () => {}
  const nowPlaying = new NowPlayingService(processProbe, steamRunning, (entries) => {
    mainWindow?.webContents.send('now-playing:changed', entries)
    onPlayingChanged(entries.map((e) => e.gameId))
  })
  const history = new PlayHistoryStore(join(userData, 'historique-jeu.json'))
  nowPlaying.onTick((ids, at) => void history.record(ids, at))
  // Mode télé : quand une partie se termine, Relais revient au premier plan, comme une console.
  let lastPlaying = new Set<string>()
  nowPlaying.onTick((ids) => {
    const before = lastPlaying
    lastPlaying = new Set(ids)
    if (!mainWindow || !shouldReturnToTv(before, ids, mainWindow.isFullScreen(), mainWindow.isFocused())) return
    showWindow()
    app.focus({ steal: true })
  })
  app.on('before-quit', () => history.flushSync())
  handle('history:get', () => history.get())
  nowPlaying.start()
  app.on('before-quit', () => nowPlaying.stop())
  handle('now-playing:get', () => nowPlaying.get())

  // Jeux Ubisoft Connect vendus aussi sur Steam : correspondances gardées pour leurs images.
  const ubisoftSteam = new SteamMatch(join(userData, 'ubisoft-sur-steam.json'), fetchFn)
  const library = new LibraryService(sendUpdate, steamOnline, epic, playtime, nowPlaying, ubisoftSteam)
  const prefs = new PreferencesStore(join(userData, 'preferences.json'))
  preferences = prefs
  tray = new AppTray(showWindow, quit)
  const quickLauncher = new QuickLauncher(isDev ? process.env.ELECTRON_RENDERER_URL! : null, join(__dirname, '../preload/index.js'))
  app.on('will-quit', () => quickLauncher.destroy())
  let lastPrefs: Preferences = { ...DEFAULT_PREFERENCES }
  const applySystemPreferences = (p: Preferences): void => {
    lastPrefs = p
    // Langue : le processus principal (notifications, menus, messages d'erreur) suit le choix des réglages.
    const lang = resolveLanguage(p.language, app.getLocale())
    if (lang !== language()) {
      setLanguage(lang)
      tray?.relabel()
      quickLauncher.reload()
      void updateJumpList()
    }
    tray?.set(p.closeToTray)
    if (quickLauncher.enabled !== p.quickLauncher) quickLauncher.enable(p.quickLauncher)
    // Le démarrage avec le système n'a de sens que pour la version installée. Sous Linux, l'AppImage
    // donne son propre chemin (APPIMAGE) : c'est lui qu'on lance, pas le programme décompressé.
    if (app.isPackaged && IS_LINUX) void setLinuxAutostart(p.startWithWindows, process.env.APPIMAGE ?? process.execPath, [AT_LOGIN]).catch(() => {})
    else if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: p.startWithWindows, args: [AT_LOGIN] })
  }
  void prefs.get().then(applySystemPreferences)

  // Clic droit sur l'icône de la barre des tâches : les derniers jeux joués, lançables directement.
  const updateJumpList = async (): Promise<void> => {
    const snapshot = library.snapshot()
    if (!app.isPackaged || process.platform !== 'win32' || !snapshot) return
    const hidden = new Set((await prefs.get()).hidden)
    const items = recentGames(snapshot.games, hidden).map((g) => {
      const icon = library.iconSource(g.id)
      return {
        type: 'task' as const,
        title: g.name,
        description: t('Lancer {jeu}', { jeu: g.name }),
        program: process.execPath,
        args: `${LAUNCH_ARG}${g.id}`,
        iconPath: icon && /\.(exe|ico)$/i.test(icon) ? icon : process.execPath,
        iconIndex: 0
      }
    })
    try {
      app.setJumpList(items.length > 0 ? [{ type: 'custom', name: t('Joués récemment'), items }] : null)
    } catch {
      // Liste refusée par Windows (icône illisible, par exemple) : on garde la précédente.
    }
  }
  library.onScanned(() => void updateJumpList())
  // Une plateforme illisible ou un compte en panne : noté au journal quand l'état change, pas à chaque actualisation.
  library.onScanned((lib) => {
    for (const [platform, status] of Object.entries(lib.platforms)) {
      void log.change(`bibliothèque ${platform}`, 'erreur', status.error)
      const online = status.online
      const problem = online?.state === 'error' ? online.error : online?.state === 'ok' && online.stale ? online.warning : null
      void log.change(`compte ${platform}`, 'avertissement', problem)
    }
  })
  onPlayingChanged = (gameIds) => {
    library.markPlayed(gameIds)
    void updateJumpList()
  }

  launchFromArgs = (argv) => {
    const gameId = launchRequest(argv)
    if (!gameId) return false
    void library.current().then(() => {
      const spec = library.launchSpec(gameId)
      const game = library.game(gameId)
      const missing = game ? missingFolderError(game) : null
      // Lancé depuis la barre des tâches, sans fenêtre : l'explication passe par une notification.
      if (missing) {
        void log.write('avertissement', 'liste de raccourcis', missing)
        notify(game!.name, missing)
      } else if (spec) void launch(spec)
    })
    return true
  }

  const localSteamId = async (): Promise<string | null> =>
    detectLocalSteamId(library.steamRoot ?? (IS_LINUX ? findLinuxSteam() : ((await readWindowsInfo().catch(() => null))?.steamPath ?? null)))

  handle('preferences:get', () => prefs.get())
  handle('preferences:set', async (_event, changes: unknown) => {
    const next = await prefs.update(changes)
    applySystemPreferences(next)
    void updateJumpList()
    return next
  })
  handle('app:info', async (): Promise<AppInfo> => {
    await playtime.load()
    return { version: app.getVersion(), packaged: app.isPackaged, playtimeSince: playtime.since, quickLauncher: quickLauncher.status }
  })

  handle('library:get', () => library.scan())

  handle('game:launch', (_event, gameId: unknown): Promise<LaunchResult> | LaunchResult => {
    const spec = typeof gameId === 'string' ? library.launchSpec(gameId) : undefined
    if (!spec) return { ok: false, error: t('Jeu introuvable. Actualise la bibliothèque.') }
    const game = library.game(gameId as string)
    const missing = game ? missingFolderError(game) : null
    if (missing) return { ok: false, error: missing }
    return launch(spec)
  })

  handle('game:open-folder', async (_event, gameId: unknown): Promise<LaunchResult> => {
    const game = typeof gameId === 'string' ? library.game(gameId) : undefined
    if (!game?.installPath) return { ok: false, error: t('Dossier inconnu. Actualise la bibliothèque.') }
    const missing = missingFolderError(game)
    if (missing) return { ok: false, error: missing }
    const error = await shell.openPath(game.installPath)
    return error ? { ok: false, error } : { ok: true }
  })

  // Aucune plateforme ne laisse une autre application désinstaller à sa place : on ouvre la sienne.
  handle('game:uninstall', (_event, gameId: unknown): Promise<LaunchResult> | LaunchResult => {
    const game = typeof gameId === 'string' ? library.game(gameId) : undefined
    if (!game?.installed) return { ok: false, error: t('Ce jeu n’est pas installé.') }
    if (game.platform === 'steam') {
      const appId = game.id.slice('steam:'.length)
      if (!/^\d+$/.test(appId)) return { ok: false, error: t('Jeu Steam inconnu.') }
      return launch({ kind: 'uri', uri: `steam://uninstall/${appId}` })
    }
    // Sous Linux, les jeux hors Steam viennent de Heroic ou de Lutris : c'est là qu'on les désinstalle.
    if (IS_LINUX) {
      const spec = library.launchSpec(game.id)
      const manager = spec?.kind === 'uri' && spec.uri.startsWith('heroic://') ? 'Heroic' : 'Lutris'
      return { ok: false, error: t('Sous Linux, ce jeu se désinstalle depuis {app}.', { app: manager }) }
    }
    if (game.platform === 'epic') return launch({ kind: 'uri', uri: 'com.epicgames.launcher://store/library' })
    if (game.platform === 'ubisoft') {
      // L'adresse même que Windows utilise pour désinstaller : Ubisoft Connect demande confirmation.
      const id = game.id.slice('ubisoft:'.length)
      if (!/^\d+$/.test(id)) return { ok: false, error: t('Jeu Ubisoft inconnu.') }
      return launch({ kind: 'uri', uri: `uplay://uninstall/${id}` })
    }
    const battlenet = library.battlenetLauncher
    if (!battlenet) return { ok: false, error: t('Battle.net n’est pas installé sur ce PC.') }
    return launch(battlenet)
  })

  handle('launcher:games', async () => {
    const [current, p] = await Promise.all([library.current(), prefs.get()])
    const hidden = new Set(p.hidden)
    return current.games
      .filter((g) => g.installed && !hidden.has(g.id))
      .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || a.name.localeCompare(b.name, locale()))
  })
  handle('launcher:launch', (_event, gameId: unknown): Promise<LaunchResult> | LaunchResult => {
    const spec = typeof gameId === 'string' ? library.launchSpec(gameId) : undefined
    if (!spec) return { ok: false, error: t('Jeu introuvable.') }
    const game = library.game(gameId as string)
    const missing = game ? missingFolderError(game) : null
    if (missing) return { ok: false, error: missing }
    quickLauncher.hide()
    return launch(spec)
  })
  ipcMain.on('launcher:hide', () => quickLauncher.hide())
  ipcMain.on('launcher:resize', (_event, height: unknown) => {
    if (typeof height === 'number') quickLauncher.resize(height)
  })

  const openStorePage = (url: string): void => {
    if (url.startsWith('https://store.epicgames.com/')) void shell.openExternal(url)
  }
  const epicFree = new EpicFreeGames(
    join(userData, 'jeux-gratuits-epic.json'),
    fetchFn,
    (game) => {
      // Option coupée : le jeu compte comme signalé, pour ne pas tout annoncer d'un coup si on la rallume.
      if (!lastPrefs.notifyEpicFree) return true
      // Date écrite au moment de la notification, dans la langue de l'interface.
      const until = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(game.end)
      return notify(t('Gratuit sur Epic Games'), t('{jeu}, à récupérer jusqu’au {date}.', { jeu: game.title, date: until }), () =>
        openStorePage(game.url)
      )
    },
    (games) => mainWindow?.webContents.send('epic-free:changed', games)
  )
  // Les préférences sont lues avant le premier relevé (le cache de préférences est en mémoire).
  void prefs.get().then(() => epicFree.start())
  app.on('before-quit', () => epicFree.stop())
  handle('epic-free:get', () => epicFree.get())
  handle('epic-free:open', (_event, id: unknown) => {
    const game = typeof id === 'string' ? epicFree.find(id) : undefined
    if (game) openStorePage(game.url)
  })

  handle('disk:drives', async () => {
    const roots = [
      ...new Set(
        (library.snapshot()?.games ?? [])
          .filter((g) => g.installed && g.installPath && /^[a-z]:\\/i.test(g.installPath))
          .map((g) => g.installPath!.slice(0, 3).toUpperCase())
      )
    ].sort()
    const drives = await Promise.all(
      roots.map(async (root) => {
        try {
          const s = await statfs(root)
          return { root, totalBytes: s.blocks * s.bsize, freeBytes: s.bavail * s.bsize }
        } catch {
          return null
        }
      })
    )
    return drives.filter((d) => d !== null)
  })

  handle('ubisoft:open', (): Promise<LaunchResult> | LaunchResult => {
    const ubisoft = library.ubisoftLauncher
    if (!ubisoft) return { ok: false, error: t('Ubisoft Connect n’est pas installé sur ce PC.') }
    return launch(ubisoft)
  })

  handle('battlenet:friends', (): Promise<LaunchResult> | LaunchResult => {
    const battlenet = library.battlenetLauncher
    if (!battlenet) return { ok: false, error: t('Battle.net n’est pas installé sur ce PC.') }
    return launch(battlenet)
  })

  handle('steam:account', async () => steamOnline.account(await localSteamId()))
  handle('steam:save', async (_event, input: SteamAccountInput) => steamOnline.save(input, await localSteamId()))
  handle('steam:remove', async () => steamOnline.remove(await localSteamId()))
  handle('steam:profile', async (_event, force: unknown) => steamOnline.profile(force === true))

  // Image et fond du profil choisis par l'utilisateur : copiés dans le dossier de Relais, servis par jaquette://profil/.
  const profileMediaDir = join(userData, 'profil')
  const usedProfileMedia = (p: Preferences): string[] =>
    [p.profile.avatar.kind === 'fichier' ? p.profile.avatar.file : null, p.profile.backdropFile].filter((f): f is string => !!f)
  void prefs.get().then((p) => pruneProfileMedia(profileMediaDir, usedProfileMedia(p)))
  handle('profile:pick-media', async (_event, slot: unknown): Promise<PickMediaResult> => {
    if ((slot !== 'avatar' && slot !== 'fond') || !mainWindow) return null
    const choice = await dialog.showOpenDialog(mainWindow, {
      title: slot === 'avatar' ? t('Image de profil') : t('Fond du profil'),
      defaultPath: app.getPath('pictures'),
      filters: mediaFilters(),
      properties: ['openFile']
    })
    if (choice.canceled || !choice.filePaths[0]) return null
    return importProfileMedia(choice.filePaths[0], slot, profileMediaDir, usedProfileMedia(await prefs.get()))
  })
  handle('epic:account', () => epic.account())
  handle('epic:login', async (): Promise<EpicLoginResult> => {
    const code = await openEpicLogin(mainWindow)
    if (!code) return { ok: false, cancelled: true }
    return epic.login(code)
  })
  handle('epic:login-code', (_event, code: unknown) => epic.login(code))
  handle('epic:remove', () => epic.remove())

  handle('friends:get', async (_event, force: unknown): Promise<FriendsOverview> => {
    const [steam, epicFriends] = await Promise.all([steamOnline.friends(force === true), epic.friends(force === true)])
    return { steam, epic: epicFriends }
  })

  const friendWatcher = new FriendWatcher(
    { steam: () => steamOnline.friends(), epic: () => epic.friends() },
    () => ({ mode: lastPrefs.friendAlerts, followed: lastPrefs.followedFriends }),
    (launches) => {
      const { title, body } = launchMessage(launches)
      notify(title, body, () => {
        showWindow()
        mainWindow?.webContents.send('show-view', 'friends')
      })
    }
  )
  friendWatcher.start()
  app.on('before-quit', () => friendWatcher.stop())

  handle('friends:chat', (_event, friendId: unknown): Promise<LaunchResult> | LaunchResult => {
    if (typeof friendId !== 'string' || !STEAM_ID64.test(friendId)) return { ok: false, error: t('Ami inconnu.') }
    return launch({ kind: 'uri', uri: `steam://friends/message/${friendId}` })
  })

  // Installeurs téléchargés : ceux d'une version déjà installée n'ont plus d'utilité. On attend que
  // l'installeur qui vient de relancer l'application se soit fermé.
  const updateDownloads = join(userData, 'mise-a-jour')
  setTimeout(() => void cleanDownloads(updateDownloads, app.getVersion()), 60_000)
  const updater = new UpdateService(
    updateSource(updateDownloads, fetchFn),
    app.getVersion(),
    (status: UpdateStatus) => mainWindow?.webContents.send('update:changed', status),
    Date.now,
    IS_LINUX ? 'linux' : 'win32'
  )
  updater.start(UPDATE_INTERVAL, 5_000)
  app.on('before-quit', () => updater.stop())
  handle('update:get', (_event, force: unknown) => (force === true ? updater.check() : updater.get()))
  handle('update:install', async (): Promise<LaunchResult> => {
    const ready = await updater.prepare()
    if (!ready.ok) return ready
    if (IS_LINUX) {
      const appImage = process.env.APPIMAGE
      try {
        if (!appImage) throw new Error('APPIMAGE')
        await replaceAppImage(ready.installer, appImage)
      } catch (err) {
        const error = t('La nouvelle version n’a pas pu remplacer l’ancienne\u00a0: {erreur}', { erreur: err instanceof Error ? err.message : String(err) })
        updater.failed(error)
        return { ok: false, error }
      }
      // La nouvelle AppImage est en place : Relais redémarre dessus. `app.relaunch` ne convient pas ici
      // (son programme d'aide vit dans l'image montée, qui disparaît à la fermeture) : un petit shell
      // attend la fin de ce processus, puis lance la nouvelle AppImage. Chemin et numéro passent en arguments.
      spawn('/bin/sh', ['-c', RELAUNCH_SCRIPT, 'relais', String(process.pid), appImage], {
        detached: true,
        stdio: 'ignore',
        cwd: homedir(),
        env: cleanAppImageEnv(process.env)
      }).unref()
      setTimeout(quit, 400)
      return { ok: true }
    }
    const started = await launch({ kind: 'exec', exe: ready.installer, args: SILENT_INSTALL })
    if (!started.ok) {
      updater.failed(t('L’installeur n’a pas pu démarrer\u00a0: {erreur}', { erreur: started.error }))
      return started
    }
    // L'installeur attend que l'application soit fermée ; il la relance une fois la copie terminée.
    setTimeout(quit, 400)
    return { ok: true }
  })

  handle('game:details', async (_event, gameId: unknown): Promise<GameDetails | null> => {
    const appId = typeof gameId === 'string' && gameId.startsWith('steam:') ? gameId.slice('steam:'.length) : null
    return appId ? gameDetails.get(appId) : null
  })
  handle('game:trailer', async (_event, appId: unknown): Promise<string | null> => {
    return typeof appId === 'string' && /^\d{1,10}$/.test(appId) ? gameDetails.trailer(appId) : null
  })
  handle('game:page', async (_event, gameId: unknown): Promise<GamePageInfo | null> => {
    const appId = typeof gameId === 'string' && gameId.startsWith('steam:') ? gameId.slice('steam:'.length) : null
    return appId ? gameDetails.page(appId) : null
  })
  handle('game:news', async (_event, gameId: unknown, index: unknown) => {
    const appId = typeof gameId === 'string' && gameId.startsWith('steam:') ? gameId.slice('steam:'.length) : null
    const i = Number.isInteger(index) && (index as number) >= 0 && (index as number) < 20 ? (index as number) : 0
    const url = appId ? gameDetails.newsUrl(appId, i) : null
    if (url) await shell.openExternal(url)
  })

  // Liste de souhaits Steam : soldes du moment, et une notification pour chaque nouvelle solde.
  const wishlist = new SteamWishlist(
    fetchFn,
    async () => {
      const stored = await steamAccounts.get().catch(() => null)
      return stored ? { apiKey: stored.apiKey, steamId: stored.steamId } : null
    },
    join(userData, 'souhaits-steam.json'),
    (items) => {
      const [first] = items
      const title =
        items.length === 1
          ? t('{jeu} est en solde', { jeu: first.name })
          : tn(items.length, '{n} jeu de ta liste de souhaits est en solde', '{n} jeux de ta liste de souhaits sont en solde')
      const body =
        items.length === 1
          ? first.price
            ? t('-{n} %, {prix} sur Steam.', { n: first.discount, prix: first.price })
            : t('-{n} % sur Steam.', { n: first.discount })
          : items
              .slice(0, 3)
              .map((i) => t('{jeu} (-{n} %)', { jeu: i.name, n: i.discount }))
              .join(', ')
      notify(title, body, () => {
        showWindow()
        mainWindow?.webContents.send('show-view', 'home')
      })
    },
    () => lastPrefs.wishlistAlerts
  )
  wishlist.start()
  app.on('before-quit', () => wishlist.stop())
  handle('wishlist:get', (_event, force: unknown) => wishlist.get(force === true))
  handle('wishlist:open', async (_event, appId: unknown) => {
    if (typeof appId === 'string' && /^\d+$/.test(appId)) await launch({ kind: 'uri', uri: `steam://store/${appId}` })
  })
  handle('friends:common', (_event, friendId: unknown): Promise<CommonGamesResult> | CommonGamesResult => {
    if (typeof friendId !== 'string' || !STEAM_ID64.test(friendId)) return { state: 'error', error: t('Ami inconnu.') }
    return steamOnline.commonGames(friendId)
  })

  // Sauvegarde quotidienne des réglages et de l'historique (jamais des comptes).
  const backups = new BackupStore(userData)
  const runBackup = (): void => void backups.daily().catch(() => undefined)
  setTimeout(runBackup, 30_000)
  const backupTimer = setInterval(runBackup, 6 * 60 * 60 * 1000)
  app.on('before-quit', () => clearInterval(backupTimer))
  handle('backup:list', () => backups.list())
  handle('backup:restore', async (_event, id: unknown) => {
    if (typeof id !== 'string' || !(await backups.restore(id))) return false
    // Redémarrage immédiat, sans réécrire les fichiers qui viennent d'être remis en place.
    app.relaunch()
    app.exit(0)
    return true
  })

  // « Ton jeu est prêt » : fin d'une installation ou d'une mise à jour Steam.
  const downloads = new SteamDownloadWatcher(
    () => library.steamRoot,
    (game) => {
      if (!lastPrefs.downloadAlerts) return
      const gameId = `steam:${game.appId}`
      notify(
        t('{jeu} est prêt', { jeu: game.name }),
        game.kind === 'install' ? t('Installation terminée\u00a0: clique pour jouer.') : t('Mise à jour terminée\u00a0: clique pour jouer.'),
        () => {
          void library.scan().then(() => {
            const spec = library.launchSpec(gameId)
            if (spec) void launch(spec)
          })
        }
      )
    }
  )
  downloads.start()
  app.on('before-quit', () => downloads.stop())

  // Bilan de la semaine, le dimanche soir.
  const recap = new WeeklyRecap(
    join(userData, 'bilan-semaine.json'),
    () => lastPrefs.weeklyRecap,
    () => history.get(),
    (gameId) => library.game(gameId)?.name ?? null,
    (title, body) =>
      notify(title, body, () => {
        showWindow()
        mainWindow?.webContents.send('show-view', 'stats')
      })
  )
  recap.start()
  app.on('before-quit', () => recap.stop())

  // Rappel de pause : un par palier de jeu d'affilée (réglable, désactivable).
  const reminded = new Map<string, number>()
  let breakCount = 0
  nowPlaying.onTick(() => {
    for (const due of breaksDue(nowPlaying.get(), Date.now(), lastPrefs.breakReminder, reminded)) {
      const name = library.game(due.gameId)?.name
      if (!name || lastPrefs.hidden.includes(due.gameId)) continue
      const { title, body } = breakMessage(name, due.minutes, breakCount++)
      notify(title, body)
    }
  })

  // Captures d'écran : relues au plus toutes les deux minutes (ou à la demande).
  let captures: { at: number; list: CaptureFile[]; byId: Map<string, CaptureFile> } | null = null
  let scanningCaptures: Promise<CaptureFile[]> | null = null
  const loadCaptures = async (force = false): Promise<CaptureFile[]> => {
    if (captures && !force && Date.now() - captures.at < 120_000) return captures.list
    scanningCaptures ??= (async () => {
      const lib = await library.current()
      const list = await scanCaptures({
        steamRoot: library.steamRoot,
        videosDir: app.getPath('videos'),
        documentsDir: app.getPath('documents'),
        picturesDir: app.getPath('pictures'),
        games: lib.games
      })
      captures = { at: Date.now(), list, byId: new Map(list.map((c) => [c.id, c])) }
      return list
    })().finally(() => (scanningCaptures = null))
    return scanningCaptures
  }
  captureFile = (id) => captures?.byId.get(id)
  handle('captures:get', async (_event, force: unknown) => (await loadCaptures(force === true)).map(publicCapture))
  handle('captures:show', (_event, id: unknown) => {
    const c = typeof id === 'string' ? captures?.byId.get(id) : undefined
    if (c) shell.showItemInFolder(c.file)
  })
  handle('captures:copy', async (_event, id: unknown) => {
    const c = typeof id === 'string' ? captures?.byId.get(id) : undefined
    if (!c) return false
    const image = nativeImage.createFromPath(c.file)
    if (image.isEmpty()) return false
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(image.toPNG())], { type: 'image/png' }) })])
    return true
  })

  // Bilan de l'année enregistré en image : une zone de la fenêtre, là où l'utilisateur le choisit.
  handle('recap:save-image', async (_event, rect: unknown, year: unknown) => {
    const r = rect as { x?: unknown; y?: unknown; width?: unknown; height?: unknown } | null
    const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0)
    if (!mainWindow || !r || n(r.width) < 10 || n(r.height) < 10 || !Number.isInteger(year)) return null
    const image = await mainWindow.webContents.capturePage({ x: n(r.x), y: n(r.y), width: n(r.width), height: n(r.height) })
    const choice = await dialog.showSaveDialog(mainWindow, {
      title: t('Enregistrer le bilan'),
      defaultPath: join(app.getPath('pictures'), t('Relais - bilan {annee}.png', { annee: year as number })),
      filters: [{ name: t('Image PNG'), extensions: ['png'] }]
    })
    if (choice.canceled || !choice.filePath) return null
    await writeFile(choice.filePath, image.toPNG())
    shell.showItemInFolder(choice.filePath)
    return choice.filePath
  })

  // Couleur d'ambiance : seulement les images locales de Steam et celles des CDN déjà autorisés pour les jaquettes.
  const colors = new Map<string, string | null>()
  handle('art:color', async (_event, url: unknown): Promise<string | null> => {
    if (typeof url !== 'string' || url.length > 2000) return null
    if (colors.has(url)) return colors.get(url) ?? null
    let color: string | null = null
    try {
      let image: Electron.NativeImage | null = null
      if (url.startsWith('jaquette://')) {
        const file = localArtworkFile(url)
        if (file) image = nativeImage.createFromPath(file)
      } else if (artHostAllowed(url)) {
        const res = await net.fetch(url, { signal: AbortSignal.timeout(12_000) })
        if (res.ok) image = nativeImage.createFromBuffer(Buffer.from(await res.arrayBuffer()))
      }
      if (image && !image.isEmpty()) color = ambientColor(image.resize({ width: 32 }).toBitmap())
    } catch {
      color = null
    }
    colors.set(url, color)
    return color
  })

  handle('game:focus', async (_event, gameId: unknown): Promise<LaunchResult> => {
    const game = typeof gameId === 'string' ? library.game(gameId) : undefined
    if (!game?.installPath) return { ok: false, error: t('Dossier du jeu inconnu.') }
    const result = await focusGameWindow(game.installPath)
    if (result === 'ok') return { ok: true }
    // Sous Linux, aucun moyen commun d'activer la fenêtre d'un autre programme : Relais se réduit,
    // ce qui laisse réapparaître le jeu en dessous.
    if (result === 'unsupported') {
      mainWindow?.minimize()
      return { ok: true }
    }
    return { ok: false, error: result === 'not-found' ? t('La fenêtre du jeu est introuvable.') : t('Windows a refusé de passer au jeu.') }
  })

  ipcMain.on('app:quit', () => quit())
  handle('window:is-fullscreen', () => mainWindow?.isFullScreen() ?? false)
  handle('window:fullscreen', (_event, on: unknown) => {
    mainWindow?.setFullScreen(on === true)
    return mainWindow?.isFullScreen() ?? false
  })

  handle('external:open', async (_event, page: unknown) => {
    const url = EXTERNAL_PAGES[page as ExternalPage]
    if (url) await shell.openExternal(url)
  })

  /** Fichier du cache de Steam derrière jaquette://steam/<id>, jaquette://steam-hero/<id> (image de fond), jaquette://steam-logo/<id>. */
  const localArtworkFile = (address: string): string | null => {
    const url = new URL(address)
    const appId = url.pathname.replace(/^\//, '')
    if (url.hostname === 'lutris') {
      const database = library.lutrisDatabase
      return database ? lutrisCoverFile(database, appId) : null
    }
    const steamRoot = library.steamRoot
    const kind = ({ steam: 'capsule', 'steam-hero': 'hero', 'steam-logo': 'logo' } as const)[url.hostname as 'steam']
    return kind && steamRoot ? findLocalArtwork(steamRoot, appId, kind) : null
  }

  // Miniatures des captures : calculées par Windows (celles de Steam sont trop petites), gardées en mémoire.
  const minis = new Map<string, Buffer>()
  const serveJaquette = async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    if (url.hostname === 'profil') return serveProfileMedia(join(app.getPath('userData'), 'profil'), url.pathname.replace(/^\//, ''), request.headers.get('range'))
    if (url.hostname === 'capture' || url.hostname === 'capture-mini') {
      const capture = captureFile(url.pathname.replace(/^\//, ''))
      if (!capture) return new Response(null, { status: 404 })
      if (url.hostname === 'capture') return net.fetch(pathToFileURL(capture.file).toString())
      let mini = minis.get(capture.id)
      if (!mini) {
        try {
          mini = (await nativeImage.createThumbnailFromPath(capture.file, { width: 480, height: 270 })).toJPEG(84)
        } catch {
          return net.fetch(pathToFileURL(capture.thumb ?? capture.file).toString())
        }
        if (minis.size >= 600) minis.delete(minis.keys().next().value!)
        minis.set(capture.id, mini)
      }
      return new Response(new Uint8Array(mini), { headers: { 'content-type': 'image/jpeg' } })
    }
    const file = localArtworkFile(request.url)
    if (!file) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  }
  protocol.handle('jaquette', serveJaquette)
  // Le lanceur rapide a sa propre session (voir launcherWindow.ts) : il lui faut aussi les jaquettes.
  session.fromPartition(LAUNCHER_PARTITION).protocol.handle('jaquette', serveJaquette)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  // Un raccourci de la barre des tâches lance son jeu sans ouvrir la fenêtre.
  app.on('second-instance', (_event, argv) => {
    if (!launchFromArgs(argv)) showWindow()
  })

  app.whenReady().then(() => {
    // L'instance de développement a son propre identifiant : Windows ne la confond pas avec Relais installé.
    if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? APP_USER_MODEL_ID : DEV_APP_USER_MODEL_ID)
    // Langue de Windows en attendant les préférences (le choix des réglages s'applique dès leur lecture).
    setLanguage(resolveLanguage('auto', app.getLocale()))
    if (!isDev) Menu.setApplicationMenu(null)
    setup()
    // Au démarrage de Windows, la fenêtre reste cachée, sauf s'il n'y a pas d'icône pour l'ouvrir.
    const launched = launchFromArgs(process.argv)
    void preferences!.get().then((p) =>
      createWindow(!((process.argv.includes(AT_LOGIN) || launched) && p.closeToTray))
    )
  })

  app.on('before-quit', () => (quitting = true))
  // Fenêtre fermée sans zone de notification : l'application s'arrête.
  app.on('window-all-closed', () => {
    if (!tray?.active) app.quit()
  })
}
