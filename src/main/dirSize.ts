import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Taille totale d'un dossier, sans suivre les liens symboliques ni les jonctions.
 * Parcours en largeur avec un nombre limité de lectures simultanées, pour ne pas
 * saturer le disque pendant que l'utilisateur se sert de l'application.
 */
export async function folderSize(root: string, concurrency = 16): Promise<number> {
  let total = 0
  const queue: string[] = [root]
  let active = 0

  return new Promise((resolve, reject) => {
    const pump = (): void => {
      if (queue.length === 0 && active === 0) return resolve(total)
      while (active < concurrency && queue.length > 0) {
        const dir = queue.shift()!
        active++
        visit(dir)
          .catch((err: NodeJS.ErrnoException) => {
            // Un dossier protégé ou supprimé pendant le parcours ne doit pas tout faire échouer,
            // sauf s'il s'agit de la racine.
            if (dir === root) reject(err)
          })
          .finally(() => {
            active--
            pump()
          })
      }
    }

    const visit = async (dir: string): Promise<void> => {
      const entries = await readdir(dir, { withFileTypes: true })
      for (const entry of entries) {
        const full = join(dir, entry.name)
        if (entry.isSymbolicLink()) continue
        if (entry.isDirectory()) queue.push(full)
        else if (entry.isFile()) {
          try {
            total += (await lstat(full)).size
          } catch {
            // Fichier disparu entre-temps : on l'ignore.
          }
        }
      }
    }

    pump()
  })
}
