import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_PREFERENCES,
  PLATFORM_LABELS,
  friendKey,
  type EpicAccount,
  type Friend,
  type FriendsOverview,
  type Game,
  type Platform,
  type Library,
  type PlatformFilter,
  APP_DISPLAY_NAME,
  type AppView,
  type Collection,
  type GameStatus,
  type Preferences,
  type PlayHistory,
  type ShowFilter,
  type SortKey,
  type NowPlayingEntry,
  type SteamAccount
} from '@shared/types'
import { SettingsModal, type SettingsTab } from './Settings'
import { FriendsPanel } from './FriendsPanel'
import { selectionKey, useEpicFreeGames } from './EpicFree'
import { HomeView } from './Home'
import { CollectionsModal } from './Collections'
import { GamePage } from './GamePage'
import { TvMode } from './TvMode'
import { Previously } from './Previously'
import { RobotWearContext } from './RobotWear'
import { listNames, newAccessories, robotProgress, unlockedAccessories } from './wardrobe'
import { needsRecap } from './sessionMath'
import { CapturesView } from './Captures'
import { Picker } from './Picker'
import { YearRecap } from './YearRecap'
import { recapSeason, recapYear } from './recapMath'
import { Mascot } from './Mascot'
import { CommandPalette, type PaletteAction } from './CommandPalette'
import { useGamepad } from './gamepad'
import logoUrl from './assets/logo.png'
import { GameGrid } from './GameGrid'
import { GameMenu, uninstallHint, type MenuState } from './GameMenu'
import { Toolbar } from './Toolbar'
import { UpdateBadge, UpdateModal, useUpdate } from './Update'
import { StatsView } from './Stats'
import { ProfileButton, ProfileView } from './Profile'
import { GlassAmbient, useGlassClass } from './Glass'
import { buildView, matches, type SectionKey } from './filter'
import { formatTime } from './format'
import { locale, t, tn } from '@shared/i18n'

type Toast = { id: number; kind: 'info' | 'error'; text: string }

function sectionTitle(key: SectionKey): string {
  switch (key) {
    case 'favorites':
      return t('Favoris')
    case 'installed':
      return t('Installés')
    case 'notInstalled':
      return t('Non installés')
  }
}

/** Plateformes avec une connexion en ligne (compte). */
type OnlinePlatform = 'steam' | 'epic'
const ONLINE_PLATFORMS: readonly OnlinePlatform[] = ['steam', 'epic']

/** Les amis sont rafraîchis toutes les minutes tant que l'application est ouverte. */
const FRIENDS_REFRESH_MS = 60_000

export function App(): React.JSX.Element {
  const [library, setLibrary] = useState<Library | null>(null)
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFERENCES)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const update = useUpdate()
  const [updateOpen, setUpdateOpen] = useState(false)
  const [nowPlaying, setNowPlaying] = useState<NowPlayingEntry[]>([])
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [showHidden, setShowHidden] = useState(false)
  /** L'accueil défile : la barre de titre, posée sur l'affiche, prend un fond. */
  const [homeScrolled, setHomeScrolled] = useState(false)
  const [collectionsFor, setCollectionsFor] = useState<Game | null>(null)
  /** Fiche de jeu ouverte (identifiant : la fiche suit les changements de la bibliothèque). */
  const [pageId, setPageId] = useState<string | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [recapOpen, setRecapOpen] = useState(false)
  /** Jeu choisi dans la rubrique Captures (« autres » : captures sans jeu reconnu). */
  const [captureFilter, setCaptureFilter] = useState<string | null>(null)
  /** Mode télé : plein écran et interface à part, pensée pour le canapé et la manette. */
  const [bigScreen, setBigScreen] = useState(false)
  /** Les préférences enregistrées sont arrivées (et pas seulement les valeurs par défaut). */
  const [prefsReady, setPrefsReady] = useState(false)
  /** « Précédemment dans… » : le jeu délaissé qu'on vient de relancer. */
  const [recapGame, setRecapGame] = useState<Game | null>(null)
  const closeRecapCard = useCallback(() => setRecapGame(null), [])
  const epicFree = useEpicFreeGames()
  const [launching, setLaunching] = useState<Set<string>>(new Set())
  const [account, setAccount] = useState<SteamAccount | null>(null)
  const [epicAccount, setEpicAccount] = useState<EpicAccount | null>(null)
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null)
  const [friendsOpen, setFriendsOpen] = useState(false)
  const [friends, setFriends] = useState<FriendsOverview | null>(null)
  const [friendsLoading, setFriendsLoading] = useState(false)
  const [hiddenBanners, setHiddenBanners] = useState<Set<OnlinePlatform>>(new Set())
  const toastTimer = useRef<number | undefined>(undefined)
  const searchRef = useRef<HTMLInputElement>(null)

  const showToast = useCallback((kind: Toast['kind'], text: string) => {
    window.clearTimeout(toastTimer.current)
    setToast({ id: Date.now(), kind, text })
    toastTimer.current = window.setTimeout(() => setToast(null), kind === 'error' ? 6000 : 3500)
  }, [])

  const refresh = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      setLibrary(await window.api.getLibrary())
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  const loadFriends = useCallback(async (force = false) => {
    setFriendsLoading(true)
    try {
      setFriends(await window.api.getFriends(force))
    } finally {
      setFriendsLoading(false)
    }
  }, [])

  useEffect(() => {
    void window.api.getPreferences().then((p) => {
      setPrefs(p)
      setPrefsReady(true)
    })
    void window.api.getSteamAccount().then(setAccount)
    void window.api.getEpicAccount().then(setEpicAccount)
    void refresh()
    void loadFriends()
    return window.api.onGameUpdate(({ gameId, changes }) =>
      setLibrary((lib) =>
        lib ? { ...lib, games: lib.games.map((g) => (g.id === gameId ? { ...g, ...changes } : g)) } : lib
      )
    )
  }, [refresh, loadFriends])

  // Clic sur une notification : la rubrique concernée s'ouvre.
  useEffect(
    () =>
      window.api.onShowView((v) => {
        if (v === 'friends') setFriendsOpen(true)
        else setPrefs((p) => ({ ...p, view: v }))
      }),
    []
  )

  useEffect(() => window.api.onFullScreenChanged(setBigScreen), [])
  // Page rechargée en plein écran (changement de langue) : le mode télé reprend.
  useEffect(() => {
    void window.api.isFullScreen().then((on) => on && setBigScreen(true))
  }, [])

  // Mode télé automatique : à l'ouverture de Relais, ou dès qu'une manette s'allume.
  const autoTvChecked = useRef(false)
  useEffect(() => {
    if (!prefsReady || autoTvChecked.current) return
    autoTvChecked.current = true
    const padOn = (): boolean => [...navigator.getGamepads()].some((p) => p?.connected)
    if (prefs.tvAuto === 'jamais' || (prefs.tvAuto === 'manette' && !padOn())) return
    // Relais ouvert au démarrage de Windows reste caché : le mode télé attend que la fenêtre apparaisse.
    const enter = (): void => {
      if (document.visibilityState !== 'visible') return
      document.removeEventListener('visibilitychange', enter)
      void window.api.setFullScreen(true)
    }
    document.addEventListener('visibilitychange', enter)
    enter()
  }, [prefsReady, prefs.tvAuto])
  useEffect(() => {
    if (prefs.tvAuto !== 'manette') return
    const onPad = (): void => {
      if (document.visibilityState === 'visible' && document.hasFocus() && !document.documentElement.classList.contains('grand-ecran')) void window.api.setFullScreen(true)
    }
    window.addEventListener('gamepadconnected', onPad)
    return () => window.removeEventListener('gamepadconnected', onPad)
  }, [prefs.tvAuto])
  useEffect(() => {
    document.documentElement.classList.toggle('grand-ecran', bigScreen)
  }, [bigScreen])

  useEffect(() => {
    void window.api.getNowPlaying().then(setNowPlaying)
    return window.api.onNowPlayingChanged(setNowPlaying)
  }, [])
  const playing = useMemo(() => new Set(nowPlaying.map((e) => e.gameId)), [nowPlaying])
  useGlassClass(prefs.glass)

  const anyAccount = !!account?.configured || !!epicAccount?.configured
  useEffect(() => {
    if (!anyAccount) return
    const timer = window.setInterval(() => void loadFriends(), FRIENDS_REFRESH_MS)
    // La présence Epic arrive en direct : la liste est relue dès qu'un ami change de statut.
    const unsubscribe = window.api.onFriendsChanged(() => void loadFriends())
    return () => {
      window.clearInterval(timer)
      unsubscribe()
    }
  }, [anyAccount, loadFriends])

  // Ctrl+F place le curseur dans la recherche, comme dans un navigateur.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // Ctrl+K : recherche universelle, d'où que l'on soit (sauf par-dessus une autre fenêtre).
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!document.querySelector('.overlay:not(.overlay--palette), .menu-layer')) setPaletteOpen((v) => !v)
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      }
      if (e.key === 'F11') {
        e.preventDefault()
        toggleBigScreen.current()
      }
      // Échap quitte le mode télé quand rien d'autre n'est ouvert.
      if (e.key === 'Escape' && document.documentElement.classList.contains('grand-ecran') && !document.querySelector('.overlay, .menu-layer, .drawer, .tv-layer')) {
        void window.api.setFullScreen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const updatePrefs = useCallback((changes: Partial<Preferences>) => {
    setPrefs((p) => ({ ...p, ...changes }))
    // Une autre langue : la page se recharge, car des textes sont calculés une fois pour toutes au chargement.
    void window.api.setPreferences(changes).then((next) => (changes.language ? window.api.reloadWindow() : setPrefs(next)))
  }, [])

  // Accessoires du robot : les paliers se vérifient quand la bibliothèque ou le suivi changent.
  const [playHistory, setPlayHistory] = useState<PlayHistory | null>(null)
  useEffect(() => {
    void window.api.getPlayHistory().then(setPlayHistory)
  }, [library])
  const robotState = useMemo(
    () => (playHistory && library ? robotProgress(library.games, prefs.gameStatus, playHistory) : null),
    [playHistory, library, prefs.gameStatus]
  )
  const robotUnlocked = useMemo(() => (robotState ? unlockedAccessories(robotState) : null), [robotState])
  /** Ce que le robot porte vraiment : jamais un accessoire pas (ou plus) gagné. */
  const robotWorn = useMemo(
    () => (robotUnlocked ? prefs.robotWear.filter((a) => robotUnlocked.includes(a)) : prefs.robotWear),
    [prefs.robotWear, robotUnlocked]
  )
  useEffect(() => {
    if (!prefsReady || !robotUnlocked) return
    const { fresh, worn } = newAccessories(robotUnlocked, prefs.robotSeen, prefs.robotWear)
    if (fresh.length === 0) return
    updatePrefs({ robotSeen: [...prefs.robotSeen, ...fresh], robotWear: worn })
    showToast('info', t('Le robot a gagné {items} ! Sa tenue se change dans Réglages › Général.', { items: listNames(fresh) }))
  }, [robotUnlocked, prefsReady])

  const toggleBigScreen = useRef(() => {})
  toggleBigScreen.current = () => {
    const next = !bigScreen
    void window.api.setFullScreen(next)
    if (next) updatePrefs({ view: 'home' })
  }

  useGamepad({
    onBack: () => {
      if (paletteOpen) setPaletteOpen(false)
      else if (document.querySelector('.overlay, .menu-layer, .viewer')) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      else if (friendsOpen) setFriendsOpen(false)
      else updatePrefs({ view: 'home' })
    },
    onTab: (step) => {
      const views: AppView[] = ['home', 'library', 'captures', 'stats', 'profile']
      const i = views.indexOf(prefs.view)
      updatePrefs({ view: views[(i + step + views.length) % views.length] })
    },
    onToggleBigScreen: () => toggleBigScreen.current()
  })

  const favorites = useMemo(() => new Set(prefs.favorites), [prefs.favorites])

  /** Amène la carte d'un jeu à l'écran, en levant les filtres qui la cacheraient. */
  const showGame = useCallback(
    (gameId: string) => {
      setQuery('')
      updatePrefs({ view: 'library', platform: 'all', show: 'all' })
      // Deux images : le temps que la bibliothèque s'affiche avec les filtres levés.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const card = document.querySelector<HTMLElement>(`[data-game-id="${CSS.escape(gameId)}"]`)
          if (!card) return
          card.scrollIntoView({ block: 'center', behavior: 'smooth' })
          card.classList.remove('card--flash')
          void card.offsetWidth
          card.classList.add('card--flash')
        })
      )
    },
    [updatePrefs]
  )

  const toggleFavorite = useCallback(
    (game: Game) => {
      const next = favorites.has(game.id) ? prefs.favorites.filter((id) => id !== game.id) : [...prefs.favorites, game.id]
      updatePrefs({ favorites: next })
    },
    [favorites, prefs.favorites, updatePrefs]
  )

  // Un filtre enregistré sur une plateforme désinstallée depuis ne doit pas tout masquer.
  const platform: PlatformFilter =
    prefs.platform !== 'all' && library && !library.platforms[prefs.platform].detected ? 'all' : prefs.platform

  // Les jeux masqués sortent de la bibliothèque (compteurs compris) et vont dans leur propre section.
  const hidden = useMemo(() => new Set(prefs.hidden), [prefs.hidden])
  const shown = useMemo(
    () => (library ? { ...library, games: library.games.filter((g) => !hidden.has(g.id)) } : null),
    [library, hidden]
  )
  const hiddenGames = useMemo(
    () =>
      (library?.games ?? [])
        .filter((g) => hidden.has(g.id) && (platform === 'all' || g.platform === platform) && matches(g.name, query))
        .sort((a, b) => a.name.localeCompare(b.name, locale())),
    [library, hidden, platform, query]
  )

  const view = useMemo(
    () => buildView(shown?.games ?? [], { query, platform, show: prefs.show, sort: prefs.sort, favorites }),
    [shown, query, platform, prefs.show, prefs.sort, favorites]
  )

  const launch = useCallback(
    async (game: Game) => {
      if (launching.has(game.id)) return
      setLaunching((s) => new Set(s).add(game.id))
      const result = await window.api.launchGame(game.id)
      if (result.ok && game.installed && prefs.previously && needsRecap(game.lastPlayed)) setRecapGame(game)
      if (result.ok)
        showToast(
          'info',
          game.installed
            ? t('Lancement de {name}…', { name: game.name })
            : t('Ouverture de l’installation de {name} dans {platform}…', { name: game.name, platform: PLATFORM_LABELS[game.platform] })
        )
      else showToast('error', t('{name} n’a pas pu être ouvert : {error}', { name: game.name, error: result.error }))
      // Évite les doubles lancements pendant que le launcher démarre.
      window.setTimeout(
        () =>
          setLaunching((s) => {
            const next = new Set(s)
            next.delete(game.id)
            return next
          }),
        4000
      )
    },
    [launching, showToast, prefs.previously]
  )

  const openUbisoft = useCallback(async () => {
    const result = await window.api.openUbisoftConnect()
    if (result.ok) showToast('info', t('Ouverture d’Ubisoft Connect…'))
    else showToast('error', result.error)
  }, [showToast])

  const openBattlenet = useCallback(async () => {
    const result = await window.api.openBattlenetFriends()
    if (result.ok) showToast('info', t('Ouverture de Battle.net…'))
    else showToast('error', result.error)
  }, [showToast])

  const chat = useCallback(
    async (friend: Friend) => {
      const result = await window.api.openFriendChat(friend.id)
      if (result.ok) showToast('info', t('Ouverture de la discussion avec {name} dans Steam…', { name: friend.name }))
      else showToast('error', result.error)
    },
    [showToast]
  )

  const afterAccountChange = useCallback(
    (platform: OnlinePlatform) => {
      setHiddenBanners((s) => {
        const next = new Set(s)
        next.delete(platform)
        return next
      })
      void refresh()
      void loadFriends(true)
    },
    [refresh, loadFriends]
  )
  const steamChanged = useCallback(
    (next: SteamAccount) => {
      setAccount(next)
      afterAccountChange('steam')
    },
    [afterAccountChange]
  )
  const epicChanged = useCallback(
    (next: EpicAccount) => {
      setEpicAccount(next)
      afterAccountChange('epic')
    },
    [afterAccountChange]
  )
  const hideBanner = useCallback((platform: OnlinePlatform) => setHiddenBanners((s) => new Set(s).add(platform)), [])

  const clearFilters = useCallback(() => {
    setQuery('')
    updatePrefs({ platform: 'all', show: 'all' })
  }, [updatePrefs])

  const closeSettings = useCallback(() => setSettingsTab(null), [])
  const closeFriends = useCallback(() => setFriendsOpen(false), [])

  const total = shown?.games.length ?? 0
  const installedCount = shown?.games.filter((g) => g.installed).length ?? 0
  const filtered = !!query.trim() || platform !== 'all'
  const onlineFriends = friends
    ? [friends.steam, friends.epic].reduce((n, r) => n + (r.state === 'ok' ? r.friends.filter((f) => f.state !== 'offline').length : 0), 0)
    : 0
  const connectedCount = (account?.configured ? 1 : 0) + (epicAccount?.configured ? 1 : 0)
  /** Plateformes installées sur ce PC dont le compte reste à connecter (bandeau non masqué). */
  const toConnect = library
    ? ONLINE_PLATFORMS.filter(
        (p) => !hiddenBanners.has(p) && library.platforms[p].detected && library.platforms[p].online?.state === 'not-configured'
      )
    : []
  const openMenu = useCallback((game: Game, x: number, y: number) => setMenu({ game, x, y }), [])
  const closeMenu = useCallback(() => setMenu(null), [])
  const toggleHidden = useCallback(
    (game: Game) => {
      const isHidden = hidden.has(game.id)
      updatePrefs({ hidden: isHidden ? prefs.hidden.filter((id) => id !== game.id) : [...prefs.hidden, game.id] })
      showToast(
        'info',
        isHidden
          ? t('{name} est de retour dans la bibliothèque.', { name: game.name })
          : t('{name} est masqué. Il reste en bas de la bibliothèque, dans « Masqués ».', { name: game.name })
      )
    },
    [hidden, prefs.hidden, updatePrefs, showToast]
  )
  const openFolder = useCallback(
    async (game: Game) => {
      const result = await window.api.openGameFolder(game.id)
      if (!result.ok) showToast('error', result.error)
    },
    [showToast]
  )
  const uninstall = useCallback(
    async (game: Game) => {
      const result = await window.api.uninstallGame(game.id)
      showToast(result.ok ? 'info' : 'error', result.ok ? uninstallHint(game) : result.error)
    },
    [showToast]
  )
  const cardProps = { favorites, launching, playing, onLaunch: launch, onToggleFavorite: toggleFavorite, onContextMenu: openMenu }
  const focusGame = useCallback(
    async (game: Game) => {
      const result = await window.api.focusGame(game.id)
      if (!result.ok) showToast('error', t('{name} : {error}', { name: game.name, error: result.error }))
    },
    [showToast]
  )
  const setCollections = useCallback((collections: Collection[]) => updatePrefs({ collections }), [updatePrefs])
  const openPage = useCallback((game: Game) => setPageId(game.id), [])
  const closePage = useCallback(() => setPageId(null), [])
  const pageGame = pageId ? (library?.games.find((g) => g.id === pageId) ?? null) : null
  // Les mises à jour partent de l'état le plus récent : deux changements rapprochés ne s'écrasent pas.
  const setStatus = useCallback((game: Game, status: GameStatus | null) => {
    setPrefs((p) => {
      const gameStatus = { ...p.gameStatus }
      if (status) gameStatus[game.id] = status
      else delete gameStatus[game.id]
      // La date de fin nourrit le bilan de l'année ; elle part si le jeu n'est plus « Fini ».
      const finishedAt = { ...p.finishedAt }
      if (status === 'done') finishedAt[game.id] = p.gameStatus[game.id] === 'done' ? (p.finishedAt[game.id] ?? Date.now()) : Date.now()
      else delete finishedAt[game.id]
      void window.api.setPreferences({ gameStatus, finishedAt })
      return { ...p, gameStatus, finishedAt }
    })
  }, [])
  const setNote = useCallback((game: Game, note: string) => {
    setPrefs((p) => {
      if ((p.gameNotes[game.id] ?? '') === note) return p
      const gameNotes = { ...p.gameNotes }
      if (note) gameNotes[game.id] = note
      else delete gameNotes[game.id]
      void window.api.setPreferences({ gameNotes })
      return { ...p, gameNotes }
    })
  }, [])
  const epicFreeShown = epicFree.length > 0 && prefs.epicFreeDismissed !== selectionKey(epicFree) ? epicFree : null
  const openSettings = useCallback(
    () => setSettingsTab(!account?.configured ? 'steam' : !epicAccount?.configured ? 'epic' : 'general'),
    [account, epicAccount]
  )

  const paletteActions = useMemo<PaletteAction[]>(
    () => [
      { id: 'home', label: t('Accueil'), keywords: t('rubrique'), hint: t('Rubrique'), run: () => updatePrefs({ view: 'home' }) },
      { id: 'library', label: t('Bibliothèque'), keywords: t('rubrique jeux tous'), hint: t('Rubrique'), run: () => updatePrefs({ view: 'library' }) },
      { id: 'stats', label: t('Statistiques'), keywords: t('rubrique temps de jeu semaine'), hint: t('Rubrique'), run: () => updatePrefs({ view: 'stats' }) },
      { id: 'captures', label: t('Captures'), keywords: t('rubrique captures d’écran screenshots images galerie'), hint: t('Rubrique'), run: () => updatePrefs({ view: 'captures' }) },
      { id: 'profile', label: t('Mon profil'), keywords: t('rubrique profil pseudo avatar badges niveau vitrine personnaliser'), hint: t('Rubrique'), run: () => updatePrefs({ view: 'profile' }) },
      { id: 'pick', label: t('À quoi jouer ? Tirer un jeu au sort'), keywords: t('tirage au sort hasard aléatoire roulette'), run: () => setPickerOpen(true) },
      { id: 'recap', label: t('Bilan de l’année {year}', { year: recapYear(Date.now()) }), keywords: t('récap wrapped année rétrospective'), run: () => setRecapOpen(true) },
      { id: 'friends', label: t('Amis'), keywords: t('en ligne discussion'), run: () => setFriendsOpen(true) },
      { id: 'settings', label: t('Réglages'), keywords: t('options paramètres préférences'), run: () => setSettingsTab('general') },
      { id: 'backups', label: t('Restaurer une sauvegarde'), keywords: t('sauvegardes réglages'), hint: t('Réglages'), run: () => setSettingsTab('general') },
      { id: 'steam', label: t('Compte Steam'), keywords: t('clé api connexion'), hint: t('Réglages'), run: () => setSettingsTab('steam') },
      { id: 'epic', label: t('Compte Epic Games'), keywords: t('connexion'), hint: t('Réglages'), run: () => setSettingsTab('epic') },
      { id: 'big', label: bigScreen ? t('Quitter le mode télé') : t('Mode télé'), keywords: t('grand écran manette plein écran tv big picture canapé'), hint: 'F11', run: () => toggleBigScreen.current() },
      { id: 'refresh', label: t('Actualiser la bibliothèque'), keywords: t('recharger rechercher jeux'), run: () => void refresh() },
      { id: 'update', label: t('Rechercher une mise à jour'), keywords: t('version nouveautés'), run: () => setUpdateOpen(true) }
    ],
    [bigScreen, refresh, updatePrefs]
  )

  const subtitle = !library
    ? t('Recherche des jeux…')
    : [
        filtered ? tn(view.count, '{n} jeu affiché', '{n} jeux affichés') : null,
        total > installedCount
          ? tn(installedCount, '{total} jeux possédés, dont {n} installé', '{total} jeux possédés, dont {n} installés', { total })
          : tn(installedCount, '{n} jeu installé', '{n} jeux installés'),
        t('actualisée à {time}', { time: formatTime(library.scannedAt) })
      ]
        .filter(Boolean)
        .join(' · ')

  return (
    <RobotWearContext.Provider value={robotWorn}>
    <div className={`app${prefs.view === 'home' ? ' app--home' : ''}`}>
      {prefs.glass && <GlassAmbient games={library?.games ?? []} playing={playing} />}
      {bigScreen ? (
        <TvMode
          games={library?.games ?? []}
          hidden={hidden}
          favorites={favorites}
          favoriteOrder={prefs.favorites}
          status={prefs.gameStatus}
          collections={prefs.collections}
          playing={playing}
          launching={launching}
          onlineFriends={onlineFriends}
          sounds={prefs.tvSounds}
          saverMinutes={prefs.tvSaver}
          saverMode={prefs.tvSaverMode}
          saverSound={prefs.tvSaverSound}
          recapYear={recapYear(Date.now())}
          prefs={prefs}
          onPrefsChange={updatePrefs}
          onLaunch={launch}
          onFocusGame={focusGame}
          onOpenPage={openPage}
          onToggleFavorite={toggleFavorite}
          onCollections={setCollectionsFor}
          onStatusChange={setStatus}
          onPick={() => setPickerOpen(true)}
          onFriends={() => setFriendsOpen(true)}
          onRecap={() => setRecapOpen(true)}
          onSettings={() => setSettingsTab('general')}
          onExit={() => void window.api.setFullScreen(false)}
          onQuit={() => window.api.quitApp()}
        />
      ) : (
        <>
      <div className={`titlebar${prefs.view === 'home' ? ` titlebar--overlay${homeScrolled ? ' titlebar--scrolled' : ''}` : ''}`}>
        <AppLogo />
        <span className="titlebar__name">{APP_DISPLAY_NAME}</span>
        <nav className="titlebar__nav" aria-label={t('Rubriques')}>
          {(
            [
              ['home', t('Accueil')],
              ['library', t('Bibliothèque')],
              ['captures', t('Captures')],
              ['stats', t('Statistiques')]
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`titlebar__tab${prefs.view === id ? ' titlebar__tab--active' : ''}`}
              aria-current={prefs.view === id ? 'page' : undefined}
              onClick={() => updatePrefs({ view: id })}
            >
              {label}
            </button>
          ))}
        </nav>
        <span className="titlebar__spacer" />
        <NowPlayingBadge entries={nowPlaying.filter((e) => !hidden.has(e.gameId))} games={library?.games ?? []} onShow={showGame} />
        <UpdateBadge status={update.status} onOpen={() => setUpdateOpen(true)} />
        <div className="titlebar__tools">
          <button
            type="button"
            className="titlebar__tool"
            onClick={() => setPickerOpen(true)}
            aria-label={t('À quoi jouer ? Tirer un jeu au sort')}
            title={t('À quoi jouer ? Tirer un jeu au sort')}
          >
            <DiceIcon />
          </button>
          <button
            type="button"
            className="titlebar__tool"
            onClick={() => setPaletteOpen(true)}
            aria-label={t('Rechercher un jeu ou une action')}
            title={t('Rechercher un jeu ou une action (Ctrl+K)')}
          >
            <SearchIcon />
          </button>
          <button
            type="button"
            className={`titlebar__tool${bigScreen ? ' titlebar__tool--on' : ''}`}
            onClick={() => toggleBigScreen.current()}
            aria-pressed={bigScreen}
            aria-label={t('Mode télé')}
            title={t('Mode télé : plein écran, pour le canapé et la manette (F11)')}
          >
            <BigScreenIcon on={bigScreen} />
          </button>
          <button
            type="button"
            className="titlebar__tool"
            onClick={() => setFriendsOpen(true)}
            aria-label={onlineFriends > 0 ? tn(onlineFriends, 'Amis, {n} connecté', 'Amis, {n} connectés') : t('Amis')}
            title={onlineFriends > 0 ? tn(onlineFriends, 'Amis · {n} connecté', 'Amis · {n} connectés') : t('Amis')}
          >
            <FriendsIcon />
            {onlineFriends > 0 && <span className="titlebar__tool-count">{onlineFriends}</span>}
          </button>
          <ProfileButton
            settings={prefs.profile}
            steamName={account?.personaName ?? null}
            steamAvatar={account?.avatar ?? null}
            epicName={epicAccount?.displayName ?? null}
            active={prefs.view === 'profile'}
            onClick={() => updatePrefs({ view: 'profile' })}
          />
          <button
            type="button"
            className="titlebar__tool"
            onClick={openSettings}
            aria-label={t('Réglages')}
            title={t('Réglages · comptes connectés : {n} sur 2', { n: connectedCount })}
          >
            <SettingsIcon />
            {connectedCount < 2 && <span className="titlebar__tool-dot" aria-hidden />}
          </button>
        </div>
      </div>
      {prefs.view === 'home' ? (
        <HomeView
          games={shown?.games ?? []}
          favorites={favorites}
          playing={playing}
          launching={launching}
          epicFree={epicFreeShown}
          onDismissEpicFree={() => updatePrefs({ epicFreeDismissed: selectionKey(epicFree) })}
          toConnect={toConnect.map((p) => PLATFORM_LABELS[p])}
          onConnect={() => setSettingsTab(toConnect[0])}
          onLaunch={launch}
          onToggleFavorite={toggleFavorite}
          onContextMenu={openMenu}
          onOpenView={(v) => updatePrefs({ view: v })}
          onScrolledChange={setHomeScrolled}
          nowPlaying={nowPlaying}
          collections={prefs.collections}
          trailers={prefs.heroTrailers}
          onFocusGame={focusGame}
          gameStatus={prefs.gameStatus}
          onOpenPage={openPage}
          mascot={prefs.mascot ? <Mascot size={58} excited={launching.size > 0} /> : undefined}
          onPick={() => setPickerOpen(true)}
          recapYear={recapSeason(Date.now()) && prefs.yearRecapDismissed !== recapYear(Date.now()) ? recapYear(Date.now()) : null}
          onOpenRecap={() => setRecapOpen(true)}
          onDismissRecap={() => updatePrefs({ yearRecapDismissed: recapYear(Date.now()) })}
        />
      ) : prefs.view === 'captures' ? (
        <CapturesView
          games={library?.games ?? []}
          gameFilter={captureFilter}
          onGameFilterChange={setCaptureFilter}
          onOpenPage={openPage}
          mascot={prefs.mascot ? <Mascot size={88} className="mascot--center" says={t('Rien à montrer pour l’instant…')} /> : null}
        />
      ) : prefs.view === 'profile' ? (
        <ProfileView
          games={shown?.games ?? []}
          settings={prefs.profile}
          collections={prefs.collections}
          gameStatus={prefs.gameStatus}
          finishedAt={prefs.finishedAt}
          favorites={favorites}
          onChange={(profile) => updatePrefs({ profile })}
          onOpenPage={openPage}
          onLaunch={launch}
          onOpenCaptures={() => updatePrefs({ view: 'captures' })}
          onOpenSettings={() => setSettingsTab('steam')}
        />
      ) : prefs.view === 'stats' ? (
        <StatsView
          games={library?.games ?? []}
          hidden={hidden}
          onShowGame={showGame}
          onOpenFolder={openFolder}
          onUninstall={uninstall}
          recapYear={recapYear(Date.now())}
          onOpenRecap={() => setRecapOpen(true)}
        />
      ) : (
        <>
      <header className="topbar">
        <div className="topbar__title">
          <h1>{t('Bibliothèque')}</h1>
          <p className="topbar__subtitle">{subtitle}</p>
        </div>

        <div className="topbar__actions">
          <button type="button" className="button" onClick={refresh} disabled={loading}>
            <span className={`refresh-icon${loading ? ' refresh-icon--spinning' : ''}`} aria-hidden />
            {loading ? t('Recherche…') : t('Actualiser')}
          </button>
        </div>
      </header>

      {library && toConnect.length > 1 && (
        <div className="banner">
          <p>{t('Connecte tes comptes Steam et Epic Games pour voir aussi les jeux que tu n’as pas installés, ton temps de jeu et tes amis.')}</p>
          <div className="banner__actions">
            <button type="button" className="button button--ghost" onClick={() => toConnect.forEach(hideBanner)}>
              {t('Plus tard')}
            </button>
            <button type="button" className="button button--primary" onClick={() => setSettingsTab(toConnect[0])}>
              {t('Connecter mes comptes')}
            </button>
          </div>
        </div>
      )}
      {library &&
        ONLINE_PLATFORMS.filter((p) => !hiddenBanners.has(p) && !(toConnect.length > 1 && toConnect.includes(p))).map((p) => (
          <OnlineBanner
            key={p}
            platform={p}
            status={library.platforms[p].online}
            detected={library.platforms[p].detected}
            onOpenSettings={() => setSettingsTab(p)}
            onRetry={refresh}
            onHide={() => hideBanner(p)}
          />
        ))}

      {shown && (
        <Toolbar
          ref={searchRef}
          library={shown}
          query={query}
          onQueryChange={setQuery}
          platform={platform}
          onPlatformChange={(p: PlatformFilter) => updatePrefs({ platform: p })}
          show={prefs.show}
          onShowChange={(s: ShowFilter) => updatePrefs({ show: s })}
          sort={prefs.sort}
          onSortChange={(s: SortKey) => updatePrefs({ sort: s })}
        />
      )}

      <main className="content">
        {loadError ? (
          <div className="empty">
            <h2>{t('La bibliothèque n’a pas pu être lue')}</h2>
            <p>{loadError}</p>
            <button type="button" className="button" onClick={refresh}>
              {t('Réessayer')}
            </button>
          </div>
        ) : !library ? (
          <div className="grid" aria-busy>
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className="skeleton" />
            ))}
          </div>
        ) : total === 0 ? (
          <div className="empty">
            {prefs.mascot && <Mascot size={88} className="mascot--center" says={t('Je n’ai trouvé aucun jeu sur ce PC…')} />}
            <h2>{t('Aucun jeu trouvé')}</h2>
            <p>{t('Aucun jeu Steam, Epic Games, Battle.net ou Ubisoft Connect n’a été trouvé sur ce PC.')}</p>
          </div>
        ) : view.count === 0 ? (
          <div className="empty">
            {prefs.mascot && <Mascot size={88} className="mascot--center" says={t('J’ai beau chercher, rien ne correspond.')} />}
            <h2>{t('Aucun jeu ne correspond')}</h2>
            <p>{query.trim() ? t('Rien ne correspond à « {query} » avec ces filtres.', { query: query.trim() }) : t('Aucun jeu avec ces filtres.')}</p>
            <button type="button" className="button" onClick={clearFilters}>
              {t('Effacer les filtres')}
            </button>
          </div>
        ) : (
          view.sections.map((section) => (
            <section key={section.key} className="section">
              {/* Un titre n'a de sens que s'il y a plusieurs sections. */}
              {view.sections.length > 1 && (
                <h2 className="section__title">
                  {sectionTitle(section.key)} <span className="section__count">{section.games.length}</span>
                </h2>
              )}
              <GameGrid games={section.games} {...cardProps} />
            </section>
          ))
        )}
        {library && hiddenGames.length > 0 && (
          <section className="section section--hidden">
            <button type="button" className="section__toggle" aria-expanded={showHidden} onClick={() => setShowHidden((v) => !v)}>
              <span className={`section__chevron${showHidden ? ' section__chevron--open' : ''}`} aria-hidden>
                ›
              </span>
              {t('Masqués')} <span className="section__count">{hiddenGames.length}</span>
              <span className="section__hint">{t('Clic droit sur une carte pour la remettre dans la bibliothèque')}</span>
            </button>
            {showHidden && <GameGrid games={hiddenGames} {...cardProps} />}
          </section>
        )}
      </main>
        </>
      )}
        </>
      )}

      {friendsOpen && (
        <FriendsPanel
          friends={friends}
          loading={friendsLoading}
          battlenetInstalled={library?.platforms.battlenet.detected ?? false}
          ubisoftInstalled={library?.platforms.ubisoft.detected ?? false}
          onClose={closeFriends}
          onRefresh={() => void loadFriends(true)}
          epicDetected={library?.platforms.epic.detected ?? false}
          onOpenSettings={(p) => {
            setFriendsOpen(false)
            setSettingsTab(p)
          }}
          onOpenBattlenet={openBattlenet}
          onOpenUbisoft={openUbisoft}
          onChat={chat}
          onOpenGame={(id) => {
            setFriendsOpen(false)
            setPageId(id)
          }}
          follow={
            prefs.friendAlerts === 'followed'
              ? {
                  keys: new Set(prefs.followedFriends),
                  onToggle: (f) => {
                    const key = friendKey(f)
                    const keys = prefs.followedFriends.includes(key) ? prefs.followedFriends.filter((k) => k !== key) : [...prefs.followedFriends, key]
                    updatePrefs({ followedFriends: keys })
                  }
                }
              : null
          }
        />
      )}

      {settingsTab && account && epicAccount && (
        <SettingsModal
          tab={settingsTab}
          prefs={prefs}
          onPrefsChange={updatePrefs}
          robot={robotState}
          robotWorn={robotWorn}
          steam={account}
          epic={epicAccount}
          onClose={closeSettings}
          update={update}
          onOpenUpdate={() => {
            setSettingsTab(null)
            setUpdateOpen(true)
          }}
          onSteamChanged={steamChanged}
          onEpicChanged={epicChanged}
        />
      )}

      {menu && (
        <GameMenu
          menu={menu}
          favorite={favorites.has(menu.game.id)}
          hidden={hidden.has(menu.game.id)}
          onClose={closeMenu}
          onLaunch={launch}
          onToggleFavorite={toggleFavorite}
          onToggleHidden={toggleHidden}
          onOpenFolder={openFolder}
          onUninstall={uninstall}
          onCollections={setCollectionsFor}
          onOpenPage={openPage}
        />
      )}

      {pageGame && (
        <GamePage
          game={pageGame}
          favorite={favorites.has(pageGame.id)}
          playing={playing.has(pageGame.id)}
          launching={launching.has(pageGame.id)}
          status={prefs.gameStatus[pageGame.id] ?? null}
          note={prefs.gameNotes[pageGame.id] ?? ''}
          collections={prefs.collections}
          onClose={closePage}
          onLaunch={launch}
          onToggleFavorite={toggleFavorite}
          onOpenFolder={openFolder}
          onCollections={setCollectionsFor}
          onStatusChange={setStatus}
          onNoteChange={setNote}
          onOpenCaptures={(g) => {
            setCaptureFilter(g.id)
            updatePrefs({ view: 'captures' })
            closePage()
          }}
        />
      )}

      {pickerOpen && (
        <Picker
          games={library?.games ?? []}
          status={prefs.gameStatus}
          hidden={hidden}
          playing={playing}
          onLaunch={launch}
          onOpenPage={openPage}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {recapOpen && (
        <YearRecap
          year={recapYear(Date.now())}
          games={library?.games ?? []}
          hidden={hidden}
          finishedAt={prefs.finishedAt}
          mascot={prefs.mascot}
          onClose={() => setRecapOpen(false)}
        />
      )}

      {paletteOpen && (
        <CommandPalette
          games={shown?.games ?? []}
          actions={paletteActions.filter((a) => a.id !== 'update' || !!update.status)}
          status={prefs.gameStatus}
          onOpenGame={openPage}
          onLaunch={launch}
          onClose={() => setPaletteOpen(false)}
        />
      )}

      {collectionsFor && (
        <CollectionsModal game={collectionsFor} collections={prefs.collections} onChange={setCollections} onClose={() => setCollectionsFor(null)} />
      )}

      {updateOpen && update.status && <UpdateModal status={update.status} onClose={() => setUpdateOpen(false)} />}

      {recapGame && (
        <Previously game={recapGame} status={prefs.gameStatus[recapGame.id] ?? null} note={prefs.gameNotes[recapGame.id] ?? ''} onClose={closeRecapCard} />
      )}

      {toast && (
        <div key={toast.id} className={`toast toast--${toast.kind}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
    </RobotWearContext.Provider>
  )
}

function DiceIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
      <rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="5.5" cy="5.5" r="1.05" fill="currentColor" />
      <circle cx="8" cy="8" r="1.05" fill="currentColor" />
      <circle cx="10.5" cy="10.5" r="1.05" fill="currentColor" />
    </svg>
  )
}

/** « En jeu » dans la barre de titre : le jeu qui tourne sur ce PC, cliquable pour retrouver sa carte. */
function SearchIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
      <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.5 10.5l3.2 3.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function NowPlayingBadge({
  entries,
  games,
  onShow
}: {
  entries: NowPlayingEntry[]
  games: Game[]
  onShow: (gameId: string) => void
}): React.JSX.Element | null {
  const first = entries[0]
  if (!first) return null
  const game = games.find((g) => g.id === first.gameId)
  const name = game?.name ?? t('Jeu {platform}', { platform: PLATFORM_LABELS[first.gameId.split(':')[0] as Platform] ?? '' }).trim()
  const more = entries.length - 1
  // « En jeu depuis {time} » seul désigne ailleurs une durée (« Playing for… ») ; ici c'est une heure : on garde la phrase longue et on la coupe.
  const since = t('En jeu depuis {time} · afficher dans la bibliothèque', { time: formatTime(first.since) })
  return (
    <button
      type="button"
      className="titlebar__playing"
      onClick={() => onShow(first.gameId)}
      title={game ? since : since.split(' · ')[0]}
    >
      <span className="live-dot" aria-hidden />
      <span className="titlebar__playing-label">{t('En jeu')}</span>
      <span className="titlebar__playing-name">{name}</span>
      {more > 0 && <span className="titlebar__playing-more">+{more}</span>}
    </button>
  )
}

function OnlineBanner({
  platform,
  status,
  detected,
  onOpenSettings,
  onRetry,
  onHide
}: {
  platform: OnlinePlatform
  status: Library['platforms']['steam']['online']
  detected: boolean
  onOpenSettings: () => void
  onRetry: () => void
  onHide: () => void
}): React.JSX.Element | null {
  const label = PLATFORM_LABELS[platform]
  if (!status) return null
  if (status.state === 'not-configured') {
    if (!detected) return null
    return (
      <div className="banner">
        <p>{t('Connecte ton compte {platform} pour voir aussi les jeux que tu n’as pas installés, ton temps de jeu et tes amis.', { platform: label })}</p>
        <div className="banner__actions">
          <button type="button" className="button button--ghost" onClick={onHide}>
            {t('Plus tard')}
          </button>
          <button type="button" className="button button--primary" onClick={onOpenSettings}>
            {t('Connecter {platform}', { platform: label })}
          </button>
        </div>
      </div>
    )
  }
  if (status.state === 'error') {
    return (
      <div className="banner banner--error">
        <p>
          <strong>{t('{platform} :', { platform: label })}</strong> {status.error}
        </p>
        <div className="banner__actions">
          <button type="button" className="button button--ghost" onClick={onOpenSettings}>
            {t('Compte {platform}', { platform: label })}
          </button>
          <button type="button" className="button" onClick={onRetry}>
            {t('Réessayer')}
          </button>
        </div>
      </div>
    )
  }
  if (status.stale) {
    return (
      <div className="banner banner--warning">
        <p>
          <strong>{t('{platform} :', { platform: label })}</strong> {status.warning}{' '}
          {t('Liste des jeux possédés du {date} à {time}.', { date: new Date(status.fetchedAt).toLocaleDateString(locale()), time: formatTime(status.fetchedAt) })}
        </p>
        <div className="banner__actions">
          <button type="button" className="button" onClick={onRetry}>
            {t('Réessayer')}
          </button>
        </div>
      </div>
    )
  }
  return null
}

/** L'icône de l'application (le robot), en petit. */
function AppLogo(): React.JSX.Element {
  return <img className="titlebar__logo" src={logoUrl} width="16" height="16" alt="" draggable={false} />
}

function BigScreenIcon({ on }: { on: boolean }): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
      {on ? (
        <path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  )
}

function FriendsIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
      <circle cx="6" cy="5.2" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M1.5 13.5c.4-2.4 2.2-3.8 4.5-3.8s4.1 1.4 4.5 3.8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M10.6 2.9a2.5 2.5 0 0 1 0 4.7M12.2 9.9c1.2.5 2 1.6 2.3 3.1" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function SettingsIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
      <path
        d="M6.9 1.8h2.2l.4 1.8 1.3.6 1.6-1 1.5 1.5-1 1.6.6 1.3 1.8.4v2.2l-1.8.4-.6 1.3 1 1.6-1.5 1.5-1.6-1-1.3.6-.4 1.8H6.9l-.4-1.8-1.3-.6-1.6 1-1.5-1.5 1-1.6-.6-1.3-1.8-.4V6.9l1.8-.4.6-1.3-1-1.6 1.5-1.5 1.6 1 1.3-.6z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="8" r="2.1" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  )
}
