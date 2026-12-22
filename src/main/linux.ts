import { existsSync } from 'node:fs'
import { chmod, copyFile, mkdir, readdir, readFile, readlink, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { parseVdf, vdfObject, vdfString } from './platforms/vdf'
import type { SteamRunningReader } from './nowPlaying'
import type { ProcessProbe } from './playtime'

/** Ce qui diffère sous Linux : où sont les launchers, comment voir les programmes en cours. */

/** Dossier de Steam : installation classique, lien de compatibilité, Flatpak, Snap. */
export function linuxSteamCandidates(home = homedir()): string[] {
  return [
    join(home, '.local', 'share', 'Steam'),
    join(home, '.steam', 'steam'),
    join(home, '.steam', 'debian-installation'),
    join(home, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam'),
    join(home, 'snap', 'steam', 'common', '.local', 'share', 'Steam')
  ]
}

export function findLinuxSteam(home = homedir()): string | null {
  return linuxSteamCandidates(home).find((d) => existsSync(join(d, 'steamapps'))) ?? null
}

/**
 * Chemin Windows vu par Wine (`Z:\home\…\jeu.exe`) ramené au chemin Linux. Les autres lecteurs
 * (`C:` du préfixe) ne se traduisent pas sans connaître le préfixe : ils restent tels quels.
 */
export function unixPathOf(arg: string): string {
  const m = /^z:[\\/](.*)$/i.exec(arg)
  return m ? '/' + m[1].replace(/\\/g, '/') : arg
}

/**
 * Chemins des programmes en cours : le fichier exécuté (`/proc/<pid>/exe`) et, pour les jeux
 * lancés par Wine ou Proton (où l'exécutable est Wine lui-même), le premier argument et ceux
 * qui finissent par `.exe`.
 */
export async function runningPaths(proc = '/proc'): Promise<string[]> {
  let pids: string[]
  try {
    pids = (await readdir(proc)).filter((p) => /^\d+$/.test(p))
  } catch {
    return []
  }
  const found = new Set<string>()
  await Promise.all(
    pids.map(async (pid) => {
      try {
        found.add(await readlink(join(proc, pid, 'exe')))
      } catch {
        // Processus d'un autre utilisateur, ou déjà terminé.
      }
      try {
        const args = (await readFile(join(proc, pid, 'cmdline'), 'utf8')).split('\0').filter(Boolean)
        args.forEach((arg, i) => {
          if (i === 0 || /\.exe$/i.test(arg)) found.add(unixPathOf(arg))
        })
      } catch {
        // Idem.
      }
    })
  )
  return [...found].filter((p) => p.startsWith('/'))
}

/** Sonde Linux : une seule lecture de /proc donne à la fois les noms et les chemins. */
export function linuxProbe(read: () => Promise<string[]> = () => runningPaths()): ProcessProbe {
  return {
    names: async () => new Set((await read()).map((p) => basename(p).toLowerCase())),
    paths: async (names) => {
      const wanted = new Set(names.map((n) => n.toLowerCase()))
      return (await read()).filter((p) => wanted.has(basename(p).toLowerCase()))
    }
  }
}

/** Steam écrit son jeu en cours dans `registry.vdf`, l'équivalent du registre de Windows. */
export function parseSteamRegistry(text: string): number | null {
  const steam = ['HKCU', 'Software', 'Valve', 'Steam'].reduce(
    (obj: ReturnType<typeof vdfObject>, key) => vdfObject(obj, key),
    vdfObject(parseVdf(text), 'Registry')
  )
  const id = Number(vdfString(steam, 'RunningAppID'))
  return id > 0 ? id : null
}

export function linuxSteamRunning(home = homedir()): SteamRunningReader {
  const files = [join(home, '.steam', 'registry.vdf'), join(home, '.var', 'app', 'com.valvesoftware.Steam', '.steam', 'registry.vdf')]
  return async () => {
    for (const file of files) {
      try {
        return parseSteamRegistry(await readFile(file, 'utf8'))
      } catch {
        // Fichier suivant.
      }
    }
    return null
  }
}

/**
 * Démarrage avec la session : Electron ne le gère pas sous Linux. On écrit le fichier `.desktop`
 * que lisent les bureaux (GNOME, KDE…) dans `~/.config/autostart`.
 */
export async function setLinuxAutostart(enabled: boolean, exec: string, args: string[], home = homedir()): Promise<void> {
  const file = join(home, '.config', 'autostart', 'relais.desktop')
  if (!enabled) {
    await rm(file, { force: true })
    return
  }
  await mkdir(join(home, '.config', 'autostart'), { recursive: true })
  await writeFile(file, autostartEntry(exec, args), 'utf8')
}

/** Contenu du fichier de démarrage ; le chemin est entre guillemets, comme le veut la norme .desktop. */
export function autostartEntry(exec: string, args: string[]): string {
  const quote = (s: string): string => `"${s.replace(/(["`$\\])/g, '\\$1')}"`
  return ['[Desktop Entry]', 'Type=Application', 'Name=Relais', `Exec=${[quote(exec), ...args].join(' ')}`, 'X-GNOME-Autostart-enabled=true', ''].join('\n')
}

/**
 * Remplace l'AppImage en cours par la nouvelle version, vérifiée par le service des mises à jour.
 * La copie se fait à côté puis prend sa place d'un coup : une coupure ne laisse jamais un fichier à moitié écrit.
 */
export async function replaceAppImage(downloaded: string, current: string): Promise<void> {
  const next = `${current}.nouvelle`
  await copyFile(downloaded, next)
  await chmod(next, 0o755)
  await rename(next, current)
}

/**
 * Environnement pour lancer une autre AppImage depuis celle-ci : sans ce que la nôtre a ajouté
 * (APPDIR, chemins vers son image montée dans LD_LIBRARY_PATH, PATH…). Sinon la nouvelle chargerait
 * des bibliothèques de l'ancienne image, qui ne pourrait plus se démonter.
 */
export function cleanAppImageEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const appDir = env.APPDIR
  const clean: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined || ['APPDIR', 'APPIMAGE', 'ARGV0', 'OWD'].includes(key)) continue
    if (!appDir || !value.includes(appDir)) {
      clean[key] = value
      continue
    }
    const kept = value.split(':').filter((part) => part && !part.startsWith(appDir))
    if (kept.length > 0) clean[key] = kept.join(':')
  }
  return clean
}
