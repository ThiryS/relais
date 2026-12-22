import { execFile } from 'node:child_process'
import { readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

/**
 * Temps de jeu mesuré par l'application, pour les plateformes qui ne le donnent pas
 * (Battle.net). Toutes les minutes, on regarde si un programme du dossier d'un jeu tourne.
 * La mesure ne couvre donc que les moments où l'application est ouverte (ou dans la zone
 * de notification).
 */

export interface TrackedGame {
  id: string
  folder: string
}

export interface MeasuredPlaytime {
  /** Secondes de jeu cumulées. */
  seconds: number
  /** Dernière fois que le jeu a été vu en marche (ms). */
  lastPlayed: number
}

interface PlaytimeFile {
  /** Début de la mesure (ms), pour l'expliquer dans l'interface. */
  since: number
  games: Record<string, MeasuredPlaytime>
}

/** Processus en cours : nom d'exécutable → chemins complets (quand Windows les donne). */
export interface ProcessProbe {
  /** Noms des exécutables en cours, en minuscules (rapide : `tasklist`). */
  names(): Promise<Set<string>>
  /** Chemins complets des processus portant ces noms (plus lent : PowerShell). */
  paths(names: string[]): Promise<string[]>
}

const TICK_MS = 60_000
/** Au-delà, l'écart vient d'une mise en veille du PC : on ne le compte pas. */
const MAX_GAP_MS = 3 * TICK_MS

export class PlaytimeTracker {
  private data: PlaytimeFile | null = null
  private targets: WatchedGame[] = []
  private timer: ReturnType<typeof setInterval> | null = null
  private lastTick = 0
  private running = new Set<string>()

  constructor(
    private readonly file: string,
    private readonly probe: ProcessProbe,
    private readonly onUpdate: (id: string, measured: MeasuredPlaytime) => void = () => {}
  ) {}

  private loading: Promise<void> | null = null

  /** Lit le fichier une seule fois, même si plusieurs appels arrivent en même temps. */
  load(): Promise<void> {
    this.loading ??= this.read()
    return this.loading
  }

  private async read(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as PlaytimeFile
      this.data = { since: Number(raw.since) || Date.now(), games: raw.games && typeof raw.games === 'object' ? raw.games : {} }
    } catch {
      // Première mesure : la date de début est enregistrée tout de suite, pour rester stable.
      this.data = { since: Date.now(), games: {} }
      await this.save()
    }
  }

  get(id: string): MeasuredPlaytime | null {
    return this.data?.games[id] ?? null
  }

  get since(): number | null {
    return this.data?.since ?? null
  }

  /** Jeux à surveiller ; on relève une fois pour toutes les exécutables de leur dossier. */
  async setTargets(games: TrackedGame[]): Promise<void> {
    this.targets = await watchGames(games)
  }

  start(): void {
    if (this.timer) return
    this.lastTick = Date.now()
    this.timer = setInterval(() => void this.tick(), TICK_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** Un relevé : ajoute le temps écoulé aux jeux en cours. Public pour les tests. */
  async tick(now = Date.now()): Promise<void> {
    await this.load()
    const elapsed = now - this.lastTick
    this.lastTick = now
    const running = await detectRunning(this.probe, this.targets)
    for (const id of running) {
      // Un jeu qui vient d'être repéré n'a pas encore de durée : on compte à partir de maintenant.
      const counted = this.running.has(id) && elapsed > 0 && elapsed <= MAX_GAP_MS ? elapsed / 1000 : 0
      const previous = this.data!.games[id] ?? { seconds: 0, lastPlayed: now }
      const next = { seconds: previous.seconds + counted, lastPlayed: now }
      this.data!.games[id] = next
      this.onUpdate(id, next)
    }
    this.running = running
    if (running.size > 0) await this.save()
  }

  private async save(): Promise<void> {
    try {
      const tmp = `${this.file}.tmp`
      await writeFile(tmp, JSON.stringify(this.data, null, 2), 'utf8')
      await rename(tmp, this.file)
    } catch {
      // On réessaiera au prochain relevé.
    }
  }
}

/** Jeu surveillé, avec les exécutables de son dossier relevés une fois pour toutes. */
export interface WatchedGame {
  id: string
  /** Dossier en minuscules, terminé par `\\`. */
  folder: string
  exes: Set<string>
}

export function watchGames(games: TrackedGame[]): Promise<WatchedGame[]> {
  return Promise.all(games.map(async (g) => ({ id: g.id, folder: normalizeFolder(g.folder), exes: await findExecutables(g.folder) })))
}

/** Jeux dont un programme tourne : noms d'exécutables d'abord, chemin complet pour confirmer. */
export async function detectRunning(probe: ProcessProbe, targets: WatchedGame[]): Promise<Set<string>> {
  const result = new Set<string>()
  if (targets.length === 0) return result
  let names: Set<string>
  try {
    names = await probe.names()
  } catch {
    return result
  }
  const candidates = targets.filter((t) => [...t.exes].some((e) => names.has(e)))
  if (candidates.length === 0) return result
  // Un même nom peut exister ailleurs (« launcher.exe ») : on confirme par le chemin complet.
  const wanted = [...new Set(candidates.flatMap((t) => [...t.exes].filter((e) => names.has(e))))]
  let paths: string[]
  try {
    paths = (await probe.paths(wanted)).map(normalizePath)
  } catch {
    return result
  }
  for (const t of candidates) if (paths.some((p) => p.startsWith(t.folder))) result.add(t.id)
  return result
}

/** Chemin comparable d'un système à l'autre : minuscules, séparateurs `\\`. */
export function normalizePath(path: string): string {
  return path.toLowerCase().replace(/\//g, '\\')
}

function normalizeFolder(folder: string): string {
  const f = normalizePath(folder)
  return f.endsWith('\\') ? f : `${f}\\`
}

/** Exécutables d'un dossier de jeu, sur quatre niveaux (les jeux rangent souvent le leur dans un sous-dossier). */
export async function findExecutables(folder: string, depth = 4, linux = process.platform === 'linux'): Promise<Set<string>> {
  const found = new Set<string>()
  const walk = async (dir: string, level: number): Promise<void> => {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (e.isFile() && (/\.exe$/i.test(e.name) || (linux && (await isLinuxProgram(join(dir, e.name)))))) found.add(e.name.toLowerCase())
      else if (e.isDirectory() && level < depth) await walk(join(dir, e.name), level + 1)
    }
  }
  await walk(folder, 1)
  return found
}

/**
 * Programme Linux natif : un fichier exécutable sans extension de données. On ne regarde que les
 * noms qui peuvent en être un (sans extension, `.x86_64`, `.sh`…), pour ne pas lire chaque fichier du jeu.
 */
async function isLinuxProgram(file: string): Promise<boolean> {
  const name = basename(file)
  if (/\.[a-z0-9]{1,5}$/i.test(name) && !/\.(x86_64|x86|sh|bin|appimage)$/i.test(name)) return false
  try {
    return ((await stat(file)).mode & 0o111) !== 0
  } catch {
    return false
  }
}

/** Sonde Windows : `tasklist` pour les noms, PowerShell pour les chemins, sans fenêtre visible. */
export const windowsProbe: ProcessProbe = {
  names: () =>
    new Promise((resolve, reject) => {
      execFile('tasklist.exe', ['/fo', 'csv', '/nh'], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
        if (err) return reject(err)
        const names = new Set<string>()
        for (const line of stdout.split(/\r?\n/)) {
          const m = /^"([^"]+)"/.exec(line)
          if (m) names.add(m[1].toLowerCase())
        }
        resolve(names)
      })
    }),
  paths: (names) =>
    new Promise((resolve, reject) => {
      // Noms passés en argument : seuls des noms de fichiers trouvés sur le disque, sans guillemets possibles.
      const list = names
        .map((n) => basename(n, '.exe'))
        .filter((n) => /^[\w .\-()+]+$/.test(n))
        .map((n) => `'${n}'`)
        .join(',')
      if (!list) return resolve([])
      const script = `Get-Process -Name ${list} -ErrorAction SilentlyContinue | ForEach-Object { $_.Path } | Where-Object { $_ }`
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        { windowsHide: true },
        (err, stdout) => (err ? reject(err) : resolve(stdout.split(/\r?\n/).filter(Boolean)))
      )
    })
}
