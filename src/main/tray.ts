import { join } from 'node:path'
import { Menu, Notification, Tray, nativeImage, type NativeImage } from 'electron'
import { t } from '@shared/i18n'
import { APP_DISPLAY_NAME } from '@shared/types'

/** Icône de l'application, livrée dans `resources/` (voir `scripts/make-icon.mjs`) : .ico sous Windows, .png ailleurs. */
export function appIcon(): NativeImage {
  return nativeImage.createFromPath(join(__dirname, '../../resources', process.platform === 'win32' ? 'icon.ico' : 'icon.png'))
}

/**
 * Icône dans la zone de notification (Windows, ou bureau Linux qui en a une), présente seulement quand l'option
 * « garder l'application ouverte à la fermeture » est active.
 */
export class AppTray {
  private tray: Tray | null = null

  constructor(
    private readonly onOpen: () => void,
    private readonly onQuit: () => void
  ) {}

  get active(): boolean {
    return this.tray !== null
  }

  set(enabled: boolean): void {
    if (enabled && !this.tray) {
      // Sous Linux, l'image n'est pas réduite par le bureau : on lui donne la taille d'une icône de barre.
      this.tray = new Tray(process.platform === 'win32' ? appIcon() : appIcon().resize({ width: 32, height: 32, quality: 'best' }))
      this.tray.setToolTip(APP_DISPLAY_NAME)
      this.relabel()
      this.tray.on('click', this.onOpen)
    } else if (!enabled && this.tray) {
      this.tray.destroy()
      this.tray = null
    }
  }

  /** Menu du clic droit, dans la langue de l'interface (refait quand elle change). */
  relabel(): void {
    this.tray?.setContextMenu(
      Menu.buildFromTemplate([
        { label: t('Ouvrir la bibliothèque'), click: this.onOpen },
        { type: 'separator' },
        { label: t('Quitter'), click: this.onQuit }
      ])
    )
  }

  notify(title: string, content: string): void {
    if (!this.tray) return
    // Les bulles de la zone de notification n'existent que sous Windows : ailleurs, une notification du bureau.
    if (process.platform === 'win32') this.tray.displayBalloon({ title, content, iconType: 'none', icon: appIcon(), noSound: true })
    else if (Notification.isSupported()) new Notification({ title, body: content, icon: appIcon(), silent: true }).show()
  }
}
