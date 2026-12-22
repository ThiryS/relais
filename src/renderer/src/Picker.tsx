import { useEffect, useMemo, useRef, useState } from 'react'
import { GAME_STATUS_LABELS, PLATFORM_LABELS, type Game, type GameStatus } from '@shared/types'
import { t } from '@shared/i18n'
import { formatLastPlayed, formatPlaytime } from './format'
import { useFallbacks } from './Home'
import { CloseIcon } from './Modal'
import { drawGame, pickPool, type PickPool } from './recapMath'
import { fitsIn, formatSession, TIME_BUDGETS, typicalSessions } from './sessionMath'

const POOLS: { id: PickPool; readonly label: string; readonly empty: string }[] = [
  {
    id: 'unfinished',
    get label() {
      return t('À finir')
    },
    get empty() {
      return t('Aucun jeu installé n’est « À faire » ou « En cours ».')
    }
  },
  {
    id: 'never',
    get label() {
      return t('Jamais lancés')
    },
    get empty() {
      return t('Tu as déjà lancé tous tes jeux installés.')
    }
  },
  {
    id: 'installed',
    get label() {
      return t('Tous les installés')
    },
    get empty() {
      return t('Aucun jeu installé.')
    }
  }
]
/** Jaquettes dans le rouleau, et position du gagnant (assez loin pour un bon élan). */
const REEL_LENGTH = 44
const WINNER_AT = 38
const TILE_W = 120
const TILE_GAP = 12
const SPIN_MS = 3200

interface Props {
  games: Game[]
  status: Record<string, GameStatus>
  hidden: ReadonlySet<string>
  playing: ReadonlySet<string>
  onLaunch: (game: Game) => void
  onOpenPage: (game: Game) => void
  onClose: () => void
}

/** « À quoi jouer ? » : un rouleau de jaquettes qui ralentit sur un jeu tiré au sort. */
export function Picker({ games, status, hidden, playing, onLaunch, onOpenPage, onClose }: Props): React.JSX.Element {
  // « J'ai 45 minutes » : seulement les jeux dont tes sessions habituelles tiennent dans ce temps.
  const [budget, setBudget] = useState(0)
  const [typical, setTypical] = useState<ReadonlyMap<string, number>>(new Map())
  useEffect(() => {
    void window.api.getPlayHistory().then((h) => setTypical(typicalSessions(h)))
  }, [])
  const pools = useMemo(
    () =>
      Object.fromEntries(POOLS.map((p) => [p.id, pickPool(games, p.id, status, hidden, playing).filter((g) => fitsIn(g.id, budget, typical))])) as Record<
        PickPool,
        Game[]
      >,
    [games, status, hidden, playing, budget, typical]
  )
  const [pool, setPool] = useState<PickPool>(() => (pools.unfinished.length > 0 ? 'unfinished' : 'installed'))
  const [reel, setReel] = useState<Game[]>([])
  const [winner, setWinner] = useState<Game | null>(null)
  const [spinning, setSpinning] = useState(false)
  const [offset, setOffset] = useState(0)
  const [animate, setAnimate] = useState(false)
  const viewport = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const candidates = pools[pool]
  /** Le rouleau ne se remélange que si la liste change vraiment (pas à chaque mise à jour de la bibliothèque). */
  const candidatesKey = candidates.map((g) => g.id).join('|')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    panel.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(timer.current)
    }
  }, [onClose])

  // Rouleau au repos : les jeux du groupe, mélangés, centrés.
  useEffect(() => {
    window.clearTimeout(timer.current)
    setSpinning(false)
    setWinner(null)
    setAnimate(false)
    const shuffled = [...candidates].sort(() => Math.random() - 0.5)
    const filled = shuffled.length ? Array.from({ length: 9 }, (_, i) => shuffled[i % shuffled.length]) : []
    setReel(filled)
    setOffset(centerOffset(4))
  }, [candidatesKey])

  function centerOffset(index: number): number {
    const width = viewport.current?.clientWidth ?? 600
    return width / 2 - (index * (TILE_W + TILE_GAP) + TILE_W / 2)
  }

  const spin = (): void => {
    const next = drawGame(candidates, winner?.id ?? null)
    if (!next || spinning) return
    const strip = reelStrip(candidates, next)
    // Repart de la gauche sans animation, puis glisse jusqu'au gagnant.
    setAnimate(false)
    setReel(strip)
    setOffset(centerOffset(4))
    setWinner(null)
    if (reduced) {
      setOffset(centerOffset(WINNER_AT))
      setWinner(next)
      return
    }
    setSpinning(true)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setAnimate(true)
        // Un léger décalage aléatoire : le rouleau ne s'arrête pas toujours pile au centre de la jaquette.
        setOffset(centerOffset(WINNER_AT) + (Math.random() - 0.5) * TILE_W * 0.5)
        timer.current = window.setTimeout(() => {
          setOffset(centerOffset(WINNER_AT))
          setSpinning(false)
          setWinner(next)
        }, SPIN_MS)
      })
    )
  }

  const meta = winner
    ? [
        PLATFORM_LABELS[winner.platform],
        formatPlaytime(winner.playtimeMinutes) && t('{time} de jeu', { time: formatPlaytime(winner.playtimeMinutes)! }),
        winner.lastPlayed ? t('joué {when}', { when: formatLastPlayed(winner.lastPlayed) ?? '' }) : t('jamais lancé'),
        typical.has(winner.id) && t('sessions d’environ {time}', { time: formatSession(typical.get(winner.id)!) }),
        status[winner.id] && GAME_STATUS_LABELS[status[winner.id]]
      ].filter(Boolean)
    : []

  return (
    <div className="overlay overlay--picker" onMouseDown={(e) => e.target === e.currentTarget && !spinning && onClose()}>
      <div className="picker" role="dialog" aria-modal aria-labelledby="picker-title" tabIndex={-1} ref={panel}>
        <header className="picker__head">
          <h2 id="picker-title">{t('À quoi on joue ?')}</h2>
          <button type="button" className="icon-button picker__close" onClick={onClose} aria-label={t('Fermer')}>
            <CloseIcon />
          </button>
        </header>

        <div className="segmented picker__pools" role="radiogroup" aria-label={t('Parmi')}>
          {POOLS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={pool === p.id}
              disabled={spinning || pools[p.id].length === 0}
              className={`segmented__option${pool === p.id ? ' segmented__option--active' : ''}`}
              onClick={() => setPool(p.id)}
            >
              {p.label} <span className="picker__count">{pools[p.id].length}</span>
            </button>
          ))}
        </div>

        <div className="picker__budget" role="radiogroup" aria-label={t('Temps devant toi')}>
          <span className="picker__budget-label">{t('J’ai devant moi :')}</span>
          {TIME_BUDGETS.map((b) => (
            <button
              key={b.minutes}
              type="button"
              role="radio"
              aria-checked={budget === b.minutes}
              disabled={spinning}
              className={`chip${budget === b.minutes ? ' chip--active' : ''}`}
              onClick={() => setBudget(b.minutes)}
            >
              {b.label}
            </button>
          ))}
        </div>

        <div className={`picker__reel${winner ? ' picker__reel--done' : ''}`} ref={viewport} aria-hidden>
          {candidates.length === 0 ? (
            <p className="picker__empty">
              {budget > 0
                ? t('Aucun jeu de ce groupe ne tient dans ce temps. Relais apprend la durée de tes sessions au fil de tes parties (il lui faut au moins deux journées de jeu par jeu).')
                : POOLS.find((p) => p.id === pool)!.empty}
            </p>
          ) : (
            <div
              className="picker__strip"
              style={{ transform: `translateX(${offset}px)`, transition: animate ? `transform ${SPIN_MS}ms cubic-bezier(0.08, 0.7, 0.12, 1)` : 'none', gap: TILE_GAP }}
            >
              {reel.map((g, i) => (
                <ReelTile key={`${i}-${g.id}`} game={g} win={!!winner && i === WINNER_AT && g.id === winner.id} hidden={!winner && !spinning && !animate} />
              ))}
            </div>
          )}
          <span className="picker__marker" />
        </div>

        <div className="picker__result" aria-live="polite">
          {winner ? (
            <>
              <p className="picker__eyebrow">{t('Ce soir, ce sera…')}</p>
              <h3 className="picker__name">{winner.name}</h3>
              <p className="picker__meta">{meta.join(' · ')}</p>
            </>
          ) : (
            <p className="picker__hint">{spinning ? t('Ça tourne…') : candidates.length > 0 ? t('Un jeu tiré au hasard parmi {n}.', { n: candidates.length }) : ' '}</p>
          )}
        </div>

        <footer className="picker__actions">
          {winner ? (
            <>
              <button type="button" className="button" onClick={spin}>
                {t('Relancer')}
              </button>
              <button type="button" className="button" onClick={() => (onOpenPage(winner), onClose())}>
                {t('Fiche du jeu')}
              </button>
              <button type="button" className="button button--primary" onClick={() => (onLaunch(winner), onClose())}>
                {t('Jouer')}
              </button>
            </>
          ) : (
            <button type="button" className="button button--primary picker__go" onClick={spin} disabled={spinning || candidates.length === 0}>
              {spinning ? t('Ça tourne…') : t('Tirer au sort')}
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}

/** Rouleau : des jeux au hasard, jamais deux fois le même côte à côte (quand il y en a assez), le gagnant à sa place. */
function reelStrip(pool: readonly Game[], winner: Game): Game[] {
  const strip: Game[] = []
  for (let i = 0; i < REEL_LENGTH; i++) {
    if (i === WINNER_AT) {
      strip.push(winner)
      continue
    }
    const avoid = new Set([strip[i - 1]?.id, i === WINNER_AT - 1 ? winner.id : undefined])
    const choices = pool.filter((g) => !avoid.has(g.id))
    const from = choices.length > 0 ? choices : pool
    strip.push(from[Math.floor(Math.random() * from.length)])
  }
  return strip
}

function ReelTile({ game, win, hidden }: { game: Game; win: boolean; hidden: boolean }): React.JSX.Element {
  const art = useFallbacks([game.artwork, game.artworkFallback].filter((s): s is string => !!s))
  return (
    <span className={`picker__tile${win ? ' picker__tile--win' : ''}${hidden ? ' picker__tile--mystery' : ''}`} style={{ width: TILE_W }}>
      {art.src ? (
        <img src={art.src} alt="" draggable={false} onError={art.next} />
      ) : (
        <span className="picker__tile-name">
          {game.icon && <img className="picker__tile-icon" src={game.icon} alt="" draggable={false} />}
          {game.name}
        </span>
      )}
    </span>
  )
}
