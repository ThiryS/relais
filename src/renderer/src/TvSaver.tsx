import { useEffect, useMemo, useRef, useState } from 'react'
import { locale } from '@shared/i18n'
import type { Game, TvSaverMode } from '@shared/types'
import robotUrl from './assets/relais-robot.png'
import { heroArt } from './art'
import { useFallbacks } from './Home'
import { RobotWearLayer, useRobotWear } from './RobotWear'
import { clipLabel, saverClips, type SaverClip } from './saverMath'
import { attachHls } from './Trailer'

/** Durée d'une image, et du fondu entre deux images ou deux vidéos (ms). */
const SLIDE_MS = 14_000
const FADE_MS = 2_500
/** Une bande-annonce trop longue s'arrête là ; une qui ne démarre pas est passée après ce délai. */
const CLIP_MAX_S = 150
const CLIP_START_MS = 12_000
/** Volume des bandes-annonces quand le son est activé : présent, sans réveiller la maison. */
const CLIP_VOLUME = 0.6
/** Coins où s'installent l'horloge et le robot, tour à tour (rien ne reste fixe : bon pour les écrans OLED). */
const CORNERS = ['br', 'bl', 'tr', 'tl'] as const

interface Props {
  /** Jeux installés et visibles : les images de la veille. */
  games: Game[]
  mode: TvSaverMode
  sound: boolean
  /** Toute la bibliothèque, les favoris et les jeux masqués : de quoi trouver les bandes-annonces. */
  library: Game[]
  favorites: readonly string[]
  hidden: ReadonlySet<string>
  onWake: () => void
}

/**
 * Écran de veille du mode télé : les images de tes jeux en fondu lent, ou les bandes-annonces de tes
 * favoris et de ta liste de souhaits, et le robot endormi sur son canapé. N'importe quel bouton la referme
 * (sans rien déclencher d'autre).
 */
export function TvSaver(props: Props): React.JSX.Element {
  const { onWake } = props
  // Sans bande-annonce à passer (ou mouvements réduits), les images reprennent.
  const [fallback, setFallback] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const videos = props.mode === 'videos' && !fallback
  return (
    <div className="tv-saver" onClick={onWake} onMouseMove={(e) => (e.movementX || e.movementY) && onWake()} aria-hidden>
      {videos ? <ClipShow {...props} onEmpty={() => setFallback(true)} /> : <ImageShow games={props.games} />}
    </div>
  )
}

function ImageShow({ games }: { games: Game[] }): React.JSX.Element {
  // Les jeux qui ont une grande image, mélangés une fois pour toute la veille.
  const slides = useMemo(() => [...games].filter((g) => heroArt(g).hero.length > 0).sort(() => Math.random() - 0.5), [games])
  const [index, setIndex] = useState(0)
  useEffect(() => {
    const slide = window.setInterval(() => setIndex((i) => i + 1), SLIDE_MS)
    return () => window.clearInterval(slide)
  }, [])

  const current = slides.length ? slides[index % slides.length] : null
  const previous = slides.length > 1 && index > 0 ? slides[(index - 1) % slides.length] : null
  return (
    <>
      {/* Même clé d'une image à l'autre : l'image qui s'efface garde son mouvement, sans à-coup. */}
      {previous && <Slide key={index - 1} sources={heroArt(previous).hero} />}
      {current && <Slide key={index} sources={heroArt(current).hero} />}
      <div className="tv-saver__shade" />
      <Corner index={index} name={current?.name ?? null} label={null} />
    </>
  )
}

function Slide({ sources }: { sources: string[] }): React.JSX.Element | null {
  const art = useFallbacks(sources)
  if (!art.src) return null
  return (
    <img
      className="tv-saver__img"
      style={{ animationDuration: `${FADE_MS}ms, ${SLIDE_MS + FADE_MS}ms` }}
      src={art.src}
      alt=""
      onError={art.next}
      draggable={false}
    />
  )
}

/** Bande-annonce à l'écran : celle qui joue, et la précédente le temps du fondu. */
interface Shown {
  index: number
  clip: SaverClip
  src: string
}

function ClipShow(props: Props & { onEmpty: () => void }): React.JSX.Element {
  const { library, favorites, hidden, sound, onEmpty } = props
  const [clips, setClips] = useState<SaverClip[] | null>(null)
  const [current, setCurrent] = useState<Shown | null>(null)
  const [leaving, setLeaving] = useState<Shown | null>(null)
  const trailers = useRef(new Map<string, Promise<string | null>>())
  const onEmptyRef = useRef(onEmpty)
  onEmptyRef.current = onEmpty
  // La liste est fixée à l'ouverture de la veille.
  const source = useRef({ library, favorites, hidden })

  // Favoris et liste de souhaits Steam (vide sans clé Steam).
  useEffect(() => {
    let alive = true
    const { library: games, favorites: order, hidden: masked } = source.current
    void window.api
      .getWishlist()
      .catch(() => null)
      .then((wishlist) => {
        if (!alive) return
        const list = saverClips(games, order, masked, wishlist?.state === 'ok' ? wishlist.items : [])
        if (list.length === 0) onEmptyRef.current()
        else setClips(list)
      })
    return () => {
      alive = false
    }
  }, [])

  /** Passe à la prochaine bande-annonce disponible ; aucune sur un tour complet : les images reprennent. */
  const advance = useRef<(from: number) => void>(() => {})
  advance.current = (from: number): void => {
    if (!clips) return
    const trailerOf = (clip: SaverClip): Promise<string | null> => {
      let found = trailers.current.get(clip.appId)
      if (!found) {
        found = window.api.getTrailer(clip.appId).catch(() => null)
        trailers.current.set(clip.appId, found)
      }
      return found
    }
    void (async () => {
      for (let step = 0; step < clips.length; step++) {
        const index = from + step
        const clip = clips[index % clips.length]
        const src = await trailerOf(clip)
        if (!src) continue
        setCurrent((before) => {
          if (before) setLeaving(before)
          return { index, clip, src }
        })
        // La suivante se prépare pendant que celle-ci joue.
        void trailerOf(clips[(index + 1) % clips.length])
        return
      }
      onEmptyRef.current()
    })()
  }
  useEffect(() => {
    if (clips) advance.current(0)
  }, [clips])

  // La vidéo qui s'efface disparaît une fois le fondu fini.
  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => setLeaving(null), FADE_MS)
    return () => window.clearTimeout(timer)
  }, [leaving])

  const next = (): void => advance.current((current?.index ?? 0) + 1)
  return (
    <>
      {leaving && <Clip key={leaving.index} shown={leaving} sound={false} onDone={() => {}} />}
      {current && <Clip key={current.index} shown={current} sound={sound} onDone={next} />}
      <div className="tv-saver__shade tv-saver__shade--clip" />
      {current && <Corner index={current.index} name={current.clip.name} label={clipLabel(current.clip)} />}
    </>
  )
}

/**
 * Une bande-annonce : l'image du jeu d'abord, puis la vidéo en fondu dès qu'elle joue. Le son monte
 * doucement, et retombe quand la suivante prend la place (`sound` passe alors à faux).
 */
function Clip({ shown, sound, onDone }: { shown: Shown; sound: boolean; onDone: () => void }): React.JSX.Element {
  const video = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  const art = useFallbacks(shown.clip.hero)

  useEffect(() => {
    const el = video.current
    if (!el) return
    let done = false
    const finish = (): void => {
      if (done) return
      done = true
      onDoneRef.current()
    }
    el.volume = 0
    const detach = attachHls(el, shown.src, { startAt: 0, muted: true, onFail: finish })
    const stalled = window.setTimeout(() => el.paused && finish(), CLIP_START_MS)
    // La suivante arrive un fondu avant la fin : les deux vidéos se croisent en jouant toutes les deux.
    const onTime = (): void => {
      if (el.currentTime >= Math.min(CLIP_MAX_S, el.duration - FADE_MS / 1000)) finish()
    }
    // Fenêtre cachée : la vidéo (et son son) s'arrête, et reprend au retour.
    const onVisibility = (): void => {
      if (document.hidden) el.pause()
      else void el.play().catch(finish)
    }
    el.addEventListener('ended', finish)
    el.addEventListener('timeupdate', onTime)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearTimeout(stalled)
      el.removeEventListener('ended', finish)
      el.removeEventListener('timeupdate', onTime)
      document.removeEventListener('visibilitychange', onVisibility)
      detach()
    }
  }, [shown.src])

  // Volume en fondu vers le niveau voulu : rien si le son est coupé ou si une autre vidéo prend la place.
  useEffect(() => {
    const el = video.current
    if (!el || !playing) return
    const target = sound ? CLIP_VOLUME : 0
    if (target > 0) el.muted = false
    const timer = window.setInterval(() => {
      const step = (target - el.volume) * 0.12
      el.volume = Math.abs(target - el.volume) < 0.01 ? target : el.volume + step
      if (el.volume === target) {
        window.clearInterval(timer)
        if (target === 0) el.muted = true
      }
    }, 50)
    return () => window.clearInterval(timer)
  }, [sound, playing])

  return (
    <div className="tv-saver__clip" style={{ animationDuration: `${FADE_MS}ms` }}>
      {art.src && <img className="tv-saver__poster" src={art.src} alt="" onError={art.next} draggable={false} />}
      <video
        ref={video}
        className={`tv-saver__video${playing ? ' tv-saver__video--playing' : ''}`}
        muted
        playsInline
        tabIndex={-1}
        onPlaying={() => setPlaying(true)}
      />
    </div>
  )
}

/** L'horloge, le jeu à l'écran et le robot endormi, qui changent de coin à chaque image. */
function Corner({ index, name, label }: { index: number; name: string | null; label: string | null }): React.JSX.Element {
  const wear = useRobotWear()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const clock = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(clock)
  }, [])
  const corner = CORNERS[index % CORNERS.length]
  return (
    <div key={corner} className={`tv-saver__corner tv-saver__corner--${corner}`}>
      <div className="tv-saver__nap">
        <svg className="tv-saver__couch" viewBox="0 0 200 90">
          <rect x="8" y="10" width="184" height="62" rx="18" fill="#1c1f28" />
          <rect x="0" y="34" width="34" height="50" rx="12" fill="#262a35" />
          <rect x="166" y="34" width="34" height="50" rx="12" fill="#262a35" />
          <rect x="22" y="50" width="156" height="30" rx="10" fill="#2b2f3c" />
        </svg>
        <span className="tv-saver__robot">
          <img src={robotUrl} alt="" draggable={false} />
          <span className="tv-saver__lid" />
          <RobotWearLayer wear={wear} className="robot-wear" />
        </span>
        <span className="tv-saver__z">z</span>
        <span className="tv-saver__z tv-saver__z--2">z</span>
      </div>
      <div className="tv-saver__text">
        <span className="tv-saver__clock">{now.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</span>
        {name && <span className="tv-saver__game">{name}</span>}
        {label && <span className="tv-saver__label">{label}</span>}
      </div>
    </div>
  )
}
