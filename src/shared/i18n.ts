import { EN } from './locales/en'

/**
 * Langue de l'interface. Le français est la langue du code : chaque texte s'écrit en français dans `t('…')`,
 * et ce texte sert de clé au dictionnaire anglais (`locales/en/*.ts`). Un texte sans traduction reste en
 * français ; le test `i18n.test.ts` vérifie qu'il n'en manque aucun.
 */
export type Language = 'fr' | 'en'
/** Choix des réglages : la langue de Windows, ou une langue imposée. */
export type LanguageChoice = 'auto' | Language
export const LANGUAGE_CHOICES: readonly LanguageChoice[] = ['auto', 'fr', 'en']

let current: Language = 'fr'

/** Langue retenue : celle choisie, sinon le français si Windows est en français, l'anglais pour tout le reste. */
export function resolveLanguage(choice: LanguageChoice, systemLocale: string): Language {
  if (choice === 'fr' || choice === 'en') return choice
  return /^fr\b/i.test(systemLocale) ? 'fr' : 'en'
}

export function setLanguage(language: Language): void {
  current = language
}

export function language(): Language {
  return current
}

/** Locale pour `Intl` (dates, nombres, tri) selon la langue de l'interface. */
export function locale(): string {
  return current === 'en' ? 'en-US' : 'fr-FR'
}

type Vars = Record<string, string | number>

/**
 * Traduit un texte écrit en français. Les variables s'écrivent `{nom}` dans le texte et sont remplacées
 * après la traduction : `t('{n} jeux installés', { n })`.
 */
export function t(fr: string, vars?: Vars): string {
  const text = current === 'en' ? (EN[fr] ?? fr) : fr
  return vars ? text.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all)) : text
}

/** Singulier ou pluriel selon `n` (les deux formes passent par `t`). `{n}` est remplacé par le nombre. */
export function tn(n: number, one: string, many: string, vars?: Vars): string {
  const plural = current === 'en' ? n !== 1 : Math.abs(n) >= 2
  return t(plural ? many : one, { n, ...vars })
}
