import { language, t } from '@shared/i18n'
import type { NowPlayingEntry } from '@shared/types'

/**
 * Rappels de pause dus : un par palier atteint (2 h, 4 h, 6 h… pour un réglage de 120 min).
 * `reminded` garde, par session de jeu (jeu + heure de début), le dernier palier rappelé.
 */
export function breaksDue(entries: readonly NowPlayingEntry[], now: number, minutes: number, reminded: Map<string, number>): { gameId: string; minutes: number }[] {
  const due: { gameId: string; minutes: number }[] = []
  const live = new Set<string>()
  for (const e of entries) {
    const key = `${e.gameId}@${e.since}`
    live.add(key)
    if (minutes <= 0) continue
    const step = Math.floor((now - e.since) / (minutes * 60_000))
    if (step >= 1 && step > (reminded.get(key) ?? 0)) {
      reminded.set(key, step)
      due.push({ gameId: e.gameId, minutes: step * minutes })
    }
  }
  // Les sessions terminées sont oubliées.
  for (const key of [...reminded.keys()]) if (!live.has(key)) reminded.delete(key)
  return due
}

/** « 2 h », « 1 h 30 ». */
export function sessionLabel(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h === 0 ? t('{m} min', { m }) : m ? t('{h} h {m}', { h, m: language() === 'en' ? String(m) : String(m).padStart(2, '0') }) : t('{h} h', { h })
}

/** Conseils de pause, dans la langue de l'interface (lus au moment du rappel). */
function tips(): string[] {
  return [
    t('Lève-toi, étire-toi et bois un verre d’eau.'),
    t('Regarde au loin quelques secondes\u00a0: tes yeux te diront merci.'),
    t('Une petite marche jusqu’à la cuisine\u202f?'),
    t('Relâche les épaules et fais quelques pas.')
  ]
}

export function breakMessage(gameName: string, minutes: number, index: number): { title: string; body: string } {
  const list = tips()
  return {
    title: t('{duree} sur {jeu}', { duree: sessionLabel(minutes), jeu: gameName }),
    body: t('Une petite pause\u202f? {conseil}', { conseil: list[index % list.length] })
  }
}
