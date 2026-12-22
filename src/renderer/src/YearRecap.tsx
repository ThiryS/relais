import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { locale, t, tn } from '@shared/i18n'
import { PLATFORM_LABELS, type Game, type PlayHistory } from '@shared/types'
import { firstOfMonth, formatSeconds, formatSize } from './format'
import { heroArt } from './art'
import { useFallbacks } from './Home'
import { Mascot } from './Mascot'
import { CloseIcon } from './Modal'
import { yearRecap, type YearRecapData } from './recapMath'

const longDate = (): Intl.DateTimeFormat => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long' })
const dayFormat = (): Intl.DateTimeFormat => new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
const count = (n: number): string => n.toLocaleString(locale())

interface Props {
  year: number
  games: Game[]
  hidden: ReadonlySet<string>
  finishedAt: Record<string, number>
  mascot: boolean
  onClose: () => void
}

type Slide = { id: string; render: (d: YearRecapData) => React.ReactNode }

/** Bilan de l'année, façon récapitulatif : quelques cartes à faire défiler, la dernière s'enregistre en image. */
export function YearRecap({ year, games, hidden, finishedAt, mascot, onClose }: Props): React.JSX.Element {
  const [history, setHistory] = useState<PlayHistory | null | undefined>(undefined)
  const [index, setIndex] = useState(0)
  const [saved, setSaved] = useState<string | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void window.api.getPlayHistory().then(setHistory, () => setHistory(null))
  }, [])
  const data = useMemo(() => (history === undefined ? null : yearRecap(games, history, finishedAt, year, hidden)), [games, history, finishedAt, year, hidden])

  const slides = useMemo<Slide[]>(() => {
    if (!data) return []
    const list: Slide[] = [{ id: 'cover', render: (d) => <Cover d={d} mascot={mascot} /> }]
    if (data.played.length > 0) list.push({ id: 'played', render: (d) => <Played d={d} /> })
    if (data.gameOfYear) list.push({ id: 'goty', render: (d) => <GameOfYear d={d} /> })
    // Un classement n'a de sens qu'avec des temps connus.
    if (data.played.filter((g) => g.playtimeMinutes).length >= 3 || data.topMeasured.length >= 3) list.push({ id: 'top', render: (d) => <Top d={d} /> })
    list.push({ id: 'measured', render: (d) => <Measured d={d} /> })
    list.push({ id: 'finished', render: (d) => <Finished d={d} /> })
    list.push({ id: 'summary', render: (d) => <Summary d={d} /> })
    return list
  }, [data, mascot])
  const last = slides.length - 1
  const go = useCallback((step: number) => setIndex((i) => Math.min(Math.max(i + step, 0), Math.max(last, 0))), [last])

  useEffect(() => {
    panel.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight' || e.key === ' ') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, onClose])
  useEffect(() => setSaved(null), [index])

  const save = async (): Promise<void> => {
    const r = card.current?.getBoundingClientRect()
    if (!r) return
    // capturePage compte en pixels CSS de la page (l'échelle de Windows est appliquée ensuite).
    const path = await window.api.saveRecapImage({ x: r.left, y: r.top, width: r.width, height: r.height }, year)
    if (path) setSaved(path)
  }

  const slide = slides[index]
  return (
    <div className="overlay overlay--recap" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="recap" role="dialog" aria-modal aria-label={t('Bilan de l’année {year}', { year })} tabIndex={-1} ref={panel}>
        <div className="recap__progress" aria-hidden>
          {slides.map((s, i) => (
            <span key={s.id} className={`recap__step${i <= index ? ' recap__step--done' : ''}`} />
          ))}
        </div>
        <div className="recap__card" ref={card} key={slide?.id ?? 'chargement'}>
          {data && slide ? (
            slide.render(data)
          ) : (
            <div className="recap__slide recap__slide--center">
              <span className="spinner" aria-hidden />
            </div>
          )}
          <span className="recap__brand">Relais · {year}</span>
        </div>
        <div className="recap__controls">
          <button type="button" className="button" onClick={() => go(-1)} disabled={index === 0}>
            {t('Précédent')}
          </button>
          <span className="recap__count">
            {slides.length ? `${index + 1} / ${slides.length}` : ''}
          </span>
          {index < last ? (
            <button type="button" className="button button--primary" onClick={() => go(1)}>
              {t('Suivant')}
            </button>
          ) : (
            <button type="button" className="button button--primary" onClick={() => void save()} disabled={!data}>
              {saved ? t('Enregistré ✓') : t('Enregistrer en image')}
            </button>
          )}
        </div>
        <button type="button" className="icon-button recap__close" onClick={onClose} aria-label={t('Fermer')}>
          <CloseIcon />
        </button>
      </div>
    </div>
  )
}

function hours(seconds: number): string {
  return seconds >= 3600 ? t('{h} h', { h: count(Math.round(seconds / 3600)) }) : formatSeconds(seconds)
}

function Cover({ d, mascot }: { d: YearRecapData; mascot: boolean }): React.JSX.Element {
  return (
    <div className="recap__slide recap__slide--center recap__slide--cover">
      {mascot && <Mascot size={96} className="mascot--center" />}
      <p className="recap__eyebrow">{t('Ton année de jeu')}</p>
      <h2 className="recap__year">{d.year}</h2>
      <p className="recap__lead">
        {d.played.length > 0
          ? tn(d.played.length, '{n} jeu lancé, sur {platforms}.', '{n} jeux lancés, sur {platforms}.', {
              platforms: platformList(d.byPlatform.map((p) => PLATFORM_LABELS[p.platform]))
            })
          : t('Une année calme côté jeux.')}{' '}
        {t('On regarde ça ensemble ?')}
      </p>
    </div>
  )
}

/** « Steam, Epic Games et Battle.net ». */
function platformList(names: string[]): string {
  if (names.length < 2) return names.join('')
  return t('{list} et {last}', { list: names.slice(0, -1).join(', '), last: names[names.length - 1] })
}

function Covers({ games, max, big = false }: { games: Game[]; max: number; big?: boolean }): React.JSX.Element {
  return (
    <div className={`recap__covers${big ? ' recap__covers--big' : ''}`}>
      {games.slice(0, max).map((g) => (
        <RecapCover key={g.id} game={g} />
      ))}
    </div>
  )
}

function RecapCover({ game }: { game: Game }): React.JSX.Element {
  const art = useFallbacks([game.artwork, game.artworkFallback].filter((s): s is string => !!s))
  return (
    <span className="recap__cover" title={game.name}>
      {art.src ? (
        <img src={art.src} alt={game.name} draggable={false} onError={art.next} />
      ) : (
        <span>
          {game.icon && <img className="recap__cover-icon" src={game.icon} alt="" draggable={false} />}
          {game.name}
        </span>
      )}
    </span>
  )
}

function Played({ d }: { d: YearRecapData }): React.JSX.Element {
  const total = d.played.length
  return (
    <div className="recap__slide">
      <p className="recap__eyebrow">{t('Ta ludothèque en {year}', { year: d.year })}</p>
      <h2 className="recap__big">
        {total} <small>{tn(total, 'jeu lancé', 'jeux lancés')}</small>
      </h2>
      <div className="recap__split" role="img" aria-label={d.byPlatform.map((p) => t('{platform} : {n}', { platform: PLATFORM_LABELS[p.platform], n: p.count })).join(', ')}>
        {d.byPlatform.map((p) => (
          <span key={p.platform} className={`recap__split-part recap__split-part--${p.platform}`} style={{ flexGrow: p.count }} />
        ))}
      </div>
      <ul className="recap__legend">
        {d.byPlatform.map((p) => (
          <li key={p.platform}>
            <span className={`recap__swatch recap__swatch--${p.platform}`} aria-hidden />
            {PLATFORM_LABELS[p.platform]} <b>{p.count}</b>
          </li>
        ))}
      </ul>
      <Covers games={d.played} max={14} />
    </div>
  )
}

function GameOfYear({ d }: { d: YearRecapData }): React.JSX.Element {
  const g = d.gameOfYear!
  const backdrop = useFallbacks(heroArt(g.game).hero)
  const cover = g.game.artwork ?? g.game.artworkFallback
  return (
    <div className="recap__slide recap__slide--goty">
      {backdrop.src ? (
        <img className="recap__backdrop" src={backdrop.src} alt="" draggable={false} onError={backdrop.next} />
      ) : cover ? (
        <img className="recap__backdrop recap__backdrop--blur" src={cover} alt="" draggable={false} />
      ) : null}
      <div className="recap__goty-text">
        <p className="recap__eyebrow">{t('Ton jeu de l’année')}</p>
        <h2 className="recap__title">{g.game.name}</h2>
        <p className="recap__lead">
          {g.seconds > 0
            ? g.basis === 'measured'
              ? t('{time} de jeu en {year}, mesurées par Relais.', { time: hours(g.seconds), year: d.year })
              : t('{time} de jeu au compteur, et tu y es revenu en {year}.', { time: hours(g.seconds), year: d.year })
            : t('Ton dernier jeu lancé en {year}.', { year: d.year })}
        </p>
      </div>
    </div>
  )
}

function Top({ d }: { d: YearRecapData }): React.JSX.Element {
  // Classement sur l'année si Relais a assez mesuré, sinon sur le temps total des jeux lancés dans l'année.
  const measured = d.topMeasured.length >= 3 && d.measuredSeconds >= 10 * 3600
  const known = d.played.filter((g) => g.playtimeMinutes)
  const useMeasured = measured || known.length < 3
  const rows = useMeasured
    ? d.topMeasured.map((m) => ({ game: m.game, value: hours(m.seconds) }))
    : known.slice(0, 5).map((g) => ({ game: g, value: hours(g.playtimeMinutes! * 60) }))
  return (
    <div className="recap__slide">
      <p className="recap__eyebrow">{t('Ton top 5')}</p>
      <h2 className="recap__title recap__title--small">{useMeasured ? t('Les plus joués en {year}', { year: d.year }) : t('Tes jeux de {year}, par temps total', { year: d.year })}</h2>
      <ol className="recap__top">
        {rows.map((r, i) => (
          <li key={r.game.id}>
            <span className="recap__rank">{i + 1}</span>
            <RecapCover game={r.game} />
            <span className="recap__top-name">{r.game.name}</span>
            <span className="recap__top-value">{r.value}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function Measured({ d }: { d: YearRecapData }): React.JSX.Element {
  const since = new Date(d.measuredSince)
  const fromStart = since.getMonth() === 0 && since.getDate() === 1
  if (d.measuredSeconds < 60) {
    return (
      <div className="recap__slide recap__slide--center">
        <p className="recap__eyebrow">{t('Mesuré par Relais')}</p>
        <h2 className="recap__title recap__title--small">{t('Je commence tout juste à compter')}</h2>
        <p className="recap__lead">
          {t('Relais note ton temps de jeu depuis le {date}. Ton bilan {next} sera complet, jour après jour.', {
            date: firstOfMonth(longDate().format(d.measuredSince)),
            next: d.year + 1
          })}
        </p>
      </div>
    )
  }
  return (
    <div className="recap__slide">
      <p className="recap__eyebrow">{fromStart ? t('Mesuré par Relais') : t('Mesuré par Relais depuis le {date}', { date: firstOfMonth(longDate().format(d.measuredSince)) })}</p>
      <h2 className="recap__big">
        {hours(d.measuredSeconds)} <small>{t('de jeu')}</small>
      </h2>
      <div className="recap__facts">
        <Fact value={String(d.activeDays)} label={tn(d.activeDays, 'jour de jeu', 'jours de jeu')} />
        <Fact value={String(d.longestStreak)} label={tn(d.longestStreak, 'jour d’affilée', 'jours d’affilée, au mieux')} />
        {d.bestDay && <Fact value={hours(d.bestDay.seconds)} label={t('ton plus gros jour : {day}', { day: firstOfMonth(dayFormat().format(new Date(`${d.bestDay.day}T12:00:00`))) })} />}
      </div>
      {!fromStart && <p className="recap__note">{t('Le bilan {year} couvrira l’année entière.', { year: d.year + 1 })}</p>}
    </div>
  )
}

function Finished({ d }: { d: YearRecapData }): React.JSX.Element {
  if (d.finished.length === 0) {
    return (
      <div className="recap__slide recap__slide--center">
        <p className="recap__eyebrow">{t('Jeux finis')}</p>
        <h2 className="recap__title recap__title--small">{t('Aucun jeu marqué « Fini » en {year}', { year: d.year })}</h2>
        <p className="recap__lead">{t('Dans la fiche d’un jeu, marque-le « Fini » quand tu en viens à bout : il aura sa place ici l’an prochain.')}</p>
      </div>
    )
  }
  return (
    <div className="recap__slide">
      <p className="recap__eyebrow">{t('Jeux finis en {year}', { year: d.year })}</p>
      <h2 className="recap__big">
        {d.finished.length} <small>{tn(d.finished.length, 'jeu terminé', 'jeux terminés')}</small>
      </h2>
      <Covers games={d.finished} max={big(d.finished.length) ? 6 : 14} big={big(d.finished.length)} />
    </div>
  )
}

/** Peu de jeux finis : de grandes jaquettes, juste sous le chiffre. */
function big(n: number): boolean {
  return n <= 6
}

function Summary({ d }: { d: YearRecapData }): React.JSX.Element {
  return (
    <div className="recap__slide recap__slide--summary">
      <p className="recap__eyebrow">{t('Mon année {year}', { year: d.year })}</p>
      {d.gameOfYear && (
        <div className="recap__summary-goty">
          <RecapCover game={d.gameOfYear.game} />
          <div>
            <span>{t('Jeu de l’année')}</span>
            <b>{d.gameOfYear.game.name}</b>
          </div>
        </div>
      )}
      <div className="recap__facts recap__facts--grid">
        <Fact value={String(d.played.length)} label={t('jeux lancés')} />
        <Fact value={d.measuredSeconds >= 60 ? hours(d.measuredSeconds) : '—'} label={t('mesurées par Relais')} />
        <Fact value={String(d.finished.length)} label={t('jeux finis')} />
        <Fact value={count(d.owned)} label={t('jeux dans la bibliothèque')} />
        <Fact value={String(d.installed)} label={t('installés')} />
        <Fact value={formatSize(d.installedBytes) ?? '—'} label={t('sur le disque')} />
      </div>
    </div>
  )
}

function Fact({ value, label }: { value: string; label: string }): React.JSX.Element {
  return (
    <div className="recap__fact">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  )
}
