import { existsSync, readdirSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { t } from '@shared/i18n'
import { parseVdf, vdfObject, vdfString } from './vdf'
import { NOT_DETECTED, type DetectedGame, type PlatformScan } from './types'

/** Outils installés par Steam qui ne sont pas des jeux. */
const TOOL_APP_IDS = new Set([
  '228980', // Steamworks Common Redistributables
  '250820', // SteamVR
  '1070560', // Steam Linux Runtime 1.0 (scout)
  '1391110', // Steam Linux Runtime 2.0 (soldier)
  '1628350', // Steam Linux Runtime 3.0 (sniper)
  '1493710', // Proton Experimental
  '2180100', // Proton Hotfix
  '1826330', // Proton EasyAntiCheat Runtime
  '1161040' // Proton BattlEye Runtime
])
const TOOL_NAME = /^(Steamworks |Steam Linux Runtime|Proton )/i

/** Bit « entièrement installé » de StateFlags. */
export const STATE_FULLY_INSTALLED = 4

/** Outil de Steam (Proton, Steamworks…), pas un jeu. */
export function isSteamTool(appId: string, name: string): boolean {
  return TOOL_APP_IDS.has(appId) || TOOL_NAME.test(name)
}

export async function scanSteam(steamPath: string | null): Promise<PlatformScan> {
  if (!steamPath || !existsSync(steamPath)) return NOT_DETECTED
  try {
    const libraries = await readLibraryFolders(steamPath)
    const games: DetectedGame[] = []
    const seen = new Set<string>()
    for (const library of libraries) {
      for (const game of await readLibrary(library, steamPath)) {
        if (seen.has(game.game.id)) continue
        seen.add(game.game.id)
        games.push(game)
      }
    }
    return { detected: true, games, error: null }
  } catch (err) {
    return { detected: true, games: [], error: t('Lecture de la bibliothèque Steam impossible\u00a0: {erreur}', { erreur: message(err) }) }
  }
}

export async function readLibraryFolders(steamPath: string): Promise<string[]> {
  const file = join(steamPath, 'steamapps', 'libraryfolders.vdf')
  const folders = [steamPath]
  if (!existsSync(file)) return folders
  const root = vdfObject(parseVdf(await readFile(file, 'utf8')), 'libraryfolders')
  for (const entry of Object.values(root ?? {})) {
    if (typeof entry !== 'object') continue
    const path = vdfString(entry, 'path')
    if (path && !folders.some((f) => samePath(f, path))) folders.push(path)
  }
  return folders.filter((f) => existsSync(join(f, 'steamapps')))
}

async function readLibrary(library: string, steamPath: string): Promise<DetectedGame[]> {
  const steamapps = join(library, 'steamapps')
  const files = (await readdir(steamapps)).filter((f) => /^appmanifest_\d+\.acf$/i.test(f))
  const games: DetectedGame[] = []
  for (const file of files) {
    let state
    try {
      state = vdfObject(parseVdf(await readFile(join(steamapps, file), 'utf8')), 'AppState')
    } catch {
      continue // Fichier en cours d'écriture par Steam : il sera lu au prochain rafraîchissement.
    }
    const appId = vdfString(state, 'appid')
    const name = vdfString(state, 'name')
    if (!appId || !name) continue
    if (isSteamTool(appId, name)) continue
    const flags = Number(vdfString(state, 'StateFlags'))
    if ((flags & STATE_FULLY_INSTALLED) === 0) continue

    const installDir = vdfString(state, 'installdir')
    const size = Number(vdfString(state, 'SizeOnDisk'))
    const lastPlayed = Number(vdfString(state, 'LastPlayed'))
    const localArtwork = findLocalArtwork(steamPath, appId)
    games.push({
      game: {
        id: `steam:${appId}`,
        platform: 'steam',
        name,
        installed: true,
        // Steam écrit parfois la lettre du disque en minuscule (« g:\\steam ») : on l'affiche comme Windows.
        installPath: installDir ? join(steamapps, 'common', installDir).replace(/^[a-z]:/, (d) => d.toUpperCase()) : null,
        sizeBytes: size > 0 ? size : null,
        lastPlayed: lastPlayed > 0 ? lastPlayed * 1000 : null,
        playtimeMinutes: null,
        playtimeRecentMinutes: null,
        artwork: localArtwork ? `jaquette://steam/${appId}` : cdnArtwork(appId),
        artworkFallback: localArtwork ? cdnArtwork(appId) : null,
        updatePending: updatePending(flags, state)
      },
      launch: { kind: 'uri', uri: `steam://rungameid/${appId}` },
      iconSource: null,
      measureFolder: null
    })
  }
  return games
}

/** Image du cache de Steam : jaquette verticale, grande image de fond ou logo du jeu. */
export type SteamArtworkKind = 'capsule' | 'hero' | 'logo'

const ARTWORK_FILES: Record<SteamArtworkKind, { direct: string[]; nested: string[] }> = {
  capsule: { direct: ['library_600x900.jpg'], nested: ['library_600x900.jpg', 'library_capsule.jpg'] },
  hero: { direct: ['library_hero.jpg'], nested: ['library_hero.jpg'] },
  logo: { direct: ['logo.png'], nested: ['logo.png'] }
}

/**
 * Image du cache local de Steam. Trois dispositions coexistent selon l'âge du jeu et du client :
 * - `librarycache/<id>_library_600x900.jpg` (ancien client) ;
 * - `librarycache/<id>/library_600x900.jpg` ;
 * - `librarycache/<id>/<empreinte>/library_capsule.jpg` (client actuel, une empreinte par image).
 */
export function findLocalArtwork(steamPath: string, appId: string, kind: SteamArtworkKind = 'capsule'): string | null {
  if (!/^\d+$/.test(appId)) return null
  const files = ARTWORK_FILES[kind]
  const cache = join(steamPath, 'appcache', 'librarycache')
  const folder = join(cache, appId)
  const direct = [...files.direct.map((f) => join(folder, f)), join(cache, `${appId}_${files.direct[0]}`)]
  const found = direct.find((c) => existsSync(c))
  if (found) return found
  try {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      for (const name of files.nested) {
        const candidate = join(folder, entry.name, name)
        if (existsSync(candidate)) return candidate
      }
    }
  } catch {
    // Pas de dossier de cache pour ce jeu.
  }
  return null
}

/** Bits de StateFlags : mise à jour requise, en cours, en pause, commencée. */
const STATE_UPDATE_MASK = 2 | 256 | 512 | 1024

/** Steam a une mise à jour à télécharger ou à finir d'installer pour ce jeu. */
export function updatePending(flags: number, state: Parameters<typeof vdfString>[0]): boolean {
  if (flags & STATE_UPDATE_MASK) return true
  const toDownload = Number(vdfString(state, 'BytesToDownload'))
  const downloaded = Number(vdfString(state, 'BytesDownloaded'))
  return toDownload > 0 && downloaded < toDownload
}

function cdnArtwork(appId: string): string {
  return `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900.jpg`
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string): string => p.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase()
  return norm(a) === norm(b)
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
