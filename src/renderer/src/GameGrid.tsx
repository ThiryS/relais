import type { Game } from '@shared/types'
import { GameCard } from './GameCard'

interface Props {
  games: Game[]
  favorites: ReadonlySet<string>
  launching: ReadonlySet<string>
  playing: ReadonlySet<string>
  onLaunch: (game: Game) => void
  onToggleFavorite: (game: Game) => void
  onContextMenu: (game: Game, x: number, y: number) => void
}

export function GameGrid({ games, favorites, launching, playing, onLaunch, onToggleFavorite, onContextMenu }: Props): React.JSX.Element {
  return (
    <div className="grid">
      {games.map((game) => (
        <GameCard
          key={game.id}
          game={game}
          favorite={favorites.has(game.id)}
          launching={launching.has(game.id)}
          playing={playing.has(game.id)}
          onLaunch={onLaunch}
          onToggleFavorite={onToggleFavorite}
          onContextMenu={onContextMenu}
        />
      ))}
    </div>
  )
}
