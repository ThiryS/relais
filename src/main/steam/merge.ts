import type { DetectedGame } from '../platforms/types'
import type { OwnedGame } from './api'

export interface MergeInput {
  installed: DetectedGame[]
  owned: OwnedGame[]
  /** Jaquettes officielles de la boutique, par appid. */
  capsules: ReadonlyMap<number, string>
  /** Jaquette du cache local de Steam, si elle existe. */
  localArtwork: (appId: string) => string | null
}

/**
 * Réunit les jeux installés (lus sur le disque) et les jeux possédés (API Steam) :
 * - un jeu installé reçoit son temps de jeu ;
 * - un jeu possédé mais absent du disque devient une carte « non installé » ;
 * - un jeu installé absent de la liste possédée (prêt familial…) reste affiché.
 */
export function mergeSteam({ installed, owned, capsules, localArtwork }: MergeInput): DetectedGame[] {
  const byAppId = new Map(owned.map((g) => [String(g.appid), g]))
  const installedIds = new Set<string>()

  const enriched = installed.map((d): DetectedGame => {
    const appId = d.game.id.slice('steam:'.length)
    installedIds.add(appId)
    const own = byAppId.get(appId)
    const capsule = capsules.get(Number(appId)) ?? null
    const local = d.game.artwork?.startsWith('jaquette:') ? d.game.artwork : null
    return {
      ...d,
      game: {
        ...d.game,
        playtimeMinutes: own ? own.playtime_forever : d.game.playtimeMinutes,
        playtimeRecentMinutes: own?.playtime_2weeks ?? (own ? 0 : d.game.playtimeRecentMinutes),
        lastPlayed: latest(d.game.lastPlayed, own?.rtime_last_played),
        artwork: local ?? capsule ?? d.game.artwork,
        artworkFallback: local ? (capsule ?? d.game.artworkFallback) : capsule ? d.game.artwork : d.game.artworkFallback
      }
    }
  })

  const notInstalled = owned
    .filter((g) => !installedIds.has(String(g.appid)))
    .map((g): DetectedGame => {
      const appId = String(g.appid)
      const local = localArtwork(appId) ? `jaquette://steam/${appId}` : null
      const capsule = capsules.get(g.appid) ?? null
      const legacy = `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900.jpg`
      const [artwork, artworkFallback] = local ? [local, capsule ?? legacy] : capsule ? [capsule, null] : [legacy, null]
      return {
        game: {
          id: `steam:${appId}`,
          platform: 'steam',
          name: g.name,
          installed: false,
          installPath: null,
          sizeBytes: null,
          lastPlayed: latest(null, g.rtime_last_played),
          playtimeMinutes: g.playtime_forever,
          playtimeRecentMinutes: g.playtime_2weeks ?? 0,
          artwork,
          artworkFallback
        },
        launch: { kind: 'uri', uri: `steam://install/${appId}` },
        iconSource: null,
        measureFolder: null
      }
    })

  return [...enriched, ...notInstalled]
}

function latest(localMs: number | null, apiSeconds: number | undefined): number | null {
  const api = apiSeconds && apiSeconds > 0 ? apiSeconds * 1000 : null
  if (localMs === null) return api
  if (api === null) return localMs
  return Math.max(localMs, api)
}
