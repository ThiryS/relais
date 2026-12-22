import { useEffect, useMemo, useState } from 'react'
import { CAPTURE_SOURCE_LABELS, type CaptureItem, type Game } from '@shared/types'
import { locale, t } from '@shared/i18n'
import { captureTitle, useCaptures } from './Captures'
import { firstOfMonth } from './format'
import { Ambient } from './TvParts'
import { capitalize, clamp, gridMove, useTvSection, type SectionHint, type TvSectionProps } from './tvSection'

const COLS = 4
/** Diaporama : temps passé sur chaque capture. */
const SLIDE_MS = 6500
const monthFormat = new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric' })
const dateFormat = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' })
const longFormat = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })

interface Props extends TvSectionProps {
  games: Game[]
  onOpenPage: (game: Game) => void
}

type Layer = { kind: 'filter'; index: number } | { kind: 'viewer'; slideshow: boolean } | null

/** Captures du mode télé : une grande grille, une visionneuse plein écran et un diaporama. */
export function TvCaptures({ games, onOpenPage, report, sound }: Props): React.JSX.Element {
  const { captures } = useCaptures()
  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games])
  const [filter, setFilter] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const [layer, setLayer] = useState<Layer>(null)

  /** Choix du filtre : tous, puis les jeux du plus fourni au moins fourni, puis « Autres ». */
  const filters = useMemo(() => {
    const counts = new Map<string, number>()
    let others = 0
    for (const c of captures ?? []) {
      if (c.gameId && byId.has(c.gameId)) counts.set(c.gameId, (counts.get(c.gameId) ?? 0) + 1)
      else others++
    }
    return [
      { id: null as string | null, label: t('Toutes les captures'), count: captures?.length ?? 0 },
      ...[...counts]
        .sort((a, b) => b[1] - a[1] || byId.get(a[0])!.name.localeCompare(byId.get(b[0])!.name, locale()))
        .map(([id, count]) => ({ id: id as string | null, label: byId.get(id)!.name, count })),
      ...(others > 0 ? [{ id: 'autres' as string | null, label: t('Autres'), count: others }] : [])
    ]
  }, [captures, byId])

  const shown = useMemo(
    () => (captures ?? []).filter((c) => !filter || (filter === 'autres' ? !c.gameId || !byId.has(c.gameId) : c.gameId === filter)),
    [captures, filter, byId]
  )
  const i = clamp(index, 0, Math.max(0, shown.length - 1))
  const current: CaptureItem | undefined = shown[i]
  const currentGame = current?.gameId ? byId.get(current.gameId) : undefined
  const filterLabel = filters.find((f) => f.id === filter)?.label ?? t('Toutes les captures')

  // Diaporama : la capture suivante toutes les quelques secondes, en boucle.
  const slideshow = layer?.kind === 'viewer' && layer.slideshow
  useEffect(() => {
    if (!slideshow || shown.length < 2) return
    const t = window.setTimeout(() => setIndex((n) => (n + 1) % shown.length), SLIDE_MS)
    return () => window.clearTimeout(t)
  }, [slideshow, i, shown.length])

  const hints: SectionHint[] =
    layer?.kind === 'filter'
      ? [
          { button: 'south', label: t('Choisir') },
          { button: 'east', label: t('Fermer') }
        ]
      : layer?.kind === 'viewer'
        ? [
            { button: 'south', label: layer.slideshow ? t('Arrêter le diaporama') : t('Diaporama') },
            ...(currentGame ? [{ button: 'west' as const, label: t('Fiche du jeu') }] : []),
            { button: 'east', label: t('Fermer') }
          ]
        : [
            ...(current ? [{ button: 'south' as const, label: t('Voir en grand') }] : []),
            ...(shown.length > 1 ? [{ button: 'north' as const, label: t('Diaporama') }] : []),
            ...(filters.length > 2 ? [{ button: 'west' as const, label: t('Filtrer par jeu') }] : [])
          ]

  useTvSection(report, {
    hints,
    busy: slideshow,
    handle: (intent) => {
      if (layer?.kind === 'filter') {
        if (intent === 'up' || intent === 'down') {
          const next = clamp(layer.index + (intent === 'up' ? -1 : 1), 0, filters.length - 1)
          sound(next === layer.index ? 'error' : 'move')
          setLayer({ kind: 'filter', index: next })
        } else if (intent === 'a') {
          sound('select')
          setFilter(filters[layer.index].id)
          setIndex(0)
          setLayer(null)
        } else if (intent === 'b' || intent === 'x') {
          sound('back')
          setLayer(null)
        }
        return true
      }
      if (layer?.kind === 'viewer') {
        if (intent === 'left' || intent === 'right') {
          if (shown.length < 2) sound('error')
          else {
            sound('move')
            setIndex((i + (intent === 'left' ? -1 : 1) + shown.length) % shown.length)
          }
        } else if (intent === 'a' || intent === 'y') {
          sound('select')
          setLayer({ kind: 'viewer', slideshow: !layer.slideshow })
        } else if (intent === 'x' && currentGame) {
          sound('open')
          setLayer({ kind: 'viewer', slideshow: false })
          onOpenPage(currentGame)
        } else if (intent === 'b') {
          sound('back')
          setLayer(null)
        }
        return true
      }
      if (intent === 'up' || intent === 'down' || intent === 'left' || intent === 'right') {
        const next = gridMove(i, shown.length, COLS, intent)
        if (next < 0) sound('error')
        else {
          sound('move')
          setIndex(next)
        }
        return true
      }
      if (intent === 'lt' || intent === 'rt') {
        const next = clamp(i + (intent === 'lt' ? -1 : 1) * COLS * 3, 0, shown.length - 1)
        sound(next === i ? 'error' : 'move')
        setIndex(next)
        return true
      }
      if (intent === 'a' && current) {
        sound('open')
        setLayer({ kind: 'viewer', slideshow: false })
        return true
      }
      if (intent === 'y' && shown.length > 1) {
        sound('open')
        setLayer({ kind: 'viewer', slideshow: true })
        return true
      }
      if (intent === 'x' && filters.length > 2) {
        sound('open')
        setLayer({ kind: 'filter', index: Math.max(0, filters.findIndex((f) => f.id === filter)) })
        return true
      }
      return false
    }
  })

  const row = Math.floor(i / COLS)
  const offset = Math.max(0, row - 1)
  const rows = Math.ceil(shown.length / COLS)

  return (
    <div className="tvc">
      <Ambient game={null} src={current ? `jaquette://capture-mini/${current.id}` : null} />
      <header className="tvc__head">
        <div>
          <p className="tv-eyebrow">{t('Captures d’écran')}</p>
          <h1 className="tv-title">
            {filterLabel}
            {captures && <span className="tv-title__count">{shown.length}</span>}
          </h1>
        </div>
        {current && <p className="tvc__month">{capitalize(monthFormat.format(current.takenAt))}</p>}
      </header>

      {!captures ? (
        <p className="tv-empty">
          <span className="spinner" aria-hidden /> {t('Recherche des captures…')}
        </p>
      ) : shown.length === 0 ? (
        <div className="tv-empty">
          <h2>{t('Aucune capture pour l’instant')}</h2>
          <p>{t('En jeu, F12 fait une capture avec Steam, et Win + Alt + Impr. écran avec la Xbox Game Bar. Elles apparaîtront ici.')}</p>
        </div>
      ) : (
        <div className="tvc__grid">
          <div className="tvc__track" style={{ transform: `translateY(calc(${offset} * -1 * var(--tvc-row)))` }}>
            {Array.from({ length: rows }, (_, r) =>
              r < offset - 1 || r > offset + 3 ? (
                <div key={r} className="tvc__row" />
              ) : (
                <div key={r} className="tvc__row">
                  {shown.slice(r * COLS, r * COLS + COLS).map((c, k) => {
                    const n = r * COLS + k
                    return (
                      <Thumb
                        key={c.id}
                        capture={c}
                        title={captureTitle(c, byId)}
                        selected={n === i}
                        onClick={() => {
                          if (n === i) setLayer({ kind: 'viewer', slideshow: false })
                          else setIndex(n)
                        }}
                      />
                    )
                  })}
                </div>
              )
            )}
          </div>
        </div>
      )}

      {layer?.kind === 'filter' && (
        <div className="tv-layer" onClick={() => setLayer(null)}>
          <nav className="tv-panel tv-panel--right tv-panel--scroll" onClick={(e) => e.stopPropagation()} aria-label={t('Filtrer par jeu')}>
            <h2 className="tv-panel__title">{t('Filtrer par jeu')}</h2>
            <div className="tv-panel__list" style={{ transform: `translateY(calc(${Math.max(0, layer.index - 5)} * -1 * var(--tv-item)))` }}>
              {filters.map((f, n) => (
                <button
                  key={f.id ?? 'tout'}
                  type="button"
                  tabIndex={-1}
                  className={`tv-panel__item tv-panel__item--count${n === layer.index ? ' tv-panel__item--selected' : ''}`}
                  onMouseEnter={() => setLayer({ kind: 'filter', index: n })}
                  onClick={() => {
                    setFilter(f.id)
                    setIndex(0)
                    setLayer(null)
                  }}
                >
                  <span>{f.label}</span>
                  <small>{f.count}</small>
                </button>
              ))}
            </div>
          </nav>
        </div>
      )}

      {layer?.kind === 'viewer' && current && (
        <div className="tvc-viewer" onClick={() => setLayer(null)}>
          <img key={current.id} className={`tvc-viewer__img${layer.slideshow ? ' tvc-viewer__img--drift' : ''}`} src={`jaquette://capture/${current.id}`} alt="" draggable={false} />
          <div className="tvc-viewer__info" key={`i${current.id}`}>
            <b>{captureTitle(current, byId)}</b>
            <span>
              {capitalize(firstOfMonth(longFormat.format(current.takenAt)))} · {CAPTURE_SOURCE_LABELS[current.source]}
            </span>
            <span className="tvc-viewer__pos">
              {i + 1} / {shown.length}
            </span>
          </div>
          {layer.slideshow && shown.length > 1 && <span key={`p${current.id}`} className="tvc-viewer__progress" style={{ animationDuration: `${SLIDE_MS}ms` }} />}
        </div>
      )}
    </div>
  )
}

function Thumb({ capture, title, selected, onClick }: { capture: CaptureItem; title: string; selected: boolean; onClick: () => void }): React.JSX.Element {
  const [failed, setFailed] = useState(false)
  return (
    <button type="button" tabIndex={-1} className={`tvc-thumb${selected ? ' tvc-thumb--selected' : ''}`} onClick={onClick}>
      <span className="tvc-thumb__frame">
        {failed ? (
          <span className="tvc-thumb__missing">{t('Image illisible')}</span>
        ) : (
          <img src={`jaquette://capture-mini/${capture.id}`} alt="" decoding="async" draggable={false} onError={() => setFailed(true)} />
        )}
      </span>
      <span className="tvc-thumb__caption">
        <b>{title}</b>
        <span>{firstOfMonth(dateFormat.format(capture.takenAt))}</span>
      </span>
    </button>
  )
}
