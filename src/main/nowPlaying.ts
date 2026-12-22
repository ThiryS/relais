import { execFile } from 'node:child_process'
import type { NowPlayingEntry } from '@shared/types'
import { detectRunning, normalizePath, watchGames, type ProcessProbe, type TrackedGame, type WatchedGame } from './playtime'

/** Relevé toutes les 15 secondes : assez vif pour l'affichage, léger pour le PC. */
const TICK_MS = 15_000

/** Lit le jeu Steam en cours (0 ou `null` : aucun). */
export type SteamRunningReader = () => Promise<number | null>

/**
 * Jeu en cours sur ce PC, toutes plateformes confondues.
 * - Steam l'écrit lui-même dans le registre (`RunningAppID`), y compris pour les jeux non installés par ailleurs.
 * - Epic et Battle.net non : on cherche un programme du dossier du jeu parmi les processus.
 */
export class NowPlayingService {
  private targets: WatchedGame[] = []
  private entries: NowPlayingEntry[] = []
  private timer: ReturnType<typeof setInterval> | null = null
  private ticking: Promise<NowPlayingEntry[]> | null = null
  private readonly probe: ProcessProbe
  private readonly tickListeners: ((gameIds: string[], at: number) => void)[] = []

  constructor(
    probe: ProcessProbe,
    private readonly steamRunning: SteamRunningReader,
    private readonly onChange: (entries: NowPlayingEntry[]) => void,
    private readonly now: () => number = Date.now
  ) {
    // Les chemins complets coûtent un PowerShell : tant qu'un jeu confirmé tourne sous les mêmes noms,
    // on garde la réponse. Une réponse sans jeu n'est pas gardée (un homonyme pourrait masquer le jeu).
    let last: { key: string; paths: string[] } | null = null
    this.probe = {
      names: () => probe.names(),
      paths: async (names) => {
        const key = [...names].sort().join('|')
        if (last?.key === key) return last.paths
        const paths = await probe.paths(names)
        const lower = paths.map(normalizePath)
        last = this.targets.some((t) => lower.some((p) => p.startsWith(t.folder))) ? { key, paths } : null
        return paths
      }
    }
  }

  /** Appelé à chaque relevé, même sans changement (historique du temps de jeu). */
  onTick(listener: (gameIds: string[], at: number) => void): void {
    this.tickListeners.push(listener)
  }

  get(): NowPlayingEntry[] {
    return this.entries
  }

  /** Jeux Epic et Battle.net installés à surveiller. */
  async setTargets(games: TrackedGame[]): Promise<void> {
    this.targets = await watchGames(games)
    void this.tick()
  }

  start(): void {
    if (this.timer) return
    void this.tick()
    this.timer = setInterval(() => void this.tick(), TICK_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** Un relevé. Public pour les tests. */
  tick(): Promise<NowPlayingEntry[]> {
    this.ticking ??= this.read().finally(() => (this.ticking = null))
    return this.ticking
  }

  private async read(): Promise<NowPlayingEntry[]> {
    const [steam, others] = await Promise.all([
      this.steamRunning().catch(() => null),
      detectRunning(this.probe, this.targets)
    ])
    const ids = [...(steam ? [`steam:${steam}`] : []), ...others]
    const at = this.now()
    // Un jeu déjà repéré garde son heure de début.
    const next = ids.map((gameId) => this.entries.find((e) => e.gameId === gameId) ?? { gameId, since: at })
    const changed = next.length !== this.entries.length || next.some((e, i) => e.gameId !== this.entries[i]?.gameId)
    this.entries = next
    if (changed) this.onChange(next)
    for (const listener of this.tickListeners) listener(ids, at)
    return next
  }
}

/** `RunningAppID` de Steam, lu avec reg.exe (une valeur numérique : pas de souci d'accents). */
export const windowsSteamRunning: SteamRunningReader = () =>
  new Promise((resolve) => {
    execFile('reg.exe', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'RunningAppID'], { windowsHide: true }, (err, stdout) => {
      if (err) return resolve(null)
      resolve(parseRunningAppId(stdout))
    })
  })

export function parseRunningAppId(output: string): number | null {
  const m = /RunningAppID\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(output)
  const id = m ? parseInt(m[1], 16) : 0
  return id > 0 ? id : null
}
