import { join } from 'node:path'
import { BrowserWindow, globalShortcut, screen } from 'electron'
import { t } from '@shared/i18n'
import type { QuickLauncherState } from '@shared/types'

/** Raccourcis essayés dans l'ordre : le premier qu'aucune autre application n'a pris est retenu. */
export const LAUNCHER_SHORTCUTS = ['Control+Alt+Space', 'Control+Shift+Space', 'Alt+Shift+Space', 'Control+Alt+J']

/** « Control+Alt+Space » → « Ctrl+Alt+Espace » (« Ctrl+Alt+Space » en anglais). */
export function shortcutLabel(accelerator: string): string {
  return accelerator.replace('Control', 'Ctrl').replace('Shift', t('Maj')).replace('Space', t('Espace'))
}
/** Session du lanceur rapide, en mémoire seulement (voir ensureWindow). */
export const LAUNCHER_PARTITION = 'lanceur'

const WIDTH = 640

/**
 * Petite fenêtre de recherche ouverte par-dessus tout avec un raccourci global (Ctrl+Alt+Espace s'il est libre). Elle est créée une fois,
 * puis seulement montrée et cachée : elle s'affiche ainsi sans délai. Elle se cache dès qu'elle perd le focus.
 */
export class QuickLauncher {
  private window: BrowserWindow | null = null
  private state: QuickLauncherState = { state: 'off' }
  private registered: string | null = null

  constructor(
    private readonly rendererUrl: string | null,
    private readonly preload: string
  ) {}

  /** Le nom du raccourci est écrit au moment de la lecture : il suit la langue de l'interface. */
  get status(): QuickLauncherState {
    return this.state.state === 'ok' && this.registered ? { state: 'ok', shortcut: shortcutLabel(this.registered) } : this.state
  }

  get enabled(): boolean {
    return this.state.state !== 'off'
  }

  /** Active ou coupe le raccourci ; si tous sont déjà pris par d'autres applications, le dit. */
  enable(on: boolean): void {
    if (this.registered) globalShortcut.unregister(this.registered)
    this.registered = null
    if (!on) {
      this.state = { state: 'off' }
      this.window?.hide()
      return
    }
    this.registered = LAUNCHER_SHORTCUTS.find((s) => globalShortcut.register(s, () => this.toggle())) ?? null
    this.state = this.registered ? { state: 'ok', shortcut: shortcutLabel(this.registered) } : { state: 'taken' }
    if (this.registered) this.ensureWindow()
  }

  toggle(): void {
    const win = this.ensureWindow()
    if (win.isVisible()) win.hide()
    else this.show()
  }

  hide(): void {
    this.window?.hide()
  }

  /** La page mesure son contenu : la fenêtre prend exactement cette hauteur, sans zone vide qui capterait les clics. */
  resize(height: number): void {
    const win = this.window
    if (!win || !Number.isFinite(height)) return
    const [, current] = win.getContentSize()
    const next = Math.max(60, Math.min(600, Math.round(height)))
    if (next !== current) win.setContentSize(WIDTH, next)
  }

  /** Recharge le lanceur (changement de langue). */
  reload(): void {
    if (this.window && !this.window.isDestroyed()) this.window.webContents.reload()
  }

  destroy(): void {
    if (this.registered) globalShortcut.unregister(this.registered)
    this.window?.destroy()
    this.window = null
  }

  private show(): void {
    const win = this.ensureWindow()
    // Sur l'écran où se trouve la souris, au premier tiers de la hauteur, comme une recherche système.
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    win.setPosition(Math.round(workArea.x + (workArea.width - WIDTH) / 2), Math.round(workArea.y + workArea.height * 0.22))
    win.webContents.send('launcher:shown')
    win.show()
    win.focus()
  }

  private ensureWindow(): BrowserWindow {
    if (this.window && !this.window.isDestroyed()) return this.window
    const win = new BrowserWindow({
      width: WIDTH,
      height: 72,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      backgroundColor: '#00000000',
      title: t('Lancer un jeu'),
      // Session à part : le zoom de Chromium vaut pour toute une origine, et la fenêtre principale s'agrandit
      // avec l'écran ; le lanceur, lui, garde sa taille.
      webPreferences: { preload: this.preload, contextIsolation: true, sandbox: true, nodeIntegration: false, partition: LAUNCHER_PARTITION }
    })
    win.setAlwaysOnTop(true, 'pop-up-menu')
    win.on('blur', () => win.hide())
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    if (this.rendererUrl) void win.loadURL(`${this.rendererUrl}#lanceur`)
    else void win.loadFile(join(__dirname, '../renderer/index.html'), { hash: 'lanceur' })
    this.window = win
    return win
  }
}
