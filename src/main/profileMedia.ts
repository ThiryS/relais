import { createReadStream } from 'node:fs'
import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { Readable } from 'node:stream'
import { t } from '@shared/i18n'
import { PROFILE_MEDIA_NAME, type PickMediaResult, type ProfileMediaSlot } from '@shared/types'

/** Type de chaque extension acceptée. */
export const MEDIA_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.apng': 'image/apng',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm'
}

const MB = 1024 * 1024
/** Une image animée reste raisonnable ; une vidéo de fond peut peser plus. */
export const MEDIA_MAX_BYTES = { image: 20 * MB, video: 150 * MB }

/** Filtre de la boîte de dialogue « Ouvrir », dans la langue de l'interface. */
export function mediaFilters(): Electron.FileFilter[] {
  return [{ name: t('Images, GIF et vidéos'), extensions: ['png', 'apng', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'mp4', 'webm'] }]
}

/**
 * Copie le fichier choisi dans le dossier du profil, sous un nom neuf (le cache de la page ne garde pas l'ancien).
 * Les autres fichiers de cet emplacement, sauf `keep` (celui encore utilisé), sont retirés.
 */
export async function importProfileMedia(source: string, slot: ProfileMediaSlot, dir: string, keep: readonly string[], now = Date.now()): Promise<PickMediaResult> {
  const ext = extname(source).toLowerCase()
  const type = MEDIA_TYPES[ext]
  if (!type) return { ok: false, error: t('Ce type de fichier n’est pas pris en charge : choisis une image (PNG, JPEG, GIF, WebP, AVIF) ou une vidéo (MP4, WebM).') }
  let size: number
  try {
    size = (await stat(source)).size
  } catch {
    return { ok: false, error: t('Ce fichier est illisible.') }
  }
  const video = type.startsWith('video/')
  const max = video ? MEDIA_MAX_BYTES.video : MEDIA_MAX_BYTES.image
  if (size > max)
    return {
      ok: false,
      error: video
        ? t('Ce fichier est trop lourd : une vidéo peut faire {n} Mo au plus.', { n: max / MB })
        : t('Ce fichier est trop lourd : une image peut faire {n} Mo au plus.', { n: max / MB })
    }
  const file = `${slot}-${now.toString(36)}${ext === '.jpeg' ? '.jpg' : ext}`
  await mkdir(dir, { recursive: true })
  await copyFile(source, join(dir, file))
  await pruneProfileMedia(dir, [...keep, file], slot)
  return { ok: true, file }
}

/** Retire les fichiers du profil que plus rien n'utilise (d'un emplacement, ou de tous). */
export async function pruneProfileMedia(dir: string, keep: readonly string[], slot?: ProfileMediaSlot): Promise<void> {
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return
  }
  for (const name of names) {
    if (!PROFILE_MEDIA_NAME.test(name) || keep.includes(name) || (slot && !name.startsWith(`${slot}-`))) continue
    await rm(join(dir, name), { force: true }).catch(() => undefined)
  }
}

/** Sert `jaquette://profil/<nom>`, avec les plages d'octets que demande la lecture d'une vidéo. */
export async function serveProfileMedia(dir: string, name: string, range: string | null): Promise<Response> {
  if (!PROFILE_MEDIA_NAME.test(name)) return new Response(null, { status: 404 })
  const path = join(dir, name)
  let size: number
  try {
    size = (await stat(path)).size
  } catch {
    return new Response(null, { status: 404 })
  }
  const type = MEDIA_TYPES[extname(name).toLowerCase()] ?? 'application/octet-stream'
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-cache' }
  const r = range ? parseRange(range, size) : null
  if (range && !r) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
  const [start, end] = r ?? [0, size - 1]
  const body = size === 0 ? null : (Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream)
  return new Response(body, {
    status: r ? 206 : 200,
    headers: { ...headers, 'content-length': String(size === 0 ? 0 : end - start + 1), ...(r ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}) }
  })
}

/** « bytes=100-199 », « bytes=100- », « bytes=-50 » ; null si la plage est hors du fichier. */
export function parseRange(header: string, size: number): [number, number] | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m || (!m[1] && !m[2]) || size === 0) return null
  let start: number
  let end: number
  if (!m[1]) {
    start = Math.max(0, size - Number(m[2]))
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  }
  return start <= end && start < size ? [start, end] : null
}
