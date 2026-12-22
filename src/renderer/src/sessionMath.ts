import type { PlayHistory } from '@shared/types'
import { t } from '@shared/i18n'
import { formatHoursMinutes } from './format'
import { localDay } from './gameTracking'

/** Une journée de jeu plus courte (lancement pour vérifier une mise à jour…) ne compte pas comme une session. */
const MIN_SESSION_S = 5 * 60
/** Il faut au moins ce nombre de journées de jeu pour estimer la durée habituelle. */
const MIN_DAYS = 2

/** Durées proposées dans « À quoi on joue ? », en minutes (0 : sans limite). */
export const TIME_BUDGETS: readonly { minutes: number; label: string }[] = [
  {
    minutes: 0,
    get label() {
      return t('Sans limite')
    }
  },
  {
    minutes: 20,
    get label() {
      return formatSession(20)
    }
  },
  {
    minutes: 45,
    get label() {
      return formatSession(45)
    }
  },
  {
    minutes: 90,
    get label() {
      return formatSession(90)
    }
  }
]

/**
 * Durée habituelle d'une session, par jeu, en minutes : la médiane des journées de jeu mesurées par
 * Relais. Une journée vaut une session : approximation honnête (on joue rarement deux fois au même jeu
 * dans la journée), et sans relevé plus fin à conserver.
 */
export function typicalSessions(history: PlayHistory): Map<string, number> {
  const days = new Map<string, number[]>()
  for (const day of Object.values(history.days)) {
    for (const [gameId, seconds] of Object.entries(day)) {
      if (seconds < MIN_SESSION_S) continue
      const list = days.get(gameId) ?? []
      list.push(seconds)
      days.set(gameId, list)
    }
  }
  const typical = new Map<string, number>()
  for (const [gameId, list] of days) {
    if (list.length < MIN_DAYS) continue
    list.sort((a, b) => a - b)
    const mid = Math.floor(list.length / 2)
    const median = list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2
    typical.set(gameId, Math.round(median / 60))
  }
  return typical
}

/** Le jeu tient dans le temps disponible (10 % de marge) ; inconnu tant que Relais n'a pas assez mesuré. */
export function fitsIn(gameId: string, budgetMinutes: number, typical: ReadonlyMap<string, number>): boolean {
  if (budgetMinutes <= 0) return true
  const minutes = typical.get(gameId)
  return minutes !== undefined && minutes <= budgetMinutes * 1.1
}

/** « 40 min », « 1 h 15 » : durée courte, lisible. */
export function formatSession(minutes: number): string {
  if (minutes < 60) return formatHoursMinutes(minutes)
  const h = Math.floor(minutes / 60)
  const m = Math.round((minutes % 60) / 5) * 5
  return formatHoursMinutes(h * 60 + m)
}

/** Dernière journée de jeu mesurée pour ce jeu : date (début de journée locale) et durée en secondes. */
export function lastSession(history: PlayHistory, gameId: string): { day: string; seconds: number } | null {
  const days = Object.keys(history.days)
    .filter((d) => (history.days[d][gameId] ?? 0) > 0)
    .sort()
  const day = days.at(-1)
  return day ? { day, seconds: history.days[day][gameId] } : null
}

/** « Précédemment dans… » : seulement pour un jeu délaissé depuis au moins ce nombre de jours. */
export const RECAP_AFTER_DAYS = 14

export function needsRecap(lastPlayed: number | null, now = Date.now()): boolean {
  return lastPlayed !== null && now - lastPlayed >= RECAP_AFTER_DAYS * 24 * 60 * 60 * 1000
}

/** Succès débloqués le jour donné, du plus récent au plus ancien. */
export function unlockedOn<T extends { unlocked: boolean; unlockedAt: number | null }>(achievements: readonly T[], day: string): T[] {
  return achievements.filter((a) => a.unlocked && a.unlockedAt !== null && localDay(a.unlockedAt) === day).sort((a, b) => b.unlockedAt! - a.unlockedAt!)
}
