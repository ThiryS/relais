import { memo, useState } from 'react'
import { PLATFORM_LABELS, type Game } from '@shared/types'
import { t } from '@shared/i18n'
import { formatLastPlayed, formatPlaytime, formatSize } from './format'
import { useFallbacks } from './useFallbacks'

interface Props {
  game: Game
  favorite: boolean
  launching: boolean
  /** Le jeu tourne en ce moment sur ce PC. */
  playing: boolean
  onLaunch: (game: Game) => void
  onToggleFavorite: (game: Game) => void
  onContextMenu: (game: Game, x: number, y: number) => void
}

export const GameCard = memo(function GameCard({
  game,
  favorite,
  launching,
  playing,
  onLaunch,
  onToggleFavorite,
  onContextMenu
}: Props): React.JSX.Element {
  const sources = [game.artwork, game.artworkFallback].filter((s): s is string => !!s)
  const { src: artwork, next } = useFallbacks(sources)
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)
  const loaded = !!artwork && loadedSrc === artwork

  const size = formatSize(game.sizeBytes)
  const lastPlayed = formatLastPlayed(game.lastPlayed)
  const playtime = formatPlaytime(game.playtimeMinutes)
  const recent = formatPlaytime(game.playtimeRecentMinutes)
  const action = game.installed ? t('Jouer') : t('Installer')

  const classes = ['card', `card--${game.platform}`, favorite && 'card--favorite', !game.installed && 'card--not-installed', playing && 'card--playing']

  return (
    <article
      className={classes.filter(Boolean).join(' ')}
      data-game-id={game.id}
      onContextMenu={(e) => {
        e.preventDefault()
        onContextMenu(game, e.clientX, e.clientY)
      }}
    >
      <div className="card__cover">
        <button
          type="button"
          className="card__launch"
          onClick={() => onLaunch(game)}
          disabled={launching}
          aria-label={game.installed ? t('Lancer {name}', { name: game.name }) : t('Installer {name} avec Steam', { name: game.name })}
          title={game.installPath ?? (game.installed ? undefined : t('Non installé : ouvre l’installation dans Steam'))}
        >
          {artwork ? (
            <img
              key={artwork}
              className={`card__art${loaded ? ' card__art--loaded' : ''}`}
              src={artwork}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
              onLoad={() => setLoadedSrc(artwork)}
              onError={next}
            />
          ) : (
            <div className="card__placeholder">
              {game.icon ? <img className="card__icon" src={game.icon} alt="" draggable={false} /> : null}
              <span className="card__placeholder-name">{game.name}</span>
            </div>
          )}

          <span className="card__play" aria-hidden>
            <span className="card__play-button">
              {launching ? <span className="spinner" /> : game.installed ? <PlayIcon /> : <DownloadIcon />}
              {launching ? t('Ouverture…') : action}
            </span>
          </span>
        </button>

        <span className={`card__badge card__badge--${game.platform}`}>{PLATFORM_LABELS[game.platform]}</span>
        {playing && (
          <span className="card__live">
            <span className="live-dot" aria-hidden />
            {t('En jeu')}
          </span>
        )}

        <button
          type="button"
          className="card__favorite"
          onClick={() => onToggleFavorite(game)}
          aria-pressed={favorite}
          aria-label={favorite ? t('Retirer {name} des favoris', { name: game.name }) : t('Ajouter {name} aux favoris', { name: game.name })}
          title={favorite ? t('Retirer des favoris') : t('Ajouter aux favoris')}
        >
          <StarIcon filled={favorite} />
        </button>
      </div>

      <div className="card__body">
        <h3 className="card__name" title={game.name}>
          {game.name}
        </h3>
        <p className="card__meta">
          <span>
            {!game.installed ? (
              <span className="card__dim">{t('Non installé')}</span>
            ) : game.updatePending ? (
              <span className="card__update">{t('Mise à jour en attente')}</span>
            ) : size ? (
              size
            ) : game.viaLutris ? (
              <span className="card__dim">{t('Installé avec Lutris')}</span>
            ) : (
              <span className="card__dim card__measuring">{t('Taille en cours de calcul…')}</span>
            )}
          </span>
          {playtime && (
            <span
              className="card__playtime"
              title={recent ? t('Temps de jeu total · {recent} ces deux dernières semaines', { recent }) : t('Temps de jeu total')}
            >
              <ClockIcon />
              {playtime}
            </span>
          )}
        </p>
        {lastPlayed && <p className="card__last">{t('Joué {when}', { when: lastPlayed })}</p>}
      </div>
    </article>
  )
})

function PlayIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <path d="M4 2.5v11a.5.5 0 0 0 .76.43l9-5.5a.5.5 0 0 0 0-.86l-9-5.5A.5.5 0 0 0 4 2.5Z" fill="currentColor" />
    </svg>
  )
}

function DownloadIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <path
        d="M8 2v8m0 0L4.8 6.8M8 10l3.2-3.2M2.5 11.5v1A1.5 1.5 0 0 0 4 14h8a1.5 1.5 0 0 0 1.5-1.5v-1"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ClockIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden>
      <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 4.6V8l2.3 1.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function StarIcon({ filled }: { filled: boolean }): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
      <path
        d="M8 1.6l1.93 3.92 4.32.63-3.13 3.05.74 4.3L8 11.47 4.14 13.5l.74-4.3L1.75 6.15l4.32-.63L8 1.6Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  )
}
