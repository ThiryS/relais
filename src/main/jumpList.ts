import type { Game } from '@shared/types'

/** Argument passé par la liste de raccourcis : `--lancer=steam:230410`. */
export const LAUNCH_ARG = '--lancer='

/** Nombre de jeux proposés au clic droit sur l'icône de la barre des tâches. */
export const RECENT_COUNT = 5

/** Derniers jeux joués, installés et non masqués, du plus récent au plus ancien. */
export function recentGames(games: readonly Game[], hidden: ReadonlySet<string>, count = RECENT_COUNT): Game[] {
  return games
    .filter((g) => g.installed && g.lastPlayed && !hidden.has(g.id))
    .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
    .slice(0, count)
}

/** Identifiant de jeu demandé dans la ligne de commande, s'il y en a un. */
export function launchRequest(argv: readonly string[]): string | null {
  const arg = argv.find((a) => a.startsWith(LAUNCH_ARG))
  const id = arg?.slice(LAUNCH_ARG.length) ?? ''
  return /^(steam|epic|battlenet|ubisoft):[\w.:-]+$/.test(id) ? id : null
}
