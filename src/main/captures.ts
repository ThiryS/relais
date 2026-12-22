import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { t } from '@shared/i18n'
import type { CaptureItem, CaptureSource, Game } from '@shared/types'

const IMAGE = /\.(png|jpe?g|webp|bmp)$/i
/** Plafonds : un dossier énorme ne bloque pas la galerie. */
const MAX_PER_FOLDER = 3000
const MAX_TOTAL = 20_000
/** Profondeur de recherche d'un dossier « Screenshots » dans le dossier d'un jeu. */
const SEARCH_DEPTH = 3
const SCREENSHOT_DIR = /^screen ?shots?$/i

/** Une capture et ses fichiers (jamais envoyés à l'interface). */
export interface CaptureFile extends CaptureItem {
  file: string
  /** Petite miniature faite par Steam, en secours si Windows ne sait pas en calculer une. */
  thumb: string | null
}

export interface CaptureSources {
  steamRoot: string | null
  /** Dossier « Vidéos » de Windows (la Game Bar range ses captures dans « Captures »). */
  videosDir: string
  /** Dossier « Documents » (beaucoup de jeux y rangent leurs captures). */
  documentsDir: string
  /** Dossier « Images » (l'overlay d'Ubisoft Connect range ses captures dans « UbisoftConnect »). */
  picturesDir?: string
  games: readonly Game[]
}

export function captureId(file: string): string {
  return createHash('sha1').update(file.toLowerCase()).digest('hex').slice(0, 20)
}

/** Nom réduit à ses lettres et chiffres, pour rapprocher un titre de fenêtre d'un nom de jeu. */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/[^a-z0-9]+/g, '')
}

/**
 * Titre de fenêtre d'une capture de la Game Bar : « Hades II 17_12_2026 21_04_33.png »,
 * « Hades II 2026-12-17 21-04-33.png » ou « Hades II Screenshot 2026.12.17 - 21.04.33.12.png ».
 */
export function gameBarTitle(fileName: string): string {
  const stem = fileName.replace(/\.[^.]+$/, '')
  const cut = stem.search(/\s+(screenshot\s+)?(\d{1,4}[._-]\d{1,2}[._-]\d{1,4})/i)
  return (cut > 0 ? stem.slice(0, cut) : stem).trim()
}

/**
 * Jeu dont le nom correspond au titre de la fenêtre : le nom exact d'abord, puis le plus long nom
 * par lequel le titre commence (« Hades II - Vulkan »), enfin le plus court nom qui commence par le titre (titre tronqué).
 */
export function matchGame(title: string, games: readonly Game[]): Game | null {
  const t = normalizeName(title)
  if (t.length < 2) return null
  const named = games.map((g) => ({ g, n: normalizeName(g.name) })).filter((x) => x.n.length >= 2)
  const exact = named.find((x) => x.n === t)
  if (exact) return exact.g
  const prefix = named.filter((x) => t.startsWith(x.n)).sort((a, b) => b.n.length - a.n.length)[0]
  if (prefix) return prefix.g
  if (t.length < 4) return null
  return named.filter((x) => x.n.startsWith(t)).sort((a, b) => a.n.length - b.n.length)[0]?.g ?? null
}

async function imagesIn(folder: string): Promise<{ file: string; mtime: number }[]> {
  let names: string[]
  try {
    names = await readdir(folder)
  } catch {
    return []
  }
  const images = names.filter((n) => IMAGE.test(n)).slice(0, MAX_PER_FOLDER)
  const out: { file: string; mtime: number }[] = []
  for (const name of images) {
    const file = join(folder, name)
    try {
      const s = await stat(file)
      if (s.isFile() && s.size > 0) out.push({ file, mtime: s.mtimeMs })
    } catch {
      // Fichier supprimé entre-temps.
    }
  }
  return out
}

/** Steam : `userdata/<compte>/760/remote/<appid>/screenshots`, miniatures dans `thumbnails`. */
async function steamCaptures(steamRoot: string, byId: Map<string, Game>): Promise<CaptureFile[]> {
  const userdata = join(steamRoot, 'userdata')
  const out: CaptureFile[] = []
  let accounts: string[]
  try {
    accounts = (await readdir(userdata)).filter((a) => /^\d+$/.test(a))
  } catch {
    return out
  }
  for (const account of accounts) {
    const remote = join(userdata, account, '760', 'remote')
    let apps: string[]
    try {
      apps = (await readdir(remote)).filter((a) => /^\d+$/.test(a))
    } catch {
      continue
    }
    for (const appId of apps) {
      const folder = join(remote, appId, 'screenshots')
      const gameId = byId.has(`steam:${appId}`) ? `steam:${appId}` : null
      for (const { file, mtime } of await imagesIn(folder)) {
        const thumb = join(folder, 'thumbnails', basename(file))
        out.push({
          id: captureId(file),
          gameId,
          label: gameId ? null : t('Jeu Steam'),
          takenAt: steamDate(basename(file)) ?? mtime,
          source: 'steam',
          file,
          thumb: existsSync(thumb) ? thumb : null
        })
      }
    }
  }
  return out
}

/** Steam nomme ses captures « 20261217210433_1.jpg ». */
export function steamDate(fileName: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})_/.exec(fileName)
  if (!m) return null
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number)
  const date = new Date(y, mo - 1, d, h, mi, s).getTime()
  return Number.isFinite(date) ? date : null
}

async function gameBarCaptures(videosDir: string, games: readonly Game[]): Promise<CaptureFile[]> {
  const folder = join(videosDir, 'Captures')
  return (await imagesIn(folder)).map(({ file, mtime }) => {
    const title = gameBarTitle(basename(file))
    const game = matchGame(title, games)
    return { id: captureId(file), gameId: game?.id ?? null, label: game ? null : title || t('Capture'), takenAt: mtime, source: 'gamebar' as const, file, thumb: null }
  })
}

/**
 * Overlay d'Ubisoft Connect : `Images\UbisoftConnect`, un sous-dossier au nom de chaque jeu
 * (rapproché des jeux installés comme un titre de fenêtre).
 */
async function ubisoftCaptures(picturesDir: string, games: readonly Game[]): Promise<CaptureFile[]> {
  const root = join(picturesDir, 'UbisoftConnect')
  const folders = (await readdir(root, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory()).map((e) => e.name)
  const out: CaptureFile[] = []
  for (const [folder, title] of [[root, null], ...folders.map((name) => [join(root, name), name])] as [string, string | null][]) {
    for (const { file, mtime } of await imagesIn(folder)) {
      const name = title ?? gameBarTitle(basename(file))
      const game = matchGame(name, games)
      out.push({ id: captureId(file), gameId: game?.id ?? null, label: game ? null : name || t('Capture'), takenAt: mtime, source: 'ubisoft', file, thumb: null })
    }
  }
  return out
}

/** Dossiers « Screenshots » sous `root`, jusqu'à `depth` niveaux. */
async function screenshotFolders(root: string, depth: number): Promise<string[]> {
  const found: string[] = []
  const walk = async (dir: string, level: number): Promise<void> => {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (!e.isDirectory()) continue
      const full = join(dir, e.name)
      if (SCREENSHOT_DIR.test(e.name)) found.push(full)
      else if (level < depth && !/^(\.|node_modules$|_commonredist$|redist$|engine$|binaries$)/i.test(e.name)) await walk(full, level + 1)
      if (found.length > 20) return
    }
  }
  await walk(root, 1)
  return found
}

/**
 * Epic, Battle.net et Ubisoft Connect n'ont pas de dossier commun : chaque jeu range ses captures dans un dossier
 * « Screenshots », dans son dossier d'installation ou dans « Documents\<nom du jeu> ».
 */
async function gameFolderCaptures(sources: CaptureSources): Promise<CaptureFile[]> {
  const out: CaptureFile[] = []
  const seen = new Set<string>()
  for (const game of sources.games) {
    if (game.platform === 'steam' || !game.installed) continue
    const roots = [
      game.installPath,
      join(sources.documentsDir, game.name),
      join(sources.documentsDir, 'My Games', game.name)
    ].filter((r): r is string => !!r && existsSync(r))
    for (const root of roots) {
      for (const folder of await screenshotFolders(root, SEARCH_DEPTH)) {
        const key = folder.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        // Certains jeux rangent leurs captures un niveau plus bas (Overwatch : ScreenShots\Overwatch).
        const subfolders = (await readdir(folder, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory()).map((e) => join(folder, e.name))
        for (const f of [folder, ...subfolders.slice(0, 20)]) {
          for (const { file, mtime } of await imagesIn(f)) {
            out.push({ id: captureId(file), gameId: game.id, label: null, takenAt: mtime, source: 'jeu' as CaptureSource, file, thumb: null })
          }
        }
      }
    }
  }
  return out
}

/** Toutes les captures trouvées, les plus récentes d'abord. */
export async function scanCaptures(sources: CaptureSources): Promise<CaptureFile[]> {
  const byId = new Map(sources.games.map((g) => [g.id, g]))
  const lists = await Promise.all([
    sources.steamRoot ? steamCaptures(sources.steamRoot, byId) : Promise.resolve([]),
    gameBarCaptures(sources.videosDir, sources.games),
    sources.picturesDir ? ubisoftCaptures(sources.picturesDir, sources.games) : Promise.resolve([]),
    gameFolderCaptures(sources)
  ])
  const unique = new Map<string, CaptureFile>()
  for (const c of lists.flat()) if (!unique.has(c.id)) unique.set(c.id, c)
  return [...unique.values()].sort((a, b) => b.takenAt - a.takenAt).slice(0, MAX_TOTAL)
}

/** Ce que l'interface reçoit : sans les chemins. */
export function publicCapture(c: CaptureFile): CaptureItem {
  return { id: c.id, gameId: c.gameId, label: c.label, takenAt: c.takenAt, source: c.source }
}
