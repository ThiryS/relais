import { t, tn } from '@shared/i18n'
import { friendKey, type Friend, type FriendAlerts, type FriendsResult } from '@shared/types'

const CHECK_EVERY_MS = 60_000
/** Un ami qui relance le même jeu dans la demi-heure ne fait pas une nouvelle notification. */
const QUIET_MS = 30 * 60_000

export interface FriendLaunch {
  key: string
  name: string
  game: string
}

/**
 * Amis qui viennent de lancer un jeu depuis la vérification précédente. `previous` est mis à jour ;
 * à la toute première vérification il est vide et rien n'est signalé (on ne sait pas ce qui vient de commencer).
 */
export function detectLaunches(
  previous: Map<string, string | null>,
  friends: readonly Friend[],
  mode: FriendAlerts,
  followed: ReadonlySet<string>,
  first: boolean
): FriendLaunch[] {
  const launches: FriendLaunch[] = []
  for (const f of friends) {
    const key = friendKey(f)
    const game = f.state === 'playing' ? (f.game ?? null) : null
    const before = previous.get(key)
    previous.set(key, game)
    if (first || !game || before === game || mode === 'off') continue
    if (mode === 'followed' && !followed.has(key)) continue
    launches.push({ key, name: f.name, game })
  }
  return launches
}

/** Titre et texte de la notification, regroupée si plusieurs amis se lancent en même temps. */
export function launchMessage(launches: readonly FriendLaunch[]): { title: string; body: string } {
  if (launches.length === 1)
    return { title: t('{ami} joue à {jeu}', { ami: launches[0].name, jeu: launches[0].game }), body: t('Clique pour ouvrir la liste de tes amis.') }
  return {
    title: tn(launches.length, '{n} ami vient de lancer un jeu', '{n} amis viennent de lancer un jeu'),
    body: launches.map((l) => t('{ami}\u00a0: {jeu}', { ami: l.name, jeu: l.game })).join(' · ')
  }
}

/** Surveille les amis Steam et Epic, même fenêtre fermée (zone de notification). */
export class FriendWatcher {
  private previous = new Map<string, string | null>()
  private notified = new Map<string, { game: string; at: number }>()
  private seen = new Set<'steam' | 'epic'>()
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(
    private readonly sources: { steam: () => Promise<FriendsResult>; epic: () => Promise<FriendsResult> },
    private readonly settings: () => { mode: FriendAlerts; followed: readonly string[] },
    private readonly show: (launches: FriendLaunch[]) => void,
    private readonly now = () => Date.now()
  ) {}

  start(): void {
    void this.check()
    this.timer = setInterval(() => void this.check(), CHECK_EVERY_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  async check(): Promise<void> {
    const { mode, followed } = this.settings()
    // Réglage coupé : on oublie tout, pour ne pas annoncer d'un coup les parties en cours à la réactivation.
    if (mode === 'off') {
      this.previous.clear()
      this.seen.clear()
      return
    }
    const follow = new Set(followed)
    const launches: FriendLaunch[] = []
    for (const platform of ['steam', 'epic'] as const) {
      let result: FriendsResult
      try {
        result = await this.sources[platform]()
      } catch {
        continue
      }
      if (result.state !== 'ok') continue
      const first = !this.seen.has(platform)
      this.seen.add(platform)
      launches.push(...detectLaunches(this.previous, result.friends, mode, follow, first))
    }
    const at = this.now()
    const fresh = launches.filter((l) => {
      const last = this.notified.get(l.key)
      return !last || last.game !== l.game || at - last.at > QUIET_MS
    })
    for (const l of fresh) this.notified.set(l.key, { game: l.game, at })
    if (fresh.length > 0) this.show(fresh)
  }
}
