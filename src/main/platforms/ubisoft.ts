import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { UninstallEntry } from '../windows'
import { NOT_DETECTED, type DetectedGame, type PlatformScan } from './types'

/**
 * Ubisoft Connect. Chaque jeu installé a son entrée de désinstallation (« Uplay Install <id> »,
 * désinstalleur `uplay://uninstall/<id>`) ; le catalogue local du launcher
 * (`%LOCALAPPDATA%\Ubisoft Game Launcher\cache\configuration\configurations`) donne ses images.
 * Ni jeux possédés ni temps de jeu : Ubisoft n'ouvre aucune API, le temps de jeu est mesuré.
 */

/** Images publiées par Ubisoft pour son launcher. */
export const UBISOFT_ASSETS = 'https://ubistatic3-a.akamaihd.net/orbit/uplay_launcher_3_0/assets'

/** Ce que le catalogue local dit d'un jeu. */
export interface UbisoftProduct {
  name: string | null
  /** Vignette (240 × 280). */
  thumb: string | null
  /** Image de fond (1920 × 1080). */
  background: string | null
  logo: string | null
}

export function ubisoftConfigPath(localAppData = process.env.LOCALAPPDATA ?? ''): string {
  return join(localAppData, 'Ubisoft Game Launcher', 'cache', 'configuration', 'configurations')
}

/** Lit un entier varint de protobuf ; renvoie la valeur et la position suivante. */
function varint(b: Uint8Array, i: number): [number, number] {
  let value = 0
  let shift = 0
  for (;;) {
    if (i >= b.length) throw new RangeError('varint tronqué')
    const c = b[i++]
    value += (c & 0x7f) * 2 ** shift
    shift += 7
    if (c < 0x80) return [value, i]
    if (shift > 49) throw new RangeError('varint trop long')
  }
}

/**
 * Le catalogue est une suite de messages protobuf : identifiant du produit (champ 1) et sa
 * description en YAML (champ 3). Seuls les produits `wanted` sont décodés.
 */
export function parseUbisoftConfigurations(data: Uint8Array, wanted: ReadonlySet<string>): Map<string, UbisoftProduct> {
  const products = new Map<string, UbisoftProduct>()
  const text = new TextDecoder('utf-8')
  let i = 0
  try {
    while (i < data.length) {
      if (data[i++] !== 0x0a) break
      const [length, start] = varint(data, i)
      const end = start + length
      if (end > data.length) break
      let j = start
      let id: number | null = null
      let yaml: Uint8Array | null = null
      while (j < end) {
        const [tag, next] = varint(data, j)
        j = next
        const field = Math.floor(tag / 8)
        const wire = tag & 7
        if (wire === 0) {
          const [value, after] = varint(data, j)
          j = after
          if (field === 1) id = value
        } else if (wire === 2) {
          const [size, after] = varint(data, j)
          if (field === 3) yaml = data.subarray(after, after + size)
          j = after + size
        } else break
      }
      i = end
      if (id !== null && yaml && wanted.has(String(id))) products.set(String(id), parseProductYaml(text.decode(yaml)))
    }
  } catch {
    // Fichier tronqué ou d'un autre format : on garde ce qui a été lu.
  }
  return products
}

/** Valeur YAML simple : guillemets retirés. */
function scalar(raw: string): string | null {
  const value = raw.trim().replace(/^'(.*)'$/, '$1').replace(/^"(.*)"$/, '$1')
  return value === '' || value === '{}' || value === '[]' ? null : value
}

/** Extrait le nom et les images de la description YAML d'un produit (clés `lN` traduites par `localizations.default`). */
export function parseProductYaml(yaml: string): UbisoftProduct {
  const lines = yaml.split(/\r?\n/)
  const root: Record<string, string> = {}
  const strings: Record<string, string> = {}
  let section: 'root' | 'default' | null = null
  for (const line of lines) {
    if (/^root:\s*$/.test(line)) section = 'root'
    else if (/^localizations:/.test(line)) section = null
    else if (/^ {2}default:\s*$/.test(line)) section = 'default'
    else if (/^ {2}\S/.test(line) && section === 'default') section = null
    else if (/^\S/.test(line)) section = null
    const match = /^( +)([\w-]+):(.*)$/.exec(line)
    if (!match) continue
    const [, indent, key, rest] = match
    const value = scalar(rest)
    if (value === null) continue
    if (section === 'root' && indent.length === 2) root[key] ??= value
    if (section === 'default' && indent.length === 4) strings[key] = value
  }
  const resolve = (key: string): string | null => {
    const value = root[key]
    if (!value) return null
    return /^l\d+$/.test(value) ? (strings[value] ?? null) : value
  }
  const image = (key: string): string | null => {
    const file = resolve(key)
    return file && /^[\w-]+\.(jpe?g|png|webp)$/i.test(file) ? `${UBISOFT_ASSETS}/${file}` : null
  }
  return { name: resolve('name'), thumb: image('thumb_image'), background: image('background_image'), logo: image('logo_image') }
}

export async function readUbisoftConfigurations(path: string, wanted: ReadonlySet<string>): Promise<Map<string, UbisoftProduct>> {
  if (wanted.size === 0) return new Map()
  try {
    return parseUbisoftConfigurations(await readFile(path), wanted)
  } catch {
    return new Map()
  }
}

/** Identifiant Ubisoft d'une entrée de désinstallation de jeu, ou null. */
export function ubisoftIdOf(entry: UninstallEntry): string | null {
  return /uplay:\/\/uninstall\/(\d+)/i.exec(entry.uninstallString ?? '')?.[1] ?? null
}

/** Chemin de `UbisoftConnect.exe`, ou null si Ubisoft Connect n'est pas installé. */
export function findUbisoftLauncher(entries: UninstallEntry[]): string | null {
  const candidates: (string | null)[] = []
  for (const entry of entries) {
    if (ubisoftIdOf(entry)) candidates.push(/^"([^"]+\.exe)"/i.exec(entry.uninstallString ?? '')?.[1] ?? null)
    else if (/Ubisoft Game Launcher/i.test(entry.uninstallString ?? '')) {
      candidates.push(entry.displayIcon, entry.installLocation ? join(entry.installLocation, 'UbisoftConnect.exe') : null)
    }
  }
  candidates.push(join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Ubisoft', 'Ubisoft Game Launcher', 'UbisoftConnect.exe'))
  return candidates.find((c): c is string => !!c && /\.exe$/i.test(c) && existsSync(c)) ?? null
}

/** Dossier tel que Windows l'écrit (Ubisoft met des barres obliques et une barre finale). */
function folder(path: string | null): string | null {
  if (!path) return null
  const clean = path.replace(/\//g, '\\').replace(/\\+$/, '')
  return clean || null
}

/** Les jeux Ubisoft Connect installés. `steamArt` donne, s'il est connu, le jeu Steam du même nom. */
export function scanUbisoft(
  entries: UninstallEntry[],
  products: Map<string, UbisoftProduct>,
  steamArt: (id: string) => string | null = () => null,
  launcher: string | null = findUbisoftLauncher(entries)
): PlatformScan {
  if (!launcher) return NOT_DETECTED
  const games: DetectedGame[] = []
  const seen = new Set<string>()
  for (const entry of entries) {
    const id = ubisoftIdOf(entry)
    const installPath = folder(entry.installLocation)
    if (!id || seen.has(id) || !installPath) continue
    seen.add(id)
    const product = products.get(id)
    const name = entry.displayName ?? product?.name?.replace(/[®™]/g, '')
    if (!name) continue
    const appId = steamArt(id)
    games.push({
      game: {
        id: `ubisoft:${id}`,
        platform: 'ubisoft',
        name,
        installed: true,
        installPath,
        sizeBytes: entry.estimatedSizeKb ? entry.estimatedSizeKb * 1024 : null,
        lastPlayed: null,
        playtimeMinutes: null,
        playtimeRecentMinutes: null,
        // La vignette d'Ubisoft est petite : la jaquette de Steam passe devant quand le jeu y est vendu.
        artwork: appId ? `https://shared.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900.jpg` : (product?.thumb ?? null),
        artworkFallback: appId ? (product?.thumb ?? null) : null,
        artAppId: appId,
        backdrop: product?.background ?? null,
        logo: product?.logo ?? null
      },
      launch: { kind: 'uri', uri: `uplay://launch/${id}/0` },
      iconSource: null,
      measureFolder: entry.estimatedSizeKb ? null : installPath
    })
  }
  return { detected: true, games, error: null }
}
