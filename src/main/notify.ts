import { Notification } from 'electron'
import { appIcon } from './tray'

/**
 * Notification Windows de l'application. Un clic lance `onClick` (ouvrir une page, montrer la fenêtre).
 * Renvoie faux si Windows ne permet pas d'en afficher.
 */
export function notify(title: string, body: string, onClick?: () => void): boolean {
  if (!Notification.isSupported()) return false
  const n = new Notification({ title, body, icon: appIcon(), silent: false })
  if (onClick) n.on('click', onClick)
  n.show()
  return true
}
