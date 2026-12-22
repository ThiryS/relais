import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isSteamTool, readLibraryFolders, STATE_FULLY_INSTALLED, updatePending } from './platforms/steam'
import { parseVdf, vdfObject, vdfString } from './platforms/vdf'

/** Relevé des manifestes Steam : toutes les 20 secondes (quelques petits fichiers texte). */
const POLL_MS = 20_000

/** État d'un jeu Steam dans ses manifestes. */
export interface DownloadState {
  name: string
  /** Entièrement installé, sans mise à jour en attente. */
  ready: boolean
  /** Installé auparavant (la tâche en cours est une mise à jour). */
  installed: boolean
}

export interface ReadyGame {
  appId: string
  name: string
  kind: 'install' | 'update'
}

/** Jeux passés de « en téléchargement » à « prêt » entre deux relevés. */
export function readyTransitions(before: ReadonlyMap<string, DownloadState>, now: ReadonlyMap<string, DownloadState>): ReadyGame[] {
  const ready: ReadyGame[] = []
  for (const [appId, state] of now) {
    const previous = before.get(appId)
    if (!previous || previous.ready || !state.ready) continue
    ready.push({ appId, name: state.name, kind: previous.installed ? 'update' : 'install' })
  }
  return ready
}

/** Lit les manifestes de toutes les bibliothèques Steam. */
export async function readDownloadStates(steamPath: string): Promise<Map<string, DownloadState>> {
  const states = new Map<string, DownloadState>()
  for (const library of await readLibraryFolders(steamPath)) {
    const steamapps = join(library, 'steamapps')
    let files: string[]
    try {
      files = (await readdir(steamapps)).filter((f) => /^appmanifest_\d+\.acf$/i.test(f))
    } catch {
      continue
    }
    for (const file of files) {
      try {
        const state = vdfObject(parseVdf(await readFile(join(steamapps, file), 'utf8')), 'AppState')
        const appId = vdfString(state, 'appid')
        const name = vdfString(state, 'name')
        if (!appId || !name || isSteamTool(appId, name)) continue
        const flags = Number(vdfString(state, 'StateFlags'))
        const installed = (flags & STATE_FULLY_INSTALLED) !== 0
        states.set(appId, { name, installed, ready: installed && !updatePending(flags, state) })
      } catch {
        // Manifeste en cours d'écriture par Steam : relu au prochain relevé.
      }
    }
  }
  return states
}

/**
 * Prévient quand Steam finit d'installer ou de mettre à jour un jeu, même Relais fermé dans la zone
 * de notification. Le premier relevé sert de point de départ : rien n'est annoncé au démarrage.
 */
export class SteamDownloadWatcher {
  private timer: NodeJS.Timeout | null = null
  private last: Map<string, DownloadState> | null = null

  constructor(
    private readonly steamPath: () => string | null,
    private readonly onReady: (game: ReadyGame) => void,
    private readonly read: (steamPath: string) => Promise<Map<string, DownloadState>> = readDownloadStates
  ) {}

  start(): void {
    if (this.timer) return
    void this.poll()
    this.timer = setInterval(() => void this.poll(), POLL_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** Un relevé. Public pour les tests. */
  async poll(): Promise<void> {
    const path = this.steamPath()
    if (!path) return
    let now: Map<string, DownloadState>
    try {
      now = await this.read(path)
    } catch {
      return
    }
    if (this.last) for (const game of readyTransitions(this.last, now)) this.onReady(game)
    this.last = now
  }
}
