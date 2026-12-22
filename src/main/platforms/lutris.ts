import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Platform } from '@shared/types'
import { t } from '@shared/i18n'
import type { DetectedGame, LaunchSpec } from './types'

/**
 * Jeux Battle.net, Ubisoft Connect et Epic sous Linux, installés avec Lutris (qui les fait tourner
 * avec Wine). Lutris tient sa liste dans une base SQLite (`pga.db`) ; un jeu venu d'une boutique y
 * porte le nom du service (`battlenet`, `ubisoft`, `egs`). Lutris mesure lui-même le temps de jeu
 * (`playtime`, en heures) et la dernière partie (`lastplayed`, en secondes Unix).
 * Un jeu se lance par `lutris:rungameid/<id>`.
 */

/** Une ligne de la table `games` de Lutris. */
export interface LutrisRow {
  id: number
  name: string | null
  slug: string | null
  directory: string | null
  installed: number | null
  playtime: number | null
  lastplayed: number | null
  service: string | null
  service_id: string | null
}

const SERVICES: Record<string, Platform> = { battlenet: 'battlenet', ubisoft: 'ubisoft', egs: 'epic' }

/** Slugs des launchers eux-mêmes, installés comme des jeux dans Lutris. */
const LAUNCHER_SLUGS: Record<string, 'battlenet' | 'ubisoft'> = {
  'battlenet': 'battlenet',
  'battle-net': 'battlenet',
  'blizzard-battlenet': 'battlenet',
  'ubisoft-connect': 'ubisoft',
  'ubisoft-game-launcher': 'ubisoft',
  'uplay': 'ubisoft'
}

/** Base de Lutris : installation classique, puis Flatpak. */
export function lutrisDatabases(home: string): string[] {
  return [join(home, '.local', 'share', 'lutris', 'pga.db'), join(home, '.var', 'app', 'net.lutris.Lutris', 'data', 'lutris', 'pga.db')]
}

/** Dossier des jaquettes de Lutris, à côté de sa base. */
export function lutrisCoverFile(database: string, slug: string): string | null {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) return null
  const folder = join(database, '..', 'coverart')
  for (const ext of ['jpg', 'png']) {
    const file = join(folder, `${slug}.${ext}`)
    if (existsSync(file)) return file
  }
  return null
}

export interface LutrisScan {
  /** Jeux par plateforme ; une plateforme absente n'a aucun jeu dans Lutris. */
  games: Partial<Record<Platform, DetectedGame[]>>
  /** Lancement des launchers installés dans Lutris (Battle.net, Ubisoft Connect). */
  launchers: Partial<Record<'battlenet' | 'ubisoft', LaunchSpec>>
  error: string | null
}

export function lutrisGames(rows: LutrisRow[], hasCover: (slug: string) => boolean): LutrisScan {
  const games: LutrisScan['games'] = {}
  const launchers: LutrisScan['launchers'] = {}
  for (const row of rows) {
    if (!row.installed || !row.name || !Number.isInteger(row.id)) continue
    const launch: LaunchSpec = { kind: 'uri', uri: `lutris:rungameid/${row.id}` }
    const launcher = row.slug ? LAUNCHER_SLUGS[row.slug] : undefined
    if (launcher) {
      launchers[launcher] ??= launch
      continue
    }
    const platform = row.service ? SERVICES[row.service] : undefined
    if (!platform) continue
    // Même identifiant que sous Windows quand le service donne celui de la boutique : les données
    // gardées par jeu (notes, favoris, collections) suivent.
    const key = platform === 'ubisoft' && row.service_id && /^\d+$/.test(row.service_id) ? row.service_id : row.service_id || row.slug || String(row.id)
    const playtime = typeof row.playtime === 'number' && row.playtime > 0 ? Math.round(row.playtime * 60) : null
    const lastPlayed = typeof row.lastplayed === 'number' && row.lastplayed > 0 ? row.lastplayed * 1000 : null
    ;(games[platform] ??= []).push({
      game: {
        id: `${platform}:${key}`,
        platform,
        name: row.name,
        installed: true,
        installPath: row.directory || null,
        sizeBytes: null,
        lastPlayed,
        playtimeMinutes: playtime,
        playtimeRecentMinutes: null,
        artwork: row.slug && hasCover(row.slug) ? `jaquette://lutris/${row.slug}` : null,
        artworkFallback: null,
        viaLutris: true
      },
      launch,
      iconSource: null,
      // Le dossier d'un jeu Lutris est souvent tout le préfixe Wine, partagé avec son launcher : on ne le mesure pas.
      measureFolder: null
    })
  }
  return { games, launchers, error: null }
}

/** Lit la base de Lutris en lecture seule (Lutris peut l'avoir ouverte en même temps). */
export async function scanLutris(databases: string[]): Promise<LutrisScan & { database: string | null }> {
  const database = databases.find((d) => existsSync(d)) ?? null
  if (!database) return { games: {}, launchers: {}, error: null, database }
  try {
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(database, { readOnly: true })
    try {
      const rows = db
        .prepare('SELECT id, name, slug, directory, installed, playtime, lastplayed, service, service_id FROM games WHERE installed = 1')
        .all() as unknown as LutrisRow[]
      return { ...lutrisGames(rows, (slug) => lutrisCoverFile(database, slug) !== null), database }
    } finally {
      db.close()
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { games: {}, launchers: {}, error: t('Lecture des jeux de Lutris impossible\u00a0: {erreur}', { erreur: msg }), database }
  }
}
