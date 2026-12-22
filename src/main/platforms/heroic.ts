import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { t } from '@shared/i18n'
import { NOT_DETECTED, type DetectedGame, type PlatformScan } from './types'

/**
 * Jeux Epic sous Linux, installés avec Heroic Games Launcher (qui passe par Legendary).
 * - `legendaryConfig/legendary/installed.json` : les jeux installés (dossier, taille, exécutable) ;
 * - `store_cache/legendary_library.json` (clé `library`) : le catalogue, avec les jaquettes.
 * Heroic se lance par `heroic://launch?appName=<nom>&runner=legendary`.
 */

/** Une entrée de `installed.json` de Legendary. */
interface LegendaryInstall {
  app_name?: string
  title?: string
  install_path?: string
  install_size?: number
  executable?: string
  platform?: string
  is_dlc?: boolean
}

/** Une entrée du catalogue de Heroic. */
interface HeroicLibraryEntry {
  app_name?: string
  art_square?: string
  art_cover?: string
  art_logo?: string
}

/** Dossiers de configuration possibles de Heroic : installation classique, puis Flatpak. */
export function heroicConfigDirs(home: string): string[] {
  return [join(home, '.config', 'heroic'), join(home, '.var', 'app', 'com.heroicgameslauncher.hgl', 'config', 'heroic')]
}

/** Adresse d'image utilisable (Heroic met « fallback » quand il n'en a pas). */
function art(url: string | undefined): string | null {
  return typeof url === 'string' && /^https:\/\//.test(url) ? url : null
}

export function heroicGames(installed: Record<string, LegendaryInstall>, library: HeroicLibraryEntry[]): DetectedGame[] {
  const arts = new Map(library.filter((e) => e.app_name).map((e) => [e.app_name!, e]))
  const games: DetectedGame[] = []
  for (const [key, i] of Object.entries(installed)) {
    const appName = i.app_name ?? key
    if (!appName || !i.title || i.is_dlc) continue
    const entry = arts.get(appName)
    const folder = i.install_path ?? null
    games.push({
      game: {
        id: `epic:${appName}`,
        platform: 'epic',
        name: i.title,
        installed: true,
        installPath: folder,
        sizeBytes: typeof i.install_size === 'number' && i.install_size > 0 ? i.install_size : null,
        lastPlayed: null,
        playtimeMinutes: null,
        playtimeRecentMinutes: null,
        artwork: art(entry?.art_square) ?? art(entry?.art_cover),
        artworkFallback: null,
        backdrop: art(entry?.art_cover),
        logo: art(entry?.art_logo)
      },
      launch: { kind: 'uri', uri: `heroic://launch?appName=${encodeURIComponent(appName)}&runner=legendary` },
      iconSource: null,
      measureFolder: null
    })
  }
  return games
}

export async function scanHeroic(configDirs: string[]): Promise<PlatformScan> {
  const dir = configDirs.find((d) => existsSync(join(d, 'legendaryConfig', 'legendary', 'installed.json')))
  if (!dir) return NOT_DETECTED
  try {
    const installed = JSON.parse(await readFile(join(dir, 'legendaryConfig', 'legendary', 'installed.json'), 'utf8')) as Record<string, LegendaryInstall>
    let library: HeroicLibraryEntry[] = []
    try {
      const raw = JSON.parse(await readFile(join(dir, 'store_cache', 'legendary_library.json'), 'utf8')) as { library?: unknown }
      if (Array.isArray(raw.library)) library = raw.library as HeroicLibraryEntry[]
    } catch {
      // Catalogue absent : les jeux s'affichent sans jaquette.
    }
    return { detected: true, games: heroicGames(installed && typeof installed === 'object' ? installed : {}, library), error: null }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { detected: true, games: [], error: t('Lecture des jeux Epic impossible\u00a0: {erreur}', { erreur: msg }) }
  }
}
