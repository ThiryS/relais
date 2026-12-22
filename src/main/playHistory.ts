import { renameSync, writeFileSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import type { PlayHistory } from '@shared/types'

/** Au-delà de cet écart entre deux relevés, le PC dormait : l'intervalle n'est pas compté. */
const MAX_GAP_MS = 60_000
/** Écriture sur le disque au plus une fois par minute (et à la fermeture). */
const SAVE_EVERY_MS = 60_000
/** Jours gardés : un peu plus d’un an. */
const KEEP_DAYS = 400

/** Jour local au format AAAA-MM-JJ. */
export function dayKey(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Historique du temps de jeu, toutes plateformes : à chaque relevé du jeu en cours, le temps écoulé
 * depuis le relevé précédent est ajouté aux jeux qui tournaient aux deux moments.
 */
export class PlayHistoryStore {
  private data: PlayHistory | null = null
  private loading: Promise<void> | null = null
  private previous: { at: number; ids: Set<string> } | null = null
  private dirty = false
  private lastSave = 0

  constructor(
    private readonly file: string,
    private readonly now: () => number = Date.now
  ) {}

  load(): Promise<void> {
    this.loading ??= (async () => {
      try {
        const raw = JSON.parse(await readFile(this.file, 'utf8')) as Partial<PlayHistory>
        this.data = { since: Number(raw.since) || this.now(), days: raw.days && typeof raw.days === 'object' ? raw.days : {} }
      } catch {
        this.data = { since: this.now(), days: {} }
        this.dirty = true
      }
    })()
    return this.loading
  }

  async get(): Promise<PlayHistory> {
    await this.load()
    return this.data!
  }

  /** Un relevé : les jeux en cours à cet instant. */
  async record(gameIds: readonly string[], at = this.now()): Promise<void> {
    await this.load()
    const ids = new Set(gameIds)
    const prev = this.previous
    this.previous = { at, ids }
    if (prev) {
      const elapsed = at - prev.at
      if (elapsed > 0 && elapsed <= MAX_GAP_MS) {
        const day = (this.data!.days[dayKey(at)] ??= {})
        for (const id of ids) {
          if (!prev.ids.has(id)) continue
          day[id] = Math.round((day[id] ?? 0) + elapsed / 1000)
          this.dirty = true
        }
      }
    }
    if (this.dirty && at - this.lastSave >= SAVE_EVERY_MS) await this.save(at)
  }

  /** Écrit ce qui reste, sans attendre : appelé à la fermeture de l'application. */
  flushSync(): void {
    if (!this.dirty || !this.data) return
    try {
      writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data), 'utf8')
      renameSync(`${this.file}.tmp`, this.file)
      this.dirty = false
    } catch {
      // Tant pis : au plus une minute de jeu perdue.
    }
  }

  private async save(at: number): Promise<void> {
    const data = this.data!
    const oldest = dayKey(at - KEEP_DAYS * 86_400_000)
    for (const key of Object.keys(data.days)) if (key < oldest) delete data.days[key]
    try {
      const tmp = `${this.file}.tmp`
      await writeFile(tmp, JSON.stringify(data), 'utf8')
      await rename(tmp, this.file)
      this.dirty = false
      this.lastSave = at
    } catch {
      // Nouvel essai au prochain relevé.
    }
  }
}
