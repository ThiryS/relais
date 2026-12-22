import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PadIntent } from './gamepad'
import type { TvSound } from './tvSound'

export { TV_SECTIONS, gridMove, sectionStep, type TvSection } from './tvMath'

/** Bouton affiché dans l'aide du bas de l'écran. */
export type TvButton = 'south' | 'east' | 'west' | 'north' | 'menu' | 'view' | 'escape' | 'lb' | 'rb'

/** Ce que déclenche chaque bouton de l'aide quand on clique dessus à la souris. */
export const BUTTON_INTENT: Record<TvButton, PadIntent> = {
  south: 'a',
  east: 'b',
  west: 'x',
  north: 'y',
  menu: 'menu',
  view: 'view',
  escape: 'b',
  lb: 'lb',
  rb: 'rb'
}

export interface SectionHint {
  button: TvButton
  label: string
}

/**
 * Ce qu'une rubrique expose au mode télé : ses commandes et l'aide de ses boutons.
 * `handle` rend faux quand la rubrique n'a rien à faire du bouton : B ramène alors aux jeux.
 */
export interface TvSectionApi {
  handle: (intent: PadIntent) => boolean
  hints: SectionHint[]
  /** Quelque chose défile tout seul (diaporama) : pas d'écran de veille. */
  busy?: boolean
}

export interface TvSectionProps {
  /** Appelé à chaque affichage : le mode télé garde la dernière version des commandes. */
  report: (api: TvSectionApi) => void
  sound: (name: TvSound) => void
}

export function useTvSection(report: (api: TvSectionApi) => void, api: TvSectionApi): void {
  useLayoutEffect(() => report(api))
}

export const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v))

const reduced = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Un nombre qui monte jusqu'à sa valeur à l'arrivée sur l'écran (et glisse quand elle change). */
export function useCountUp(target: number, ms = 900): number {
  const [value, setValue] = useState(() => (reduced() ? target : 0))
  const from = useRef(value)
  from.current = value
  useEffect(() => {
    if (reduced()) {
      setValue(target)
      return
    }
    const start = performance.now()
    const origin = from.current
    let frame = 0
    const step = (now: number): void => {
      const t = Math.min(1, (now - start) / ms)
      const eased = 1 - Math.pow(1 - t, 3)
      setValue(origin + (target - origin) * eased)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target, ms])
  return value
}

/** Heure courante, rafraîchie à l'intervalle demandé (comptes à rebours). */
export function useTicker(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(t)
  }, [intervalMs])
  return now
}

/** « Mardi 15 décembre » : première lettre en capitale. */
export const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
