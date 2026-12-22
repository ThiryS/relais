import type { Game, GameStatus, PlayHistory, RobotAccessory } from '@shared/types'
import { locale, t, tn } from '@shared/i18n'

/** Accessoires du robot, gagnés par paliers. */
export type AccessoryId = RobotAccessory
/** Un accessoire par emplacement : la tête, le cou, les mains (la manette du mode télé). */
export type Slot = 'tete' | 'cou' | 'mains'

export interface Accessory {
  id: AccessoryId
  /** Avec l'article : « la casquette ». */
  readonly name: string
  /** Seul, avec une majuscule : « Casquette ». */
  readonly label: string
  slot: Slot
  /** Comment le gagner. */
  readonly goal: string
}

export const ACCESSORIES: readonly Accessory[] = [
  {
    id: 'casque',
    slot: 'tete',
    get name() {
      return t('le casque audio')
    },
    get label() {
      return t('Casque audio')
    },
    get goal() {
      return t('7 journées de jeu mesurées par Relais')
    }
  },
  {
    id: 'casquette',
    slot: 'tete',
    get name() {
      return t('la casquette')
    },
    get label() {
      return t('Casquette')
    },
    get goal() {
      return t('100 h de jeu')
    }
  },
  {
    id: 'echarpe',
    slot: 'cou',
    get name() {
      return t('l’écharpe')
    },
    get label() {
      return t('Écharpe')
    },
    get goal() {
      return t('Un jeu marqué « Fini »')
    }
  },
  {
    id: 'couronne',
    slot: 'tete',
    get name() {
      return t('la couronne')
    },
    get label() {
      return t('Couronne')
    },
    get goal() {
      return t('Un an avec Relais')
    }
  },
  {
    id: 'manette-or',
    slot: 'mains',
    get name() {
      return t('la manette dorée')
    },
    get label() {
      return t('Manette dorée')
    },
    get goal() {
      return t('1 000 h de jeu')
    }
  }
]

export const ACCESSORY_IDS: readonly AccessoryId[] = ACCESSORIES.map((a) => a.id)

/** Ce qui fait gagner les accessoires. */
export interface RobotProgress {
  /** Temps de jeu total, toutes plateformes (minutes). */
  playMinutes: number
  /** Journées où Relais a mesuré au moins 5 minutes de jeu. */
  playedDays: number
  /** Au moins un jeu marqué « Fini ». */
  finished: boolean
  /** Jours depuis le début des mesures de Relais. */
  relaisDays: number
}

const DAY_MS = 86_400_000

export function robotProgress(games: readonly Game[], status: Readonly<Record<string, GameStatus>>, history: PlayHistory, now = Date.now()): RobotProgress {
  return {
    playMinutes: games.reduce((sum, g) => sum + (g.playtimeMinutes ?? 0), 0),
    playedDays: Object.values(history.days).filter((day) => Object.values(day).some((s) => s >= 300)).length,
    finished: Object.values(status).includes('done'),
    relaisDays: Math.floor((now - history.since) / DAY_MS)
  }
}

/** Gagné ? Sinon, ce qu'il reste à faire (« encore 23 h »). */
export function accessoryState(id: AccessoryId, p: RobotProgress): { unlocked: boolean; remaining: string | null } {
  const left = (missing: number, unit: (n: number) => string): { unlocked: boolean; remaining: string | null } =>
    missing <= 0 ? { unlocked: true, remaining: null } : { unlocked: false, remaining: t('encore {left}', { left: unit(missing) }) }
  const hours = (n: number): string => t('{h} h', { h: new Intl.NumberFormat(locale()).format(Math.ceil(n)) })
  switch (id) {
    case 'casque':
      return left(7 - p.playedDays, (n) => tn(n, 'une journée', '{n} journées'))
    case 'casquette':
      return left(100 - p.playMinutes / 60, hours)
    case 'echarpe':
      return p.finished ? { unlocked: true, remaining: null } : { unlocked: false, remaining: null }
    case 'couronne':
      return left(365 - p.relaisDays, (n) => tn(n, 'un jour', '{n} jours'))
    case 'manette-or':
      return left(1000 - p.playMinutes / 60, hours)
  }
}

export function unlockedAccessories(p: RobotProgress): AccessoryId[] {
  return ACCESSORY_IDS.filter((id) => accessoryState(id, p).unlocked)
}

/** Met ou enlève un accessoire : il remplace celui qui occupait le même emplacement. */
export function toggleWear(worn: readonly AccessoryId[], id: AccessoryId): AccessoryId[] {
  if (worn.includes(id)) return worn.filter((w) => w !== id)
  const slot = ACCESSORIES.find((a) => a.id === id)!.slot
  return [...worn.filter((w) => ACCESSORIES.find((a) => a.id === w)?.slot !== slot), id]
}

/**
 * Accessoires gagnés depuis la dernière fois : à annoncer, et à mettre au robot si leur emplacement
 * est libre (le premier gagné l'emporte).
 */
export function newAccessories(unlocked: readonly AccessoryId[], seen: readonly string[], worn: readonly AccessoryId[]): { fresh: AccessoryId[]; worn: AccessoryId[] } {
  const fresh = unlocked.filter((id) => !seen.includes(id))
  let next = [...worn]
  for (const id of fresh) {
    const slot = ACCESSORIES.find((a) => a.id === id)!.slot
    if (!next.some((w) => ACCESSORIES.find((a) => a.id === w)?.slot === slot)) next = [...next, id]
  }
  return { fresh, worn: next }
}

/** « la casquette et l’écharpe » */
export function listNames(ids: readonly AccessoryId[]): string {
  const names = ids.map((id) => ACCESSORIES.find((a) => a.id === id)!.name)
  return names.length > 1 ? t('{list} et {last}', { list: names.slice(0, -1).join(', '), last: names.at(-1)! }) : (names[0] ?? '')
}
