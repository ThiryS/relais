/**
 * Points d'accès non officiels d'Epic Games, tels que les utilisent les launchers
 * alternatifs Legendary et Heroic. Epic peut les modifier sans prévenir.
 */

/** Identifiant public du client « launcher » d'Epic, celui que Legendary utilise aussi. */
export const LAUNCHER_CLIENT_ID = '34a02cf8f4414e29b15921876da36f9a'
const LAUNCHER_CLIENT_SECRET = 'daafbccc737745039dffe53d94fc76cf'
export const LAUNCHER_BASIC_AUTH = `basic ${Buffer.from(`${LAUNCHER_CLIENT_ID}:${LAUNCHER_CLIENT_SECRET}`).toString('base64')}`

/** Epic refuse (403) les requêtes qui ne se présentent pas comme son launcher. */
export const LAUNCHER_USER_AGENT = 'UELauncher/17.0.0-37584166+++Portal+Release-Live Windows/10.0.26300.1.256.64bit'

export const OAUTH_HOST = 'https://account-public-service-prod03.ol.epicgames.com'
export const LIBRARY_HOST = 'https://library-service.live.use1a.on.epicgames.com'
export const CATALOG_HOST = 'https://catalog-public-service-prod06.ol.epicgames.com'
export const FRIENDS_HOST = 'https://friends-public-service-prod.ol.epicgames.com'

export const XMPP_URL = 'wss://xmpp-service-prod.ol.epicgames.com//'
export const XMPP_DOMAIN = 'prod.ol.epicgames.com'

/** Page de connexion officielle d'Epic ; à la fin, elle affiche un code d'autorisation en JSON. */
export const LOGIN_REDIRECT_URL = `https://www.epicgames.com/id/api/redirect?clientId=${LAUNCHER_CLIENT_ID}&responseType=code`
export const LOGIN_URL = `https://www.epicgames.com/id/login?redirectUrl=${encodeURIComponent(LOGIN_REDIRECT_URL)}`
