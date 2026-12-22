import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PLATFORM_LABELS, type Game } from '@shared/types'
import { t } from '@shared/i18n'
import { rankGames } from './filter'
import { formatLastPlayed } from './format'
import { useFallbacks } from './useFallbacks'

/** Fenêtre « Lancer un jeu » ouverte par Ctrl+Alt+Espace. */
export function QuickLauncher(): React.JSX.Element {
  const [games, setGames] = useState<Game[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const load = useCallback(() => {
    setQuery('')
    setSelected(0)
    setError(null)
    void window.api.getLauncherGames().then(setGames)
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    load()
    return window.api.onLauncherShown(load)
  }, [load])

  const results = useMemo(() => rankGames(games, query), [games, query])

  // La fenêtre prend la hauteur du panneau : pas de zone transparente qui bloquerait les clics derrière.
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const observer = new ResizeObserver(() => window.api.resizeLauncher(panel.offsetHeight + 24))
    observer.observe(panel)
    return () => observer.disconnect()
  }, [])

  const run = async (game: Game | undefined): Promise<void> => {
    if (!game) return
    const result = await window.api.launchFromLauncher(game.id)
    if (!result.ok) setError(t('{name} n’a pas pu être lancé : {error}', { name: game.name, error: result.error }))
  }

  const onKey = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      if (query) setQuery('')
      else window.api.hideLauncher()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const n = results.length
      if (n) setSelected((s) => (s + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      void run(results[selected])
    }
  }

  return (
    <div className="launcher" onKeyDown={onKey}>
      <div ref={panelRef} className="launcher__panel">
        <div className="launcher__search">
          <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden>
            <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M10.5 10.5l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            className="launcher__input"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelected(0)
              setError(null)
            }}
            placeholder={t('Lancer un jeu…')}
            spellCheck={false}
            autoFocus
            aria-label={t('Rechercher un jeu à lancer')}
            aria-activedescendant={results[selected] ? `lanceur-${selected}` : undefined}
          />
          <kbd className="launcher__kbd">{t('Échap')}</kbd>
        </div>
        {error && <p className="launcher__error">{error}</p>}
        {results.length > 0 ? (
          <ul className="launcher__list" role="listbox">
            {results.map((g, i) => (
              <li
                key={g.id}
                id={`lanceur-${i}`}
                role="option"
                aria-selected={i === selected}
                className={`launcher__item${i === selected ? ' launcher__item--selected' : ''}`}
                onMouseMove={() => setSelected(i)}
                onClick={() => void run(g)}
              >
                <Thumb game={g} />
                <span className="launcher__name">{g.name}</span>
                <span className="launcher__meta">
                  {formatLastPlayed(g.lastPlayed) ? `${t('Joué {when}', { when: formatLastPlayed(g.lastPlayed)! })} · ` : ''}
                  <span className={`launcher__platform launcher__platform--${g.platform}`}>{PLATFORM_LABELS[g.platform]}</span>
                </span>
                {i === selected && <kbd className="launcher__kbd launcher__kbd--enter">{t('Entrée')}</kbd>}
              </li>
            ))}
          </ul>
        ) : (
          games.length > 0 && <p className="launcher__empty">{t('Aucun jeu installé ne correspond à « {query} ».', { query: query.trim() })}</p>
        )}
      </div>
    </div>
  )
}

export function Thumb({ game }: { game: Game }): React.JSX.Element {
  const sources = [game.artwork, game.artworkFallback].filter((s): s is string => !!s)
  const { src, next } = useFallbacks(sources)
  if (src) return <img className="launcher__thumb" src={src} alt="" draggable={false} onError={next} />
  if (game.icon) return <img className="launcher__thumb launcher__thumb--icon" src={game.icon} alt="" draggable={false} />
  return <span className="launcher__thumb launcher__thumb--empty">{game.name.charAt(0)}</span>
}
