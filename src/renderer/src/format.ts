import { language, locale, t } from '@shared/i18n'

/** Un format `Intl` dans la langue de l'interface, recréé si la langue change. */
function localized<T>(make: (loc: string) => T): () => T {
  let loc = ''
  let value: T | undefined
  return () => {
    const current = locale()
    if (current !== loc || value === undefined) {
      loc = current
      value = make(current)
    }
    return value
  }
}

const sizeFormat = localized((loc) => new Intl.NumberFormat(loc, { maximumFractionDigits: 1 }))
const relative = localized((loc) => new Intl.RelativeTimeFormat(loc, { numeric: 'auto' }))
/** « 17:00 » en français, « 5:00 PM » en anglais. */
const hour = localized((loc) => new Intl.DateTimeFormat(loc, { hour: loc.startsWith('fr') ? '2-digit' : 'numeric', minute: '2-digit' }))
const weekdayFormat = localized((loc) => new Intl.DateTimeFormat(loc, { weekday: 'long' }))
const date = localized((loc) => new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'long' }))
const hoursFormat = localized((loc) => new Intl.NumberFormat(loc, { maximumFractionDigits: 0 }))

/** Taille en unités binaires, avec les libellés de Windows (Go, Mo en français ; GB, MB en anglais). */
export function formatSize(bytes: number | null): string | null {
  if (bytes === null) return null
  const units = language() === 'en' ? ['B', 'KB', 'MB', 'GB', 'TB'] : ['o', 'Ko', 'Mo', 'Go', 'To']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${sizeFormat().format(value)} ${units[unit]}`
}

/** Heures et minutes : « 3 h 05 » en français, « 3h 5m » en anglais. */
function hoursAndMinutes(h: number, m: number): string {
  return t('{h} h {m}', { h, m: language() === 'fr' ? String(m).padStart(2, '0') : m })
}

/**
 * Durée en minutes : « 45 min », « 3 h », « 3 h 05 » en français ; « 45 min », « 3h », « 3h 5m » en anglais
 * (même forme que les rappels de pause et le bilan de la semaine, côté main).
 */
export function formatHoursMinutes(minutes: number): string {
  if (minutes < 60) return t('{n} min', { n: minutes })
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? hoursAndMinutes(h, m) : t('{h} h', { h })
}

/** « 45 min », « 3 h », « 1 234 h ». `null` pour un jeu jamais lancé ou un temps inconnu. */
export function formatPlaytime(minutes: number | null): string | null {
  if (!minutes || minutes <= 0) return null
  if (minutes < 60) return t('{n} min', { n: minutes })
  return t('{h} h', { h: hoursFormat().format(Math.round(minutes / 60)) })
}

const DAY = 24 * 60 * 60 * 1000

/** « aujourd'hui », « hier », « il y a 5 jours », « il y a 3 mois »… */
export function formatLastPlayed(timestamp: number | null, now = Date.now()): string | null {
  if (timestamp === null) return null
  const days = Math.floor((startOfDay(now) - startOfDay(timestamp)) / DAY)
  if (days < 0) return null
  if (days < 7) return relative().format(-days, 'day')
  if (days < 30) return relative().format(-Math.floor(days / 7), 'week')
  if (days < 365) return relative().format(-Math.floor(days / 30), 'month')
  return relative().format(-Math.floor(days / 365), 'year')
}

export function formatTime(timestamp: number): string {
  return hour().format(timestamp)
}

function startOfDay(timestamp: number): number {
  const d = new Date(timestamp)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** « jusqu’à 17:00 aujourd’hui », « jusqu’à demain 17:00 », « jusqu’à jeudi 17:00 », « jusqu’au 2 janvier ». */
export function shortUntil(end: number, now = Date.now()): string {
  const days = Math.round((startOfDay(end) - startOfDay(now)) / DAY)
  const time = hour().format(end)
  if (days <= 0) return t('jusqu’à {time} aujourd’hui', { time })
  if (days === 1) return t('jusqu’à demain {time}', { time })
  if (days < 7) return t('jusqu’à {day} {time}', { day: weekdayFormat().format(end), time })
  return t('jusqu’au {date}', { date: date().format(end) })
}

/** « aujourd’hui à 17:00 », « demain à 17:00 », « lundi à 17:00 », « le 2 janvier ». */
export function shortFrom(start: number, now = Date.now()): string {
  const days = Math.round((startOfDay(start) - startOfDay(now)) / DAY)
  const time = hour().format(start)
  if (days <= 0) return t('aujourd’hui à {time}', { time })
  if (days === 1) return t('demain à {time}', { time })
  if (days < 7) return t('{day} à {time}', { day: weekdayFormat().format(start), time })
  return t('le {date}', { date: date().format(start) })
}

/** Durée d'une partie en cours : « 4 min », « 1 h 12 », « 3 h 05 ». */
export function formatElapsed(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000))
  if (minutes < 60) return t('{n} min', { n: Math.max(1, minutes) })
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  // « 2 h 00 » en français ; « 2h » plutôt que « 2h 0m » en anglais.
  return m || language() === 'fr' ? hoursAndMinutes(h, m) : t('{h} h', { h })
}

/** Durée mesurée en secondes : « 45 min », « 3 h 20 », « 12 h ». */
export function formatSeconds(seconds: number): string {
  return formatHoursMinutes(Math.round(seconds / 60))
}

/** « 1 décembre » s'écrit « 1er décembre » : corrige une date formatée par Intl (en français seulement). */
export function firstOfMonth(text: string): string {
  if (language() !== 'fr') return text
  return text.replace(/(^|\s)1(?= \p{L})/u, '$11er')
}
