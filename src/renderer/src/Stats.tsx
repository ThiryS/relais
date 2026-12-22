import { useCallback, useEffect, useMemo, useState } from 'react'
import { locale, t, tn } from '@shared/i18n'
import { PLATFORM_LABELS, type DriveInfo, type Game, type PlayHistory } from '@shared/types'
import { firstOfMonth, formatHoursMinutes, formatLastPlayed, formatSize } from './format'
import { useFallbacks } from './useFallbacks'

const DAY_MS = 86_400_000
/** Un jeu installé non lancé depuis ce délai est proposé au ménage. */
const STALE_MS = 90 * DAY_MS
/** En dessous, un jeu ne vaut pas la peine d'être proposé au ménage. */
const MIN_CLEANUP_BYTES = 2 * 1024 ** 3

const dayFormat = (): Intl.DateTimeFormat => new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
const shortDay = (): Intl.DateTimeFormat => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' })
const longDate = (): Intl.DateTimeFormat => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' })

function dayKey(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** « 2 h 15 », « 45 min », « 0 min ». */
export function formatDuration(seconds: number): string {
  return formatHoursMinutes(Math.round(seconds / 60))
}

interface DayStat {
  key: string
  date: number
  seconds: number
  games: [string, number][]
}

/** Les `count` derniers jours, du plus ancien au plus récent, jours sans jeu compris. */
export function lastDays(history: PlayHistory, count: number, now = Date.now()): DayStat[] {
  const days: DayStat[] = []
  for (let i = count - 1; i >= 0; i--) {
    const date = now - i * DAY_MS
    const key = dayKey(date)
    const games = Object.entries(history.days[key] ?? {}).sort((a, b) => b[1] - a[1])
    days.push({ key, date, seconds: games.reduce((n, [, s]) => n + s, 0), games })
  }
  return days
}

/** Total par jeu sur une liste de jours, du plus joué au moins joué. */
export function totalsByGame(days: readonly DayStat[]): [string, number][] {
  const totals = new Map<string, number>()
  for (const d of days) for (const [id, s] of d.games) totals.set(id, (totals.get(id) ?? 0) + s)
  return [...totals].sort((a, b) => b[1] - a[1])
}

/** Graduation « ronde » de l'axe, en heures : 1, 2, 3, 4, 6, 8, 12… */
function niceMaxHours(maxSeconds: number): number {
  const hours = maxSeconds / 3600
  return [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24].find((h) => h >= hours) ?? 24
}

interface Props {
  games: Game[]
  hidden: ReadonlySet<string>
  onShowGame: (gameId: string) => void
  onOpenFolder: (game: Game) => void
  onUninstall: (game: Game) => void
  recapYear: number
  onOpenRecap: () => void
}

export function StatsView({ games, hidden, onShowGame, onOpenFolder, onUninstall, recapYear, onOpenRecap }: Props): React.JSX.Element {
  const [history, setHistory] = useState<PlayHistory | null>(null)
  const [drives, setDrives] = useState<DriveInfo[] | null>(null)

  const load = useCallback(() => {
    void window.api.getPlayHistory().then(setHistory)
    void window.api.getDrives().then(setDrives)
  }, [])
  useEffect(() => {
    load()
    // Le temps du jour avance pendant qu'on joue : la page se relit toutes les minutes.
    const timer = window.setInterval(() => void window.api.getPlayHistory().then(setHistory), 60_000)
    return () => window.clearInterval(timer)
  }, [load])

  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games])

  return (
    <>
      <header className="topbar">
        <div className="topbar__title">
          <h1>{t('Statistiques')}</h1>
          <p className="topbar__subtitle">
            {history
              ? t('Temps de jeu mesuré par l’application depuis le {date}, quand elle est ouverte ou dans la zone de notification', {
                  date: firstOfMonth(longDate().format(history.since))
                })
              : t('Temps de jeu et espace disque')}
          </p>
        </div>
        <div className="topbar__actions">
          <button type="button" className="button" onClick={onOpenRecap}>
            {t('Bilan {year}', { year: recapYear })}
          </button>
          <button type="button" className="button" onClick={load}>
            <span className="refresh-icon" aria-hidden />
            {t('Actualiser')}
          </button>
        </div>
      </header>
      <main className="content stats">
        {history ? <PlaytimeSection history={history} byId={byId} onShowGame={onShowGame} /> : <div className="wf-loading"><span className="spinner" aria-hidden /> {t('Lecture…')}</div>}
        <AllTimeSection games={games.filter((g) => !hidden.has(g.id))} onShowGame={onShowGame} />
        <DiskSection
          games={games.filter((g) => g.installed && !hidden.has(g.id))}
          drives={drives}
          onOpenFolder={onOpenFolder}
          onUninstall={onUninstall}
        />
      </main>
    </>
  )
}

// ---------- Temps de jeu mesuré ----------

function PlaytimeSection({
  history,
  byId,
  onShowGame
}: {
  history: PlayHistory
  byId: Map<string, Game>
  onShowGame: (gameId: string) => void
}): React.JSX.Element {
  const [table, setTable] = useState(false)
  const days = useMemo(() => lastDays(history, 30), [history])
  const week = days.slice(-7)
  const sum = (list: DayStat[]): number => list.reduce((n, d) => n + d.seconds, 0)
  const month = totalsByGame(days)
  const best = month[0]
  const name = (id: string): string => byId.get(id)?.name ?? t('Jeu retiré de la bibliothèque')

  return (
    <section className="stats-section">
      <div className="stats-kpis">
        <Tile label={t('Aujourd’hui')} value={formatDuration(days[days.length - 1].seconds)} />
        <Tile label={t('7 derniers jours')} value={formatDuration(sum(week))} />
        <Tile label={t('30 derniers jours')} value={formatDuration(sum(days))} />
        <Tile label={t('Jeu du mois')} value={best ? name(best[0]) : '—'} sub={best ? formatDuration(best[1]) : t('Aucune partie mesurée')} />
      </div>

      <div className="stats-card">
        <div className="stats-card__head">
          <h2>{t('Heures de jeu par jour')}</h2>
          <button type="button" className="link link--subtle" onClick={() => setTable((shown) => !shown)}>
            {table ? t('Voir le graphique') : t('Voir en tableau')}
          </button>
        </div>
        {sum(days) === 0 ? (
          <p className="stats-empty">
            {t('Rien de mesuré sur 30 jours pour l’instant. Lance un jeu : l’application relève le jeu en cours toutes les 15 secondes.')}
          </p>
        ) : table ? (
          <DayTable days={days.filter((d) => d.seconds > 0).reverse()} name={name} />
        ) : (
          <DayChart days={days} name={name} />
        )}
      </div>

      {month.length > 0 && (
        <div className="stats-card">
          <div className="stats-card__head">
            <h2>{t('Les plus joués sur 30 jours')}</h2>
          </div>
          <RankBars
            rows={month.slice(0, 8).map(([id, s]) => ({ id, game: byId.get(id), name: name(id), value: s, label: formatDuration(s) }))}
            onShowGame={onShowGame}
          />
        </div>
      )}
    </section>
  )
}

export function Tile({ label, value, sub }: { label: string; value: string; sub?: string }): React.JSX.Element {
  return (
    <div className="stats-tile">
      <span className="stats-tile__label">{label}</span>
      <b className="stats-tile__value" title={value}>
        {value}
      </b>
      {sub && <span className="stats-tile__sub">{sub}</span>}
    </div>
  )
}

function DayChart({ days, name }: { days: DayStat[]; name: (id: string) => string }): React.JSX.Element {
  const [active, setActive] = useState<number | null>(null)
  const maxHours = niceMaxHours(Math.max(...days.map((d) => d.seconds)))
  const ticks = [0, maxHours / 2, maxHours]
  const hovered = active !== null ? days[active] : null

  return (
    <div className="daychart">
      <div className="daychart__plot">
        {ticks.map((h) => (
          <div key={h} className="daychart__grid" style={{ bottom: `${(h / maxHours) * 100}%` }}>
            <span>{t('{h} h', { h: h.toLocaleString(locale()) })}</span>
          </div>
        ))}
        <div className="daychart__bars" onMouseLeave={() => setActive(null)}>
          {days.map((d, i) => (
            <button
              key={d.key}
              type="button"
              className={`daychart__col${active === i ? ' daychart__col--active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              aria-label={t('{day} : {time}', { day: firstOfMonth(dayFormat().format(d.date)), time: formatDuration(d.seconds) })}
            >
              {d.seconds > 0 && <i style={{ height: `max(3px, ${(d.seconds / 3600 / maxHours) * 100}%)` }} />}
            </button>
          ))}
        </div>
        {hovered && (
          <div
            className="daychart__tip"
            style={{ left: `${((active! + 0.5) / days.length) * 100}%` }}
            data-side={active! > days.length * 0.7 ? 'left' : 'right'}
          >
            <b>{firstOfMonth(dayFormat().format(hovered.date))}</b>
            <span className="daychart__tip-total">{hovered.seconds ? formatDuration(hovered.seconds) : t('Pas de jeu')}</span>
            {hovered.games.slice(0, 4).map(([id, s]) => (
              <span key={id} className="daychart__tip-row">
                <span>{name(id)}</span>
                <span>{formatDuration(s)}</span>
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="daychart__axis">
        {days.map((d, i) => (
          <span key={d.key}>{i % 7 === days.length % 7 || i === days.length - 1 ? (i === days.length - 1 ? t('Auj.') : shortDay().format(d.date)) : ''}</span>
        ))}
      </div>
    </div>
  )
}

function DayTable({ days, name }: { days: DayStat[]; name: (id: string) => string }): React.JSX.Element {
  return (
    <table className="stats-table">
      <thead>
        <tr>
          <th>{t('Jour')}</th>
          <th>{t('Temps')}</th>
          <th>{t('Jeux')}</th>
        </tr>
      </thead>
      <tbody>
        {days.map((d) => (
          <tr key={d.key}>
            <td>{firstOfMonth(dayFormat().format(d.date))}</td>
            <td className="stats-table__num">{formatDuration(d.seconds)}</td>
            <td>{d.games.map(([id, s]) => `${name(id)} (${formatDuration(s)})`).join(', ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

interface RankRow {
  id: string
  game: Game | undefined
  name: string
  value: number
  label: string
  sub?: string
}

function RankBars({ rows, onShowGame }: { rows: RankRow[]; onShowGame: (gameId: string) => void }): React.JSX.Element {
  const max = Math.max(...rows.map((r) => r.value), 1)
  return (
    <ol className="rank">
      {rows.map((r) => (
        <li key={r.id}>
          <button type="button" className="rank__row" onClick={() => onShowGame(r.id)} disabled={!r.game} title={r.game ? t('Afficher dans la bibliothèque') : undefined}>
            <Thumb game={r.game} />
            <span className="rank__name">
              {r.name}
              {r.sub && <small>{r.sub}</small>}
            </span>
            <span className="rank__bar">
              <i style={{ width: `${(r.value / max) * 100}%` }} />
            </span>
            <span className="rank__value">{r.label}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

function Thumb({ game }: { game: Game | undefined }): React.JSX.Element {
  const sources = game ? [game.artwork, game.artworkFallback].filter((s): s is string => !!s) : []
  const { src, next } = useFallbacks(sources)
  if (src) return <img className="rank__thumb" src={src} alt="" loading="lazy" onError={next} />
  if (game?.icon) return <img className="rank__thumb rank__thumb--icon" src={game.icon} alt="" />
  return <span className="rank__thumb" />
}

// ---------- Depuis toujours (comptes Steam et Epic, mesure Battle.net) ----------

function AllTimeSection({ games, onShowGame }: { games: Game[]; onShowGame: (gameId: string) => void }): React.JSX.Element | null {
  const top = useMemo(
    () => games.filter((g) => (g.playtimeMinutes ?? 0) > 0).sort((a, b) => b.playtimeMinutes! - a.playtimeMinutes!),
    [games]
  )
  if (top.length === 0) return null
  const totalMinutes = top.reduce((n, g) => n + g.playtimeMinutes!, 0)
  return (
    <section className="stats-section">
      <div className="stats-card">
        <div className="stats-card__head">
          <h2>{t('Depuis toujours')}</h2>
          <span className="stats-card__note">
            {t('{time} au total sur {n} jeux · d’après Steam et Epic, et la mesure de Relais pour Battle.net et Ubisoft', {
              time: formatDuration(totalMinutes * 60),
              n: top.length
            })}
          </span>
        </div>
        <RankBars
          rows={top.slice(0, 10).map((g) => ({
            id: g.id,
            game: g,
            name: g.name,
            value: g.playtimeMinutes!,
            // Heures pleines seulement (« 12 h »), ou minutes sous l'heure.
            label: formatHoursMinutes(g.playtimeMinutes! < 60 ? g.playtimeMinutes! : Math.floor(g.playtimeMinutes! / 60) * 60),
            sub: PLATFORM_LABELS[g.platform]
          }))}
          onShowGame={onShowGame}
        />
      </div>
    </section>
  )
}

// ---------- Espace disque ----------

function DiskSection({
  games,
  drives,
  onOpenFolder,
  onUninstall
}: {
  games: Game[]
  drives: DriveInfo[] | null
  onOpenFolder: (game: Game) => void
  onUninstall: (game: Game) => void
}): React.JSX.Element {
  const [all, setAll] = useState(false)
  const now = Date.now()
  const sized = games.filter((g) => g.sizeBytes).sort((a, b) => b.sizeBytes! - a.sizeBytes!)
  const stale = sized.filter((g) => g.sizeBytes! >= MIN_CLEANUP_BYTES && (!g.lastPlayed || now - g.lastPlayed > STALE_MS))
  const staleBytes = stale.reduce((n, g) => n + g.sizeBytes!, 0)
  const list = all ? sized : stale

  return (
    <section className="stats-section">
      <div className="stats-card">
        <div className="stats-card__head">
          <h2>{t('Espace disque')}</h2>
          {stale.length > 0 && (
            <span className="stats-card__note">
              {tn(stale.length, '{size} à récupérer : {n} jeu pas lancé depuis 3 mois', '{size} à récupérer : {n} jeux pas lancés depuis 3 mois', {
                size: formatSize(staleBytes) ?? ''
              })}
            </span>
          )}
        </div>

        <div className="drives">
          {(drives ?? []).map((d) => {
            const gamesBytes = sized.filter((g) => g.installPath?.toUpperCase().startsWith(d.root)).reduce((n, g) => n + g.sizeBytes!, 0)
            const used = d.totalBytes - d.freeBytes
            const other = Math.max(0, used - gamesBytes)
            const pct = (v: number): string => `${(v / d.totalBytes) * 100}%`
            return (
              <div key={d.root} className="drive">
                <div className="drive__head">
                  <b>{t('Disque {drive}', { drive: d.root.slice(0, 2) })}</b>
                  <span>
                    {t('{free} libres sur {total}', { free: formatSize(d.freeBytes) ?? '', total: formatSize(d.totalBytes) ?? '' })}
                  </span>
                </div>
                <div className="drive__bar" role="img" aria-label={t('Jeux {games}, autres fichiers {other}, libre {free}', {
                    games: formatSize(gamesBytes) ?? '',
                    other: formatSize(other) ?? '',
                    free: formatSize(d.freeBytes) ?? ''
                  })}>
                  <i className="drive__games" style={{ width: pct(gamesBytes) }} title={t('Jeux : {size}', { size: formatSize(gamesBytes) ?? '' })} />
                  <i className="drive__other" style={{ width: pct(other) }} title={t('Autres fichiers : {size}', { size: formatSize(other) ?? '' })} />
                </div>
                <div className="drive__legend">
                  <span>
                    <i className="drive__swatch drive__games" /> {t('Jeux')} {formatSize(gamesBytes)}
                  </span>
                  <span>
                    <i className="drive__swatch drive__other" /> {t('Autres fichiers')} {formatSize(other)}
                  </span>
                  <span>
                    <i className="drive__swatch drive__free" /> {t('Libre')} {formatSize(d.freeBytes)}
                  </span>
                </div>
              </div>
            )
          })}
        </div>

        <div className="cleanup__tools">
          <div className="segmented" role="tablist">
            <button type="button" role="tab" aria-selected={!all} className={`segmented__option${!all ? ' segmented__option--active' : ''}`} onClick={() => setAll(false)}>
              {t('Pas lancés depuis 3 mois')} <span className="segmented__count">{stale.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={all} className={`segmented__option${all ? ' segmented__option--active' : ''}`} onClick={() => setAll(true)}>
              {t('Tous les jeux installés')} <span className="segmented__count">{sized.length}</span>
            </button>
          </div>
        </div>
        {list.length === 0 ? (
          <p className="stats-empty">{t('Rien à signaler : tous les gros jeux installés ont été lancés ces 3 derniers mois.')}</p>
        ) : (
          <ul className="cleanup">
            {list.map((g) => (
              <li key={g.id} className="cleanup__row">
                <Thumb game={g} />
                <span className="cleanup__name">
                  {g.name}
                  <small>
                    {PLATFORM_LABELS[g.platform]} · {g.lastPlayed ? t('joué {when}', { when: formatLastPlayed(g.lastPlayed) ?? '' }) : t('jamais lancé depuis ce PC')}
                  </small>
                </span>
                <span className="cleanup__size">{formatSize(g.sizeBytes)}</span>
                <button type="button" className="button button--ghost" onClick={() => onOpenFolder(g)}>
                  {t('Dossier')}
                </button>
                <button type="button" className="button button--ghost button--danger" onClick={() => onUninstall(g)}>
                  {t('Désinstaller…')}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="stats-card__foot">
          {t('La désinstallation passe par {steam}, {epic}, {battlenet} ou {ubisoft} : l’application ne supprime rien elle-même.', {
            steam: PLATFORM_LABELS.steam,
            epic: PLATFORM_LABELS.epic,
            battlenet: PLATFORM_LABELS.battlenet,
            ubisoft: PLATFORM_LABELS.ubisoft
          })}
        </p>
      </div>
    </section>
  )
}
