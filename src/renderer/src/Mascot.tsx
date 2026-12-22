import { useEffect, useRef, useState } from 'react'
import { t } from '@shared/i18n'
import robotUrl from './assets/relais-robot.png'
import { RobotWearLayer, useRobotWear } from './RobotWear'

/** Après 90 secondes sans souris ni clavier, le robot s'endort. */
const SLEEP_AFTER_MS = 90_000
const TIP_COUNT = 8
const tipText = (i: number): string =>
  [
    t('Ctrl+K pour tout retrouver : un jeu, une rubrique, un réglage.'),
    t('Clic droit sur un jeu, puis « Fiche du jeu » : suivi, note et temps par semaine.'),
    t('Marque un jeu « À faire » ou « En cours » : il rejoint la rangée « À finir ».'),
    t('F11 ouvre le mode télé, pensé pour le canapé et la manette.'),
    t('Ta liste de souhaits Steam est ici : je te préviens quand un jeu passe en solde.'),
    t('Le dimanche soir, je te fais le bilan de ta semaine de jeu.'),
    t('Tu ne sais pas à quoi jouer ? Le dé, en haut à droite, tire un jeu au sort.'),
    t('Tes captures Steam et Xbox Game Bar sont rangées par jeu dans « Captures ».')
  ][i]

interface Props {
  /** Diamètre affiché, en px. */
  size: number
  /** Un jeu se lance : le robot sautille et son œil s'illumine. */
  excited?: boolean
  /** Message fixe (écrans vides) ; sinon, un clic donne une astuce. */
  says?: string
  className?: string
}

/**
 * Le robot Relais : l'œil (dessiné par-dessus l'image) suit la souris, cligne de temps en temps,
 * se ferme quand l'utilisateur s'absente et brille quand un jeu se lance.
 */
export function Mascot({ size, excited = false, says, className }: Props): React.JSX.Element {
  const [blink, setBlink] = useState(false)
  const wear = useRobotWear()
  const [asleep, setAsleep] = useState(false)
  const [look, setLook] = useState({ x: 0, y: 0 })
  const [bubble, setBubble] = useState<string | null>(null)
  const tip = useRef(Math.floor(Math.random() * TIP_COUNT))
  const root = useRef<HTMLDivElement>(null)
  const bubbleTimer = useRef<number | undefined>(undefined)
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  const say = (text: string, ms = 5000): void => {
    window.clearTimeout(bubbleTimer.current)
    setBubble(text)
    bubbleTimer.current = window.setTimeout(() => setBubble(null), ms)
  }
  useEffect(() => () => window.clearTimeout(bubbleTimer.current), [])

  // Clignement à intervalle irrégulier, parfois double.
  useEffect(() => {
    if (asleep || reduced) return
    let timer: number
    const next = (): void => {
      timer = window.setTimeout(
        () => {
          setBlink(true)
          window.setTimeout(() => setBlink(false), 140)
          if (Math.random() < 0.2) window.setTimeout(() => (setBlink(true), window.setTimeout(() => setBlink(false), 130)), 320)
          next()
        },
        2500 + Math.random() * 4000
      )
    }
    next()
    return () => window.clearTimeout(timer)
  }, [asleep, reduced])

  // L'œil suit la souris ; sans activité, le robot s'endort, et se réveille au premier mouvement.
  useEffect(() => {
    let idle = window.setTimeout(() => setAsleep(true), SLEEP_AFTER_MS)
    let frame = 0
    const wake = (): void => {
      window.clearTimeout(idle)
      idle = window.setTimeout(() => setAsleep(true), SLEEP_AFTER_MS)
      setAsleep((was) => {
        if (was && !says) window.setTimeout(() => say(t('Ah, te revoilà !'), 2500), 250)
        return false
      })
    }
    const onMove = (e: MouseEvent): void => {
      wake()
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const box = root.current?.getBoundingClientRect()
        if (!box) return
        const dx = e.clientX - (box.left + box.width / 2)
        const dy = e.clientY - (box.top + box.height * 0.45)
        const d = Math.hypot(dx, dy) || 1
        const reach = Math.min(1, d / 400)
        setLook({ x: (dx / d) * reach, y: (dy / d) * reach })
      })
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('keydown', wake)
    return () => {
      window.clearTimeout(idle)
      cancelAnimationFrame(frame)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('keydown', wake)
    }
    // `say` ne dépend que de refs et d'un setState.
  }, [says])

  useEffect(() => {
    if (excited) {
      setAsleep(false)
      say(t('C’est parti, bon jeu !'), 3500)
    }
  }, [excited])

  const text = says ?? bubble
  const mood = excited ? ' mascot--excited' : asleep ? ' mascot--asleep' : ''
  return (
    <div
      ref={root}
      className={`mascot${mood}${className ? ` ${className}` : ''}`}
      style={{ '--mascot-size': `${size}px`, '--look-x': look.x.toFixed(3), '--look-y': look.y.toFixed(3) } as React.CSSProperties}
    >
      {text && (
        <p className="mascot__bubble" role="status">
          {text}
        </p>
      )}
      <button
        type="button"
        className="mascot__body"
        onClick={() => {
          if (says) return
          setAsleep(false)
          tip.current = (tip.current + 1) % TIP_COUNT
          say(tipText(tip.current), 7000)
        }}
        aria-label={t('Relais, le robot : une astuce')}
        title={says ? undefined : t('Une astuce ?')}
        tabIndex={says ? -1 : 0}
      >
        <img src={robotUrl} alt="" draggable={false} />
        <span className="mascot__eye" aria-hidden>
          <span className="mascot__iris">
            <span className="mascot__glint" />
          </span>
          <span className={`mascot__lid${blink ? ' mascot__lid--blink' : ''}`} />
        </span>
        <RobotWearLayer wear={wear} className="robot-wear" />
        <span className="mascot__z" aria-hidden>
          z
        </span>
      </button>
    </div>
  )
}
