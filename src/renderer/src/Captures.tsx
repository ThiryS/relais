import { useCallback, useEffect, useMemo, useState } from 'react'
import { CAPTURE_SOURCE_LABELS, type CaptureItem, type Game } from '@shared/types'
import { locale, t, tn } from '@shared/i18n'
import { firstOfMonth } from './format'

const monthFormat = new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric' })
const dateTimeFormat = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Captures d'écran de ce PC ; `null` pendant la première lecture. */
export function useCaptures(): { captures: CaptureItem[] | null; reload: () => void; loading: boolean } {
  const [captures, setCaptures] = useState<CaptureItem[] | null>(null)
  const [loading, setLoading] = useState(false)
  const load = useCallback((force: boolean) => {
    setLoading(true)
    void window.api
      .getCaptures(force)
      .then(setCaptures)
      .finally(() => setLoading(false))
  }, [])
  useEffect(() => load(false), [load])
  return { captures, reload: () => load(true), loading }
}

export function captureTitle(c: CaptureItem, byId: ReadonlyMap<string, Game>): string {
  return (c.gameId && byId.get(c.gameId)?.name) || c.label || t('Capture')
}

/** Captures regroupées par mois, du plus récent au plus ancien. */
export function byMonth(captures: readonly CaptureItem[]): { key: string; label: string; items: CaptureItem[] }[] {
  const groups = new Map<string, { key: string; label: string; items: CaptureItem[] }>()
  for (const c of captures) {
    const d = new Date(c.takenAt)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    let g = groups.get(key)
    if (!g) {
      const label = monthFormat.format(d)
      g = { key, label: label.charAt(0).toUpperCase() + label.slice(1), items: [] }
      groups.set(key, g)
    }
    g.items.push(c)
  }
  return [...groups.values()]
}

interface Props {
  games: Game[]
  /** Jeu présélectionné (depuis la fiche d'un jeu). */
  gameFilter: string | null
  onGameFilterChange: (gameId: string | null) => void
  onOpenPage: (game: Game) => void
  mascot: React.ReactNode
}

/** Rubrique « Captures » : toutes les captures d'écran du PC, rangées par mois, filtrables par jeu. */
export function CapturesView({ games, gameFilter, onGameFilterChange, onOpenPage, mascot }: Props): React.JSX.Element {
  const { captures, reload, loading } = useCaptures()
  const [open, setOpen] = useState<number | null>(null)
  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games])

  /** Jeux qui ont des captures, du plus fourni au moins fourni. */
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const c of captures ?? []) if (c.gameId) m.set(c.gameId, (m.get(c.gameId) ?? 0) + 1)
    return [...m].filter(([id]) => byId.has(id)).sort((a, b) => b[1] - a[1] || byId.get(a[0])!.name.localeCompare(byId.get(b[0])!.name, locale()))
  }, [captures, byId])
  const others = (captures ?? []).filter((c) => !c.gameId || !byId.has(c.gameId)).length
  const shown = useMemo(
    () => (captures ?? []).filter((c) => !gameFilter || (gameFilter === 'autres' ? !c.gameId || !byId.has(c.gameId) : c.gameId === gameFilter)),
    [captures, gameFilter, byId]
  )
  const groups = useMemo(() => byMonth(shown), [shown])
  const filterGame = gameFilter && gameFilter !== 'autres' ? byId.get(gameFilter) : undefined

  const subtitle = !captures
    ? t('Recherche des captures…')
    : captures.length === 0
      ? t('Steam, Xbox Game Bar et dossiers des jeux')
      : tn(captures.length, '{n} capture · Steam, Xbox Game Bar et dossiers des jeux', '{n} captures · Steam, Xbox Game Bar et dossiers des jeux')

  return (
    <>
      <header className="topbar">
        <div className="topbar__title">
          <h1>{t('Captures')}</h1>
          <p className="topbar__subtitle">{subtitle}</p>
        </div>
        <div className="topbar__actions">
          {captures && captures.length > 0 && (
            <label className="sort">
              <span className="sort__label">{t('Jeu')}</span>
              <select
                className="sort__select"
                title={t('Jeu')}
                value={gameFilter ?? ''}
                onChange={(e) => onGameFilterChange(e.target.value || null)}
              >
                <option value="">{t('Tous les jeux ({n})', { n: captures.length })}</option>
                {counts.map(([id, n]) => (
                  <option key={id} value={id}>
                    {byId.get(id)!.name} ({n})
                  </option>
                ))}
                {others > 0 && <option value="autres">{t('Autres ({n})', { n: others })}</option>}
                {gameFilter && gameFilter !== 'autres' && !counts.some(([id]) => id === gameFilter) && (
                  <option value={gameFilter}>{byId.get(gameFilter)?.name ?? t('Jeu')} (0)</option>
                )}
              </select>
            </label>
          )}
          {filterGame && (
            <button type="button" className="button" onClick={() => onOpenPage(filterGame)}>
              {t('Fiche du jeu')}
            </button>
          )}
          <button type="button" className="button" onClick={reload} disabled={loading}>
            <span className={`refresh-icon${loading ? ' refresh-icon--spinning' : ''}`} aria-hidden />
            {loading ? t('Recherche…') : t('Actualiser')}
          </button>
        </div>
      </header>
      <main className="content captures">
        {!captures ? (
          <div className="wf-loading">
            <span className="spinner" aria-hidden /> {t('Recherche des captures…')}
          </div>
        ) : shown.length === 0 ? (
          <div className="empty">
            {mascot}
            <h2>{captures.length === 0 ? t('Aucune capture pour l’instant') : t('Aucune capture pour ce jeu')}</h2>
            <p>
              {t('En jeu,')} <kbd>F12</kbd> {t('fait une capture avec Steam, et')} <kbd>Win</kbd> + <kbd>Alt</kbd> + <kbd>{t('Impr. écran')}</kbd>{' '}
              {t('avec la Xbox Game Bar. Elles apparaîtront ici, rangées par jeu.')}
            </p>
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.key} className="captures__month" aria-label={g.label}>
              <h2 className="captures__month-title">
                {g.label} <span>{g.items.length}</span>
              </h2>
              <div className="captures__grid">
                {g.items.map((c) => (
                  <CaptureThumb key={c.id} capture={c} title={captureTitle(c, byId)} onOpen={() => setOpen(shown.indexOf(c))} />
                ))}
              </div>
            </section>
          ))
        )}
      </main>
      {open !== null && shown[open] && <CaptureViewer captures={shown} index={open} byId={byId} onIndexChange={setOpen} onClose={() => setOpen(null)} />}
    </>
  )
}

export function CaptureThumb({ capture, title, onOpen }: { capture: CaptureItem; title: string; onOpen: () => void }): React.JSX.Element {
  const [failed, setFailed] = useState(false)
  return (
    <button type="button" className="capture" onClick={onOpen} aria-label={`${title}, ${firstOfMonth(dateTimeFormat.format(capture.takenAt))}`}>
      {failed ? (
        <span className="capture__missing">{t('Image illisible')}</span>
      ) : (
        <img src={`jaquette://capture-mini/${capture.id}`} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(true)} />
      )}
      <span className="capture__caption">{title}</span>
    </button>
  )
}

/** Capture en grand : flèches pour passer à la suivante, Échap pour fermer, copie et dossier. */
export function CaptureViewer({
  captures,
  index,
  byId,
  onIndexChange,
  onClose
}: {
  captures: readonly CaptureItem[]
  index: number
  byId: ReadonlyMap<string, Game>
  onIndexChange: (index: number) => void
  onClose: () => void
}): React.JSX.Element {
  const c = captures[index]
  const [copied, setCopied] = useState<'ok' | 'error' | null>(null)
  const step = useCallback((d: number) => onIndexChange((index + d + captures.length) % captures.length), [index, captures.length, onIndexChange])

  useEffect(() => {
    // En phase de capture : la fiche du jeu, derrière, ne doit pas se fermer avec Échap.
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft') step(-1)
      else if (e.key === 'ArrowRight') step(1)
      else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, step])
  useEffect(() => setCopied(null), [index])

  const copy = async (): Promise<void> => {
    const ok = await window.api.copyCapture(c.id)
    setCopied(ok ? 'ok' : 'error')
  }

  return (
    <div className="viewer" role="dialog" aria-modal aria-label={t('Capture d’écran')} onMouseDown={onClose}>
      <img key={c.id} className="viewer__image" src={`jaquette://capture/${c.id}`} alt={captureTitle(c, byId)} draggable={false} />
      {captures.length > 1 && (
        <>
          <button type="button" className="lightbox__nav lightbox__nav--prev" aria-label={t('Capture précédente')} onMouseDown={(e) => (e.stopPropagation(), step(-1))}>
            ‹
          </button>
          <button type="button" className="lightbox__nav lightbox__nav--next" aria-label={t('Capture suivante')} onMouseDown={(e) => (e.stopPropagation(), step(1))}>
            ›
          </button>
        </>
      )}
      <div className="viewer__bar" onMouseDown={(e) => e.stopPropagation()}>
        <div className="viewer__info">
          <b>{captureTitle(c, byId)}</b>
          <span>
            {firstOfMonth(dateTimeFormat.format(c.takenAt))} · {CAPTURE_SOURCE_LABELS[c.source]}
            {captures.length > 1 && ` · ${t('{n} sur {total}', { n: index + 1, total: captures.length })}`}
          </span>
        </div>
        <button type="button" className="button" onClick={() => void copy()}>
          {copied === 'ok' ? t('Copiée ✓') : copied === 'error' ? t('Copie impossible') : t('Copier l’image')}
        </button>
        <button type="button" className="button" onClick={() => void window.api.showCapture(c.id)}>
          {t('Afficher dans l’Explorateur')}
        </button>
        <button type="button" className="button button--ghost" onClick={onClose}>
          {t('Fermer')}
        </button>
      </div>
    </div>
  )
}
