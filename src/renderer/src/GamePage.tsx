import { useEffect, useMemo, useRef, useState } from 'react'
import {
  GAME_STATUSES,
  GAME_STATUS_LABELS,
  NOTE_MAX,
  PLATFORM_LABELS,
  type CaptureItem,
  type Collection,
  type Game,
  type GamePageInfo,
  type GameStatus,
  type PlayHistory
} from '@shared/types'
import { locale, t } from '@shared/i18n'
import { firstOfMonth, formatLastPlayed, formatPlaytime, formatSeconds, formatSize } from './format'
import { weeklyPlaytime } from './gameTracking'
import { heroArt } from './art'
import { useFallbacks } from './Home'
import { CloseIcon } from './Modal'
import { CaptureThumb, CaptureViewer } from './Captures'

interface Props {
  game: Game
  favorite: boolean
  playing: boolean
  launching: boolean
  status: GameStatus | null
  note: string
  collections: Collection[]
  onClose: () => void
  onLaunch: (game: Game) => void
  onToggleFavorite: (game: Game) => void
  onOpenFolder: (game: Game) => void
  onCollections: (game: Game) => void
  onStatusChange: (game: Game, status: GameStatus | null) => void
  onNoteChange: (game: Game, note: string) => void
  /** Ouvre la rubrique Captures sur ce jeu. */
  onOpenCaptures: (game: Game) => void
}

/** Captures personnelles montrées dans la fiche ; les autres sont dans la rubrique Captures. */
const OWN_SHOTS = 6

const dayMonth = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' })
const fullDate = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' })

/** Fiche d'un jeu : suivi, note, temps par semaine, et pour Steam la boutique, les annonces et les succès. */
export function GamePage(props: Props): React.JSX.Element {
  const { game, onClose } = props
  const [info, setInfo] = useState<GamePageInfo | null | undefined>(game.platform === 'steam' ? undefined : null)
  const [history, setHistory] = useState<PlayHistory | null>(null)
  const [shot, setShot] = useState<number | null>(null)
  const [own, setOwn] = useState<CaptureItem[] | null>(null)
  const [ownShot, setOwnShot] = useState<number | null>(null)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    if (game.platform === 'steam') void window.api.getGamePage(game.id).then((i) => alive && setInfo(i))
    void window.api.getPlayHistory().then((h) => alive && setHistory(h))
    void window.api.getCaptures().then((list) => alive && setOwn(list.filter((c) => c.gameId === game.id)))
    return () => {
      alive = false
    }
  }, [game.id, game.platform])

  useEffect(() => {
    panel.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      // Une fenêtre ouverte par-dessus la fiche (collections) se ferme seule.
      if (e.key !== 'Escape' || document.querySelectorAll('.overlay').length > 1) return
      setShot((s) => {
        if (s === null) onClose()
        return null
      })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const art = heroArt(game)
  const backdrop = useFallbacks(art.hero)
  const cover = useFallbacks([game.artwork, game.artworkFallback].filter((s): s is string => !!s))
  const inCollections = props.collections.filter((c) => c.games.includes(game.id))
  const size = formatSize(game.sizeBytes)
  const playtime = formatPlaytime(game.playtimeMinutes)
  const last = formatLastPlayed(game.lastPlayed)
  const screenshots = info?.screenshots ?? []

  return (
    <div className="overlay overlay--page" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="gamepage" role="dialog" aria-modal="true" aria-label={t('Fiche de {name}', { name: game.name })} ref={panel} tabIndex={-1}>
        <header className="gamepage__head">
          <div className="gamepage__backdrop" aria-hidden>
            {backdrop.src ? (
              <img src={backdrop.src} alt="" draggable={false} onError={backdrop.next} />
            ) : cover.src ? (
              <img className="gamepage__backdrop-blur" src={cover.src} alt="" draggable={false} />
            ) : null}
          </div>
          <button type="button" className="icon-button gamepage__close" onClick={onClose} aria-label={t('Fermer la fiche')}>
            <CloseIcon />
          </button>
          <div className="gamepage__identity">
            {cover.src && <img className="gamepage__cover" src={cover.src} alt="" draggable={false} onError={cover.next} />}
            <div className="gamepage__title">
              <p className="gamepage__eyebrow">{PLATFORM_LABELS[game.platform]}</p>
              <h2>{game.name}</h2>
              <p className="gamepage__meta">
                {[game.installed ? (size ?? t('Installé')) : t('Non installé'), playtime && t('{time} de jeu', { time: playtime }), last && t('joué {when}', { when: last })]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <div className="gamepage__actions">
                <button type="button" className="pill pill--light" onClick={() => props.onLaunch(game)} disabled={props.launching || props.playing}>
                  {props.playing ? t('En jeu') : props.launching ? t('Ouverture…') : game.installed ? t('Jouer') : t('Installer')}
                </button>
                <button type="button" className={`pill pill--glass${props.favorite ? ' pill--on' : ''}`} onClick={() => props.onToggleFavorite(game)} aria-pressed={props.favorite}>
                  {props.favorite ? t('Favori') : t('Ajouter aux favoris')}
                </button>
                <button type="button" className="pill pill--glass" onClick={() => props.onCollections(game)}>
                  {inCollections.length ? inCollections.map((c) => c.name).join(', ') : t('Collections…')}
                </button>
              </div>
            </div>
          </div>
        </header>

        <div className="gamepage__body">
          <div className="gamepage__main">
            <section className="gamepage__section">
              <h3>{t('Suivi')}</h3>
              <div className="segmented gamepage__status" role="radiogroup" aria-label={t('Où j’en suis')}>
                {[null, ...GAME_STATUSES].map((s) => (
                  <button
                    key={s ?? 'aucun'}
                    type="button"
                    role="radio"
                    aria-checked={props.status === s}
                    className={`segmented__option${props.status === s ? ' segmented__option--active' : ''}`}
                    onClick={() => props.onStatusChange(game, s)}
                  >
                    {s && <span className={`status-dot status-dot--${s}`} aria-hidden />}
                    {s ? GAME_STATUS_LABELS[s] : t('Aucun')}
                  </button>
                ))}
              </div>
              <NoteField key={game.id} value={props.note} onChange={(v) => props.onNoteChange(game, v)} />
            </section>

            <section className="gamepage__section">
              <h3>{t('Temps de jeu, semaine par semaine')}</h3>
              {history ? <WeeksChart weeks={weeklyPlaytime(history, game.id, Date.now())} since={history.since} /> : <div className="gamepage__loading" />}
            </section>

            {own && own.length > 0 && (
              <section className="gamepage__section">
                <div className="gamepage__section-head">
                  <h3>{t('Tes captures')}</h3>
                  {own.length > OWN_SHOTS && (
                    <button type="button" className="gamepage__more" onClick={() => props.onOpenCaptures(game)}>
                      {t('Tout voir ({n})', { n: own.length })}
                    </button>
                  )}
                </div>
                <div className="gamepage__own">
                  {own.slice(0, OWN_SHOTS).map((c, i) => (
                    <CaptureThumb key={c.id} capture={c} title={game.name} onOpen={() => setOwnShot(i)} />
                  ))}
                </div>
              </section>
            )}

            {info?.description && (
              <section className="gamepage__section">
                <h3>{t('À propos')}</h3>
                <p className="gamepage__description">{info.description}</p>
              </section>
            )}

            {screenshots.length > 0 && (
              <section className="gamepage__section">
                <h3>{t('Images de la boutique')}</h3>
                <div className="gamepage__shots">
                  {screenshots.map((s, i) => (
                    <button key={s.thumb} type="button" className="gamepage__shot" onClick={() => setShot(i)} aria-label={t('Agrandir la capture {n}', { n: i + 1 })}>
                      <img src={s.thumb} alt="" loading="lazy" draggable={false} />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {game.platform === 'steam' && <Achievements info={info} />}
          </div>

          <aside className="gamepage__side">
            <dl className="gamepage__facts">
              {info?.releaseDate && <Fact label={t('Sortie')} value={info.releaseDate} />}
              {info && info.developers.length > 0 && <Fact label={t('Studio')} value={info.developers.join(', ')} />}
              {info && info.genres.length > 0 && <Fact label={t('Genres')} value={info.genres.join(', ')} />}
              {info && info.dlcCount > 0 && <Fact label={t('Contenus')} value={t('{n} DLC sur la boutique', { n: info.dlcCount })} />}
              {game.installed && size && <Fact label={t('Taille')} value={size} />}
              {game.installPath && (
                <div className="gamepage__fact">
                  <dt>{t('Dossier')}</dt>
                  <dd>
                    <button type="button" className="gamepage__path" onClick={() => props.onOpenFolder(game)} title={t('Ouvrir le dossier')}>
                      {game.installPath}
                    </button>
                  </dd>
                </div>
              )}
            </dl>
            {game.platform === 'steam' && (
              <button type="button" className="gamepage__store" onClick={() => void window.api.openStorePage(game.id.slice('steam:'.length))}>
                {t('Page de la boutique Steam ↗')}
              </button>
            )}
            {info && info.news.length > 0 && (
              <section className="gamepage__news">
                <h3>{t('Annonces')}</h3>
                {info.news.map((n, i) => (
                  <button key={`${n.date}-${i}`} type="button" className="gamepage__news-item" onClick={() => void window.api.openGameNews(game.id, i)}>
                    <span className="gamepage__news-date">{firstOfMonth(fullDate.format(n.date))}</span>
                    <span className="gamepage__news-title">{n.title}</span>
                  </button>
                ))}
              </section>
            )}
          </aside>
        </div>
      </div>

      {ownShot !== null && own?.[ownShot] && (
        <CaptureViewer captures={own} index={ownShot} byId={new Map([[game.id, game]])} onIndexChange={setOwnShot} onClose={() => setOwnShot(null)} />
      )}
      {shot !== null && screenshots[shot] && (
        <div className="lightbox" onMouseDown={() => setShot(null)}>
          <img src={screenshots[shot].full} alt={t('Capture {n} de {name}', { n: shot + 1, name: game.name })} draggable={false} />
          {screenshots.length > 1 && (
            <>
              <button
                type="button"
                className="lightbox__nav lightbox__nav--prev"
                aria-label={t('Capture précédente')}
                onMouseDown={(e) => (e.stopPropagation(), setShot((shot + screenshots.length - 1) % screenshots.length))}
              >
                ‹
              </button>
              <button
                type="button"
                className="lightbox__nav lightbox__nav--next"
                aria-label={t('Capture suivante')}
                onMouseDown={(e) => (e.stopPropagation(), setShot((shot + 1) % screenshots.length))}
              >
                ›
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function Fact({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="gamepage__fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

/** Note personnelle, enregistrée en quittant le champ (et une seconde après la dernière frappe). */
function NoteField({ value, onChange }: { value: string; onChange: (v: string) => void }): React.JSX.Element {
  const [text, setText] = useState(value)
  const [saved, setSaved] = useState(true)
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef({ text, onChange })
  latest.current = { text, onChange }
  const save = (): void => {
    window.clearTimeout(timer.current)
    latest.current.onChange(latest.current.text.trim())
    setSaved(true)
  }
  // Une note en cours de frappe n'est pas perdue si la fiche se ferme.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      latest.current.onChange(latest.current.text.trim())
    },
    []
  )
  return (
    <label className="note">
      <span className="note__label">
        {t('Ma note')} <span className="note__state">{saved ? '' : t('enregistrement…')}</span>
      </span>
      <textarea
        className="note__field"
        value={text}
        maxLength={NOTE_MAX}
        rows={3}
        placeholder={t('Où j’en suis, ce qu’il me reste à faire, un code d’ami…')}
        onChange={(e) => {
          setText(e.target.value)
          setSaved(false)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(save, 1000)
        }}
        onBlur={save}
      />
    </label>
  )
}

/** Barres des 12 dernières semaines ; le survol donne le détail de la semaine. */
function WeeksChart({ weeks, since }: { weeks: { start: number; seconds: number }[]; since: number }): React.JSX.Element {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(...weeks.map((w) => w.seconds))
  const total = weeks.reduce((s, w) => s + w.seconds, 0)
  const shown = hover !== null ? weeks[hover] : null
  if (total === 0) {
    return (
      <p className="gamepage__empty">
        {t('Aucune partie mesurée sur ces 12 semaines.')}
        {since ? ` ${t('Le temps est mesuré depuis le {date}, quand l’application est ouverte.', { date: firstOfMonth(fullDate.format(since)) })}` : ''}
      </p>
    )
  }
  return (
    <div className="weeks">
      <p className="weeks__readout">
        {shown ? (
          <>
            <strong>{shown.seconds ? formatSeconds(shown.seconds) : t('Pas joué')}</strong> {t('semaine du {date}', { date: dayMonth.format(shown.start) })}
          </>
        ) : (
          <>
            <strong>{formatSeconds(total)}</strong> {t('sur 12 semaines')}
          </>
        )}
      </p>
      <div className="weeks__bars" onMouseLeave={() => setHover(null)}>
        {weeks.map((w, i) => (
          <div
            key={w.start}
            className={`weeks__col${hover === i ? ' weeks__col--hover' : ''}`}
            onMouseEnter={() => setHover(i)}
            aria-label={t('Semaine du {date} : {time}', { date: dayMonth.format(w.start), time: w.seconds ? formatSeconds(w.seconds) : t('pas joué') })}
            role="img"
          >
            <span className="weeks__bar" style={{ height: w.seconds ? `${Math.max(4, (w.seconds / max) * 100)}%` : 0 }} />
          </div>
        ))}
      </div>
      <div className="weeks__axis" aria-hidden>
        <span>{dayMonth.format(weeks[0].start)}</span>
        <span>{t('cette semaine')}</span>
      </div>
    </div>
  )
}

function Achievements({ info }: { info: GamePageInfo | null | undefined }): React.JSX.Element | null {
  const [all, setAll] = useState(false)
  const list = info?.achievements
  const unlocked = useMemo(() => list?.filter((a) => a.unlocked).length ?? 0, [list])
  if (info === undefined) return null
  if (!list) {
    return info?.achievementsNeedKey ? (
      <section className="gamepage__section">
        <h3>{t('Succès')}</h3>
        <p className="gamepage__empty">{t('Ajoute ta clé API Steam dans les réglages pour voir tes succès un par un.')}</p>
      </section>
    ) : null
  }
  const shown = all ? list : list.slice(0, 12)
  return (
    <section className="gamepage__section">
      <h3>
        {t('Succès')}{' '}
        <span className="gamepage__count">
          {unlocked} / {list.length}
        </span>
      </h3>
      <div className="achievements__bar" aria-hidden>
        <span style={{ width: `${(unlocked / list.length) * 100}%` }} />
      </div>
      <ul className="achievements">
        {shown.map((a, i) => (
          <li key={`${a.name}-${i}`} className={`achievement${a.unlocked ? '' : ' achievement--locked'}`}>
            {a.icon ? <img src={a.icon} alt="" loading="lazy" draggable={false} /> : <span className="achievement__blank" />}
            <span className="achievement__text">
              <span className="achievement__name">{a.name}</span>
              {a.description && <span className="achievement__desc">{a.description}</span>}
            </span>
            {a.unlockedAt && <span className="achievement__date">{firstOfMonth(fullDate.format(a.unlockedAt))}</span>}
          </li>
        ))}
      </ul>
      {list.length > 12 && (
        <button type="button" className="row__action" onClick={() => setAll((v) => !v)}>
          {all ? t('Moins') : t('Voir les {n} succès', { n: list.length })}
        </button>
      )}
    </section>
  )
}
