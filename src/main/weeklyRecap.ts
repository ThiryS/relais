import { readFile, writeFile } from 'node:fs/promises'
import { language, t } from '@shared/i18n'
import type { PlayHistory } from '@shared/types'
import { dayKey } from './playHistory'

/** Le bilan part le dimanche à partir de 19 h. */
const RECAP_HOUR = 19
const CHECK_EVERY_MS = 15 * 60 * 1000

export interface WeekSummary {
  /** Temps total sur les 7 derniers jours (secondes). */
  total: number
  /** Jeux les plus joués, du plus joué au moins joué. */
  games: { gameId: string; seconds: number }[]
}

/** Temps de jeu des 7 derniers jours, aujourd'hui compris. */
export function weekSummary(history: PlayHistory, now: number): WeekSummary {
  const totals = new Map<string, number>()
  for (let i = 0; i < 7; i++) {
    const day = history.days[dayKey(now - i * 86_400_000)] ?? {}
    for (const [id, s] of Object.entries(day)) totals.set(id, (totals.get(id) ?? 0) + s)
  }
  const games = [...totals].map(([gameId, seconds]) => ({ gameId, seconds })).sort((a, b) => b.seconds - a.seconds)
  return { total: games.reduce((s, g) => s + g.seconds, 0), games }
}

/** « 12 h 30 », « 45 min ». */
export function hoursLabel(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return t('{m} min', { m: minutes })
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? t('{h} h {m}', { h, m: language() === 'en' ? String(m) : String(m).padStart(2, '0') }) : t('{h} h', { h })
}

/** Texte de la notification, ou `null` s'il n'y a rien à dire (moins de 10 minutes de jeu). */
export function recapMessage(summary: WeekSummary, name: (gameId: string) => string | null): { title: string; body: string } | null {
  if (summary.total < 600) return null
  const named = summary.games.map((g) => ({ ...g, name: name(g.gameId) })).filter((g) => g.name && g.seconds >= 300)
  const [first, second] = named
  const body = !first
    ? t('Ouvre Relais pour voir le détail.')
    : second
      ? t('Surtout {jeu} ({duree}), puis {jeu2} ({duree2}).', {
          jeu: first.name!,
          duree: hoursLabel(first.seconds),
          jeu2: second.name!,
          duree2: hoursLabel(second.seconds)
        })
      : t('Surtout {jeu} ({duree}).', { jeu: first.name!, duree: hoursLabel(first.seconds) })
  return { title: t('Ta semaine\u00a0: {duree} de jeu', { duree: hoursLabel(summary.total) }), body }
}

/** Faut-il envoyer le bilan maintenant ? Le dimanche soir, une seule fois par semaine. */
export function recapDue(now: number, lastSent: string | null): boolean {
  const d = new Date(now)
  return d.getDay() === 0 && d.getHours() >= RECAP_HOUR && lastSent !== dayKey(now)
}

/** Vérifie tous les quarts d'heure si le bilan du dimanche est à envoyer. */
export class WeeklyRecap {
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(
    private readonly file: string,
    private readonly enabled: () => boolean,
    private readonly history: () => Promise<PlayHistory>,
    private readonly name: (gameId: string) => string | null,
    private readonly send: (title: string, body: string) => void,
    private readonly now: () => number = Date.now
  ) {}

  start(): void {
    this.timer ??= setInterval(() => void this.check(), CHECK_EVERY_MS)
    void this.check()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  async check(): Promise<void> {
    if (!this.enabled()) return
    const now = this.now()
    const last = await readFile(this.file, 'utf8')
      .then((t) => (JSON.parse(t) as { last?: string }).last ?? null)
      .catch(() => null)
    if (!recapDue(now, last)) return
    await writeFile(this.file, JSON.stringify({ last: dayKey(now) }), 'utf8')
    const message = recapMessage(weekSummary(await this.history(), now), this.name)
    if (message) this.send(message.title, message.body)
  }
}
