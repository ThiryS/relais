import type { Game } from '@shared/types'

/**
 * Grande image de fond et logo : pour Steam, le cache local d'abord, puis le CDN de Steam ;
 * pour Epic, l'image horizontale de sa fiche ; pour Ubisoft Connect, ses propres fond et logo ; pour
 * un jeu Battle.net ou Ubisoft vendu aussi sur Steam, le CDN de Steam. Sans image de fond, la jaquette floutée prend le relais.
 */
export function heroArt(game: Game): { hero: string[]; logo: string[] } {
  const local = game.platform === 'steam'
  const appId = local ? game.id.split(':')[1] : (game.artAppId ?? null)
  const ownLogo = game.logo ? [game.logo] : []
  if (!appId || !/^\d+$/.test(appId)) return { hero: game.backdrop ? [game.backdrop] : [], logo: ownLogo }
  const cdn = `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appId}`
  // Le cache local de Steam ne sert que pour les jeux Steam eux-mêmes.
  return {
    // Le fond et le logo de la plateforme d'origine restent en secours (Ubisoft Connect).
    hero: [...(local ? [`jaquette://steam-hero/${appId}`] : []), `${cdn}/library_hero.jpg`, ...(game.backdrop ? [game.backdrop] : [])],
    logo: [...(local ? [`jaquette://steam-logo/${appId}`] : []), `${cdn}/logo.png`, ...ownLogo]
  }
}
