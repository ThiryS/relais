import { appendFile, mkdir, readFile, rename, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { LogInfo } from '@shared/types'

export type LogLevel = 'info' | 'avertissement' | 'erreur'

/** Un fichier pèse au plus 1 Mo ; le précédent est gardé à côté (journal.1.log), le reste est effacé. */
const MAX_BYTES = 1024 * 1024
const WEEK = 7 * 24 * 3600 * 1000

/**
 * Masque ce qui ne doit jamais finir dans un fichier : clé API Steam et codes Epic (32 caractères
 * hexadécimaux), paramètres d'adresse sensibles, jetons d'authentification.
 */
export function redact(text: string): string {
  return text
    .replace(/\b(key|access_token|refresh_token|code|token|authorizationCode)=([^&\s"']+)/gi, '$1=[masqué]')
    .replace(/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [masqué]')
    .replace(/"(access_token|refresh_token|authorizationCode)"\s*:\s*"[^"]*"/gi, '"$1":"[masqué]"')
    .replace(/\b[0-9a-f]{32}\b/gi, '[masqué]')
}

function two(n: number): string {
  return String(n).padStart(2, '0')
}

/** « 2026-12-17 15:45:02 » en heure locale : le journal se lit à la main. */
export function stamp(at: number): string {
  const d = new Date(at)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
}

export function describeError(err: unknown): string {
  if (err instanceof Error) return err.stack && !err.stack.startsWith(err.message) ? `${err.message}\n${err.stack}` : (err.stack ?? err.message)
  if (typeof err === 'string') return err
  try {
    return JSON.stringify(err)
  } catch {
    return String(err)
  }
}

/** Une entrée : une ligne d'en-tête, puis le détail (pile d'appels) en retrait. */
export function formatEntry(at: number, level: LogLevel, source: string, message: string): string {
  const [first, ...rest] = redact(message).trim().split(/\r?\n/)
  const detail = rest.map((l) => `    ${l.trim()}`).join('\n')
  return `${stamp(at)} [${level}] [${source}] ${first}${detail ? `\n${detail}` : ''}\n`
}

const HEADER = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2}) \[(info|avertissement|erreur)\] \[([^\]]*)\] (.*)$/

/** Erreurs des 7 derniers jours et la plus récente, d'après le texte du journal. */
export function summarize(text: string, now: number): Omit<LogInfo, 'path'> {
  let errors = 0
  let last: LogInfo['last'] = null
  for (const line of text.split(/\r?\n/)) {
    const m = HEADER.exec(line)
    if (!m || m[7] !== 'erreur') continue
    const at = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime()
    if (now - at > WEEK) continue
    errors++
    last = { at, source: m[8], message: m[9] }
  }
  return { errorsThisWeek: errors, last }
}

/**
 * Journal de l'application, dans le dossier de ses données. Écriture en file : les entrées gardent
 * leur ordre, et un journal impossible à écrire ne fait jamais tomber l'application.
 */
export class AppLog {
  readonly file: string
  private queue: Promise<void> = Promise.resolve()
  /** Dernier message par clé : une même panne répétée à chaque actualisation n'est notée qu'une fois. */
  private lastByKey = new Map<string, string>()

  constructor(
    readonly dir: string,
    private readonly now: () => number = Date.now,
    private readonly maxBytes = MAX_BYTES
  ) {
    this.file = join(dir, 'journal.log')
  }

  write(level: LogLevel, source: string, message: string): Promise<void> {
    const entry = formatEntry(this.now(), level, source, message)
    this.queue = this.queue.then(() => this.append(entry)).catch(() => undefined)
    return this.queue
  }

  info(source: string, message: string): Promise<void> {
    return this.write('info', source, message)
  }

  warn(source: string, err: unknown): Promise<void> {
    return this.write('avertissement', source, describeError(err))
  }

  error(source: string, err: unknown): Promise<void> {
    return this.write('erreur', source, describeError(err))
  }

  /** Note un état seulement quand il change (`null` : tout va bien, rien n'est écrit). */
  change(key: string, level: LogLevel, message: string | null): Promise<void> {
    const before = this.lastByKey.get(key) ?? null
    if (message === before) return this.queue
    if (message === null) {
      this.lastByKey.delete(key)
      return this.write('info', key, 'De nouveau en ordre.')
    }
    this.lastByKey.set(key, message)
    return this.write(level, key, message)
  }

  async summary(): Promise<LogInfo> {
    await this.queue
    const text = await readFile(this.file, 'utf8').catch(() => '')
    return { path: this.file, ...summarize(text, this.now()) }
  }

  private async append(entry: string): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    const size = await stat(this.file).then((s) => s.size, () => 0)
    if (size + Buffer.byteLength(entry) > this.maxBytes) await rename(this.file, join(this.dir, 'journal.1.log')).catch(() => undefined)
    await appendFile(this.file, entry, 'utf8')
  }
}
