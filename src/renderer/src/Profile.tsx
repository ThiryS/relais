import { useEffect, useMemo, useRef, useState } from 'react'
import { language, locale, t, tn } from '@shared/i18n'
import {
  GAME_STATUS_LABELS,
  PLATFORM_LABELS,
  PLATFORMS,
  PROFILE_ACCENTS,
  PROFILE_LIMITS,
  SHOWCASE_KINDS,
  type CaptureItem,
  type Collection,
  type Game,
  type GameStatus,
  type PlayHistory,
  type ProfileAccent,
  type ProfileMediaSlot,
  type ProfileSettings,
  type ShowcaseKind,
  type SteamProfile,
  type SteamProfileItems,
  isVideoFile
} from '@shared/types'
import { heroArt } from './art'
import robotUrl from './assets/relais-robot.png'
import { formatLastPlayed, formatPlaytime } from './format'
import { useFallbacks } from './Home'
import { Modal } from './Modal'
import {
  displayName,
  favoriteGame,
  featuredBadge,
  initials,
  levelOf,
  mostPlayed,
  moveShowcase,
  profileBadges,
  profileFigures,
  profileXp,
  recentActivity,
  type BadgeState,
  type ProfileFigures
} from './profileMath'
import { RobotWearLayer, useRobotWear } from './RobotWear'
import { formatDuration } from './Stats'

// Formats lus à chaque usage, dans la langue de l'interface.
const nf = { format: (n: number): string => n.toLocaleString(locale()) }
const monthYear = { format: (d: number | Date): string => new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric' }).format(d) }
const longDate = { format: (d: number | Date): string => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(d) }
const countryName = { of: (code: string): string | undefined => new Intl.DisplayNames([language()], { type: 'region' }).of(code) }

/** Titre et description de chaque vitrine. */
export function showcaseInfo(): Record<ShowcaseKind, { title: string; hint: string }> {
  return {
    favori: { title: t('Jeu favori'), hint: t('Un jeu en grand, avec ton temps de jeu et tes succès.') },
    stats: { title: t('En chiffres'), hint: t('Heures de jeu, jeux possédés, finis, jamais lancés.') },
    activite: { title: t('Activité récente'), hint: t('Les jeux des deux dernières semaines.') },
    vitrine: { title: t('Vitrine de jeux'), hint: t('Jusqu’à 8 jeux choisis, ou tes favoris.') },
    'plus-joues': { title: t('Les plus joués'), hint: t('Tes jeux les plus joués de tous les temps.') },
    badges: { title: t('Badges'), hint: t('Les paliers gagnés en jouant.') },
    captures: { title: t('Captures'), hint: t('Jusqu’à 6 captures choisies, ou les plus récentes.') },
    finis: { title: t('Jeux finis'), hint: t('Les jeux marqués « Fini », du plus récent au plus ancien.') },
    collection: { title: t('Collection'), hint: t('Une de tes collections.') },
    comptes: { title: t('Mes plateformes'), hint: t('Niveau Steam, ancienneté et jeux par plateforme.') },
    apropos: { title: t('À propos de moi'), hint: t('Quelques lignes sur toi.') }
  }
}

export function accentLabel(accent: ProfileAccent): string {
  switch (accent) {
    case 'relais':
      return t('Bleu Relais')
    case 'braise':
      return t('Braise')
    case 'ocean':
      return t('Océan')
    case 'foret':
      return t('Forêt')
    case 'amethyste':
      return t('Améthyste')
    case 'rubis':
      return t('Rubis')
    case 'or':
      return t('Or')
    case 'glace':
      return t('Glace')
  }
}

/** Nom du palier d'un badge (1 à 6). */
function tierName(tier: number): string {
  const names = ['', t('Bronze'), t('Argent'), t('Or'), t('Platine'), t('Diamant'), t('Légende')]
  return names[tier] ?? String(tier)
}

interface Props {
  games: Game[]
  settings: ProfileSettings
  collections: Collection[]
  gameStatus: Record<string, GameStatus>
  finishedAt: Record<string, number>
  favorites: ReadonlySet<string>
  /** Absent : profil en lecture seule (mode télé). */
  onChange?: (next: ProfileSettings) => void
  onOpenPage: (game: Game) => void
  onLaunch?: (game: Game) => void
  onOpenCaptures?: () => void
  onOpenSettings?: () => void
  className?: string
}

/** Données lues à l'ouverture du profil : comptes, mesures, captures. */
function useProfileData(): {
  steam: SteamProfile | null
  steamError: string | null
  steamAvatar: string | null
  steamName: string | null
  epicName: string | null
  history: PlayHistory | null
  captures: CaptureItem[] | null
} {
  const [steam, setSteam] = useState<SteamProfile | null>(null)
  const [steamError, setSteamError] = useState<string | null>(null)
  const [account, setAccount] = useState<{ name: string | null; avatar: string | null }>({ name: null, avatar: null })
  const [epicName, setEpicName] = useState<string | null>(null)
  const [history, setHistory] = useState<PlayHistory | null>(null)
  const [captures, setCaptures] = useState<CaptureItem[] | null>(null)
  useEffect(() => {
    let alive = true
    const on = <T,>(fn: (v: T) => void) => (v: T) => alive && fn(v)
    void window.api.getSteamAccount().then(on((a) => setAccount({ name: a.personaName, avatar: a.avatar })))
    void window.api.getSteamProfile().then(
      on((r) => {
        if (r.state === 'ok') setSteam(r.profile)
        else setSteamError(r.state === 'error' ? r.error : null)
      })
    )
    void window.api.getEpicAccount().then(on((a) => setEpicName(a.displayName)))
    void window.api.getPlayHistory().then(on(setHistory))
    void window.api.getCaptures().then(on(setCaptures))
    return () => {
      alive = false
    }
  }, [])
  return {
    steam,
    steamError,
    steamAvatar: steam?.avatar ?? account.avatar,
    steamName: steam?.personaName ?? account.name,
    epicName,
    history,
    captures
  }
}

/** Page « Mon profil », à la manière de Steam : en-tête, niveau, badges et vitrines choisies. */
export function ProfileView(props: Props): React.JSX.Element {
  const { games, settings, onChange, className } = props
  const data = useProfileData()
  const [editing, setEditing] = useState(false)
  const [picker, setPicker] = useState<Picker | null>(null)
  const editable = !!onChange && editing
  const set = (changes: Partial<ProfileSettings>): void => onChange?.({ ...settings, ...changes })

  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games])
  const input = useMemo(
    () => ({
      games,
      status: props.gameStatus,
      history: data.history,
      captureCount: data.captures?.length ?? null,
      collectionCount: props.collections.filter((c) => c.games.length > 0).length
    }),
    [games, props.gameStatus, data.history, data.captures, props.collections]
  )
  const figures = useMemo(() => profileFigures(input), [input])
  const badges = useMemo(() => profileBadges(input, figures), [input, figures])
  const level = levelOf(profileXp(figures, badges))
  const featured = featuredBadge(badges, settings.featuredBadge)
  const name = displayName(settings, data.steamName, data.epicName)
  const favorite = favoriteGame(games, settings)
  const backdropGame = byId.get(settings.background ?? '') ?? favorite

  const shown = settings.showcases.filter((k) => editable || showcaseHasContent(k, { ...props, data, figures }))
  const missing = SHOWCASE_KINDS.filter((k) => !settings.showcases.includes(k))

  return (
    <div className={`profile profile--${settings.accent}${editable ? ' profile--editing' : ''}${className ? ` ${className}` : ''}`}>
      <ProfileBackdrop settings={settings} game={backdropGame} steamBackground={data.steam?.items.background ?? null} />
      <div className="profile__scroll">
        <div className="profile__inner">
          <header className="profile-head">
            <Avatar settings={settings} name={name} steamAvatar={data.steamAvatar} steamItems={data.steam?.items ?? null} byId={byId} />
            <div className="profile-head__identity">
              {editable ? (
                <>
                  <input
                    className="field__input profile-head__name-input"
                    value={settings.name}
                    maxLength={PROFILE_LIMITS.name}
                    placeholder={data.steamName ?? data.epicName ?? t('Ton pseudo')}
                    aria-label={t('Pseudo')}
                    onChange={(e) => set({ name: e.target.value })}
                  />
                  <input
                    className="field__input profile-head__tagline-input"
                    value={settings.tagline}
                    maxLength={PROFILE_LIMITS.tagline}
                    placeholder={t('Une phrase sous ton pseudo')}
                    aria-label={t('Phrase sous le pseudo')}
                    onChange={(e) => set({ tagline: e.target.value })}
                  />
                </>
              ) : (
                <>
                  <h1 className="profile-head__name">{name}</h1>
                  {settings.tagline.trim() && <p className="profile-head__tagline">{settings.tagline}</p>}
                </>
              )}
              <p className="profile-head__meta">{headMeta(figures, data.steam)}</p>
            </div>
            <div className="profile-head__side">
              <LevelRing level={level} />
              {featured && <BadgeEmblem badge={featured} size={54} />}
              {onChange && (
                <button type="button" className={`button${editing ? ' button--primary' : ''}`} onClick={() => setEditing((e) => !e)}>
                  {editing ? t('Terminer') : t('Personnaliser')}
                </button>
              )}
            </div>
          </header>

          {editable && (
            <AppearancePanel
              settings={settings}
              badges={badges}
              byId={byId}
              hasSteamAvatar={!!data.steamAvatar}
              steamItems={data.steam?.items ?? null}
              onChange={set}
              onPickAvatarGame={() => setPicker({ kind: 'avatar' })}
              onPickBackground={() => setPicker({ kind: 'background' })}
            />
          )}

          <div className="profile__showcases">
            {shown.length === 0 && !editable && (
              <p className="profile__empty">
                {t('Aucune vitrine pour l’instant.')}
                {onChange ? ` ${t('« Personnaliser » permet d’en ajouter.')}` : ''}
              </p>
            )}
            {shown.map((kind, i) => (
              <Showcase
                key={kind}
                kind={kind}
                title={kind === 'collection' ? (props.collections.find((c) => c.id === settings.collection)?.name ?? showcaseInfo().collection.title) : showcaseInfo()[kind].title}
                aside={showcaseAside(kind, { ...props, data, figures, badges })}
                editable={editable}
                first={i === 0}
                last={i === shown.length - 1}
                onPick={pickerFor(kind, setPicker)}
                onMove={(step) => set({ showcases: moveShowcase(settings.showcases, kind, step) })}
                onRemove={() => set({ showcases: settings.showcases.filter((k) => k !== kind) })}
              >
                <ShowcaseBody kind={kind} props={props} data={data} figures={figures} badges={badges} favorite={favorite} editable={editable} set={set} />
              </Showcase>
            ))}
            {editable && missing.length > 0 && <AddShowcase kinds={missing} onAdd={(k) => set({ showcases: [...settings.showcases, k] })} />}
          </div>
        </div>
      </div>

      {picker && onChange && (
        <PickerModal
          picker={picker}
          games={games}
          settings={settings}
          captures={data.captures ?? []}
          collections={props.collections}
          byId={byId}
          onChange={set}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  )
}

type DataProps = Props & { data: ReturnType<typeof useProfileData>; figures: ProfileFigures; badges?: BadgeState[] }

/** Hors personnalisation, une vitrine vide est cachée plutôt que montrée creuse. */
function showcaseHasContent(kind: ShowcaseKind, p: DataProps): boolean {
  switch (kind) {
    case 'favori':
      return !!favoriteGame(p.games, p.settings)
    case 'plus-joues':
      return mostPlayed(p.games, 1).length > 0
    case 'activite':
      return recentActivity(p.games, p.data.history).length > 0
    case 'vitrine':
      return p.settings.shelf.length > 0 || p.favorites.size > 0
    case 'captures':
      return (p.data.captures?.length ?? 0) > 0
    case 'finis':
      return p.games.some((g) => p.gameStatus[g.id] === 'done')
    case 'collection':
      return (p.collections.find((c) => c.id === p.settings.collection)?.games.length ?? 0) > 0
    case 'apropos':
      return !!p.settings.about.trim()
    default:
      return true
  }
}

/** Petit texte à droite du titre d'une vitrine. */
function showcaseAside(kind: ShowcaseKind, p: DataProps): string | null {
  switch (kind) {
    case 'activite': {
      const total = recentActivity(p.games, p.data.history).reduce((n, r) => n + r.seconds, 0)
      return total ? t('{time} ces deux dernières semaines', { time: formatDuration(total) }) : null
    }
    case 'badges': {
      const won = (p.badges ?? []).filter((b) => b.tier > 0).length
      return t('{n} sur {total}', { n: won, total: (p.badges ?? []).length })
    }
    case 'finis': {
      const n = p.figures.finished
      return n ? tn(n, '{n} jeu', '{n} jeux', { n: nf.format(n) }) : null
    }
    case 'captures':
      return p.data.captures ? t('{n} en tout', { n: nf.format(p.data.captures.length) }) : null
    default:
      return null
  }
}

function headMeta(f: ProfileFigures, steam: SteamProfile | null): string {
  const hours = Math.floor(f.playMinutes / 60)
  const parts = [...(hours > 0 ? [t('{n} h de jeu', { n: nf.format(hours) })] : []), tn(f.owned, '{n} jeu', '{n} jeux', { n: nf.format(f.owned) })]
  if (steam?.memberSince) parts.push(t('sur Steam depuis {date}', { date: monthYear.format(steam.memberSince) }))
  if (steam?.country) parts.push(countryName.of(steam.country) ?? steam.country)
  return parts.join(' · ')
}

// ---------- En-tête ----------

/** L'utilisateur a demandé à Windows de limiter les animations. */
function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query)
    const on = (): void => setReduced(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return reduced
}

/** Vidéo muette en boucle, en pause quand la fenêtre est cachée ou que les animations sont limitées. */
function LoopVideo({ sources, poster, className, onError }: { sources: string[]; poster?: string | null; className?: string; onError?: () => void }): React.JSX.Element {
  const ref = useRef<HTMLVideoElement>(null)
  const reduced = useReducedMotion()
  const key = sources.join('|')
  useEffect(() => {
    const v = ref.current
    if (!v) return
    const sync = (): void => {
      if (document.hidden || reduced) v.pause()
      else void v.play().catch(() => undefined)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [reduced, key])
  return (
    <video key={key} ref={ref} className={className} poster={poster ?? undefined} muted loop playsInline preload={reduced ? 'metadata' : 'auto'} onError={onError} disablePictureInPicture>
      {sources.map((src) => (
        <source key={src} src={src} type={src.endsWith('.mp4') ? 'video/mp4' : 'video/webm'} onError={src === sources[sources.length - 1] ? onError : undefined} />
      ))}
    </video>
  )
}

const mediaUrl = (file: string): string => `jaquette://profil/${file}`

/**
 * Fond du profil. L'image d'un jeu défile avec la page ; le fond de Steam ou un fichier choisi reste en place
 * derrière tout le profil, comme sur Steam. En cas d'échec, l'image du jeu reprend la main.
 */
function ProfileBackdrop({ settings, game, steamBackground }: { settings: ProfileSettings; game: Game | null; steamBackground: SteamProfileItems['background'] | null }): React.JSX.Element | null {
  const reduced = useReducedMotion()
  const [failed, setFailed] = useState<string | null>(null)
  let full: React.JSX.Element | null = null
  let key = ''
  if (settings.backdrop === 'steam' && steamBackground) {
    key = steamBackground.image
    const videos = [steamBackground.webm, steamBackground.mp4].filter((v): v is string => !!v)
    full =
      videos.length && !reduced ? (
        <LoopVideo sources={videos} poster={steamBackground.image} onError={() => setFailed(key)} />
      ) : (
        <img src={steamBackground.image} alt="" onError={() => setFailed(key)} draggable={false} />
      )
  } else if (settings.backdrop === 'fichier' && settings.backdropFile) {
    key = settings.backdropFile
    full = isVideoFile(settings.backdropFile) ? (
      <LoopVideo sources={[mediaUrl(settings.backdropFile)]} onError={() => setFailed(key)} />
    ) : (
      <img src={mediaUrl(settings.backdropFile)} alt="" onError={() => setFailed(key)} draggable={false} />
    )
  }
  if (full && failed !== key) {
    return (
      <div className="profile-backdrop profile-backdrop--full" aria-hidden>
        {full}
      </div>
    )
  }
  return <GameBackdrop game={game} />
}

function GameBackdrop({ game }: { game: Game | null }): React.JSX.Element {
  const sources = game ? [...heroArt(game).hero, ...(game.artwork ? [game.artwork] : [])] : []
  const { src, next } = useFallbacks(sources)
  const cover = !!game && !!src && src === game.artwork
  if (!src) return <div className="profile-backdrop profile-backdrop--plain" aria-hidden />
  return (
    <div className={`profile-backdrop${cover ? ' profile-backdrop--cover' : ''}`} aria-hidden>
      <img key={src} src={src} alt="" onError={next} draggable={false} />
    </div>
  )
}

function Avatar({
  settings,
  name,
  steamAvatar,
  steamItems,
  byId,
  size = 132
}: {
  settings: ProfileSettings
  name: string
  steamAvatar: string | null
  steamItems: SteamProfileItems | null
  byId: Map<string, Game>
  size?: number
}): React.JSX.Element {
  const wear = useRobotWear()
  const reduced = useReducedMotion()
  const [broken, setBroken] = useState<string | null>(null)
  const a = settings.avatar
  const game = a.kind === 'jeu' ? byId.get(a.gameId) : undefined
  const { src, next } = useFallbacks(game ? [game.artwork, game.artworkFallback].filter((s): s is string => !!s) : [])
  const animated = steamItems?.animatedAvatar
  const steamSrc = animated ? (reduced ? (animated.still ?? steamAvatar ?? animated.image) : animated.image) : steamAvatar
  let inner: React.JSX.Element
  if (a.kind === 'robot') {
    inner = (
      <span className="profile-avatar__robot">
        <img src={robotUrl} alt="" draggable={false} />
        <RobotWearLayer wear={wear} className="robot-wear" />
      </span>
    )
  } else if (a.kind === 'fichier' && broken !== a.file) {
    inner = isVideoFile(a.file) ? (
      <LoopVideo className="profile-avatar__media" sources={[mediaUrl(a.file)]} onError={() => setBroken(a.file)} />
    ) : (
      <img className="profile-avatar__media" src={mediaUrl(a.file)} alt="" onError={() => setBroken(a.file)} draggable={false} />
    )
  } else if (game && src) {
    inner = <img className="profile-avatar__cover" src={src} alt="" onError={next} draggable={false} />
  } else if (a.kind === 'steam' && steamSrc && broken !== steamSrc) {
    inner = <img src={steamSrc} alt="" onError={() => setBroken(steamSrc)} draggable={false} />
  } else {
    inner = <span className="profile-avatar__initials">{initials(name)}</span>
  }
  const frame = settings.avatarFrame && size >= 60 ? steamItems?.frame : null
  const avatar = (
    <div
      className={`profile-avatar${frame ? ' profile-avatar--framed' : ''}`}
      style={{ width: size, height: size, ['--avatar-size' as string]: `${size}px` }}
      role="img"
      aria-label={t('Image de profil de {name}', { name })}
    >
      {inner}
    </div>
  )
  if (!frame) return avatar
  return (
    <div className="profile-avatar-wrap">
      {avatar}
      <img className="profile-avatar__frame" src={frame.image} alt="" draggable={false} />
    </div>
  )
}

/** Petit avatar de la barre de titre, qui ouvre le profil. */
export function ProfileButton({ settings, steamName, steamAvatar, epicName, active, onClick }: { settings: ProfileSettings; steamName: string | null; steamAvatar: string | null; epicName: string | null; active: boolean; onClick: () => void }): React.JSX.Element {
  const name = displayName(settings, steamName, epicName)
  return (
    <button
      type="button"
      className={`titlebar__tool titlebar__profile profile--${settings.accent}${active ? ' titlebar__profile--active' : ''}`}
      onClick={onClick}
      aria-label={t('Mon profil ({name})', { name })}
      aria-current={active ? 'page' : undefined}
      title={t('Mon profil · {name}', { name })}
    >
      <ProfileAvatarMini settings={settings} name={name} steamAvatar={steamAvatar} />
    </button>
  )
}

function ProfileAvatarMini({ settings, name, steamAvatar }: { settings: ProfileSettings; name: string; steamAvatar: string | null }): React.JSX.Element {
  const [games, setGames] = useState<Map<string, Game>>(new Map())
  const [items, setItems] = useState<SteamProfileItems | null>(null)
  const steamKind = settings.avatar.kind === 'steam'
  useEffect(() => {
    if (!steamKind) return
    let alive = true
    // Le profil Steam est gardé une demi-heure par l'application : pas de requête à chaque affichage.
    void window.api.getSteamProfile().then((r) => alive && setItems(r.state === 'ok' ? r.profile.items : null))
    return () => {
      alive = false
    }
  }, [steamKind])
  const gameId = settings.avatar.kind === 'jeu' ? settings.avatar.gameId : null
  useEffect(() => {
    if (!gameId) return
    let alive = true
    void window.api.getLibrary().then((l) => alive && setGames(new Map(l.games.filter((g) => g.id === gameId).map((g) => [g.id, g]))))
    return () => {
      alive = false
    }
  }, [gameId])
  return <Avatar settings={settings} name={name} steamAvatar={steamAvatar} steamItems={items} byId={games} size={24} />
}

function LevelRing({ level }: { level: { level: number; into: number; needed: number } }): React.JSX.Element {
  const r = 26
  const c = 2 * Math.PI * r
  const left = level.needed - level.into
  return (
    <div className="level-ring" title={t('Niveau {level} · encore {left} points pour le niveau {next}', { level: level.level, left: nf.format(left), next: level.level + 1 })}>
      <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden>
        <circle cx="32" cy="32" r={r} className="level-ring__track" />
        <circle cx="32" cy="32" r={r} className="level-ring__fill" strokeDasharray={`${(c * level.into) / level.needed} ${c}`} transform="rotate(-90 32 32)" />
      </svg>
      <span className="level-ring__value">{level.level}</span>
      <span className="level-ring__label">{t('Niveau')}</span>
    </div>
  )
}

/** Emblème hexagonal d'un badge : couleur du palier, glyphe du badge, numéro du palier. */
export function BadgeEmblem({ badge, size = 64 }: { badge: BadgeState; size?: number }): React.JSX.Element {
  const label =
    badge.tier > 0
      ? t('{badge}, palier {tier} : {reached}', { badge: badge.name, tier: tierName(badge.tier), reached: badge.reached ?? '' })
      : t('{badge}, pas encore gagné', { badge: badge.name })
  return (
    <span className={`badge-emblem badge-emblem--t${Math.min(badge.tier, 6)}`} style={{ width: size, height: size }} role="img" aria-label={label} title={label}>
      <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden>
        <path className="badge-emblem__shape" d="M32 3 57 17.5v29L32 61 7 46.5v-29Z" />
        <path className="badge-emblem__inner" d="M32 9 52 20.5v23L32 55 12 43.5v-23Z" />
        <g className="badge-emblem__glyph" transform="translate(20 18)">
          <BadgeGlyph id={badge.id} />
        </g>
      </svg>
      {badge.tier > 0 && <span className="badge-emblem__tier">{badge.tier}</span>}
    </span>
  )
}

/** Glyphes des badges, dessinés dans un carré de 24. */
function BadgeGlyph({ id }: { id: string }): React.JSX.Element {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  switch (id) {
    case 'heures':
      return (
        <g {...p}>
          <circle cx="12" cy="13" r="8.5" />
          <path d="M12 8.5V13l3 2M9.5 2.5h5" />
        </g>
      )
    case 'bibliotheque':
      return (
        <g {...p}>
          <path d="M4 4v16M9 4v16M14 5l4.5 15M3 20h18" />
        </g>
      )
    case 'explorateur':
      return (
        <g {...p}>
          <circle cx="12" cy="12" r="9" />
          <path d="m15.5 8.5-2 5-5 2 2-5Z" />
        </g>
      )
    case 'finis':
      return (
        <g {...p}>
          <path d="M5 21V3.5M5 4h12l-2.5 4L17 12H5" />
        </g>
      )
    case 'passionne':
      return (
        <g {...p}>
          <path d="M12 20s-8-4.6-8-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 8 2.4C20 15.4 12 20 12 20Z" />
        </g>
      )
    case 'plateformes':
      return (
        <g {...p}>
          <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
        </g>
      )
    case 'assidu':
      return (
        <g {...p}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
          <path d="M3.5 10h17M8 3v4M16 3v4M8.5 15l2.3 2.2L15.5 13" />
        </g>
      )
    case 'fidele':
      return (
        <g {...p}>
          <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" />
        </g>
      )
    case 'photographe':
      return (
        <g {...p}>
          <path d="M3.5 8.5A2 2 0 0 1 5.5 6.5h2l1.5-2.5h6l1.5 2.5h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />
          <circle cx="12" cy="13" r="3.5" />
        </g>
      )
    case 'curateur':
      return (
        <g {...p}>
          <path d="M6 3.5h12v17l-6-4-6 4Z" />
        </g>
      )
    default:
      return (
        <g {...p}>
          <circle cx="12" cy="12" r="8" />
        </g>
      )
  }
}

// ---------- Apparence ----------

function AppearancePanel({
  settings,
  badges,
  byId,
  hasSteamAvatar,
  steamItems,
  onChange,
  onPickAvatarGame,
  onPickBackground
}: {
  settings: ProfileSettings
  badges: BadgeState[]
  byId: Map<string, Game>
  hasSteamAvatar: boolean
  steamItems: SteamProfileItems | null
  onChange: (c: Partial<ProfileSettings>) => void
  onPickAvatarGame: () => void
  onPickBackground: () => void
}): React.JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const won = badges.filter((b) => b.tier > 0)
  const bgGame = settings.background ? byId.get(settings.background) : null
  const avatarGame = settings.avatar.kind === 'jeu' ? byId.get(settings.avatar.gameId) : null
  const steamBg = steamItems?.background ?? null
  const kind = settings.avatar.kind === 'steam' && !hasSteamAvatar ? 'initiales' : settings.avatar.kind

  const pickFile = async (slot: ProfileMediaSlot): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const r = await window.api.pickProfileMedia(slot)
      if (!r) return
      if (!r.ok) setError(r.error)
      else if (slot === 'avatar') onChange({ avatar: { kind: 'fichier', file: r.file } })
      else onChange({ backdrop: 'fichier', backdropFile: r.file })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="profile-style" aria-label={t('Apparence du profil')}>
      <div className="profile-style__row">
        <span className="profile-style__label">{t('Image de profil')}</span>
        <div className="segmented" role="radiogroup" aria-label={t('Image de profil')}>
          {hasSteamAvatar && (
            <Segment on={kind === 'steam'} onClick={() => onChange({ avatar: { kind: 'steam' } })} label={steamItems?.animatedAvatar ? t('Avatar Steam animé') : t('Avatar Steam')} />
          )}
          <Segment on={kind === 'robot'} onClick={() => onChange({ avatar: { kind: 'robot' } })} label={t('Robot Relais')} />
          <Segment on={kind === 'initiales'} onClick={() => onChange({ avatar: { kind: 'initiales' } })} label={t('Initiales')} />
          <Segment on={kind === 'jeu'} onClick={onPickAvatarGame} label={avatarGame ? t('Jaquette : {game}', { game: avatarGame.name }) : t('Jaquette d’un jeu…')} />
          <Segment on={kind === 'fichier'} onClick={() => void pickFile('avatar')} label={kind === 'fichier' ? t('Mon fichier (changer…)') : t('Image, GIF ou vidéo…')} disabled={busy} />
        </div>
      </div>
      {steamItems?.frame && (
        <div className="profile-style__row">
          <span className="profile-style__label">{t('Cadre')}</span>
          <label className="profile-style__check">
            <input type="checkbox" checked={settings.avatarFrame} onChange={(e) => onChange({ avatarFrame: e.target.checked })} />
            {steamItems.frame.name ? t('Cadre d’avatar Steam « {name} »', { name: steamItems.frame.name }) : t('Cadre d’avatar Steam')}
          </label>
        </div>
      )}
      <div className="profile-style__row">
        <span className="profile-style__label">{t('Fond')}</span>
        <div className="profile-style__inline">
          <div className="segmented" role="radiogroup" aria-label={t('Fond du profil')}>
            <Segment on={settings.backdrop === 'jeu' || (settings.backdrop === 'steam' && !steamBg)} onClick={() => onChange({ backdrop: 'jeu' })} label={t('Image d’un jeu')} />
            {steamBg && (
              <Segment
                on={settings.backdrop === 'steam'}
                onClick={() => onChange({ backdrop: 'steam' })}
                label={`${steamBg.webm || steamBg.mp4 ? t('Fond Steam animé') : t('Fond Steam')}${steamBg.name ? ` ${t('« {name} »', { name: steamBg.name })}` : ''}`}
              />
            )}
            <Segment
              on={settings.backdrop === 'fichier'}
              onClick={() => void pickFile('fond')}
              label={settings.backdrop === 'fichier' ? t('Mon fichier (changer…)') : t('Image, GIF ou vidéo…')}
              disabled={busy}
            />
          </div>
          {(settings.backdrop === 'jeu' || (settings.backdrop === 'steam' && !steamBg)) && (
            <>
              <span className="profile-style__value">{bgGame ? bgGame.name : t('Le jeu favori')}</span>
              <button type="button" className="button button--small" onClick={onPickBackground}>
                {t('Choisir un jeu…')}
              </button>
              {bgGame && (
                <button type="button" className="button button--small button--ghost" onClick={() => onChange({ background: null })}>
                  {t('Revenir au jeu favori')}
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {error && (
        <p className="profile-style__error" role="alert">
          {error}
        </p>
      )}
      <p className="field__hint profile-style__hint">
        {t('Fichiers acceptés : PNG, JPEG, GIF, WebP, AVIF (20 Mo au plus) et vidéos MP4 ou WebM (150 Mo au plus). Relais en garde une copie ; une vidéo se met en pause quand la fenêtre est cachée.')}
      </p>
      <div className="profile-style__row">
        <span className="profile-style__label">{t('Couleur')}</span>
        <div className="profile-swatches" role="radiogroup" aria-label={t('Couleur du profil')}>
          {PROFILE_ACCENTS.map((a) => (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={settings.accent === a}
              className={`profile-swatch profile--${a}${settings.accent === a ? ' profile-swatch--on' : ''}`}
              title={accentLabel(a)}
              aria-label={accentLabel(a)}
              onClick={() => onChange({ accent: a })}
            />
          ))}
        </div>
      </div>
      <div className="profile-style__row">
        <span className="profile-style__label">{t('Badge en avant')}</span>
        {won.length > 0 ? (
          <select
            className="field__input profile-style__select"
            value={settings.featuredBadge ?? ''}
            onChange={(e) => onChange({ featuredBadge: e.target.value || null })}
            aria-label={t('Badge mis en avant')}
          >
            <option value="">{t('Le plus élevé')}</option>
            {won.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} · {tierName(b.tier)}
              </option>
            ))}
          </select>
        ) : (
          <span className="profile-style__value">{t('Aucun badge gagné pour l’instant')}</span>
        )}
      </div>
    </section>
  )
}

function Segment({ on, onClick, label, disabled = false }: { on: boolean; onClick: () => void; label: string; disabled?: boolean }): React.JSX.Element {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} className={`segmented__option${on ? ' segmented__option--active' : ''}`} onClick={onClick}>
      {label}
    </button>
  )
}

// ---------- Vitrines ----------

function Showcase({
  kind,
  title,
  aside,
  editable,
  first,
  last,
  onPick,
  onMove,
  onRemove,
  children
}: {
  kind: ShowcaseKind
  title: string
  aside: string | null
  editable: boolean
  first: boolean
  last: boolean
  onPick: (() => void) | null
  onMove: (step: -1 | 1) => void
  onRemove: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className={`showcase showcase--${kind}`} aria-label={title}>
      <header className="showcase__head">
        <h2 className="showcase__title">{title}</h2>
        {aside && !editable && <span className="showcase__aside">{aside}</span>}
        {editable && (
          <div className="showcase__tools">
            {onPick && (
              <button type="button" className="button button--small" onClick={onPick}>
                {t('Choisir…')}
              </button>
            )}
            <button type="button" className="icon-button" onClick={() => onMove(-1)} disabled={first} aria-label={t('Monter « {title} »', { title })} title={t('Monter')}>
              <Chevron up />
            </button>
            <button type="button" className="icon-button" onClick={() => onMove(1)} disabled={last} aria-label={t('Descendre « {title} »', { title })} title={t('Descendre')}>
              <Chevron />
            </button>
            <button type="button" className="icon-button" onClick={onRemove} aria-label={t('Retirer « {title} »', { title })} title={t('Retirer')}>
              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden>
                <path d="m3.5 3.5 9 9m0-9-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        )}
      </header>
      {children}
    </section>
  )
}

function Chevron({ up = false }: { up?: boolean }): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
      <path d={up ? 'm3.5 10 4.5-4.5 4.5 4.5' : 'm3.5 6 4.5 4.5L12.5 6'} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function AddShowcase({ kinds, onAdd }: { kinds: readonly ShowcaseKind[]; onAdd: (k: ShowcaseKind) => void }): React.JSX.Element {
  const info = showcaseInfo()
  return (
    <section className="showcase showcase--add" aria-label={t('Ajouter une vitrine')}>
      <header className="showcase__head">
        <h2 className="showcase__title">{t('Ajouter une vitrine')}</h2>
      </header>
      <div className="showcase-add">
        {kinds.map((k) => (
          <button key={k} type="button" className="showcase-add__item" onClick={() => onAdd(k)}>
            <span className="showcase-add__name">{info[k].title}</span>
            <span className="showcase-add__hint">{info[k].hint}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

type Picker = { kind: 'favori' } | { kind: 'vitrine' } | { kind: 'captures' } | { kind: 'collection' } | { kind: 'avatar' } | { kind: 'background' }

function pickerFor(kind: ShowcaseKind, open: (p: Picker) => void): (() => void) | null {
  if (kind === 'favori' || kind === 'vitrine' || kind === 'captures' || kind === 'collection') return () => open({ kind })
  return null
}

interface BodyProps {
  kind: ShowcaseKind
  props: Props
  data: ReturnType<typeof useProfileData>
  figures: ProfileFigures
  badges: BadgeState[]
  favorite: Game | null
  editable: boolean
  set: (c: Partial<ProfileSettings>) => void
}

function ShowcaseBody({ kind, props, data, figures, badges, favorite, editable, set }: BodyProps): React.JSX.Element {
  const { games, settings } = props
  switch (kind) {
    case 'favori':
      return favorite ? <FavoriteShowcase game={favorite} props={props} /> : <EmptyHint text={t('Lance un jeu, ou choisis ton favori.')} />
    case 'stats':
      return <FiguresShowcase figures={figures} games={games} captures={data.captures?.length ?? null} />
    case 'activite':
      return <ActivityShowcase rows={recentActivity(games, data.history).slice(0, 5)} onOpenPage={props.onOpenPage} />
    case 'vitrine': {
      const byId = new Map(games.map((g) => [g.id, g]))
      const chosen = settings.shelf.map((id) => byId.get(id)).filter((g): g is Game => !!g)
      const list = chosen.length ? chosen : games.filter((g) => props.favorites.has(g.id)).slice(0, PROFILE_LIMITS.shelf)
      return list.length ? <CoverRow games={list} onOpenPage={props.onOpenPage} /> : <EmptyHint text={t('« Choisir… » pour y mettre jusqu’à 8 jeux.')} />
    }
    case 'plus-joues':
      return <MostPlayedShowcase games={mostPlayed(games, 6)} onOpenPage={props.onOpenPage} />
    case 'badges':
      return <BadgesShowcase badges={badges} />
    case 'captures':
      return <CapturesShowcase all={data.captures} chosen={settings.captures} byId={new Map(games.map((g) => [g.id, g]))} onOpen={props.onOpenCaptures} />
    case 'finis': {
      const done = games
        .filter((g) => props.gameStatus[g.id] === 'done')
        .sort((a, b) => (props.finishedAt[b.id] ?? 0) - (props.finishedAt[a.id] ?? 0))
      return done.length ? (
        <CoverRow games={done.slice(0, 12)} onOpenPage={props.onOpenPage} caption={(g) => (props.finishedAt[g.id] ? t('Fini le {date}', { date: longDate.format(props.finishedAt[g.id]) }) : t('Fini'))} />
      ) : (
        <EmptyHint text={t('Marque un jeu « Fini » depuis sa fiche.')} />
      )
    }
    case 'collection': {
      const c = props.collections.find((x) => x.id === settings.collection)
      const byId = new Map(games.map((g) => [g.id, g]))
      const list = c ? c.games.map((id) => byId.get(id)).filter((g): g is Game => !!g) : []
      return list.length ? <CoverRow games={list.slice(0, 12)} onOpenPage={props.onOpenPage} /> : <EmptyHint text={props.collections.length ? t('« Choisir… » pour montrer une collection.') : t('Crée une collection depuis le menu d’un jeu.')} />
    }
    case 'comptes':
      return <AccountsShowcase games={games} data={data} onOpenSettings={props.onOpenSettings} />
    case 'apropos':
      return editable ? (
        <div className="profile-about-edit">
          <textarea
            className="field__input profile-about-edit__input"
            value={settings.about}
            maxLength={PROFILE_LIMITS.about}
            rows={5}
            placeholder={t('Tes genres préférés, tes jeux du moment, ce que tu cherches…')}
            aria-label={t('À propos de moi')}
            onChange={(e) => set({ about: e.target.value })}
          />
          <span className="field__hint">
            {t('{n} sur {max} caractères', { n: nf.format(settings.about.length), max: nf.format(PROFILE_LIMITS.about) })}
          </span>
        </div>
      ) : (
        <p className="profile-about">{settings.about}</p>
      )
  }
}

function EmptyHint({ text }: { text: string }): React.JSX.Element {
  return <p className="showcase__empty">{text}</p>
}

function Cover({ game, className = 'profile-cover' }: { game: Game; className?: string }): React.JSX.Element {
  const { src, next } = useFallbacks([game.artwork, game.artworkFallback].filter((s): s is string => !!s))
  return (
    <span className={className}>
      {src ? <img key={src} src={src} alt="" loading="lazy" decoding="async" onError={next} draggable={false} /> : <span className="profile-cover__name">{game.name}</span>}
    </span>
  )
}

function CoverRow({ games, onOpenPage, caption }: { games: Game[]; onOpenPage: (g: Game) => void; caption?: (g: Game) => string }): React.JSX.Element {
  return (
    <ul className="cover-row">
      {games.map((g) => (
        <li key={g.id}>
          <button type="button" className="cover-row__item" onClick={() => onOpenPage(g)} title={g.name}>
            <Cover game={g} />
            <span className="cover-row__name">{g.name}</span>
            {caption && <span className="cover-row__caption">{caption(g)}</span>}
          </button>
        </li>
      ))}
    </ul>
  )
}

function FavoriteShowcase({ game, props }: { game: Game; props: Props }): React.JSX.Element {
  const [achievements, setAchievements] = useState<{ unlocked: number; total: number } | null>(null)
  useEffect(() => {
    let alive = true
    setAchievements(null)
    if (game.platform === 'steam') void window.api.getGameDetails(game.id).then((d) => alive && setAchievements(d?.achievements ?? null))
    return () => {
      alive = false
    }
  }, [game.id, game.platform])
  const art = heroArt(game)
  const hero = useFallbacks([...art.hero, ...(game.artwork ? [game.artwork] : [])])
  const logo = useFallbacks(art.logo)
  const status = props.gameStatus[game.id]
  const facts: [string, string][] = []
  const total = formatPlaytime(game.playtimeMinutes)
  if (total) facts.push([t('Temps de jeu'), total])
  if (game.playtimeRecentMinutes) facts.push([t('Ces deux semaines'), formatPlaytime(game.playtimeRecentMinutes) ?? '—'])
  const last = formatLastPlayed(game.lastPlayed)
  if (last) facts.push([t('Dernière partie'), last])
  if (achievements && achievements.total > 0) facts.push([t('Succès'), t('{n} sur {total}', { n: nf.format(achievements.unlocked), total: nf.format(achievements.total) })])
  if (status) facts.push([t('Suivi'), GAME_STATUS_LABELS[status]])
  facts.push([t('Plateforme'), PLATFORM_LABELS[game.platform]])
  return (
    <div className="favorite">
      <div className={`favorite__art${hero.src === game.artwork ? ' favorite__art--cover' : ''}`}>
        {hero.src && <img key={hero.src} src={hero.src} alt="" onError={hero.next} draggable={false} />}
        {logo.src ? <img key={logo.src} className="favorite__logo" src={logo.src} alt={game.name} onError={logo.next} draggable={false} /> : <span className="favorite__title">{game.name}</span>}
      </div>
      <div className="favorite__side">
        {achievements && achievements.total > 0 && (
          <div className="favorite__progress" role="img" aria-label={t('Succès : {n} sur {total}', { n: achievements.unlocked, total: achievements.total })}>
            <span style={{ width: `${(100 * achievements.unlocked) / achievements.total}%` }} />
          </div>
        )}
        <dl className="favorite__facts">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="favorite__actions">
          {props.onLaunch && game.installed && (
            <button type="button" className="button button--primary" onClick={() => props.onLaunch?.(game)}>
              {t('Jouer')}
            </button>
          )}
          <button type="button" className="button" onClick={() => props.onOpenPage(game)}>
            {t('Fiche du jeu')}
          </button>
        </div>
      </div>
    </div>
  )
}

function FiguresShowcase({ figures: f, games, captures }: { figures: ProfileFigures; games: Game[]; captures: number | null }): React.JSX.Element {
  const tiles: [string, string, string | null][] = [
    [t('Heures de jeu'), nf.format(Math.floor(f.playMinutes / 60)), t('toutes plateformes')],
    [t('Jeux possédés'), nf.format(f.owned), t('{n} installés', { n: nf.format(f.installed) })],
    [t('Jeux lancés'), nf.format(f.played), f.owned ? t('{pct}\u202f% de la bibliothèque', { pct: Math.round((100 * f.played) / f.owned) }) : null],
    [t('Jeux finis'), nf.format(f.finished), null],
    [t('Jamais lancés'), nf.format(f.neverPlayed), t('la pile à découvrir')],
    [t('Captures'), captures === null ? '…' : nf.format(captures), null]
  ]
  const perPlatform = PLATFORMS.map((p) => ({ p, n: games.filter((g) => g.platform === p).length })).filter((x) => x.n > 0)
  return (
    <div className="figures">
      <div className="figures__tiles">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="figures__tile">
            <span className="figures__value">{value}</span>
            <span className="figures__label">{label}</span>
            {sub && <span className="figures__sub">{sub}</span>}
          </div>
        ))}
      </div>
      {perPlatform.length > 1 && (
        <div className="figures__platforms">
          <div className="platform-split" role="img" aria-label={perPlatform.map((x) => t('{platform} : {n}', { platform: PLATFORM_LABELS[x.p], n: x.n })).join(', ')}>
            {perPlatform.map((x) => (
              <span key={x.p} className={`platform-split__part platform-split__part--${x.p}`} style={{ flexGrow: x.n }} title={t('{platform} : {n}', { platform: PLATFORM_LABELS[x.p], n: nf.format(x.n) })} />
            ))}
          </div>
          <ul className="platform-split__legend">
            {perPlatform.map((x) => (
              <li key={x.p}>
                <span className={`platform-split__dot platform-split__part--${x.p}`} aria-hidden />
                {PLATFORM_LABELS[x.p]} <strong>{nf.format(x.n)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function ActivityShowcase({ rows, onOpenPage }: { rows: { game: Game; seconds: number }[]; onOpenPage: (g: Game) => void }): React.JSX.Element {
  if (!rows.length) return <EmptyHint text={t('Aucune partie ces deux dernières semaines.')} />
  return (
    <ul className="activity">
      {rows.map(({ game, seconds }) => (
        <li key={game.id}>
          <button type="button" className="activity__row" onClick={() => onOpenPage(game)}>
            <Cover game={game} className="activity__cover" />
            <span className="activity__name">{game.name}</span>
            <span className="activity__time">
              <strong>{formatDuration(seconds)}</strong> {t('ces deux semaines')}
              {game.playtimeMinutes ? ` · ${t('{time} au total', { time: formatPlaytime(game.playtimeMinutes) ?? '' })}` : ''}
            </span>
            <span className="activity__last">{formatLastPlayed(game.lastPlayed) ?? ''}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function MostPlayedShowcase({ games, onOpenPage }: { games: Game[]; onOpenPage: (g: Game) => void }): React.JSX.Element {
  const max = games[0]?.playtimeMinutes ?? 0
  if (!max) return <EmptyHint text={t('Aucun temps de jeu connu pour l’instant.')} />
  return (
    <ol className="most-played">
      {games.map((g) => (
        <li key={g.id}>
          <button type="button" className="most-played__row" onClick={() => onOpenPage(g)}>
            <span className="most-played__name">{g.name}</span>
            <span className="most-played__bar">
              <span style={{ width: `${(100 * (g.playtimeMinutes ?? 0)) / max}%` }} />
            </span>
            <span className="most-played__value">{formatPlaytime(g.playtimeMinutes)}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

function BadgesShowcase({ badges }: { badges: BadgeState[] }): React.JSX.Element {
  const sorted = [...badges].sort((a, b) => Number(b.tier > 0) - Number(a.tier > 0))
  return (
    <ul className="badges">
      {sorted.map((b) => (
        <li key={b.id} className={`badges__item${b.tier === 0 ? ' badges__item--locked' : ''}`}>
          <BadgeEmblem badge={b} size={58} />
          <div className="badges__text">
            <span className="badges__name">
              {b.name}
              {b.tier > 0 && <span className="badges__tier"> · {tierName(b.tier)}</span>}
            </span>
            <span className="badges__reached">{b.reached ?? t('Pas encore gagné')}</span>
            {b.next ? (
              <>
                <span className="badges__bar" aria-hidden>
                  <span style={{ width: `${b.progress * 100}%` }} />
                </span>
                <span className="badges__next">{t('Prochain palier : {next}', { next: b.next })}</span>
              </>
            ) : (
              <span className="badges__next">{t('Palier maximum atteint')}</span>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

function CapturesShowcase({ all, chosen, byId, onOpen }: { all: CaptureItem[] | null; chosen: string[]; byId: Map<string, Game>; onOpen?: () => void }): React.JSX.Element {
  if (!all) return <EmptyHint text={t('Lecture des captures…')} />
  const index = new Map(all.map((c) => [c.id, c]))
  const picked = chosen.map((id) => index.get(id)).filter((c): c is CaptureItem => !!c)
  const list = (picked.length ? picked : all).slice(0, PROFILE_LIMITS.captures)
  if (!list.length) return <EmptyHint text={t('Aucune capture trouvée pour l’instant.')} />
  return (
    <div className={`profile-shots profile-shots--${Math.min(list.length, 6)}`}>
      {list.map((c, i) => {
        const title = c.gameId ? (byId.get(c.gameId)?.name ?? c.label) : c.label
        return (
          <button key={c.id} type="button" className="profile-shots__item" onClick={onOpen} title={title ?? undefined} disabled={!onOpen}>
            <img src={`jaquette://${i === 0 ? 'capture' : 'capture-mini'}/${c.id}`} alt={title ?? t('Capture')} loading="lazy" decoding="async" draggable={false} />
            {title && <span className="profile-shots__label">{title}</span>}
          </button>
        )
      })}
    </div>
  )
}

function AccountsShowcase({ games, data, onOpenSettings }: { games: Game[]; data: ReturnType<typeof useProfileData>; onOpenSettings?: () => void }): React.JSX.Element {
  const count = (p: Game['platform']): number => games.filter((g) => g.platform === p).length
  const steam = data.steam
  return (
    <div className="accounts">
      <div className="accounts__card accounts__card--steam">
        <span className="accounts__platform">Steam</span>
        {data.steamName ? (
          <>
            <div className="accounts__who">
              {data.steamAvatar && <img className="accounts__avatar" src={data.steamAvatar} alt="" draggable={false} />}
              <div>
                <span className="accounts__name">{data.steamName}</span>
                <span className="accounts__line">
                  {[
                    steam?.level !== null && steam?.level !== undefined ? t('Niveau {level}', { level: steam.level }) : null,
                    steam?.badgeCount ? tn(steam.badgeCount, '{n} badge', '{n} badges', { n: nf.format(steam.badgeCount) }) : null,
                    steam?.memberSince ? t('membre depuis {date}', { date: monthYear.format(steam.memberSince) }) : null
                  ]
                    .filter(Boolean)
                    .join(' · ') || (data.steamError ?? t('Profil Steam relié'))}
                </span>
              </div>
            </div>
            {steam?.levelXpNeeded ? (
              <span className="badges__bar" role="img" aria-label={t('{xp} points sur {needed} pour le niveau suivant', { xp: steam.levelXp ?? 0, needed: steam.levelXpNeeded })}>
                <span style={{ width: `${(100 * (steam.levelXp ?? 0)) / steam.levelXpNeeded}%` }} />
              </span>
            ) : null}
            <span className="accounts__line">{gameCount(count('steam'), false)}</span>
            <button type="button" className="button button--small" onClick={() => void window.api.openExternalPage('steam-profile')}>
              {t('Profil Steam')}
            </button>
          </>
        ) : (
          <>
            <span className="accounts__line">{count('steam') ? gameCount(count('steam'), true) : t('Aucun jeu')}</span>
            {onOpenSettings && (
              <button type="button" className="button button--small" onClick={onOpenSettings}>
                {t('Relier mon compte')}
              </button>
            )}
          </>
        )}
      </div>
      {(['epic', 'battlenet', 'ubisoft'] as const)
        .filter((p) => count(p) > 0 || (p === 'epic' && data.epicName))
        .map((p) => (
          <div key={p} className={`accounts__card accounts__card--${p}`}>
            <span className="accounts__platform">{PLATFORM_LABELS[p]}</span>
            {p === 'epic' && data.epicName && <span className="accounts__name">{data.epicName}</span>}
            <span className="accounts__line">{gameCount(count(p), p !== 'epic' || !data.epicName)}</span>
          </div>
        ))}
    </div>
  )
}

/** « 1 jeu installé », « 18 jeux installés », « 3 jeux ». */
function gameCount(n: number, installed: boolean): string {
  return installed ? tn(n, '{n} jeu installé', '{n} jeux installés', { n: nf.format(n) }) : tn(n, '{n} jeu', '{n} jeux', { n: nf.format(n) })
}

// ---------- Choix des jeux, captures, collection ----------

function PickerModal({
  picker,
  games,
  settings,
  captures,
  collections,
  byId,
  onChange,
  onClose
}: {
  picker: Picker
  games: Game[]
  settings: ProfileSettings
  captures: CaptureItem[]
  collections: Collection[]
  byId: Map<string, Game>
  onChange: (c: Partial<ProfileSettings>) => void
  onClose: () => void
}): React.JSX.Element {
  switch (picker.kind) {
    case 'favori':
      return <GamePicker title={t('Jeu favori')} games={games} selected={settings.favoriteGame ? [settings.favoriteGame] : []} max={1} onDone={(ids) => onChange({ favoriteGame: ids[0] ?? null })} onClose={onClose} />
    case 'avatar':
      return (
        <GamePicker
          title={t('Jaquette en image de profil')}
          games={games.filter((g) => g.artwork || g.artworkFallback)}
          selected={settings.avatar.kind === 'jeu' ? [settings.avatar.gameId] : []}
          max={1}
          onDone={(ids) => ids[0] && onChange({ avatar: { kind: 'jeu', gameId: ids[0] } })}
          onClose={onClose}
        />
      )
    case 'background':
      return <GamePicker title={t('Jeu du fond')} games={games} selected={settings.background ? [settings.background] : []} max={1} onDone={(ids) => onChange({ background: ids[0] ?? null })} onClose={onClose} />
    case 'vitrine':
      return <GamePicker title={t('Vitrine de jeux')} games={games} selected={settings.shelf} max={PROFILE_LIMITS.shelf} onDone={(ids) => onChange({ shelf: ids })} onClose={onClose} />
    case 'captures':
      return <CapturePicker captures={captures} byId={byId} selected={settings.captures} onDone={(ids) => onChange({ captures: ids })} onClose={onClose} />
    case 'collection':
      return <CollectionPicker collections={collections} settings={settings} onDone={(id) => onChange({ collection: id })} onClose={onClose} />
  }
}

/** Choix d'un ou plusieurs jeux, avec recherche ; l'ordre des clics est l'ordre d'affichage. */
function GamePicker({ title, games, selected, max, onDone, onClose }: { title: string; games: Game[]; selected: string[]; max: number; onDone: (ids: string[]) => void; onClose: () => void }): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState(selected)
  const q = query.trim().toLocaleLowerCase(locale())
  const list = useMemo(
    () =>
      [...games]
        .filter((g) => !q || g.name.toLocaleLowerCase(locale()).includes(q))
        .sort((a, b) => Number(picked.includes(b.id)) - Number(picked.includes(a.id)) || (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0))
        .slice(0, 120),
    // L'ordre ne bouge pas pendant qu'on coche : seulement à l'ouverture et à la recherche.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [games, q]
  )
  const toggle = (id: string): void => {
    if (max === 1) {
      onDone([id])
      onClose()
      return
    }
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= max ? p : [...p, id]))
  }
  return (
    <Modal title={title} onClose={onClose}>
      <div className="game-picker">
        <input className="field__input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Rechercher un jeu')} aria-label={t('Rechercher un jeu')} autoFocus />
        <ul className="game-picker__grid">
          {list.map((g) => {
            const n = picked.indexOf(g.id)
            return (
              <li key={g.id}>
                <button type="button" className={`game-picker__item${n >= 0 ? ' game-picker__item--on' : ''}`} onClick={() => toggle(g.id)} aria-pressed={n >= 0} title={g.name}>
                  <Cover game={g} />
                  {n >= 0 && max > 1 && <span className="game-picker__order">{n + 1}</span>}
                  <span className="game-picker__name">{g.name}</span>
                </button>
              </li>
            )
          })}
        </ul>
        {list.length === 0 && <p className="showcase__empty">{t('Aucun jeu ne correspond.')}</p>}
        {max > 1 && (
          <footer className="game-picker__footer">
            <span className="field__hint">
              {picked.length === 0 ? t('{n} sur {max} : sans choix, tes favoris sont montrés', { n: 0, max }) : t('{n} sur {total}', { n: picked.length, total: max })}
            </span>
            <button type="button" className="button button--ghost" onClick={() => setPicked([])} disabled={!picked.length}>
              {t('Tout retirer')}
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={() => {
                onDone(picked)
                onClose()
              }}
            >
              {t('Valider')}
            </button>
          </footer>
        )}
      </div>
    </Modal>
  )
}

function CapturePicker({ captures, byId, selected, onDone, onClose }: { captures: CaptureItem[]; byId: Map<string, Game>; selected: string[]; onDone: (ids: string[]) => void; onClose: () => void }): React.JSX.Element {
  const [picked, setPicked] = useState(selected)
  const [limit, setLimit] = useState(60)
  const scroller = useRef<HTMLUListElement>(null)
  const max = PROFILE_LIMITS.captures
  return (
    <Modal title={t('Captures du profil')} onClose={onClose}>
      <div className="game-picker">
        <ul
          className="game-picker__grid game-picker__grid--shots"
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget
            if (el.scrollTop + el.clientHeight > el.scrollHeight - 300) setLimit((l) => Math.min(captures.length, l + 60))
          }}
        >
          {captures.slice(0, limit).map((c) => {
            const n = picked.indexOf(c.id)
            const title = (c.gameId ? byId.get(c.gameId)?.name : null) ?? c.label ?? t('Capture')
            return (
              <li key={c.id}>
                <button
                  type="button"
                  className={`game-picker__shot${n >= 0 ? ' game-picker__item--on' : ''}`}
                  aria-pressed={n >= 0}
                  title={title}
                  onClick={() => setPicked((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : p.length >= max ? p : [...p, c.id]))}
                >
                  <img src={`jaquette://capture-mini/${c.id}`} alt={title} loading="lazy" decoding="async" draggable={false} />
                  {n >= 0 && <span className="game-picker__order">{n + 1}</span>}
                </button>
              </li>
            )
          })}
        </ul>
        {captures.length === 0 && <p className="showcase__empty">{t('Aucune capture trouvée.')}</p>}
        <footer className="game-picker__footer">
          <span className="field__hint">
            {picked.length === 0 ? t('{n} sur {max} : sans choix, les plus récentes sont montrées', { n: 0, max }) : t('{n} sur {total}', { n: picked.length, total: max })}
          </span>
          <button type="button" className="button button--ghost" onClick={() => setPicked([])} disabled={!picked.length}>
            {t('Tout retirer')}
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              onDone(picked)
              onClose()
            }}
          >
            {t('Valider')}
          </button>
        </footer>
      </div>
    </Modal>
  )
}

function CollectionPicker({ collections, settings, onDone, onClose }: { collections: Collection[]; settings: ProfileSettings; onDone: (id: string | null) => void; onClose: () => void }): React.JSX.Element {
  return (
    <Modal title={t('Collection à montrer')} onClose={onClose}>
      {collections.length === 0 && <p className="showcase__empty">{t('Aucune collection : crée-en une depuis le menu d’un jeu (clic droit).')}</p>}
      <ul className="collections">
        {collections.map((c) => (
          <li key={c.id} className="collections__item">
            <button
              type="button"
              className={`game-picker__collection${settings.collection === c.id ? ' game-picker__collection--on' : ''}`}
              onClick={() => {
                onDone(c.id)
                onClose()
              }}
            >
              <span>{c.name}</span>
              <span className="field__hint">
                {tn(c.games.length, '{n} jeu', '{n} jeux')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}
