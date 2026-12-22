import { t } from '@shared/i18n'
import type { Game, WishlistItem } from '@shared/types'
import { heroArt } from './art'

/** Une bande-annonce à passer pendant la veille du mode télé. */
export interface SaverClip {
  /** Identifiant de la boutique Steam, d'où vient la bande-annonce. */
  appId: string
  name: string
  /** Image affichée le temps que la vidéo démarre. */
  hero: string[]
  /** D'où vient le jeu : un favori, ou la liste de souhaits (avec sa promotion du moment). */
  origin: 'favori' | 'souhait'
  discount: number
}

/** Identifiant Steam d'un jeu : le sien pour Steam, celui de sa version Steam pour Battle.net ou Epic. */
export function steamAppId(game: Game): string | null {
  const id = game.platform === 'steam' ? game.id.split(':')[1] : (game.artAppId ?? null)
  return id && /^\d+$/.test(id) ? id : null
}

/**
 * Favoris puis liste de souhaits, mélangés ensemble, sans doublon ni jeu masqué. Seuls les jeux
 * présents sur la boutique Steam ont une bande-annonce à proposer.
 */
export function saverClips(
  games: readonly Game[],
  favorites: readonly string[],
  hidden: ReadonlySet<string>,
  wishlist: readonly WishlistItem[],
  random: () => number = Math.random
): SaverClip[] {
  const byId = new Map(games.map((g) => [g.id, g]))
  const clips: SaverClip[] = []
  const seen = new Set<string>()
  for (const id of favorites) {
    const game = byId.get(id)
    const appId = game && !hidden.has(game.id) ? steamAppId(game) : null
    if (!game || !appId || seen.has(appId)) continue
    seen.add(appId)
    clips.push({ appId, name: game.name, hero: heroArt(game).hero, origin: 'favori', discount: 0 })
  }
  for (const item of wishlist) {
    if (!/^\d+$/.test(item.appId) || seen.has(item.appId)) continue
    seen.add(item.appId)
    const cdn = `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${item.appId}`
    clips.push({ appId: item.appId, name: item.name, hero: [`${cdn}/library_hero.jpg`], origin: 'souhait', discount: item.discount })
  }
  // Mélange de Fisher-Yates : chaque veille a son propre ordre.
  for (let i = clips.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[clips[i], clips[j]] = [clips[j], clips[i]]
  }
  return clips
}

/** Petite ligne sous le nom du jeu. */
export function clipLabel(clip: SaverClip): string {
  if (clip.origin === 'favori') return t('Dans tes favoris')
  return clip.discount > 0 ? t('Dans ta liste de souhaits · −{n} %', { n: clip.discount }) : t('Dans ta liste de souhaits')
}
