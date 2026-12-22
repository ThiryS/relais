import { useEffect, useRef, useState } from 'react'
import type Hls from 'hls.js/light'

/** Temps sans bouger la souris avant que la bande-annonce démarre. */
const IDLE_MS = 5000
/**
 * Les bandes-annonces de la boutique ouvrent souvent sur un carton de classification (ESRB, PEGI)
 * ou des logos d'éditeur : la vidéo démarre quelques secondes plus loin, et sa boucle aussi.
 */
export const SKIP_SECONDS = 6

/** Où reprendre : après le carton, sauf pour une vidéo trop courte pour en sacrifier le début. */
export function loopStart(duration: number): number {
  return Number.isFinite(duration) && duration >= SKIP_SECONDS * 4 ? SKIP_SECONDS : 0
}

/**
 * Branche un flux HLS de Steam sur une balise vidéo (hls.js n'est chargé qu'à ce moment-là) et lance la
 * lecture. Renvoie de quoi tout arrêter et libérer.
 */
export function attachHls(el: HTMLVideoElement, src: string, opts: { startAt: number; muted: boolean; onFail: () => void }): () => void {
  let hls: Hls | null = null
  let cancelled = false
  void import('hls.js/light').then(({ default: HlsClass }) => {
    if (cancelled) return
    if (!HlsClass.isSupported()) return opts.onFail()
    // Pas de worker (la CSP n'en autorise pas) ; la qualité suit la taille de la vidéo à l'écran.
    hls = new HlsClass({ enableWorker: false, capLevelToPlayerSize: true, maxBufferLength: 20, startPosition: opts.startAt })
    hls.on(HlsClass.Events.ERROR, (_e, data) => {
      if (data.fatal) opts.onFail()
    })
    hls.loadSource(src)
    hls.attachMedia(el)
    el.muted = opts.muted
    void el.play().catch(opts.onFail)
  })
  return () => {
    cancelled = true
    el.pause()
    hls?.destroy()
    el.removeAttribute('src')
    el.load()
  }
}

/**
 * Bande-annonce muette posée sur l'affiche. Elle démarre après quelques secondes d'immobilité,
 * s'efface dès que la souris bouge, et ne joue jamais fenêtre cachée ou mouvements réduits.
 * Le flux HLS de Steam passe par hls.js (chargé seulement quand une vidéo doit jouer).
 */
export function Trailer({ src, enabled }: { src: string | null; enabled: boolean }): React.JSX.Element | null {
  const video = useRef<HTMLVideoElement>(null)
  const [wanted, setWanted] = useState(false)
  const [visible, setVisible] = useState(false)

  // Minuterie d'immobilité : tout mouvement, clic, touche ou perte de focus arrête la vidéo.
  useEffect(() => {
    if (!src || !enabled || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer = 0
    const arm = (): void => {
      window.clearTimeout(timer)
      setWanted(false)
      if (document.visibilityState === 'visible' && document.hasFocus()) timer = window.setTimeout(start, IDLE_MS)
    }
    // Pas de vidéo derrière un menu ou une fenêtre ouverte : on attend qu'elle se ferme.
    const start = (): void => {
      if (document.querySelector('.overlay, .menu-layer, .drawer')) arm()
      else setWanted(true)
    }
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus', 'blur', 'visibilitychange'] as const
    for (const e of events) (e === 'visibilitychange' ? document : window).addEventListener(e, arm, { passive: true })
    arm()
    return () => {
      window.clearTimeout(timer)
      for (const e of events) (e === 'visibilitychange' ? document : window).removeEventListener(e, arm)
      setWanted(false)
    }
  }, [src, enabled])

  useEffect(() => {
    const el = video.current
    if (!wanted || !src || !el) {
      setVisible(false)
      return
    }
    const detach = attachHls(el, src, { startAt: SKIP_SECONDS, muted: true, onFail: () => setVisible(false) })
    return () => {
      setVisible(false)
      detach()
    }
  }, [wanted, src])

  if (!src || !enabled) return null
  return (
    <video
      ref={video}
      className={`hero__video${visible ? ' hero__video--visible' : ''}`}
      muted
      playsInline
      aria-hidden
      tabIndex={-1}
      onPlaying={() => setVisible(true)}
      onEnded={(e) => {
        const el = e.currentTarget
        el.currentTime = loopStart(el.duration)
        void el.play().catch(() => setVisible(false))
      }}
    />
  )
}
