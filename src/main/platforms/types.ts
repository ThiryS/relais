import type { Game } from '@shared/types'

/** Comment démarrer un jeu. Reste dans le processus principal, jamais exposé à l'interface. */
export type LaunchSpec =
  | { kind: 'uri'; uri: string }
  | { kind: 'exec'; exe: string; args: string[] }

export interface DetectedGame {
  game: Omit<Game, 'icon'>
  launch: LaunchSpec
  /** Exécutable dont on extrait l'icône si le jeu n'a pas de jaquette. */
  iconSource: string | null
  /** Dossier à mesurer quand le launcher ne donne pas la taille. */
  measureFolder: string | null
}

export interface PlatformScan {
  detected: boolean
  games: DetectedGame[]
  error: string | null
}

export const NOT_DETECTED: PlatformScan = { detected: false, games: [], error: null }
