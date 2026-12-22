import { join } from 'node:path'

/** Identifiant de l'application pour Windows (barre des tâches, notifications) : celui des raccourcis de l'installeur. */
export const APP_USER_MODEL_ID = 'fr.simon.centralisation-jeux'
/** Celui de l'instance de développement, pour qu'elle ne se fasse jamais passer pour Relais auprès de Windows. */
export const DEV_APP_USER_MODEL_ID = `${APP_USER_MODEL_ID}.dev`

/**
 * Raccourcis du menu Démarrer qui portent l'identifiant de Relais sans être le sien : « Electron.lnk »
 * (laissé par le développement, il pointe vers electron.exe) et celui de l'ancien nom du programme.
 * Windows prend le nom et l'icône de l'un d'eux : la barre des tâches et les notifications affichaient « Electron ».
 */
export const STALE_SHORTCUTS = ['Electron.lnk', 'Programme centralisation Steam Battle.net Epic Games Store.lnk']

export interface ShortcutFs {
  readShortcutLink(path: string): { appUserModelId?: string }
  unlink(path: string): void
}

/** Retire les raccourcis périmés qui portent notre identifiant ; ceux d'autres programmes ne sont pas touchés. */
export function removeStaleShortcuts(startMenuPrograms: string, fs: ShortcutFs): string[] {
  const removed: string[] = []
  for (const name of STALE_SHORTCUTS) {
    const path = join(startMenuPrograms, name)
    try {
      if (fs.readShortcutLink(path).appUserModelId !== APP_USER_MODEL_ID) continue
      fs.unlink(path)
      removed.push(name)
    } catch {
      // Absent ou illisible : rien à faire.
    }
  }
  return removed
}
