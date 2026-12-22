import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import {
  GAME_STATUS_LABELS,
  PLATFORM_LABELS,
  type AppView,
  type Collection,
  type EpicFreeGame,
  type Game,
  type GameDetails,
  type GameStatus,
  type NowPlayingEntry
} from '@shared/types'
import { locale, t, tn } from '@shared/i18n'
import { heroArt } from './art'
import { EpicFreeCard } from './EpicFree'
import { CloseIcon } from './Modal'
import { formatElapsed, formatLastPlayed, formatPlaytime, formatSize } from './format'
import { forgottenGames, toFinish } from './gameTracking'
import { Trailer } from './Trailer'
import { WishlistRow } from './WishlistRow'
import { useFallbacks } from './useFallbacks'

/** Jaquettes gardées par rangée ; la rangée n'en montre que ce qui tient en largeur. */
const ROW_LIMIT = 16
/** Largeur minimale d'une jaquette et écart entre deux, en px (voir .row__strip). */
const TILE_MIN = 136
const TILE_GAP = 16

interface Props {
  games: Game[]
  favorites: ReadonlySet<string>
  playing: ReadonlySet<string>
  launching: ReadonlySet<string>
  epicFree: EpicFreeGame[] | null
  onDismissEpicFree: () => void
  /** Comptes à connecter (Steam, Epic) : une carte le propose à côté de l'affiche. */
  toConnect: string[]
  onConnect: () => void
  onLaunch: (game: Game) => void
  onToggleFavorite: (game: Game) => void
  onContextMenu: (game: Game, x: number, y: number) => void
  onOpenView: (view: AppView) => void
  onScrolledChange: (scrolled: boolean) => void
  nowPlaying: NowPlayingEntry[]
  collections: Collection[]
  /** Bandes-annonces autorisées dans les réglages. */
  trailers: boolean
  /** « Revenir au jeu » : ramène la fenêtre du jeu en cours. */
  onFocusGame: (game: Game) => void
  gameStatus: Record<string, GameStatus>
  onOpenPage: (game: Game) => void
  /** Place réservée au robot Relais, à côté des rangées. */
  mascot?: React.ReactNode
  /** « À quoi jouer ? » : tirage au sort. */
  onPick: () => void
  /** Année du bilan à proposer (décembre, début janvier), sinon null. */
  recapYear: number | null
  onOpenRecap: () => void
  onDismissRecap: () => void
}

/** Le jeu mis en avant par défaut : celui qui tourne, sinon le dernier joué, sinon le premier installé. */
export function pickFeatured(games: readonly Game[], playing: ReadonlySet<string>): Game | null {
  const running = games.find((g) => playing.has(g.id))
  if (running) return running
  const installed = games.filter((g) => g.installed)
  const recent = installed.filter((g) => g.lastPlayed !== null).sort((a, b) => b.lastPlayed! - a.lastPlayed!)[0]
  return recent ?? [...installed].sort((a, b) => a.name.localeCompare(b.name, locale()))[0] ?? games[0] ?? null
}

/** Accueil : le jeu à reprendre en grand, puis des rangées de jaquettes. */
export function HomeView(props: Props): React.JSX.Element {
  const { games, playing, onScrolledChange } = props
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /** Pendant la transition, l'affiche porte le nom partagé avec la jaquette cliquée. */
  const [morphing, setMorphing] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const scrollFrame = useRef(0)

  const featured = useMemo(() => {
    const chosen = selectedId ? games.find((g) => g.id === selectedId) : null
    return chosen ?? pickFeatured(games, playing)
  }, [games, playing, selectedId])

  const recent = useMemo(
    () =>
      games
        .filter((g) => g.lastPlayed !== null)
        .sort((a, b) => b.lastPlayed! - a.lastPlayed!)
        .slice(0, ROW_LIMIT),
    [games]
  )
  const favorites = useMemo(() => games.filter((g) => props.favorites.has(g.id)).sort((a, b) => a.name.localeCompare(b.name, locale())), [games, props.favorites])
  const all = useMemo(() => [...games].sort((a, b) => Number(b.installed) - Number(a.installed) || a.name.localeCompare(b.name, locale())), [games])
  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games])
  const collectionRows = props.collections
    .map((c) => ({ collection: c, games: c.games.map((id) => byId.get(id)).filter((g): g is Game => !!g) }))
    .filter((r) => r.games.length > 0)
  const unfinished = useMemo(() => toFinish(games, props.gameStatus).slice(0, ROW_LIMIT), [games, props.gameStatus])
  const forgotten = useMemo(() => forgottenGames(games, props.gameStatus, playing), [games, props.gameStatus, playing])
  const updates = useMemo(() => games.filter((g) => g.installed && g.updatePending).sort((a, b) => a.name.localeCompare(b.name, locale())), [games])
  const ambient = useAmbient(featured)

  // Cartes posées sur l'affiche : trois au plus, les plus utiles d'abord, affichées dans l'ordre de la liste.
  const asideCards = [
    props.recapYear !== null && {
      key: 'bilan',
      rank: 4,
      node: (
        <div key="bilan" className="glass-card">
          <button type="button" className="icon-button glass-card__close" onClick={props.onDismissRecap} aria-label={t('Masquer le bilan')} title={t('Masquer')}>
            <CloseIcon />
          </button>
          <p className="glass-card__eyebrow">{t('Bilan {year}', { year: props.recapYear })}</p>
          <p className="glass-card__title">{t('Ton année de jeu est prête')}</p>
          <p className="glass-card__text">{t('Jeu de l’année, top 5, jeux finis… à garder en image.')}</p>
          <button type="button" className="glass-card__link" onClick={props.onOpenRecap}>
            {t('Voir mon bilan')}
          </button>
        </div>
      )
    },
    updates.length > 0 && { key: 'maj', rank: 3, node: <UpdatesCard key="maj" games={updates} /> },
    props.epicFree && { key: 'epic', rank: 2, node: <EpicFreeCard key="epic" games={props.epicFree} onDismiss={props.onDismissEpicFree} /> },
    props.toConnect.length > 0 && {
      key: 'comptes',
      rank: 1,
      node: (
        <div key="comptes" className="glass-card">
          <p className="glass-card__eyebrow">{t('Comptes')}</p>
          <p className="glass-card__title">{t('Connecte {platforms}', { platforms: new Intl.ListFormat(locale(), { type: 'conjunction' }).format(props.toConnect) })}</p>
          <p className="glass-card__text">{t('Pour voir aussi les jeux non installés, ton temps de jeu et tes amis.')}</p>
          <button type="button" className="glass-card__link" onClick={props.onConnect}>
            {t('Connecter')}
          </button>
        </div>
      )
    }
  ].filter((c): c is { key: string; rank: number; node: React.JSX.Element } => !!c)
  const keptRanks = new Set(asideCards.map((c) => c.rank).sort((a, b) => a - b).slice(0, 3))
  for (let i = asideCards.length - 1; i >= 0; i--) if (!keptRanks.has(asideCards[i].rank)) asideCards.splice(i, 1)

  useEffect(() => () => onScrolledChange(false), [onScrolledChange])

  /** La jaquette cliquée s'agrandit jusqu'à devenir l'affiche (View Transitions), sinon simple fondu. */
  const select = useCallback((game: Game, tile?: HTMLElement) => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const apply = (): void => {
      setSelectedId(game.id)
      if (scroller.current) scroller.current.scrollTop = 0
    }
    if (reduced || !tile || !document.startViewTransition) {
      apply()
      return
    }
    tile.style.viewTransitionName = 'affiche'
    const transition = document.startViewTransition(() => {
      tile.style.viewTransitionName = ''
      flushSync(() => {
        apply()
        setMorphing(true)
      })
    })
    void transition.finished.finally(() => setMorphing(false))
  }, [])
  const rowProps = { featuredId: featured?.id ?? null, playing, onSelect: select, onLaunch: props.onLaunch, onContextMenu: props.onContextMenu }

  const onScroll = (e: React.UIEvent<HTMLDivElement>): void => {
    const el = e.currentTarget
    onScrolledChange(el.scrollTop > 24)
    // Léger effet de profondeur : l'image de l'affiche défile moins vite que la page.
    cancelAnimationFrame(scrollFrame.current)
    scrollFrame.current = requestAnimationFrame(() => el.style.setProperty('--hero-shift', `${Math.round(el.scrollTop * 0.35)}px`))
  }

  return (
    <div className="home" ref={scroller} onScroll={onScroll} style={ambient ? ({ '--ambient': ambient } as React.CSSProperties) : undefined}>
      {featured ? (
        <Hero
          game={featured}
          playing={playing.has(featured.id)}
          launching={props.launching.has(featured.id)}
          favorite={props.favorites.has(featured.id)}
          chosen={selectedId === featured.id}
          morphing={morphing}
          session={props.nowPlaying.find((e) => e.gameId === featured.id) ?? null}
          trailers={props.trailers}
          onFocusGame={props.onFocusGame}
          status={props.gameStatus[featured.id] ?? null}
          onOpenPage={props.onOpenPage}
          onLaunch={props.onLaunch}
          onToggleFavorite={props.onToggleFavorite}
        >
          {asideCards.length > 0 && <div className="hero__aside">{asideCards.map((c) => c.node)}</div>}
        </Hero>
      ) : (
        <div className="hero hero--empty">
          <div className="hero__content">
            {props.mascot}
            <h1 className="hero__name">{t('Aucun jeu trouvé')}</h1>
            <p className="hero__meta">{t('Aucun jeu Steam, Epic Games, Battle.net ou Ubisoft Connect n’a été trouvé sur ce PC.')}</p>
          </div>
        </div>
      )}

      <div className="home__rows">
        {featured && props.mascot && <div className="home__mascot">{props.mascot}</div>}
        {recent.length > 0 && <Row title={t('Joués récemment')} games={recent} {...rowProps} />}
        {unfinished.length > 0 && <Row title={t('À finir')} games={unfinished} action={{ label: t('Tirer au sort'), onClick: props.onPick }} {...rowProps} />}
        {favorites.length > 0 && <Row title={t('Favoris')} games={favorites} {...rowProps} />}
        <WishlistRow />
        {collectionRows.map((r) => (
          <Row key={r.collection.id} title={r.collection.name} count={r.games.length} games={r.games.slice(0, ROW_LIMIT)} {...rowProps} />
        ))}
        {forgotten.length > 0 && <Row title={t('Le rayon des oubliés')} count={forgotten.length} games={forgotten.slice(0, ROW_LIMIT)} {...rowProps} />}
        {all.length > 0 && (
          <Row
            title={t('Ta bibliothèque')}
            count={games.length}
            games={all.slice(0, ROW_LIMIT)}
            action={{ label: t('Tout voir'), onClick: () => props.onOpenView('library') }}
            {...rowProps}
          />
        )}
      </div>
    </div>
  )
}

/** Jeux Steam qui attendent une mise à jour : la file de téléchargement de Steam s'en occupe. */
function UpdatesCard({ games }: { games: Game[] }): React.JSX.Element {
  const names = games.slice(0, 3).map((g) => g.name)
  const rest = games.length - names.length
  return (
    <div className="glass-card">
      <p className="glass-card__eyebrow">{t('Mises à jour')}</p>
      <p className="glass-card__title">{tn(games.length, '{n} jeu attend une mise à jour', '{n} jeux attendent une mise à jour')}</p>
      <p className="glass-card__text">
        {rest > 0 ? tn(rest, '{names} et {n} autre.', '{names} et {n} autres.', { names: names.join(', ') }) : `${names.join(', ')}.`}
      </p>
      <button type="button" className="glass-card__link" onClick={() => void window.api.openExternalPage('steam-downloads')}>
        {t('Ouvrir les téléchargements Steam')}
      </button>
    </div>
  )
}

function Hero({
  game,
  playing,
  launching,
  favorite,
  chosen,
  morphing,
  session,
  trailers,
  onFocusGame,
  status,
  onOpenPage,
  onLaunch,
  onToggleFavorite,
  children
}: {
  game: Game
  playing: boolean
  launching: boolean
  favorite: boolean
  chosen: boolean
  morphing: boolean
  session: NowPlayingEntry | null
  trailers: boolean
  onFocusGame: (game: Game) => void
  status: GameStatus | null
  onOpenPage: (game: Game) => void
  onLaunch: (game: Game) => void
  onToggleFavorite: (game: Game) => void
  children: React.ReactNode
}): React.JSX.Element {
  const art = heroArt(game)
  const backdrops = useFallbacks(art.hero)
  const logos = useFallbacks(art.logo)
  const cover = game.artwork ?? game.artworkFallback
  const details = useGameDetails(game)
  const now = useNow(30_000)

  const size = formatSize(game.sizeBytes)
  const playtime = formatPlaytime(game.playtimeMinutes)
  const last = formatLastPlayed(game.lastPlayed)
  const meta = [PLATFORM_LABELS[game.platform], game.installed ? size : t('Non installé'), playtime && t('{time} de jeu', { time: playtime }), last && t('joué {when}', { when: last })].filter(
    Boolean
  )
  const eyebrow = playing
    ? session
      ? t('En jeu depuis {time}', { time: formatElapsed(now - session.since) })
      : t('En jeu')
    : chosen
      ? PLATFORM_LABELS[game.platform]
      : game.lastPlayed !== null
        ? t('Reprendre')
        : t('À découvrir')
  const achievements = details?.achievements
  const news = details?.news

  return (
    <section className="hero" aria-label={game.name}>
      <div className={`hero__art${morphing ? ' hero__art--morph' : ''}`} key={game.id} aria-hidden>
        {backdrops.src ? (
          <img className="hero__backdrop" src={backdrops.src} alt="" draggable={false} onError={backdrops.next} />
        ) : cover ? (
          // Sans image de fond (Epic, Battle.net), la jaquette floutée remplit l'affiche.
          <img className="hero__backdrop hero__backdrop--blur" src={cover} alt="" draggable={false} />
        ) : null}
        <Trailer src={details?.trailer ?? null} enabled={trailers && !playing} />
      </div>
      <div className="hero__shade" aria-hidden />

      <div className="hero__content" key={`contenu-${game.id}`}>
        <p className={`hero__eyebrow${playing ? ' hero__eyebrow--live' : ''}`}>
          {playing && <span className="live-dot" aria-hidden />}
          {eyebrow}
        </p>
        {logos.src ? (
          <h1 className="hero__logo">
            <img src={logos.src} alt={game.name} draggable={false} onError={logos.next} />
          </h1>
        ) : (
          <h1 className="hero__name">{game.name}</h1>
        )}
        <p className="hero__meta">
          {meta.join(' · ')}
          {status && (
            <span className="hero__chip">
              <span className={`status-dot status-dot--${status}`} aria-hidden />
              {GAME_STATUS_LABELS[status]}
            </span>
          )}
          {game.updatePending && <span className="hero__chip">{t('Mise à jour en attente')}</span>}
        </p>
        {(achievements || news) && (
          <div className="hero__facts">
            {achievements && (
              <span className="hero__achievements" title={t('{n} succès débloqués sur {total}', { n: achievements.unlocked, total: achievements.total })}>
                <span className="hero__achievements-bar" aria-hidden>
                  <span style={{ width: `${(achievements.unlocked / achievements.total) * 100}%` }} />
                </span>
                {t('{n} / {total} succès', { n: achievements.unlocked, total: achievements.total })}
              </span>
            )}
            {news && (
              <button type="button" className="hero__news" onClick={() => void window.api.openGameNews(game.id)} title={t('Lire l’annonce sur Steam')}>
                <span className="hero__news-when">{t('Annonce {when}', { when: formatLastPlayed(news.date) ?? '' })}</span>
                <span className="hero__news-title">{news.title}</span>↗
              </button>
            )}
          </div>
        )}
        <div className="hero__actions">
          {playing ? (
            <button type="button" className="pill pill--light" onClick={() => onFocusGame(game)}>
              <ReturnIcon />
              {t('Revenir au jeu')}
            </button>
          ) : (
            <button type="button" className="pill pill--light" onClick={() => onLaunch(game)} disabled={launching}>
              {launching ? <span className="spinner" aria-hidden /> : <PlayIcon />}
              {launching ? t('Ouverture…') : game.installed ? t('Jouer') : t('Installer')}
            </button>
          )}
          <button type="button" className="pill pill--glass" onClick={() => onOpenPage(game)} title={t('Suivi, note, temps par semaine, succès…')}>
            {t('Fiche du jeu')}
          </button>
          <button
            type="button"
            className={`pill pill--glass pill--round${favorite ? ' pill--on' : ''}`}
            onClick={() => onToggleFavorite(game)}
            aria-pressed={favorite}
            aria-label={favorite ? t('Retirer {name} des favoris', { name: game.name }) : t('Ajouter {name} aux favoris', { name: game.name })}
            title={favorite ? t('Retirer des favoris') : t('Ajouter aux favoris')}
          >
            <StarIcon filled={favorite} />
          </button>
        </div>
      </div>
      {children}
    </section>
  )
}

function Row({
  title,
  count,
  games,
  action,
  featuredId,
  playing,
  onSelect,
  onLaunch,
  onContextMenu
}: {
  title: string
  count?: number
  games: Game[]
  action?: { label: string; onClick: () => void }
  featuredId: string | null
  playing: ReadonlySet<string>
  onSelect: (game: Game, tile?: HTMLElement) => void
  onLaunch: (game: Game) => void
  onContextMenu: (game: Game, x: number, y: number) => void
}): React.JSX.Element {
  const strip = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(8)
  useLayoutEffect(() => {
    const el = strip.current
    if (!el) return
    const measure = (): void => setColumns(Math.max(1, Math.floor((el.clientWidth + TILE_GAP) / (TILE_MIN + TILE_GAP))))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return (
    <section className="row">
      <div className="row__head">
        <h2 className="row__title">
          {title}
          {count !== undefined && (
            <span className="row__count">{tn(count, '{count} jeu', '{count} jeux', { count })}</span>
          )}
        </h2>
        {action && (
          <button type="button" className="row__action" onClick={action.onClick}>
            {action.label} →
          </button>
        )}
      </div>
      <div className="row__strip" ref={strip} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {games.slice(0, columns).map((g) => (
          <Tile
            key={g.id}
            game={g}
            selected={g.id === featuredId}
            playing={playing.has(g.id)}
            onSelect={onSelect}
            onLaunch={onLaunch}
            onContextMenu={onContextMenu}
          />
        ))}
      </div>
    </section>
  )
}

const Tile = memo(function Tile({
  game,
  selected,
  playing,
  onSelect,
  onLaunch,
  onContextMenu
}: {
  game: Game
  selected: boolean
  playing: boolean
  onSelect: (game: Game, tile?: HTMLElement) => void
  onLaunch: (game: Game) => void
  onContextMenu: (game: Game, x: number, y: number) => void
}): React.JSX.Element {
  const art = useFallbacks([game.artwork, game.artworkFallback].filter((s): s is string => !!s))
  return (
    <button
      type="button"
      className={`tile${selected ? ' tile--selected' : ''}${game.installed ? '' : ' tile--not-installed'}`}
      onClick={(e) => onSelect(game, e.currentTarget)}
      onDoubleClick={() => onLaunch(game)}
      onContextMenu={(e) => {
        e.preventDefault()
        onContextMenu(game, e.clientX, e.clientY)
      }}
      aria-label={t('{name} : afficher en grand (double-clic pour lancer)', { name: game.name })}
      title={`${game.name}\n${game.installed ? t('Double-clic pour lancer') : t('Double-clic pour installer')}`}
    >
      {art.src ? (
        <img className="tile__art" src={art.src} alt="" loading="lazy" decoding="async" draggable={false} onError={art.next} />
      ) : (
        <span className="tile__placeholder">
          {game.icon && <img className="tile__icon" src={game.icon} alt="" draggable={false} />}
          <span className="tile__name">{game.name}</span>
        </span>
      )}
      {playing && <span className="live-dot tile__live" aria-hidden />}
      {game.updatePending && (
        <span className="tile__update" title={t('Mise à jour en attente')}>
          <UpdateIcon />
        </span>
      )}
    </button>
  )
})

/** Couleur d'ambiance de l'affiche : la première image du jeu dont l'application sait lire la couleur. */
function useAmbient(game: Game | null): string | null {
  const [color, setColor] = useState<string | null>(null)
  useEffect(() => {
    if (!game) return
    let alive = true
    const candidates = [...heroArt(game).hero, game.artwork, game.artworkFallback].filter((s): s is string => !!s)
    void (async () => {
      for (const url of candidates) {
        const c = await window.api.getArtColor(url)
        if (!alive) return
        if (c) return setColor(c)
      }
    })()
    return () => {
      alive = false
    }
  }, [game])
  return color
}

/** Actualités, succès et bande-annonce du jeu affiché (Steam seulement). */
function useGameDetails(game: Game): GameDetails | null {
  const [state, setState] = useState<{ id: string; details: GameDetails | null } | null>(null)
  useEffect(() => {
    if (game.platform !== 'steam') return
    let alive = true
    void window.api.getGameDetails(game.id).then((details) => alive && setState({ id: game.id, details }))
    return () => {
      alive = false
    }
  }, [game.id, game.platform])
  return state?.id === game.id ? state.details : null
}

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(timer)
  }, [intervalMs])
  return now
}

export { useFallbacks }

function PlayIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden>
      <path d="M3 1.8v10.4a.6.6 0 0 0 .9.5l8.6-5.2a.6.6 0 0 0 0-1L3.9 1.3a.6.6 0 0 0-.9.5Z" fill="currentColor" />
    </svg>
  )
}

function ReturnIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
      <path d="M6 4 2.5 7.5 6 11M3 7.5h6.5a4 4 0 0 1 0 8H8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function UpdateIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden>
      <path
        d="M8 2.5v8m0 0L4.8 7.3M8 10.5l3.2-3.2M3 13.5h10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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
