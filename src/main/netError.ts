import { t } from '@shared/i18n'

/** Erreurs du réseau, telles que Chromium (net.fetch) ou Node les écrivent. */
const NETWORK = /net::ERR_|fetch failed|Failed to fetch|NetworkError|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH/i

export function offlineMessage(): string {
  return t('Pas de connexion Internet pour l’instant.')
}

export function isNetworkError(err: unknown): boolean {
  const text = err instanceof Error ? `${err.message} ${String(err.cause ?? '')}` : String(err)
  return NETWORK.test(text)
}

/**
 * Message d'erreur à montrer : jamais un code de Chromium (« net::ERR_… ») ni « fetch failed »,
 * mais une phrase que tout le monde comprend. Le détail technique reste dans le journal.
 */
export function errorText(err: unknown): string {
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) return t('Le service ne répond pas. Réessaie dans un moment.')
  if (isNetworkError(err)) return offlineMessage()
  return err instanceof Error ? err.message : String(err)
}
