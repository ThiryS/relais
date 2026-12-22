import { useEffect, useState } from 'react'
import type { EpicFreeGame } from '@shared/types'
import { t } from '@shared/i18n'
import { CloseIcon } from './Modal'
import { shortFrom, shortUntil } from './format'

/** Clé d'une sélection de jeux offerts : fermer le bandeau ne vaut que pour elle. */
export function selectionKey(games: readonly EpicFreeGame[]): string {
  return games
    .map((g) => g.id)
    .sort()
    .join(',')
}

export function useEpicFreeGames(): EpicFreeGame[] {
  const [games, setGames] = useState<EpicFreeGame[]>([])
  useEffect(() => {
    void window.api.getEpicFreeGames().then(setGames)
    return window.api.onEpicFreeChanged(setGames)
  }, [])
  return games
}

/** Carte « Gratuit sur Epic » posée sur l'affiche de l'accueil. */
export function EpicFreeCard({ games, onDismiss }: { games: EpicFreeGame[]; onDismiss: () => void }): React.JSX.Element {
  const current = games.filter((g) => g.current)
  const upcoming = games.filter((g) => !g.current)
  const shown = current.length > 0 ? current : upcoming
  return (
    <section className="glass-card" aria-label={t('Jeux offerts par Epic Games')}>
      <button
        type="button"
        className="icon-button glass-card__close"
        onClick={onDismiss}
        aria-label={t('Masquer jusqu’aux prochains jeux offerts')}
        title={t('Masquer jusqu’aux prochains jeux offerts')}
      >
        <CloseIcon />
      </button>
      <p className="glass-card__eyebrow">
        {current.length > 0
          ? t('Gratuit sur Epic, {until}', { until: shortUntil(current[0].end) })
          : t('Bientôt gratuit sur Epic, {from}', { from: shortFrom(upcoming[0].start) })}
      </p>
      {shown.map((g) => (
        <button key={g.id} type="button" className="glass-card__game" onClick={() => void window.api.openEpicFreeGame(g.id)}>
          <span className="glass-card__title">{g.title}</span>
          <span className="glass-card__link">{g.current ? t('Récupérer ↗') : t('Voir ↗')}</span>
        </button>
      ))}
      {current.length > 0 && upcoming.length > 0 && (
        <p className="glass-card__text">
          {t('Ensuite : {games}, {from}', { games: upcoming.map((g) => g.title).join(', '), from: shortFrom(upcoming[0].start) })}
        </p>
      )}
    </section>
  )
}
