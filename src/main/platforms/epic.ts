import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { t } from '@shared/i18n'
import { NOT_DETECTED, type DetectedGame, type PlatformScan } from './types'

interface EpicManifest {
  DisplayName?: string
  AppName?: string
  CatalogNamespace?: string
  CatalogItemId?: string
  InstallLocation?: string
  InstallSize?: number
  LaunchExecutable?: string
  AppCategories?: string[]
  bIsIncompleteInstall?: boolean
}

export function epicManifestsDir(programData = process.env.ProgramData ?? 'C:\\ProgramData'): string {
  return join(programData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')
}

/** Dossier du nouveau launcher Epic (« EGL v2 », depuis décembre 2026). */
export function epicV2Dir(localAppData = process.env.LOCALAPPDATA ?? ''): string {
  return join(localAppData, 'com.epicgames.eglv2')
}

/**
 * Jeux Epic installés. L'ancien launcher écrit une fiche `.item` par jeu dans `manifestsDir` ;
 * le nouveau (EGL v2) reprend ces fiches à son premier lancement, les retire de ce dossier et tient
 * sa liste dans `installations.jsonl` (`v2Dir`). Les deux sont lus ; le nouveau l'emporte.
 */
export async function scanEpic(manifestsDir: string, v2Dir: string | null = null): Promise<PlatformScan> {
  const v1 = existsSync(manifestsDir)
  const v2 = v2Dir !== null && existsSync(join(v2Dir, 'installations.jsonl'))
  if (!v1 && !v2) return NOT_DETECTED
  try {
    const games = new Map<string, DetectedGame>()
    if (v1) {
      const files = (await readdir(manifestsDir)).filter((f) => f.toLowerCase().endsWith('.item'))
      for (const file of files) {
        let manifest: EpicManifest
        try {
          manifest = JSON.parse(await readFile(join(manifestsDir, file), 'utf8'))
        } catch {
          continue
        }
        const game = toGame(manifest)
        if (game) games.set(game.game.id, game)
      }
    }
    if (v2) for (const game of await scanEpicV2(v2Dir!)) games.set(game.game.id, game)
    return { detected: true, games: [...games.values()], error: null }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { detected: true, games: [], error: t('Lecture des jeux Epic impossible\u00a0: {erreur}', { erreur: msg }) }
  }
}

/** Une ligne de `installations.jsonl` (journal : la dernière ligne d'une installation fait foi). */
interface EpicInstallation {
  installationId?: string
  complete?: boolean
  dir?: string
  platform?: string
  namespace?: string
  itemId?: string
  artifactId?: string
  parentInstallationId?: string
  isFab?: boolean
  launchExecutable?: string
}

/** Ce que le catalogue local du nouveau launcher dit d'un produit. */
interface EpicCatalogItem {
  title?: string
  categories?: { path?: string }[]
  keyImages?: { type?: string; url?: string }[]
}

type EpicCatalog = Record<string, { item?: EpicCatalogItem } | undefined>

/** Dernier état de chaque installation, dans l'ordre du journal. */
export function parseEpicInstallations(jsonl: string): EpicInstallation[] {
  const latest = new Map<string, EpicInstallation>()
  for (const line of jsonl.split(/\r?\n/)) {
    if (!line.trim()) continue
    try {
      const entry = JSON.parse(line) as EpicInstallation
      if (typeof entry.installationId === 'string') latest.set(entry.installationId, entry)
    } catch {
      // Ligne en cours d'écriture : ignorée.
    }
  }
  return [...latest.values()]
}

/**
 * Jeux du nouveau launcher : installations principales (pas les contenus rattachés à un jeu, ni les
 * moteurs ou plugins Unreal), complètes, sous Windows. Nom et images viennent du catalogue local.
 */
export function epicV2Games(installs: EpicInstallation[], catalog: EpicCatalog): DetectedGame[] {
  const games: DetectedGame[] = []
  for (const i of installs) {
    const { namespace, itemId, artifactId, dir } = i
    if (!namespace || !itemId || !artifactId || !dir) continue
    if (i.complete !== true || i.parentInstallationId || i.isFab || (i.platform && i.platform !== 'Windows')) continue
    const item = catalog[itemId]?.item
    const categories = (item?.categories ?? []).map((c) => c.path)
    if (item ? !categories.includes('games') : namespace === 'ue') continue
    const image = (type: string): string | null =>
      item?.keyImages?.find((k) => k.type === type && typeof k.url === 'string')?.url ?? null
    const triple = [namespace, itemId, artifactId].map(encodeURIComponent).join('%3A')
    games.push({
      game: {
        id: `epic:${artifactId}`,
        platform: 'epic',
        name: item?.title ?? artifactId,
        installed: true,
        installPath: dir,
        sizeBytes: null,
        lastPlayed: null,
        playtimeMinutes: null,
        playtimeRecentMinutes: null,
        artwork: image('DieselGameBoxTall'),
        artworkFallback: null,
        backdrop: image('DieselGameBox')
      },
      launch: { kind: 'uri', uri: `com.epicgames.launcher://apps/${triple}?action=launch&silent=true` },
      iconSource: i.launchExecutable ? join(dir, i.launchExecutable) : null,
      measureFolder: dir
    })
  }
  return games
}

async function scanEpicV2(v2Dir: string): Promise<DetectedGame[]> {
  const installs = parseEpicInstallations(await readFile(join(v2Dir, 'installations.jsonl'), 'utf8'))
  let catalog: EpicCatalog = {}
  try {
    const raw = JSON.parse(await readFile(join(v2Dir, 'cache', 'prod', 'catalog-cache.json'), 'utf8')) as { items?: unknown }
    if (raw.items && typeof raw.items === 'object') catalog = raw.items as EpicCatalog
  } catch {
    // Catalogue absent : noms tirés de l'identifiant, sans images.
  }
  return epicV2Games(installs, catalog)
}

export function toGame(m: EpicManifest): DetectedGame | null {
  const { DisplayName, AppName, CatalogNamespace, CatalogItemId, InstallLocation } = m
  if (!DisplayName || !AppName || !CatalogNamespace || !CatalogItemId) return null
  if (m.bIsIncompleteInstall) return null
  // Les plugins Unreal Engine et autres contenus ne sont pas dans la catégorie « games ».
  if (m.AppCategories && !m.AppCategories.includes('games')) return null

  const triple = [CatalogNamespace, CatalogItemId, AppName].map(encodeURIComponent).join('%3A')
  return {
    game: {
      id: `epic:${AppName}`,
      platform: 'epic',
      name: DisplayName,
      installed: true,
      installPath: InstallLocation ?? null,
      sizeBytes: m.InstallSize && m.InstallSize > 0 ? m.InstallSize : null,
      lastPlayed: null,
      playtimeMinutes: null,
      playtimeRecentMinutes: null,
      artwork: null,
      artworkFallback: null
    },
    launch: { kind: 'uri', uri: `com.epicgames.launcher://apps/${triple}?action=launch&silent=true` },
    iconSource: InstallLocation && m.LaunchExecutable ? join(InstallLocation, m.LaunchExecutable) : null,
    measureFolder: null
  }
}
