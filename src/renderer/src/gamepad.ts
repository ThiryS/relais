import { useEffect, useRef } from 'react'
import { nextInDirection, type Direction } from './spatialNav'

/** Boutons de la disposition standard (manettes Xbox, PlayStation, Switch Pro…). */
const BUTTON = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, start: 9, up: 12, down: 13, left: 14, right: 15 } as const
/** Délai avant la répétition d'une direction maintenue, puis entre deux répétitions. */
const REPEAT_FIRST_MS = 380
const REPEAT_NEXT_MS = 130
const STICK_DEAD_ZONE = 0.55

export interface GamepadActions {
  /** B : fermer ce qui est ouvert, sinon revenir à l'accueil. */
  onBack: () => void
  /** LB / RB : rubrique précédente ou suivante. */
  onTab: (step: -1 | 1) => void
  /** Start : mode grand écran. */
  onToggleBigScreen: () => void
}

/** Ce que la manette demande, avant toute interprétation. */
export type PadIntent = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'menu' | 'view'

/**
 * Le mode télé prend la manette pour lui : s'il traite l'intention (vrai), le pilotage habituel
 * (sélection d'un élément à l'autre, B pour fermer…) ne s'en mêle pas.
 */
let interceptor: ((intent: PadIntent) => boolean) | null = null
export function setPadInterceptor(fn: ((intent: PadIntent) => boolean) | null): void {
  interceptor = fn
}

/** Identifiant de la dernière manette utilisée (« clavier » après une touche), pour dessiner ses boutons. */
let lastDevice = 'clavier'
const deviceListeners = new Set<(id: string) => void>()
function setDevice(id: string): void {
  if (id === lastDevice) return
  lastDevice = id
  for (const l of deviceListeners) l(id)
}
export function onDeviceChange(listener: (id: string) => void): () => void {
  deviceListeners.add(listener)
  listener(lastDevice)
  return () => deviceListeners.delete(listener)
}

const FOCUSABLE = 'button:not(:disabled), a[href], input:not([type="hidden"]):not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'

/** Calque actif : menu ou fenêtre ouverte s'il y en a, sinon toute la page. */
function activeLayer(): ParentNode {
  const layers = document.querySelectorAll('.menu-layer, .overlay, .launcher, .viewer')
  return layers[layers.length - 1] ?? document
}

function visible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
}

function move(dir: Direction): void {
  const layer = activeLayer()
  const all = [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible)
  const current = document.activeElement instanceof HTMLElement && all.includes(document.activeElement) ? document.activeElement : null
  if (!current) {
    all[0]?.focus()
    return
  }
  const next = nextInDirection(
    current.getBoundingClientRect(),
    all.filter((el) => el !== current).map((el) => ({ el, rect: el.getBoundingClientRect() })),
    dir
  )
  if (next) {
    next.focus({ preventScroll: true })
    next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }
}

/** Ouvre le menu du clic droit de l'élément choisi (jaquette ou carte). */
function contextMenu(): void {
  const el = document.activeElement
  if (!(el instanceof HTMLElement)) return
  const r = el.getBoundingClientRect()
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }))
}

/**
 * Pilotage à la manette, actif dès qu'une manette est branchée et la fenêtre au premier plan
 * (une manette qui sert pendant une partie ne pilote pas l'application en arrière-plan).
 */
export function useGamepad(actions: GamepadActions): void {
  const ref = useRef(actions)
  ref.current = actions

  useEffect(() => {
    let frame = 0
    const pressed = new Map<string, number>()
    let lastDir: Direction | null = null
    let nextRepeat = 0

    let padId = ''
    const markUsed = (): void => {
      document.documentElement.classList.add('manette')
      setDevice(padId)
    }
    const onMouse = (): void => document.documentElement.classList.remove('manette')
    const onKey = (e: KeyboardEvent): void => {
      if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) setDevice('clavier')
    }

    const loop = (): void => {
      frame = requestAnimationFrame(loop)
      if (!document.hasFocus()) return
      const pad = [...navigator.getGamepads()].find((p) => p?.connected)
      if (!pad) return
      padId = pad.id
      const btn = (i: number): boolean => !!pad.buttons[i]?.pressed

      // Un appui compte une fois, au moment où le bouton s'enfonce.
      const press = (name: string, down: boolean, action: () => void): void => {
        const was = pressed.has(name)
        if (down && !was) {
          pressed.set(name, 1)
          markUsed()
          action()
        } else if (!down && was) pressed.delete(name)
      }
      const intent = (name: PadIntent, fallback?: () => void) => (): void => {
        if (interceptor?.(name)) return
        fallback?.()
      }
      press('a', btn(BUTTON.a), intent('a', () => {
        const el = document.activeElement
        if (el instanceof HTMLElement && el !== document.body) el.click()
        else move('down')
      }))
      press('b', btn(BUTTON.b), intent('b', () => ref.current.onBack()))
      press('x', btn(BUTTON.x), intent('x', contextMenu))
      press('y', btn(BUTTON.y), intent('y'))
      press('lb', btn(BUTTON.lb), intent('lb', () => ref.current.onTab(-1)))
      press('rb', btn(BUTTON.rb), intent('rb', () => ref.current.onTab(1)))
      press('lt', btn(BUTTON.lt), intent('lt'))
      press('rt', btn(BUTTON.rt), intent('rt'))
      press('view', btn(BUTTON.view), intent('view', contextMenu))
      press('start', btn(BUTTON.start), intent('menu', () => ref.current.onToggleBigScreen()))

      const [ax = 0, ay = 0] = pad.axes
      const dir: Direction | null =
        btn(BUTTON.up) || ay < -STICK_DEAD_ZONE
          ? 'up'
          : btn(BUTTON.down) || ay > STICK_DEAD_ZONE
            ? 'down'
            : btn(BUTTON.left) || ax < -STICK_DEAD_ZONE
              ? 'left'
              : btn(BUTTON.right) || ax > STICK_DEAD_ZONE
                ? 'right'
                : null
      const now = performance.now()
      if (dir && (dir !== lastDir || now >= nextRepeat)) {
        nextRepeat = now + (dir !== lastDir ? REPEAT_FIRST_MS : REPEAT_NEXT_MS)
        markUsed()
        if (!interceptor?.(dir)) move(dir)
      }
      lastDir = dir
    }

    const start = (): void => {
      if (!frame) frame = requestAnimationFrame(loop)
    }
    const stop = (): void => {
      if ([...navigator.getGamepads()].some((p) => p?.connected)) return
      cancelAnimationFrame(frame)
      frame = 0
    }
    window.addEventListener('gamepadconnected', start)
    window.addEventListener('gamepaddisconnected', stop)
    window.addEventListener('mousemove', onMouse)
    window.addEventListener('keydown', onKey, true)
    if ([...navigator.getGamepads()].some((p) => p?.connected)) start()
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('gamepadconnected', start)
      window.removeEventListener('gamepaddisconnected', stop)
      window.removeEventListener('mousemove', onMouse)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])
}
