import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { BackupEntry } from '@shared/types'

/**
 * Fichiers sauvegardés : réglages (favoris, collections, statuts, notes), historique et temps de jeu
 * mesurés. Jamais les comptes (clé Steam, connexion Epic), qui restent chiffrés et propres à ce PC.
 */
export const BACKED_UP = ['preferences.json', 'historique-jeu.json', 'temps-de-jeu.json'] as const
/** Sauvegardes gardées, les plus récentes. */
const KEEP = 14
const ID = /^\d{4}-\d{2}-\d{2}(-avant-restauration)?$/

/** Une sauvegarde par jour, dans `sauvegardes\AAAA-MM-JJ` à côté des données de l'application. */
export class BackupStore {
  private readonly dir: string

  constructor(
    private readonly dataDir: string,
    private readonly now: () => number = Date.now
  ) {
    this.dir = join(dataDir, 'sauvegardes')
  }

  /** Sauvegarde du jour, si elle n'existe pas encore. Renvoie vrai si une sauvegarde a été écrite. */
  async daily(): Promise<boolean> {
    const id = dayId(this.now())
    if ((await this.ids()).includes(id)) return false
    const copied = await this.snapshot(id)
    await this.prune()
    return copied > 0
  }

  async list(): Promise<BackupEntry[]> {
    const entries: BackupEntry[] = []
    for (const id of await this.ids()) {
      const files: string[] = []
      for (const name of BACKED_UP) {
        if (await exists(join(this.dir, id, name))) files.push(name)
      }
      const at = (await stat(join(this.dir, id)).catch(() => null))?.mtimeMs ?? 0
      entries.push({ id, at, files: files.length, beforeRestore: id.endsWith('-avant-restauration') })
    }
    return entries.sort((a, b) => b.at - a.at)
  }

  /**
   * Remet les fichiers d'une sauvegarde en place. L'état actuel est d'abord gardé dans
   * `…-avant-restauration`, pour pouvoir revenir en arrière. L'application doit redémarrer ensuite.
   */
  async restore(id: string): Promise<boolean> {
    if (!ID.test(id) || !(await this.ids()).includes(id)) return false
    if (!id.endsWith('-avant-restauration')) await this.snapshot(`${dayId(this.now())}-avant-restauration`, true)
    for (const name of BACKED_UP) {
      const from = join(this.dir, id, name)
      if (await exists(from)) await copyFile(from, join(this.dataDir, name))
    }
    return true
  }

  private async snapshot(id: string, replace = false): Promise<number> {
    const target = join(this.dir, id)
    if (replace) await rm(target, { recursive: true, force: true })
    await mkdir(target, { recursive: true })
    let copied = 0
    for (const name of BACKED_UP) {
      const from = join(this.dataDir, name)
      if (!(await exists(from))) continue
      await copyFile(from, join(target, name))
      copied++
    }
    return copied
  }

  private async prune(): Promise<void> {
    const daily = (await this.ids()).filter((id) => !id.endsWith('-avant-restauration')).sort()
    for (const id of daily.slice(0, Math.max(0, daily.length - KEEP))) await rm(join(this.dir, id), { recursive: true, force: true })
  }

  private async ids(): Promise<string[]> {
    try {
      return (await readdir(this.dir, { withFileTypes: true })).filter((d) => d.isDirectory() && ID.test(d.name)).map((d) => d.name)
    } catch {
      return []
    }
  }
}

function dayId(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

async function exists(file: string): Promise<boolean> {
  return stat(file).then(
    () => true,
    () => false
  )
}
