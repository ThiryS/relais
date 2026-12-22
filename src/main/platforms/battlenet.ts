import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { UninstallEntry } from '../windows'
import { NOT_DETECTED, type DetectedGame, type PlatformScan } from './types'

/**
 * Identifiant d'installation (`--uid=` du désinstalleur) → code de lancement accepté par
 * `Battle.net.exe --exec="launch <code>"`. Quand un uid manque ici, on essaie l'uid en majuscules.
 */
const LAUNCH_CODES: Record<string, string> = {
  auks: 'AUKS', // Call of Duty
  odin: 'ODIN', // Call of Duty: Modern Warfare (2019)
  lazarus: 'LAZR', // Call of Duty: MW2 Campaign Remastered
  viper: 'VIPR', // Call of Duty: Black Ops 4
  zeus: 'ZEUS', // Call of Duty: Black Ops Cold War
  fore: 'FORE', // Call of Duty: Vanguard
  wow: 'WoW',
  wow_classic: 'WoWC',
  wow_classic_era: 'WoWC',
  prometheus: 'Pro', // Overwatch 2
  hs_beta: 'WTCG', // Hearthstone
  heroes: 'Hero', // Heroes of the Storm
  diablo3: 'D3',
  osi: 'OSI', // Diablo II: Resurrected
  fenris: 'Fen', // Diablo IV
  anbs: 'ANBS', // Diablo Immortal
  s1: 'S1', // StarCraft
  s2: 'S2', // StarCraft II
  w3: 'W3', // Warcraft III: Reforged
  rtro: 'RTRO', // Blizzard Arcade Collection
  wlby: 'WLBY', // Crash Bandicoot 4
  gryphon: 'GRY' // Warcraft Rumble
}

/**
 * Battle.net ne donne aucune image de jeu. Pour ceux que Steam vend aussi, on prend les images
 * officielles de la boutique Steam (jaquette, image de fond, logo) ; pour les autres, la jaquette
 * de la boîte publiée sur Wikipédia (en anglais). Sans entrée ici, l'icône du jeu reste affichée.
 */
const STEAM_ART = 'https://shared.steamstatic.com/store_item_assets/steam/apps'
const WIKI_ART = 'https://upload.wikimedia.org/wikipedia/en'
export const BATTLENET_ART: Record<string, { steam: string } | { cover: string }> = {
  auks: { steam: '1938090' }, // Call of Duty
  odin: { steam: '2000950' }, // Call of Duty: Modern Warfare (2019)
  zeus: { steam: '1985810' }, // Call of Duty: Black Ops Cold War
  fore: { steam: '1985820' }, // Call of Duty: Vanguard
  prometheus: { steam: '2357570' }, // Overwatch 2
  fenris: { steam: '2344520' }, // Diablo IV
  wlby: { steam: '1378990' }, // Crash Bandicoot 4
  osi: { cover: `${WIKI_ART}/8/88/Diablo_2_Resurrected_cover_art.jpg` },
  diablo3: { cover: `${WIKI_ART}/8/80/Diablo_III_cover.png` },
  wow: { cover: `${WIKI_ART}/6/65/World_of_Warcraft.png` },
  s1: { cover: `${WIKI_ART}/9/93/StarCraft_box_art.jpg` },
  s2: { cover: `${WIKI_ART}/2/20/StarCraft_II_-_Box_Art.jpg` }
}

/** Images d'un jeu Battle.net : jaquette, et pour ceux de Steam l'identifiant qui donne l'image de fond et le logo. */
export function battlenetArt(uid: string): { artwork: string | null; artAppId: string | null } {
  const art = BATTLENET_ART[uid]
  if (!art) return { artwork: null, artAppId: null }
  if ('cover' in art) return { artwork: art.cover, artAppId: null }
  return { artwork: `${STEAM_ART}/${art.steam}/library_600x900.jpg`, artAppId: art.steam }
}

/** Extrait utile de `%APPDATA%\Battle.net\Battle.net.config`. */
export interface BattlenetConfig {
  Games?: Record<string, { LastPlayed?: string } | undefined>
}

export function battlenetConfigPath(appData = process.env.APPDATA ?? ''): string {
  return join(appData, 'Battle.net', 'Battle.net.config')
}

export async function readBattlenetConfig(path: string): Promise<BattlenetConfig | null> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as BattlenetConfig
  } catch {
    return null
  }
}

/** Les entrées « Blizzard Uninstaller » du registre, sauf Battle.net lui-même. */
export function scanBattlenet(entries: UninstallEntry[], config: BattlenetConfig | null = null): PlatformScan {
  const blizzard = blizzardEntries(entries)
  const exe = findBattlenetLauncher(entries)
  if (!exe) return NOT_DETECTED

  const games: DetectedGame[] = []
  for (const entry of blizzard) {
    const uid = uidOf(entry)
    if (!uid || uid === 'battle.net' || !entry.displayName) continue
    const code = LAUNCH_CODES[uid] ?? uid.toUpperCase()
    const lastPlayed = Number(config?.Games?.[uid]?.LastPlayed)
    const art = battlenetArt(uid)
    games.push({
      game: {
        id: `battlenet:${uid}`,
        platform: 'battlenet',
        name: entry.displayName,
        installed: true,
        installPath: entry.installLocation,
        sizeBytes: entry.estimatedSizeKb ? entry.estimatedSizeKb * 1024 : null,
        lastPlayed: lastPlayed > 0 ? lastPlayed * 1000 : null,
        playtimeMinutes: null,
        playtimeRecentMinutes: null,
        artwork: art.artwork,
        artworkFallback: null,
        artAppId: art.artAppId
      },
      launch: { kind: 'exec', exe, args: [`--exec=launch ${code}`] },
      iconSource: entry.displayIcon && existsSync(entry.displayIcon) ? entry.displayIcon : null,
      measureFolder: entry.estimatedSizeKb ? null : entry.installLocation
    })
  }
  return { detected: true, games, error: null }
}

export function uidOf(entry: UninstallEntry): string | null {
  const match = /--uid=("?)([^"\s]+)\1/i.exec(entry.uninstallString ?? '')
  return match ? match[2].toLowerCase() : null
}

function blizzardEntries(entries: UninstallEntry[]): UninstallEntry[] {
  return entries.filter((e) => /Blizzard Uninstaller\.exe/i.test(e.uninstallString ?? ''))
}

/** Chemin de `Battle.net.exe`, ou `null` si Battle.net n'est pas installé. */
export function findBattlenetLauncher(entries: UninstallEntry[]): string | null {
  return launcherExe(blizzardEntries(entries).find((e) => uidOf(e) === 'battle.net'))
}

function launcherExe(launcher: UninstallEntry | undefined): string | null {
  const candidates = [
    launcher?.displayIcon,
    launcher?.installLocation ? join(launcher.installLocation, 'Battle.net.exe') : null,
    join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Battle.net', 'Battle.net.exe')
  ]
  return candidates.find((c): c is string => !!c && /\.exe$/i.test(c) && existsSync(c)) ?? null
}
