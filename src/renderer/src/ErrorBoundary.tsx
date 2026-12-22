import { Component, type ErrorInfo, type ReactNode } from 'react'
import { t } from '@shared/i18n'

interface State {
  failed: boolean
}

/**
 * Filet de sécurité : si un écran plante, l'application affiche un message et un bouton pour
 * recharger, au lieu d'une fenêtre noire. L'erreur et sa pile vont au journal.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const where = info.componentStack?.trim().split('\n').slice(0, 6).join('\n') ?? ''
    window.api?.logError(`${error.stack ?? error.message}${where ? `\nÉcran :\n${where}` : ''}`)
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (
      <div className="crash" role="alert">
        <h2>{t('Relais a rencontré un problème')}</h2>
        <p>{t('Cet écran n’a pas pu s’afficher. L’erreur est notée dans le journal (Réglages › Général). Recharger remet l’application en route, sans rien perdre.')}</p>
        <button type="button" className="button button--primary" onClick={() => window.api.reloadWindow()}>
          {t('Recharger')}
        </button>
      </div>
    )
  }
}
