import { BrowserWindow, session } from 'electron'
import { t } from '@shared/i18n'
import { LOGIN_REDIRECT_URL, LOGIN_URL } from './constants'

/** Session en mémoire seulement : aucun cookie Epic ne reste sur le disque après la connexion. */
const PARTITION = 'epic-login'

/**
 * Ouvre la page de connexion officielle d'Epic. L'utilisateur s'y connecte lui-même
 * (mot de passe, double authentification, captcha) : l'application n'en voit rien.
 * À la fin, Epic affiche une réponse JSON qui contient un code d'autorisation à usage
 * unique ; on le lit puis on ferme la fenêtre. Résout `null` si l'utilisateur ferme la fenêtre.
 */
export function openEpicLogin(parent: BrowserWindow | null): Promise<string | null> {
  const loginSession = session.fromPartition(PARTITION)
  // Une signature « Electron » dans l'agent utilisateur peut faire refuser la page de connexion.
  const userAgent = loginSession.getUserAgent().replace(/\s(Electron|centralisation[^\s]*)\/\S+/gi, '')

  const win = new BrowserWindow({
    parent: parent ?? undefined,
    modal: !!parent,
    width: 520,
    height: 780,
    minWidth: 420,
    minHeight: 560,
    title: t('Connexion à Epic Games'),
    autoHideMenuBar: true,
    backgroundColor: '#121212',
    webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, nodeIntegration: false }
  })
  win.webContents.setUserAgent(userAgent)

  // Connexion avec Google, Apple, Xbox… : ces fournisseurs s'ouvrent dans une fenêtre fille, isolée de la même façon.
  win.webContents.setWindowOpenHandler(({ url }) =>
    url.startsWith('https://')
      ? {
          action: 'allow',
          overrideBrowserWindowOptions: {
            parent: win,
            autoHideMenuBar: true,
            webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, nodeIntegration: false }
          }
        }
      : { action: 'deny' }
  )
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('https://')) event.preventDefault()
  })

  return new Promise((resolve) => {
    let done = false
    const finish = (code: string | null): void => {
      if (done) return
      done = true
      resolve(code)
      if (!win.isDestroyed()) win.close()
      void loginSession.clearStorageData()
    }

    win.on('closed', () => finish(null))
    win.webContents.on('did-finish-load', async () => {
      const url = win.webContents.getURL()
      if (!url.startsWith(LOGIN_REDIRECT_URL.split('?')[0])) return
      try {
        const text: string = await win.webContents.executeJavaScript('document.body ? document.body.innerText : ""', true)
        const data = JSON.parse(text) as { authorizationCode?: string | null }
        if (data.authorizationCode) finish(data.authorizationCode)
        // Sans code, l'utilisateur n'est pas encore connecté : on le renvoie sur la page de connexion.
        else void win.loadURL(LOGIN_URL)
      } catch {
        // Page inattendue : on la laisse affichée, l'utilisateur peut fermer la fenêtre.
      }
    })

    void win.loadURL(LOGIN_URL)
  })
}
