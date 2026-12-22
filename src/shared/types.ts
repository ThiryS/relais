import { t, type LanguageChoice } from './i18n'
export type Platform = 'steam' | 'epic' | 'battlenet' | 'ubisoft'

export const PLATFORMS: readonly Platform[] = ['steam', 'epic', 'battlenet', 'ubisoft']

export const PLATFORM_LABELS: Record<Platform, string> = {
  steam: 'Steam',
  epic: 'Epic Games',
  battlenet: 'Battle.net',
  ubisoft: 'Ubisoft Connect'
}

/** Un jeu tel que l'interface l'affiche. Les détails de lancement restent dans le processus principal. */
export interface Game {
  /** Identifiant unique dans l'application, par exemple `steam:730`. */
  id: string
  platform: Platform
  name: string
  /** Le jeu est installé sur ce PC (sinon il est seulement possédé). */
  installed: boolean
  installPath: string | null
  /** Taille sur le disque en octets, `null` tant qu'elle n'est pas connue. */
  sizeBytes: number | null
  /** Date de dernière partie (ms depuis l'époque Unix), `null` si inconnue. */
  lastPlayed: number | null
  /** Temps de jeu total en minutes, `null` si la plateforme ne le donne pas. */
  playtimeMinutes: number | null
  /** Temps de jeu des deux dernières semaines, en minutes. */
  playtimeRecentMinutes: number | null
  /** Jaquette verticale (format 2:3). */
  artwork: string | null
  /** Jaquette de secours, essayée si la première ne se charge pas. */
  artworkFallback: string | null
  /** Icône de l'exécutable (data URL), utilisée quand il n'y a pas de jaquette. */
  icon: string | null
  /** Une mise à jour attend d'être téléchargée ou installée (Steam). */
  updatePending?: boolean
  /** Grande image horizontale pour l'affiche de l'accueil (Epic). */
  backdrop?: string | null
  /** Jeu d'une autre plateforme vendu aussi sur Steam : ses images (fond, logo) viennent de la boutique Steam. */
  artAppId?: string | null
  /** Logo du jeu, quand la plateforme en donne un (Ubisoft Connect). */
  logo?: string | null
  /** Installé par Lutris (Linux) : sa taille n'est pas mesurée, son dossier étant le préfixe Wine partagé. */
  viaLutris?: boolean
}

/** Collection de jeux créée par l'utilisateur (« VR », « Coop »…). */
export interface Collection {
  id: string
  name: string
  /** Identifiants des jeux, dans l'ordre d'ajout. */
  games: string[]
}

/** Informations en ligne sur un jeu Steam, pour l'affiche de l'accueil. */
export interface GameDetails {
  /** Dernière annonce officielle du jeu sur Steam. */
  news: { title: string; date: number } | null
  /** Bande-annonce (flux HLS de la boutique Steam). */
  trailer: string | null
  /** Succès débloqués, si la clé Steam est enregistrée et que le jeu en a. */
  achievements: { unlocked: number; total: number } | null
}

/** État de la connexion en ligne d'une plateforme (compte, API). */
export type OnlineStatus =
  | { state: 'not-configured' }
  | { state: 'ok'; ownedCount: number; fetchedAt: number; stale: boolean; warning: string | null }
  | { state: 'error'; error: string }

export interface PlatformStatus {
  /** Le launcher est installé sur ce PC. */
  detected: boolean
  /** Nombre de jeux installés. */
  gameCount: number
  /** Message lisible si la lecture a échoué. */
  error: string | null
  /** `null` pour les plateformes sans connexion en ligne. */
  online: OnlineStatus | null
}

export interface Library {
  games: Game[]
  platforms: Record<Platform, PlatformStatus>
  scannedAt: number
}

/** Jeu en cours sur ce PC. */
export interface NowPlayingEntry {
  gameId: string
  /** Moment où l'application l'a repéré (ms). */
  since: number
}

/** Temps de jeu mesuré par l'application, par jour (AAAA-MM-JJ) puis par jeu, en secondes. */
export interface PlayHistory {
  /** Début de la mesure (ms). */
  since: number
  days: Record<string, Record<string, number>>
}

/** Jeu offert par Epic Games, en cours ou annoncé. */
export interface EpicFreeGame {
  id: string
  title: string
  /** Jaquette (format vertical si Epic en donne une). */
  image: string | null
  /** Page du jeu sur la boutique Epic. */
  url: string
  /** Début et fin de l'offre (ms). */
  start: number
  end: number
  /** L'offre a commencé. */
  current: boolean
}

/** Un disque qui contient des jeux installés. */
export interface DriveInfo {
  /** Racine, par exemple `G:\`. */
  root: string
  totalBytes: number
  freeBytes: number
}

/** Changement d'un jeu après coup : taille mesurée, temps de jeu mesuré. */
export interface GameUpdate {
  gameId: string
  changes: Partial<Pick<Game, 'sizeBytes' | 'playtimeMinutes' | 'lastPlayed' | 'artwork' | 'artworkFallback' | 'artAppId'>>
}

export type LaunchResult = { ok: true } | { ok: false; error: string }

export type SortKey = 'name' | 'lastPlayed' | 'playtime' | 'size'
export const SORT_KEYS: readonly SortKey[] = ['name', 'lastPlayed', 'playtime', 'size']

export type PlatformFilter = Platform | 'all'

export type ShowFilter = 'all' | 'installed'
export const SHOW_FILTERS: readonly ShowFilter[] = ['all', 'installed']

/** Choix de l'utilisateur, conservés d'une session à l'autre. */
export interface Preferences {
  favorites: string[]
  sort: SortKey
  platform: PlatformFilter
  show: ShowFilter
  /** Ouvrir l'application (dans la zone de notification) à l'ouverture de session Windows. */
  startWithWindows: boolean
  /** Fermer la fenêtre garde l'application dans la zone de notification (mesure du temps de jeu). */
  closeToTray: boolean
  /** Le message « l'application continue dans la zone de notification » a déjà été montré. */
  trayHintShown: boolean
  /** Dernière rubrique ouverte. */
  view: AppView
  /** Jeux (ou logiciels) masqués de la bibliothèque. */
  hidden: string[]
  /** Lanceur rapide ouvert par Ctrl+Alt+Espace. */
  quickLauncher: boolean
  /** Notification quand Epic offre un nouveau jeu. */
  notifyEpicFree: boolean
  /** Notification quand Steam finit d'installer ou de mettre à jour un jeu. */
  downloadAlerts: boolean
  /** « Précédemment dans… » au lancement d'un jeu délaissé. */
  previously: boolean
  /** Bandeau des jeux gratuits Epic fermé pour cette sélection (identifiants réunis). */
  epicFreeDismissed: string
  /** Notification quand un ami lance un jeu : tous, seulement ceux suivis, ou aucun. */
  friendAlerts: FriendAlerts
  /** Amis suivis (identifiants `steam:…` ou `epic:…`). */
  followedFriends: string[]
  /** Collections de jeux créées par l'utilisateur. */
  collections: Collection[]
  /** Bande-annonce muette sur l'affiche de l'accueil après quelques secondes. */
  heroTrailers: boolean
  /** Suivi de chaque jeu : à faire, en cours, fini, abandonné. */
  gameStatus: Record<string, GameStatus>
  /** Note personnelle par jeu. */
  gameNotes: Record<string, string>
  /** Notification du bilan de la semaine, le dimanche soir. */
  weeklyRecap: boolean
  /** Notification quand un jeu de la liste de souhaits Steam passe en solde. */
  wishlistAlerts: boolean
  /** Le robot Relais sur l'accueil. */
  mascot: boolean
  /** Habillage en verre translucide (façon « Liquid Glass »), sur le bureau et en mode télé. */
  glass: boolean
  /** Accessoires que porte le robot (un par emplacement). */
  robotWear: RobotAccessory[]
  /** Accessoires déjà annoncés : un nouveau palier n'est annoncé qu'une fois. */
  robotSeen: RobotAccessory[]
  /** Rappel de pause après ce nombre de minutes de jeu d'affilée (0 : jamais). */
  breakReminder: number
  /** Date (ms) à laquelle chaque jeu a été marqué « Fini », pour le bilan de l'année. */
  finishedAt: Record<string, number>
  /** Année dont le bilan a été fermé sur l'accueil. */
  yearRecapDismissed: number
  /** Petits sons de navigation dans le mode télé. */
  tvSounds: boolean
  /** Ouverture automatique du mode télé. */
  tvAuto: TvAuto
  /** Écran de veille du mode télé : minutes sans bouton avant qu'il s'affiche (0 : jamais). */
  tvSaver: number
  /** Contenu de la veille : images des jeux, ou bandes-annonces des favoris et de la liste de souhaits. */
  tvSaverMode: TvSaverMode
  /** Son des bandes-annonces pendant la veille. */
  tvSaverSound: boolean
  /** Page « Mon profil » : identité, apparence et vitrines. */
  profile: ProfileSettings
  /** Langue de l'interface : celle de Windows, le français ou l'anglais. */
  language: LanguageChoice
}

/** Vitrines du profil, chacune une fois au plus, dans l'ordre choisi. */
export const SHOWCASE_KINDS = ['favori', 'stats', 'activite', 'vitrine', 'plus-joues', 'badges', 'captures', 'finis', 'collection', 'comptes', 'apropos'] as const
export type ShowcaseKind = (typeof SHOWCASE_KINDS)[number]

/** Couleurs d'accent du profil. */
export const PROFILE_ACCENTS = ['relais', 'braise', 'ocean', 'foret', 'amethyste', 'rubis', 'or', 'glace'] as const
export type ProfileAccent = (typeof PROFILE_ACCENTS)[number]

/**
 * Image du profil : l'avatar Steam (animé s'il l'est sur Steam), le robot Relais, la jaquette d'un jeu, les initiales,
 * ou un fichier choisi (image, GIF ou vidéo), copié dans le dossier de Relais.
 */
export type ProfileAvatar = { kind: 'steam' } | { kind: 'robot' } | { kind: 'initiales' } | { kind: 'jeu'; gameId: string } | { kind: 'fichier'; file: string }

/** Fond du profil : l'image d'un jeu, le fond (souvent animé) équipé sur Steam, ou un fichier choisi. */
export type ProfileBackdropKind = 'jeu' | 'steam' | 'fichier'
export const PROFILE_BACKDROP_KINDS: readonly ProfileBackdropKind[] = ['jeu', 'steam', 'fichier']

/** Fichier du profil copié par Relais : `avatar-…` ou `fond-…`, servi à `jaquette://profil/<nom>`. */
export const PROFILE_MEDIA_NAME = /^(avatar|fond)-[a-z0-9]{1,20}\.(png|jpe?g|gif|webp|avif|apng|mp4|webm)$/
export type ProfileMediaSlot = 'avatar' | 'fond'
export type PickMediaResult = { ok: true; file: string } | { ok: false; error: string } | null
/** Vidéo d'après l'extension du fichier. */
export function isVideoFile(name: string): boolean {
  return /\.(mp4|webm)$/i.test(name)
}

export const PROFILE_LIMITS = { name: 32, tagline: 80, about: 1000, shelf: 8, captures: 6 } as const

export interface ProfileSettings {
  /** Pseudo ; vide : celui de Steam, sinon d'Epic. */
  name: string
  /** Phrase sous le pseudo. */
  tagline: string
  about: string
  avatar: ProfileAvatar
  /** Jeu dont l'image sert de fond ; null : le jeu favori, sinon le plus joué. */
  background: string | null
  backdrop: ProfileBackdropKind
  /** Fichier du fond, quand `backdrop` vaut « fichier ». */
  backdropFile: string | null
  /** Cadre d'avatar équipé sur Steam, par-dessus l'image de profil. */
  avatarFrame: boolean
  accent: ProfileAccent
  /** Badge affiché à côté du niveau ; null : le plus élevé. */
  featuredBadge: string | null
  showcases: ShowcaseKind[]
  /** Jeu favori ; null : le plus joué. */
  favoriteGame: string | null
  /** Vitrine de jeux ; vide : les favoris. */
  shelf: string[]
  /** Captures mises en avant ; vide : les plus récentes. */
  captures: string[]
  /** Collection mise en avant. */
  collection: string | null
}

export const DEFAULT_PROFILE: ProfileSettings = {
  name: '',
  tagline: '',
  about: '',
  avatar: { kind: 'steam' },
  background: null,
  backdrop: 'jeu',
  backdropFile: null,
  avatarFrame: true,
  accent: 'relais',
  featuredBadge: null,
  showcases: ['favori', 'stats', 'activite', 'vitrine', 'badges', 'captures'],
  favoriteGame: null,
  shelf: [],
  captures: [],
  collection: null
}

/** Profil Steam public : niveau, ancienneté, badges. */
export interface SteamProfile {
  personaName: string
  avatar: string | null
  /** Création du compte (ms), si le profil la montre. */
  memberSince: number | null
  level: number | null
  /** Expérience acquise dans le niveau actuel, et demandée pour le suivant. */
  levelXp: number | null
  levelXpNeeded: number | null
  badgeCount: number | null
  /** Code pays ISO (« FR »), s'il est renseigné. */
  country: string | null
  /** Objets de la boutique des points Steam équipés sur le profil. */
  items: SteamProfileItems
}

export interface SteamProfileItems {
  /** Fond du profil : image, et vidéo s'il est animé. */
  background: { name: string; image: string; webm: string | null; mp4: string | null } | null
  /** Avatar animé : GIF, et image fixe. */
  animatedAvatar: { name: string; image: string; still: string | null } | null
  /** Cadre d'avatar (PNG, parfois animé). */
  frame: { name: string; image: string } | null
}

export type SteamProfileResult = { state: 'not-configured' } | { state: 'ok'; profile: SteamProfile } | { state: 'error'; error: string }

/** Quand ouvrir le mode télé tout seul : jamais, à chaque ouverture de Relais, ou dès qu'une manette s'allume. */
/** Accessoires du robot, gagnés par paliers (voir renderer/src/wardrobe.ts). */
export const ROBOT_ACCESSORIES = ['casque', 'casquette', 'echarpe', 'couronne', 'manette-or'] as const
export type RobotAccessory = (typeof ROBOT_ACCESSORIES)[number]

export type TvAuto = 'jamais' | 'demarrage' | 'manette'
export const TV_AUTO_CHOICES: readonly TvAuto[] = ['jamais', 'demarrage', 'manette']
export const TV_SAVER_CHOICES: readonly number[] = [0, 5, 10, 20]
export type TvSaverMode = 'images' | 'videos'
export const TV_SAVER_MODES: readonly TvSaverMode[] = ['images', 'videos']

/** Durées proposées pour le rappel de pause, en minutes (0 : jamais). */
export const BREAK_REMINDER_CHOICES: readonly number[] = [0, 60, 90, 120, 180]

/** Capture d'écran trouvée sur ce PC. Le fichier reste côté processus principal : l'interface n'a que l'identifiant. */
/** Résumé du journal de l'application, pour les réglages. */
export interface LogInfo {
  path: string
  /** Erreurs notées ces 7 derniers jours. */
  errorsThisWeek: number
  last: { at: number; source: string; message: string } | null
}

export interface CaptureItem {
  /** Empreinte du chemin ; image : `jaquette://capture/<id>`, miniature : `jaquette://capture-mini/<id>`. */
  id: string
  /** Jeu reconnu, sinon null. */
  gameId: string | null
  /** Nom affiché quand le jeu n'est pas dans la bibliothèque (titre de la fenêtre pour la Game Bar). */
  label: string | null
  /** Date de la capture (ms). */
  takenAt: number
  source: CaptureSource
}

export type CaptureSource = 'steam' | 'gamebar' | 'ubisoft' | 'jeu'
/** Libellés lus au moment de l'affichage (getters) : ils suivent la langue de l'interface. */
export const CAPTURE_SOURCE_LABELS: Record<CaptureSource, string> = {
  steam: 'Steam',
  gamebar: 'Xbox Game Bar',
  ubisoft: 'Ubisoft Connect',
  get jeu() {
    return t('Dossier du jeu')
  }
}

/** Fiche d'un jeu Steam : boutique, actualités et succès détaillés. */
export interface GamePageInfo {
  description: string | null
  genres: string[]
  developers: string[]
  releaseDate: string | null
  screenshots: { thumb: string; full: string }[]
  dlcCount: number
  /** Dernières annonces ; `openGameNews(id, index)` ouvre l'une d'elles. */
  news: { title: string; date: number }[]
  /** Succès un par un (null sans clé Steam, ou pour un jeu sans succès). */
  achievements: AchievementInfo[] | null
  /** Les succès demandent la clé API Steam, qui n'est pas enregistrée. */
  achievementsNeedKey: boolean
}

export interface AchievementInfo {
  name: string
  description: string | null
  icon: string | null
  unlocked: boolean
  unlockedAt: number | null
}

/** Jeu de la liste de souhaits Steam, avec son prix du moment. */
export interface WishlistItem {
  appId: string
  name: string
  /** Jaquette verticale de la boutique. */
  art: string | null
  /** Prix actuel (« 20,29 € »), null si gratuit ou pas encore en vente. */
  price: string | null
  /** Prix avant réduction, s'il y en a une. */
  initialPrice: string | null
  discount: number
}

export type WishlistResult = { state: 'ok'; items: WishlistItem[]; fetchedAt: number } | { state: 'not-configured' } | { state: 'error'; error: string }

/** Jeux Steam en commun avec un ami. */
export type CommonGamesResult =
  | { state: 'ok'; games: { id: string; name: string }[]; theirCount: number }
  | { state: 'private' }
  | { state: 'not-configured' }
  | { state: 'error'; error: string }

/** Sauvegarde quotidienne des réglages et de l'historique. */
export interface BackupEntry {
  id: string
  /** Date d'écriture (ms). */
  at: number
  files: number
  /** Copie de l'état d'avant une restauration. */
  beforeRestore: boolean
}

export type GameStatus = 'todo' | 'playing' | 'done' | 'dropped'
export const GAME_STATUSES: readonly GameStatus[] = ['todo', 'playing', 'done', 'dropped']
/** Libellés lus au moment de l'affichage (getters) : ils suivent la langue de l'interface. */
export const GAME_STATUS_LABELS: Record<GameStatus, string> = {
  get todo() {
    return t('À faire')
  },
  get playing() {
    return t('En cours')
  },
  get done() {
    return t('Fini')
  },
  get dropped() {
    return t('Abandonné')
  }
}
/** Longueur maximale d'une note personnelle. */
export const NOTE_MAX = 2000

export type FriendAlerts = 'all' | 'followed' | 'off'
export const FRIEND_ALERTS: readonly FriendAlerts[] = ['all', 'followed', 'off']

export const DEFAULT_PREFERENCES: Preferences = {
  favorites: [],
  sort: 'name',
  platform: 'all',
  show: 'all',
  startWithWindows: false,
  closeToTray: true,
  trayHintShown: false,
  view: 'home',
  hidden: [],
  quickLauncher: true,
  notifyEpicFree: true,
  downloadAlerts: true,
  previously: true,
  epicFreeDismissed: '',
  friendAlerts: 'all',
  followedFriends: [],
  collections: [],
  heroTrailers: true,
  gameStatus: {},
  gameNotes: {},
  weeklyRecap: true,
  wishlistAlerts: true,
  mascot: true,
  glass: true,
  robotWear: [],
  robotSeen: [],
  breakReminder: 120,
  finishedAt: {},
  yearRecapDismissed: 0,
  tvSounds: true,
  tvAuto: 'jamais',
  tvSaver: 10,
  tvSaverMode: 'images',
  tvSaverSound: false,
  profile: DEFAULT_PROFILE,
  language: 'auto'
}

/** Informations sur l'application pour l'onglet « Général » des réglages. */
export interface AppInfo {
  version: string
  /** Version installée : le démarrage avec Windows n'est proposé que pour elle. */
  packaged: boolean
  /** Début de la mesure du temps de jeu Battle.net (ms), `null` si jamais mesuré. */
  playtimeSince: number | null
  /** Lanceur rapide : raccourci obtenu, ou pourquoi il n'y en a pas. */
  quickLauncher: QuickLauncherState
}

export type QuickLauncherState =
  | { state: 'ok'; shortcut: string }
  /** Tous les raccourcis proposés sont déjà pris par d'autres applications. */
  | { state: 'taken' }
  | { state: 'off' }

/** Compte Steam tel que l'interface le voit : la clé API n'en sort jamais. */
export interface SteamAccount {
  configured: boolean
  steamId: string | null
  personaName: string | null
  avatar: string | null
  /** SteamID du dernier utilisateur connecté au client Steam de ce PC, pour pré-remplir le formulaire. */
  detectedSteamId: string | null
  /** Le chiffrement Windows (DPAPI) est disponible pour protéger la clé. */
  encryptionAvailable: boolean
}

export interface SteamAccountInput {
  apiKey: string
  /** SteamID64, nom de profil personnalisé ou adresse du profil. */
  profile: string
}

export type SaveAccountResult = { ok: true; account: SteamAccount } | { ok: false; error: string }

export type FriendState = 'playing' | 'online' | 'away' | 'busy' | 'offline'

export interface Friend {
  id: string
  platform: Platform
  name: string
  avatar: string | null
  state: FriendState
  /** Nom du jeu en cours, si l'ami joue. */
  game: string | null
  /** Dernière connexion (ms), pour les amis hors ligne. */
  lastOnline: number | null
}

/** Identifiant d'un ami, commun à toutes les plateformes : « steam:7656… » (réglage des amis suivis). */
export function friendKey(f: Pick<Friend, 'platform' | 'id'>): string {
  return `${f.platform}:${f.id}`
}

export type FriendsResult =
  | { state: 'not-configured' }
  /** `notice` : remarque à afficher au-dessus de la liste (statut en ligne indisponible…). */
  | { state: 'ok'; friends: Friend[]; fetchedAt: number; notice: string | null }
  | { state: 'private' }
  | { state: 'error'; error: string }

/** Amis de chaque plateforme qui le permet. */
export interface FriendsOverview {
  steam: FriendsResult
  epic: FriendsResult
}

/** Compte Epic tel que l'interface le voit : les jetons n'en sortent jamais. */
export interface EpicAccount {
  configured: boolean
  accountId: string | null
  displayName: string | null
  encryptionAvailable: boolean
}

export type EpicLoginResult =
  | { ok: true; account: EpicAccount }
  | { ok: false; error: string }
  /** L'utilisateur a fermé la fenêtre de connexion. */
  | { ok: false; cancelled: true }

/**
 * Nom affiché de l'application. Le nom interne (productName) ne change pas : il fixe le dossier
 * des données (%APPDATA%), le dossier d'installation et la mise à jour automatique.
 */
export const APP_DISPLAY_NAME = 'Relais'

/** Rubrique affichée par l'application. */
export type AppView = 'home' | 'library' | 'captures' | 'stats' | 'profile'
export const APP_VIEWS: readonly AppView[] = ['home', 'library', 'captures', 'stats', 'profile']

/**
 * Mise à jour de l'application. La version installée surveille le dossier où sont construits les
 * installeurs (`release/`) ou, sur un autre PC, le site de téléchargement : une version plus récente
 * y est proposée, puis installée en silence.
 */
export type UpdateStatus =
  /** Version de développement : rien à mettre à jour. */
  | { state: 'unsupported' }
  | { state: 'none'; checkedAt: number }
  | { state: 'available'; version: string; date: string; size: number; notes: string[] }
  /** `progress` (0 à 1) pendant le téléchargement de l'installeur depuis le site. */
  | { state: 'installing'; version: string; progress?: number }
  | { state: 'error'; error: string }

/** Pages externes que l'interface a le droit d'ouvrir. */
export type ExternalPage = 'steam-api-key' | 'steam-privacy' | 'epic-login' | 'steam-downloads' | 'steam-profile'

export interface Api {
  /** Système de l'ordinateur (`process.platform`). */
  platform: 'win32' | 'linux' | 'darwin'
  getPreferences(): Promise<Preferences>
  setPreferences(changes: Partial<Preferences>): Promise<Preferences>
  getAppInfo(): Promise<AppInfo>
  getLibrary(): Promise<Library>
  launchGame(gameId: string): Promise<LaunchResult>
  openBattlenetFriends(): Promise<LaunchResult>
  /** Ouvre Ubisoft Connect (sa liste d'amis n'est lisible par aucune autre application). */
  openUbisoftConnect(): Promise<LaunchResult>
  /** Ouvre le dossier d'installation dans l'Explorateur. */
  openGameFolder(gameId: string): Promise<LaunchResult>
  /** Passe la main à la plateforme pour désinstaller (Steam demande confirmation ; Epic et Battle.net s'ouvrent). */
  uninstallGame(gameId: string): Promise<LaunchResult>
  onGameUpdate(callback: (update: GameUpdate) => void): () => void
  getSteamAccount(): Promise<SteamAccount>
  saveSteamAccount(input: SteamAccountInput): Promise<SaveAccountResult>
  removeSteamAccount(): Promise<SteamAccount>
  /** Niveau, badges et ancienneté du profil Steam relié (gardés une demi-heure). */
  getSteamProfile(force?: boolean): Promise<SteamProfileResult>
  /** Choisit une image, un GIF ou une vidéo pour le profil et le copie dans le dossier de Relais (null si annulé). */
  pickProfileMedia(slot: ProfileMediaSlot): Promise<PickMediaResult>
  getEpicAccount(): Promise<EpicAccount>
  /** Ouvre la page de connexion officielle d'Epic dans une fenêtre de l'application. */
  loginEpic(): Promise<EpicLoginResult>
  /** Connexion de secours : code copié depuis le navigateur. */
  loginEpicWithCode(code: string): Promise<EpicLoginResult>
  removeEpicAccount(): Promise<EpicAccount>
  getFriends(force?: boolean): Promise<FriendsOverview>
  /** Prévient quand la présence d'un ami change (Epic, en direct). */
  onFriendsChanged(callback: () => void): () => void
  openFriendChat(friendId: string): Promise<LaunchResult>
  openExternalPage(page: ExternalPage): Promise<void>
  /** Lanceur rapide : jeux installés et non masqués, les plus récents d'abord. */
  getLauncherGames(): Promise<Game[]>
  /** Lance depuis le lanceur rapide, qui se referme. */
  launchFromLauncher(gameId: string): Promise<LaunchResult>
  hideLauncher(): void
  /** Hauteur du contenu du lanceur, pour ajuster sa fenêtre. */
  resizeLauncher(height: number): void
  onLauncherShown(callback: () => void): () => void
  /** Une notification demande d'ouvrir une rubrique (ou le panneau des amis). */
  onShowView(callback: (view: AppView | 'friends') => void): () => void
  getEpicFreeGames(): Promise<EpicFreeGame[]>
  onEpicFreeChanged(callback: (games: EpicFreeGame[]) => void): () => void
  /** Ouvre la page du jeu offert sur la boutique Epic. */
  openEpicFreeGame(id: string): Promise<void>
  getPlayHistory(): Promise<PlayHistory>
  /** Disques qui contiennent des jeux installés, avec leur place libre. */
  getDrives(): Promise<DriveInfo[]>
  /** Jeux en cours sur ce PC (Steam, Epic, Battle.net). */
  getNowPlaying(): Promise<NowPlayingEntry[]>
  onNowPlayingChanged(callback: (entries: NowPlayingEntry[]) => void): () => void
  /** État de la mise à jour ; `force` relit le dossier des installeurs tout de suite. */
  getUpdate(force?: boolean): Promise<UpdateStatus>
  onUpdateChanged(callback: (status: UpdateStatus) => void): () => void
  /** Vérifie l'installeur, le lance en silence et ferme l'application, qui redémarre une fois à jour. */
  installUpdate(): Promise<LaunchResult>
  /** Actualités, bande-annonce et succès d'un jeu Steam (`null` pour les autres plateformes). */
  getGameDetails(gameId: string): Promise<GameDetails | null>
  /** Bande-annonce d'un jeu de la boutique Steam (flux HLS), même s'il n'est pas dans la bibliothèque. */
  getTrailer(appId: string): Promise<string | null>
  /** Ouvre une annonce du jeu (la plus récente par défaut), déjà lue par `getGameDetails` ou `getGamePage`. */
  openGameNews(gameId: string, index?: number): Promise<void>
  /** Fiche complète d'un jeu Steam (null pour les autres plateformes). */
  getGamePage(gameId: string): Promise<GamePageInfo | null>
  getWishlist(force?: boolean): Promise<WishlistResult>
  /** Ouvre la page du jeu dans la boutique Steam. */
  openStorePage(appId: string): Promise<void>
  getCommonGames(friendId: string): Promise<CommonGamesResult>
  listBackups(): Promise<BackupEntry[]>
  /** Remet une sauvegarde en place puis redémarre l'application. */
  restoreBackup(id: string): Promise<boolean>
  /** Couleur dominante d'une image de jeu (« #rrggbb »), assombrie pour servir de fond. */
  getArtColor(url: string): Promise<string | null>
  /** Ramène la fenêtre du jeu en cours au premier plan. */
  focusGame(gameId: string): Promise<LaunchResult>
  /** Plein écran de la fenêtre (mode grand écran). */
  setFullScreen(on: boolean): Promise<boolean>
  /** La fenêtre est-elle en plein écran (mode télé) ? Lu au chargement, par exemple après un changement de langue. */
  isFullScreen(): Promise<boolean>
  /** Ferme Relais pour de bon (menu du mode télé). */
  quitApp(): void
  onFullScreenChanged(callback: (on: boolean) => void): () => void
  /** Captures d'écran trouvées (Steam, Xbox Game Bar, dossiers des jeux), les plus récentes d'abord. */
  getCaptures(force?: boolean): Promise<CaptureItem[]>
  /** Montre la capture dans l'Explorateur. */
  showCapture(id: string): Promise<void>
  /** Copie l'image dans le presse-papiers. */
  copyCapture(id: string): Promise<boolean>
  /** Enregistre une zone de la fenêtre en image (bilan de l'année) ; null si annulé. */
  saveRecapImage(rect: { x: number; y: number; width: number; height: number }, year: number): Promise<string | null>
  getLogInfo(): Promise<LogInfo>
  /** Ouvre le journal dans l'éditeur de texte de Windows. */
  openLog(): Promise<void>
  /** Erreur de l'interface (plantage d'un écran), à noter dans le journal. */
  logError(message: string): void
  /** Recharge la page (écran de secours) : la page ne peut pas naviguer elle-même. */
  reloadWindow(): void
}
