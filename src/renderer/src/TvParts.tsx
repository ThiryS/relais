import { useMemo } from 'react'
import type { Game } from '@shared/types'
import { heroArt } from './art'
import { useFallbacks } from './Home'

/** Fond d'une rubrique : l'image d'un jeu, floutée et assombrie, sous un voile coloré qui respire. */
export function Ambient({ game, src }: { game: Game | null; src?: string | null }): React.JSX.Element {
  const sources = useMemo(() => (src ? [src] : game ? [...heroArt(game).hero, game.artwork, game.artworkFallback].filter((s): s is string => !!s) : []), [game, src])
  const art = useFallbacks(sources)
  return (
    <div className="tv-ambient" aria-hidden>
      {art.src && <img key={art.src} src={art.src} alt="" onError={art.next} draggable={false} />}
      <div className="tv-ambient__aurora" />
      <div className="tv-ambient__veil" />
    </div>
  )
}
