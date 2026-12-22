import type { DetectedGame } from '../platforms/types'
import type { OwnedEpicGame } from './online'

/**
 * Réunit les jeux Epic installés (manifestes du launcher) et les jeux possédés (API Epic),
 * sur le même principe que Steam : le jeu installé reçoit jaquette et temps de jeu, le jeu
 * seulement possédé devient une carte « non installé » qui ouvre son installation.
 */
export function mergeEpic(installed: DetectedGame[], owned: OwnedEpicGame[]): DetectedGame[] {
  const byApp = new Map(owned.map((g) => [g.appName, g]))
  const installedApps = new Set<string>()

  const enriched = installed.map((d): DetectedGame => {
    const appName = d.game.id.slice('epic:'.length)
    installedApps.add(appName)
    const own = byApp.get(appName)
    if (!own) return d
    return {
      ...d,
      game: {
        ...d.game,
        playtimeMinutes: own.playtimeMinutes ?? d.game.playtimeMinutes,
        artwork: own.artwork ?? d.game.artwork,
        artworkFallback: own.artwork ? own.artworkFallback : d.game.artworkFallback,
        backdrop: own.backdrop ?? d.game.backdrop
      }
    }
  })

  const notInstalled = owned
    .filter((g) => !installedApps.has(g.appName))
    .map((g): DetectedGame => {
      const triple = [g.namespace, g.catalogItemId, g.appName].map(encodeURIComponent).join('%3A')
      return {
        game: {
          id: `epic:${g.appName}`,
          platform: 'epic',
          name: g.title,
          installed: false,
          installPath: null,
          sizeBytes: null,
          lastPlayed: null,
          playtimeMinutes: g.playtimeMinutes,
          playtimeRecentMinutes: null,
          artwork: g.artwork,
          artworkFallback: g.artworkFallback,
          backdrop: g.backdrop
        },
        launch: { kind: 'uri', uri: `com.epicgames.launcher://apps/${triple}?action=install` },
        iconSource: null,
        measureFolder: null
      }
    })

  return [...enriched, ...notInstalled]
}
