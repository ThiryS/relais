import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { resolveLanguage, setLanguage } from '@shared/i18n'
import './styles.css'
import './glass.css'

// La même page sert la fenêtre principale et le lanceur rapide (Ctrl+Alt+Espace).
const launcher = window.location.hash === '#lanceur'
if (launcher) document.documentElement.classList.add('launcher-mode')

// La langue est fixée avant de charger les écrans : certains textes sont calculés dès leur chargement.
// Changer de langue dans les réglages recharge la page.
async function start(): Promise<void> {
  const prefs = await window.api.getPreferences().catch(() => null)
  const lang = resolveLanguage(prefs?.language ?? 'auto', navigator.language)
  setLanguage(lang)
  document.documentElement.lang = lang
  const [{ App }, { ErrorBoundary }, { QuickLauncher }] = await Promise.all([import('./App'), import('./ErrorBoundary'), import('./QuickLauncher')])
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>{launcher ? <QuickLauncher /> : <App />}</ErrorBoundary>
    </StrictMode>
  )
}
void start()
