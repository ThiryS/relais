import { useEffect, useMemo } from 'react'
import type { Game } from '@shared/types'
import { heroArt } from './art'
import { pickFeatured } from './Home'
import { useFallbacks } from './useFallbacks'

/** Active l'habillage en verre sur toute la page (le lanceur rapide garde le sien). */
export function useGlassClass(on: boolean): void {
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('glass', on)
    return () => root.classList.remove('glass')
  }, [on])
}

/**
 * Image d'ambiance derrière toute l'application : l'affiche du jeu mis en avant, floue et assombrie.
 * Le verre a ainsi toujours quelque chose à laisser transparaître, sur chaque page.
 */
export function GlassAmbient({ games, playing }: { games: readonly Game[]; playing: ReadonlySet<string> }): React.JSX.Element {
  const game = useMemo(() => pickFeatured(games, playing), [games, playing])
  const sources = useMemo(() => (game ? [...heroArt(game).hero, ...(game.artwork ? [game.artwork] : [])] : []), [game])
  const { src, next } = useFallbacks(sources)
  return (
    <div className="glass-ambient" aria-hidden>
      {src && <img key={src} src={src} alt="" onError={next} draggable={false} />}
    </div>
  )
}
