import { useEffect, useMemo, useRef, useState } from 'react'
import { GAME_STATUS_LABELS, PLATFORM_LABELS, type Game, type GameStatus } from '@shared/types'
import { t } from '@shared/i18n'
import { normalize, rankGames } from './filter'
import { Thumb } from './QuickLauncher'

export interface PaletteAction {
  id: string
  label: string
  /** Mots en plus pour la recherche (« options » trouve « Réglages »). */
  keywords?: string
  hint?: string
  run: () => void
}

interface Props {
  games: Game[]
  actions: PaletteAction[]
  status: Readonly<Record<string, GameStatus>>
  onOpenGame: (game: Game) => void
  onLaunch: (game: Game) => void
  onClose: () => void
}

type Entry = { kind: 'game'; game: Game } | { kind: 'action'; action: PaletteAction }

/** Recherche universelle (Ctrl+K) : les jeux, puis les actions de l'application. */
export function CommandPalette({ games, actions, status, onOpenGame, onLaunch, onClose }: Props): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const list = useRef<HTMLUListElement>(null)

  const entries = useMemo<Entry[]>(() => {
    const q = normalize(query)
    const matchingActions = actions.filter((a) => {
      const hay = normalize(`${a.label} ${a.keywords ?? ''}`)
      return q.split(' ').every((w) => hay.includes(w))
    })
    // Sans recherche : les jeux joués récemment d'abord.
    const pool = q ? games : [...games].sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
    const found: Entry[] = rankGames(pool, query, q ? 7 : 5).map((game) => ({ kind: 'game', game }))
    const acts: Entry[] = matchingActions.slice(0, q ? 5 : 8).map((action) => ({ kind: 'action', action }))
    return [...found, ...acts]
  }, [games, actions, query])

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  const run = (entry: Entry | undefined, play: boolean): void => {
    if (!entry) return
    onClose()
    if (entry.kind === 'action') entry.action.run()
    else if (play) onLaunch(entry.game)
    else onOpenGame(entry.game)
  }

  const onKey = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (query) setQuery('')
      else onClose()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const n = entries.length
      if (n) setSelected((s) => (s + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      run(entries[selected], e.ctrlKey || e.metaKey)
    }
  }

  const firstAction = entries.findIndex((e) => e.kind === 'action')

  return (
    <div className="overlay overlay--palette" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={onKey}>
      <div className="launcher__panel palette" role="dialog" aria-modal="true" aria-label={t('Recherche')}>
        <div className="launcher__search">
          <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden>
            <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M10.5 10.5l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <input
            className="launcher__input"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelected(0)
            }}
            placeholder={t('Un jeu, une rubrique, un réglage…')}
            spellCheck={false}
            autoFocus
            aria-label={t('Rechercher')}
            aria-activedescendant={entries[selected] ? `palette-${selected}` : undefined}
          />
          <kbd className="launcher__kbd">{t('Échap')}</kbd>
        </div>
        {entries.length > 0 ? (
          <ul className="launcher__list palette__list" role="listbox" ref={list}>
            {entries.map((entry, i) => (
              <li key={entry.kind === 'game' ? entry.game.id : entry.action.id} role="presentation">
                {i === 0 && entry.kind === 'game' && <p className="palette__group">{t('Jeux')}</p>}
                {i === firstAction && <p className="palette__group">{t('Actions')}</p>}
                <div
                  id={`palette-${i}`}
                  role="option"
                  aria-selected={i === selected}
                  className={`launcher__item${i === selected ? ' launcher__item--selected' : ''}${entry.kind === 'action' ? ' palette__action' : ''}`}
                  onMouseMove={() => setSelected(i)}
                  onClick={(e) => run(entry, e.ctrlKey)}
                >
                  {entry.kind === 'game' ? (
                    <>
                      <Thumb game={entry.game} />
                      <span className="launcher__name">{entry.game.name}</span>
                      <span className="launcher__meta">
                        {status[entry.game.id] ? `${GAME_STATUS_LABELS[status[entry.game.id]]} · ` : ''}
                        <span className={`launcher__platform launcher__platform--${entry.game.platform}`}>{PLATFORM_LABELS[entry.game.platform]}</span>
                      </span>
                      {i === selected ? <kbd className="launcher__kbd launcher__kbd--enter">{t('Entrée : fiche · Ctrl+Entrée : jouer')}</kbd> : <span />}
                    </>
                  ) : (
                    <>
                      <span className="palette__icon" aria-hidden>
                        ›
                      </span>
                      <span className="launcher__name">{entry.action.label}</span>
                      <span className="launcher__meta">{entry.action.hint ?? ''}</span>
                      {i === selected ? <kbd className="launcher__kbd launcher__kbd--enter">{t('Entrée')}</kbd> : <span />}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="launcher__empty">{t('Rien ne correspond à « {query} ».', { query: query.trim() })}</p>
        )}
      </div>
    </div>
  )
}
