import { existsSync } from 'node:fs'
import { parse } from 'node:path'
import { t } from '@shared/i18n'
import type { Game } from '@shared/types'
import type { LaunchSpec } from './platforms/types'

/**
 * Jeu installé dont le dossier a disparu : disque externe débranché ou dossier supprimé à la main.
 * Le launcher le croit encore installé ; on le dit clairement au lieu de le laisser échouer en silence.
 */
export function missingFolderError(game: Pick<Game, 'name' | 'installed' | 'installPath'>, exists: (path: string) => boolean = existsSync): string | null {
  if (!game.installed || !game.installPath || exists(game.installPath)) return null
  const root = parse(game.installPath).root
  if (root && !exists(root)) return t('Le disque {disque} de {jeu} est introuvable\u00a0: rebranche-le, puis réessaie.', { disque: root.replace(/\\$/, ''), jeu: game.name })
  return t('Le dossier de {jeu} est introuvable ({dossier})\u00a0: le jeu a peut-être été supprimé ou déplacé.', { jeu: game.name, dossier: game.installPath })
}

/** Ce qu'il faut dire quand Windows refuse d'ouvrir un launcher : le plus souvent, il a été désinstallé. */
export function launchError(spec: LaunchSpec, err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  if (spec.kind === 'uri') {
    if (spec.uri.startsWith('steam:')) return t('Steam n’a pas pu être ouvert. Est-il toujours installé sur ce PC\u202f?')
    if (spec.uri.startsWith('com.epicgames.launcher:')) return t('Le launcher Epic Games n’a pas pu être ouvert. Est-il toujours installé sur ce PC\u202f?')
    return process.platform === 'linux'
      ? t('Aucun programme n’ouvre ce lien ({erreur}). Le launcher du jeu (Steam, Heroic ou Lutris) est-il installé\u00a0?', { erreur: raw })
      : t('Windows n’a pas pu ouvrir le lien ({erreur}).', { erreur: raw })
  }
  if (/ENOENT/.test(raw)) return t('Programme introuvable ({programme})\u00a0: le launcher a peut-être été désinstallé ou déplacé. Actualise la bibliothèque.', { programme: spec.exe })
  if (/EACCES|EPERM/.test(raw))
    return process.platform === 'linux' ? t('Le système a refusé de lancer {programme}.', { programme: spec.exe }) : t('Windows a refusé de lancer {programme}.', { programme: spec.exe })
  return raw
}
