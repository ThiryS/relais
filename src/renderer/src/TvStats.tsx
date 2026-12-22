import { useEffect, useMemo, useState } from 'react'
import { language, locale, t } from '@shared/i18n'
import { PLATFORM_LABELS, type Game, type PlayHistory } from '@shared/types'
import { heroArt } from './art'
import { firstOfMonth } from './format'
import { useFallbacks } from './Home'
import { formatDuration, lastDays, totalsByGame } from './Stats'
import { Ambient } from './TvParts'
import { capitalize, clamp, useCountUp, useTvSection, type SectionHint, type TvSectionProps } from './tvSection'

const DAYS = 14
const TOP = 5
const weekday = (): Intl.DateTimeFormat => new Intl.DateTimeFormat(locale(), { weekday: 'short' })
const dayTitle = (): Intl.DateTimeFormat => new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
const sinceFormat = (): Intl.DateTimeFormat => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' })

/** Graduation de l'axe, en heures « rondes ». */
function axisHours(maxSeconds: number): number {
  const hours = maxSeconds / 3600
  return [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24].find((h) => h >= hours) ?? 24
}

interface Props extends TvSectionProps {
  games: Game[]
  hidden: ReadonlySet<string>
  recapYear: number
  onOpenPage: (game: Game) => void
  onRecap: () => void
}

type Zone = 'days' | 'top'

/** Statistiques du mode télé : les chiffres en grand, les 14 derniers jours et les jeux du mois. */
export function TvStats({ games, hidden, recapYear, onOpenPage, onRecap, report, sound }: Props): React.JSX.Element {
  const [history, setHistory] = useState<PlayHistory | null>(null)
  useEffect(() => {
    const load = (): void => void window.api.getPlayHistory().then(setHistory)
    load()
    const timer = window.setInterval(load, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games])
  const days = useMemo(() => (history ? lastDays(history, DAYS) : []), [history])
  const month = useMemo(() => (history ? lastDays(history, 30) : []), [history])
  const week = days.slice(-7).reduce((n, d) => n + d.seconds, 0)
  const monthTotal = month.reduce((n, d) => n + d.seconds, 0)
  const record = month.reduce<(typeof month)[number] | null>((best, d) => (d.seconds > (best?.seconds ?? 0) ? d : best), null)
  const allTime = useMemo(() => games.filter((g) => !hidden.has(g.id)).reduce((n, g) => n + (g.playtimeMinutes ?? 0), 0), [games, hidden])
  const top = useMemo(
    () =>
      totalsByGame(month)
        .map(([id, s]) => ({ game: byId.get(id), seconds: s }))
        .filter((t): t is { game: Game; seconds: number } => !!t.game && !hidden.has(t.game.id))
        .slice(0, TOP),
    [month, byId, hidden]
  )

  const [zone, setZone] = useState<Zone>('days')
  const [day, setDay] = useState(DAYS - 1)
  const [pick, setPick] = useState(0)
  const zoneNow: Zone = zone === 'top' && top.length === 0 ? 'days' : zone
  const selected = days[clamp(day, 0, DAYS - 1)]

  const hints: SectionHint[] = [
    ...(zoneNow === 'top' ? [{ button: 'south' as const, label: t('Fiche du jeu') }] : []),
    { button: 'north', label: t('Bilan {year}', { year: recapYear }) }
  ]
  useTvSection(report, {
    hints,
    handle: (intent) => {
      if (intent === 'y') {
        sound('open')
        onRecap()
        return true
      }
      if (intent === 'up' || intent === 'down') {
        const next: Zone = intent === 'up' ? 'days' : top.length ? 'top' : 'days'
        sound(next === zoneNow ? 'error' : 'move')
        setZone(next)
        return true
      }
      if (intent === 'left' || intent === 'right') {
        const step = intent === 'left' ? -1 : 1
        if (zoneNow === 'days') {
          const next = clamp(day + step, 0, DAYS - 1)
          sound(next === day ? 'error' : 'move')
          setDay(next)
        } else {
          const next = clamp(pick + step, 0, top.length - 1)
          sound(next === pick ? 'error' : 'move')
          setPick(next)
        }
        return true
      }
      if (intent === 'a') {
        if (zoneNow === 'top' && top[pick]) {
          sound('open')
          onOpenPage(top[pick].game)
        } else sound('error')
        return true
      }
      return false
    }
  })

  const max = axisHours(Math.max(3600, ...days.map((d) => d.seconds)))
  const ticks = [0, max / 2, max]
  const featured = top[zoneNow === 'top' ? pick : 0]?.game

  return (
    <div className="tvs">
      <Ambient game={featured ?? null} />
      <header className="tvs__head">
        <p className="tv-eyebrow">{t('Ton temps de jeu')}</p>
        <p className="tvs__since">
          {history ? t('Mesuré par Relais depuis le {date}', { date: firstOfMonth(sinceFormat().format(history.since)) }) : t('Lecture de l’historique…')}
        </p>
      </header>

      <section className="tvs__kpis">
        <Kpi label={t('Cette semaine')} seconds={week} />
        <Kpi label={t('30 derniers jours')} seconds={monthTotal} />
        <Kpi
          label={t('Ta plus grosse journée')}
          seconds={record?.seconds ?? 0}
          sub={record ? capitalize(firstOfMonth(dayTitle().format(record.date))) : t('Pas encore de partie')}
        />
        <Kpi
          label={t('Depuis toujours')}
          seconds={allTime * 60}
          sub={allTime > 0 ? t('D’après Steam, Epic, Battle.net et Ubisoft Connect') : t('Connecte Steam ou Epic pour le voir')}
        />
      </section>

      <section className={`tvs__chart${zoneNow === 'days' ? ' tvs__chart--active' : ''}`} aria-label={t('Temps de jeu des 14 derniers jours')}>
        <div className="tvs__plot">
          <div className="tvs__grid" aria-hidden>
            {ticks.map((tick) => (
              <div key={tick} className="tvs__tick" style={{ bottom: `${(tick / max) * 100}%` }}>
                <span>{tick === 0 ? '' : t('{h} h', { h: tick.toLocaleString(locale()) })}</span>
              </div>
            ))}
          </div>
          <div className="tvs__bars">
            {days.map((d, i) => {
              const date = new Date(d.date)
              const today = i === DAYS - 1
              return (
                <button
                  key={d.key}
                  type="button"
                  tabIndex={-1}
                  className={`tvs__day${i === day ? ' tvs__day--selected' : ''}${today ? ' tvs__day--today' : ''}`}
                  onMouseEnter={() => {
                    setZone('days')
                    setDay(i)
                  }}
                  aria-label={t('{day} : {time}', { day: dayTitle().format(d.date), time: formatDuration(d.seconds) })}
                >
                  <span className="tvs__bar-zone">
                    <span className="tvs__bar" style={{ height: `${(d.seconds / 3600 / max) * 100}%`, animationDelay: `${i * 35}ms` }} />
                  </span>
                  <span className="tvs__day-label">
                    {today ? t('Auj.') : weekday().format(date).replace('.', '')}
                    <b>{date.getDate()}</b>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        <aside className="tvs__detail" key={selected?.key}>
          {selected && (
            <>
              <h3>{capitalize(firstOfMonth(dayTitle().format(selected.date)))}</h3>
              <p className="tvs__detail-total">{selected.seconds > 0 ? formatDuration(selected.seconds) : t('Aucune partie')}</p>
              <ul>
                {selected.games.slice(0, 4).map(([id, s]) => {
                  const g = byId.get(id)
                  return (
                    <li key={id}>
                      <Cover game={g} />
                      <span className="tvs__detail-name">{g?.name ?? t('Jeu retiré')}</span>
                      <span className="tvs__detail-time">{formatDuration(s)}</span>
                      <i style={{ width: `${(s / selected.seconds) * 100}%` }} />
                    </li>
                  )
                })}
              </ul>
              {selected.games.length > 4 && <p className="tvs__detail-more">{t('et {n} autres', { n: selected.games.length - 4 })}</p>}
            </>
          )}
        </aside>
      </section>

      <section className={`tvs__top${zoneNow === 'top' ? ' tvs__top--active' : ''}`}>
        <h2 className="tv-section-title">{t('Les plus joués ces 30 jours')}</h2>
        {top.length === 0 ? (
          <p className="tvs__empty">{t('Lance un jeu avec Relais ouvert : ton temps de jeu s’affichera ici.')}</p>
        ) : (
          <div className="tvs__cards">
            {top.map((row, i) => (
              <TopCard
                key={row.game.id}
                rank={i + 1}
                game={row.game}
                seconds={row.seconds}
                share={row.seconds / top[0].seconds}
                selected={zoneNow === 'top' && i === pick}
                onHover={() => {
                  setZone('top')
                  setPick(i)
                }}
                onOpen={() => onOpenPage(row.game)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function Kpi({ label, seconds, sub }: { label: string; seconds: number; sub?: string }): React.JSX.Element {
  const shown = useCountUp(seconds)
  const minutes = Math.round(shown / 60)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return (
    <div className="tvs-kpi">
      <span className="tvs-kpi__label">{label}</span>
      <span className="tvs-kpi__value">
        {h > 0 ? (
          <>
            {h.toLocaleString(locale())}
            <small>{t('h')}</small>
            {h < 100 && m > 0 && (
              <>
                {' '}
                {language() === 'fr' ? String(m).padStart(2, '0') : m}
                {language() !== 'fr' && <small>m</small>}
              </>
            )}
          </>
        ) : (
          <>
            {m}
            <small>{t('min')}</small>
          </>
        )}
      </span>
      {sub && <span className="tvs-kpi__sub">{sub}</span>}
    </div>
  )
}

function TopCard({
  rank,
  game,
  seconds,
  share,
  selected,
  onHover,
  onOpen
}: {
  rank: number
  game: Game
  seconds: number
  share: number
  selected: boolean
  onHover: () => void
  onOpen: () => void
}): React.JSX.Element {
  const hero = useFallbacks(useMemo(() => [...heroArt(game).hero, ...[game.artwork, game.artworkFallback].filter((s): s is string => !!s)], [game]))
  return (
    <button
      type="button"
      tabIndex={-1}
      className={`tvs-card${selected ? ' tvs-card--selected' : ''}`}
      style={{ animationDelay: `${rank * 60}ms` }}
      onMouseEnter={onHover}
      onClick={onOpen}
    >
      {hero.src && <img src={hero.src} alt="" onError={hero.next} draggable={false} />}
      <span className="tvs-card__shade" />
      <span className="tvs-card__rank">{rank}</span>
      <span className="tvs-card__text">
        <b>{game.name}</b>
        <span>
          {formatDuration(seconds)} · {PLATFORM_LABELS[game.platform]}
        </span>
      </span>
      <span className="tvs-card__meter">
        <i style={{ width: `${share * 100}%` }} />
      </span>
    </button>
  )
}

function Cover({ game }: { game: Game | undefined }): React.JSX.Element {
  const art = useFallbacks(useMemo(() => (game ? [game.artwork, game.artworkFallback, game.icon].filter((s): s is string => !!s) : []), [game]))
  return art.src ? <img className="tvs__cover" src={art.src} alt="" onError={art.next} draggable={false} /> : <span className="tvs__cover" />
}
