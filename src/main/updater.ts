import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, open, readFile, readdir, rename, rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { UpdateStatus } from '@shared/types'
import { language, t } from '@shared/i18n'

/** Fichier écrit par `npm run dist` à côté de l'installeur, une fois celui-ci terminé. */
export const FEED_FILE = 'mise-a-jour.json'

/** Description de la dernière version construite. */
export interface UpdateFeed {
  version: string
  /** Nom de l'installeur, dans le même dossier que le fichier de description. */
  file: string
  /** Empreinte SHA-512 de l'installeur, en base64. */
  sha512: string
  size: number
  /** Date de construction (ISO). */
  date: string
  notes: string[]
  /** Les mêmes nouveautés en anglais (vide pour une annonce plus ancienne). */
  notesEn: string[]
}

/** Nouveautés dans la langue de l'interface (en français si l'annonce n'a pas de version anglaise). */
export function feedNotes(feed: UpdateFeed): string[] {
  return language() === 'en' && feed.notesEn.length ? feed.notesEn : feed.notes
}

/** Vrai si la version `a` (x.y.z) est plus récente que `b`. */
export function isNewer(a: string, b: string): boolean {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d > 0
  }
  return false
}

/** Système dont on lit la version : l'installeur Windows (.exe) ou l'AppImage Linux. */
export type UpdateSystem = 'win32' | 'linux'

/**
 * Ne garde qu'une description complète et sûre : l'installeur doit être un simple nom de fichier,
 * .exe pour Windows (champs de premier niveau), .AppImage pour Linux (objet `linux`, même forme).
 * Une annonce sans version Linux ne propose rien sous Linux.
 */
export function parseFeed(raw: unknown, system: UpdateSystem = 'win32'): UpdateFeed | null {
  if (typeof raw !== 'object' || raw === null) return null
  const o = raw as Record<string, unknown>
  const { version, date, notes, notesEn } = o
  const build = system === 'linux' ? o.linux : o
  if (typeof build !== 'object' || build === null) return null
  const { file, sha512, size } = build as Record<string, unknown>
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) return null
  const extension = system === 'linux' ? /^[\w.() -]+\.AppImage$/ : /^[\w.() -]+\.exe$/i
  if (typeof file !== 'string' || basename(file) !== file || !extension.test(file)) return null
  if (typeof sha512 !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(sha512)) return null
  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) return null
  return {
    version,
    file,
    sha512,
    size,
    date: typeof date === 'string' ? date : '',
    notes: Array.isArray(notes) ? notes.filter((n): n is string => typeof n === 'string') : [],
    notesEn: Array.isArray(notesEn) ? notesEn.filter((n): n is string => typeof n === 'string') : []
  }
}

export function sha512Of(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha512')
    createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('base64')))
  })
}

/** Vrai si le fichier existe et correspond exactement à l'installeur annoncé. */
async function matches(file: string, feed: UpdateFeed): Promise<boolean> {
  try {
    return (await stat(file)).size === feed.size && (await sha512Of(file)) === feed.sha512
  } catch {
    return false
  }
}

/** Erreur dont le message peut être montré tel quel. */
export class UpdateError extends Error {}

/** Messages lus au moment de l'erreur, dans la langue de l'interface. */
const unreadable = (): string => t('Le fichier de mise à jour est illisible.')
const mismatchRetry = (): string => t('L’installeur ne correspond pas à la version annoncée. Réessaie dans un moment.')
const unreachable = (): string => t('Le serveur des mises à jour est injoignable pour l’instant.')

/** D'où viennent l'annonce et l'installeur. */
export interface UpdateSource {
  /** L'annonce brute, ou null s'il n'y en a pas encore. Lève une UpdateError si elle est inaccessible. */
  readFeed(): Promise<unknown>
  /** Chemin local de l'installeur, vérifié. Lève une UpdateError sinon. */
  installer(feed: UpdateFeed, onProgress: (done: number) => void): Promise<string>
}

/** Le dossier `release/` du projet : c'est là que `npm run dist` dépose chaque version. */
export function folderSource(dir: string): UpdateSource {
  return {
    async readFeed() {
      try {
        return JSON.parse(await readFile(join(dir, FEED_FILE), 'utf8'))
      } catch (err) {
        // Pas encore de version construite, ou dossier absent : rien à proposer.
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw new UpdateError(unreadable())
      }
    },
    async installer(feed) {
      const file = join(dir, feed.file)
      try {
        await stat(file)
      } catch {
        throw new UpdateError(t('L’installeur de la mise à jour est introuvable.'))
      }
      if (!(await matches(file, feed))) throw new UpdateError(t('L’installeur ne correspond pas à la version annoncée. Reconstruis-le puis réessaie.'))
      return file
    }
  }
}

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>

/**
 * Le site de téléchargement (sur le Raspberry Pi) : l'annonce y est lue, l'installeur téléchargé
 * dans `downloads`, puis vérifié avant d'être lancé.
 */
export function webSource(feedUrl: string, downloads: string, fetchFn: FetchFn): UpdateSource {
  return {
    async readFeed() {
      let response: Response
      try {
        response = await fetchFn(feedUrl, { signal: AbortSignal.timeout(15_000), cache: 'no-store' })
      } catch {
        throw new UpdateError(unreachable())
      }
      if (response.status === 404) return null
      if (!response.ok) throw new UpdateError(unreachable())
      try {
        return await response.json()
      } catch {
        throw new UpdateError(unreadable())
      }
    },
    async installer(feed, onProgress) {
      await mkdir(downloads, { recursive: true })
      const target = join(downloads, feed.file)
      // Déjà téléchargé lors d'un essai précédent : inutile de recommencer.
      if (await matches(target, feed)) return target
      // On ne garde que l'installeur en cours : les anciens ne servent plus.
      for (const name of await readdir(downloads).catch(() => [])) await rm(join(downloads, name), { force: true })

      const partial = `${target}.partiel`
      let response: Response
      try {
        response = await fetchFn(new URL(feed.file, feedUrl).toString(), { signal: AbortSignal.timeout(30 * 60_000) })
      } catch {
        throw new UpdateError(unreachable())
      }
      if (!response.ok || !response.body) throw new UpdateError(unreachable())
      const out = await open(partial, 'w')
      let done = 0
      try {
        const reader = response.body.getReader()
        for (;;) {
          const chunk = await reader.read()
          if (chunk.done) break
          await out.write(chunk.value)
          done += chunk.value.byteLength
          if (done > feed.size) throw new UpdateError(mismatchRetry())
          onProgress(done)
        }
      } catch (err) {
        await out.close()
        await rm(partial, { force: true })
        throw err instanceof UpdateError ? err : new UpdateError(t('Le téléchargement a été interrompu. Réessaie dans un moment.'))
      }
      await out.close()
      if (!(await matches(partial, feed))) {
        await rm(partial, { force: true })
        throw new UpdateError(mismatchRetry())
      }
      await rename(partial, target)
      return target
    }
  }
}

/** Efface les installeurs téléchargés d'une version déjà installée (ou plus ancienne). */
export async function cleanDownloads(dir: string, current: string): Promise<void> {
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    const version = /(\d+\.\d+\.\d+)/.exec(name)?.[1]
    if (version && isNewer(version, current)) continue
    await rm(join(dir, name), { force: true }).catch(() => undefined)
  }
}

/**
 * Surveille la source des mises à jour. Une version plus récente que celle qui tourne est
 * proposée ; avant de la lancer, on vérifie que l'installeur est entier et n'a pas été remplacé.
 */
export class UpdateService {
  private status: UpdateStatus
  private feed: UpdateFeed | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private checking: Promise<UpdateStatus> | null = null

  constructor(
    private readonly source: UpdateSource | null,
    private readonly current: string,
    private readonly onChange: (status: UpdateStatus) => void,
    private readonly now: () => number = Date.now,
    private readonly system: UpdateSystem = 'win32'
  ) {
    this.status = source ? { state: 'none', checkedAt: 0 } : { state: 'unsupported' }
  }

  get(): UpdateStatus {
    return this.status
  }

  /** Vérifie tout de suite, puis à intervalle régulier. */
  start(intervalMs: number, firstDelayMs = 0): void {
    if (!this.source) return
    setTimeout(() => void this.check(), firstDelayMs)
    this.timer = setInterval(() => void this.check(), intervalMs)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  check(): Promise<UpdateStatus> {
    if (!this.source || this.status.state === 'installing') return Promise.resolve(this.status)
    this.checking ??= this.read(this.source).finally(() => (this.checking = null))
    return this.checking
  }

  /** Récupère et vérifie l'installeur annoncé, puis renvoie son chemin, prêt à être lancé. */
  async prepare(): Promise<{ ok: true; installer: string; version: string } | { ok: false; error: string }> {
    const status = await this.check()
    const feed = this.feed
    if (status.state !== 'available' || !feed || !this.source) return { ok: false, error: t('Aucune mise à jour à installer.') }
    this.set({ state: 'installing', version: feed.version })
    let shown = -1
    try {
      const installer = await this.source.installer(feed, (done) => {
        // Un pas par pour cent suffit à l'interface.
        const percent = Math.min(100, Math.floor((done / feed.size) * 100))
        if (percent === shown) return
        shown = percent
        this.set({ state: 'installing', version: feed.version, progress: percent / 100 })
      })
      this.set({ state: 'installing', version: feed.version })
      return { ok: true, installer, version: feed.version }
    } catch (err) {
      // La version reste proposée : on peut réessayer.
      this.set({ state: 'available', version: feed.version, date: feed.date, size: feed.size, notes: feedNotes(feed) })
      return { ok: false, error: err instanceof UpdateError ? err.message : t('La mise à jour n’a pas pu être préparée.') }
    }
  }

  /** L'installeur n'a pas pu démarrer : la mise à jour redevient disponible. */
  failed(error: string): void {
    this.set({ state: 'error', error })
    void this.check()
  }

  private async read(source: UpdateSource): Promise<UpdateStatus> {
    let feed: UpdateFeed | null
    try {
      feed = parseFeed(await source.readFeed(), this.system)
    } catch (err) {
      return this.set({ state: 'error', error: err instanceof UpdateError ? err.message : unreadable() })
    }
    if (feed && isNewer(feed.version, this.current)) {
      this.feed = feed
      return this.set({ state: 'available', version: feed.version, date: feed.date, size: feed.size, notes: feedNotes(feed) })
    }
    this.feed = null
    return this.set({ state: 'none', checkedAt: this.now() })
  }

  private set(status: UpdateStatus): UpdateStatus {
    const previous = this.status
    this.status = status
    // L'heure de vérification seule ne mérite pas de prévenir l'interface.
    if (JSON.stringify({ ...previous, checkedAt: 0 }) !== JSON.stringify({ ...status, checkedAt: 0 })) this.onChange(status)
    return status
  }
}
