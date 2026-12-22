import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { GAME_STATUS_LABELS, GAME_STATUSES, PLATFORM_LABELS, type Collection, type Game, type GameStatus, type Preferences, type TvSaverMode } from '@shared/types'
import { locale, t, tn } from '@shared/i18n'
import { heroArt } from './art'
import robotUrl from './assets/relais-robot.png'
import { TvIntro } from './TvIntro'
import { TvSaver } from './TvSaver'
import { matches } from './filter'
import { formatLastPlayed, formatPlaytime, formatSize } from './format'
import { onDeviceChange, setPadInterceptor, type PadIntent } from './gamepad'
import { useFallbacks } from './Home'
import { buildShelves, focusedGame, keyboardRows, moveFocus, moveKey, padStyle, type PadStyle, type Shelf, type TvFocus } from './tvMath'
import { playTvSound, type TvSound } from './tvSound'
import { TvCaptures } from './TvCaptures'
import { BUTTON_INTENT, sectionStep, TV_SECTIONS, type TvButton, type TvSection, type TvSectionApi } from './tvSection'
import { TvSettings } from './TvSettings'
import { TvStats } from './TvStats'
import { TvProfile } from './TvProfile'

interface Props {
  games: Game[]
  hidden: ReadonlySet<string>
  favorites: ReadonlySet<string>
  favoriteOrder: readonly string[]
  status: Readonly<Record<string, GameStatus>>
  collections: readonly Collection[]
  playing: ReadonlySet<string>
  launching: ReadonlySet<string>
  onlineFriends: number
  sounds: boolean
  /** Minutes sans bouton avant l'écran de veille (0 : jamais). */
  saverMinutes: number
  saverMode: TvSaverMode
  saverSound: boolean
  recapYear: number
  prefs: Preferences
  onPrefsChange: (changes: Partial<Preferences>) => void
  onLaunch: (game: Game) => void
  onFocusGame: (game: Game) => void
  onOpenPage: (game: Game) => void
  onToggleFavorite: (game: Game) => void
  onCollections: (game: Game) => void
  onStatusChange: (game: Game, status: GameStatus | null) => void
  onPick: () => void
  onFriends: () => void
  onRecap: () => void
  onSettings: () => void
  onExit: () => void
  onQuit: () => void
}

type Panel = { kind: 'menu'; index: number } | { kind: 'options'; index: number } | { kind: 'search'; text: string; zone: 'keys' | 'results'; key: { row: number; col: number }; result: number }

/** Fenêtres de l'application ouvertes par-dessus le mode télé (fiche, réglages…) : elles gardent la manette. */
const APP_LAYERS = '.overlay, .menu-layer, .viewer, .drawer'

/** Ce que fait chaque bouton logique, affiché en bas de l'écran. */
interface Hint {
  button: TvButton
  label: string
  run: () => void
}

/**
 * Mode télé : une interface à part, pensée pour un canapé et une manette. L'image du jeu choisi
 * remplit l'écran, les jeux défilent en rangées, et chaque bouton a son rôle affiché en bas.
 */
export function TvMode(props: Props): React.JSX.Element {
  const { games, hidden, favoriteOrder, status, collections, playing, sounds } = props
  const shelves = useMemo(
    () => buildShelves(games, { hidden, favorites: favoriteOrder, status, collections, playing }),
    [games, hidden, favoriteOrder, status, collections, playing]
  )
  const [focus, setFocus] = useState<TvFocus>({ row: 0, cols: {} })
  const [panel, setPanel] = useState<Panel | null>(null)
  const [device, setDevice] = useState<PadStyle>('clavier')
  // Rubrique affichée, et le sens du dernier changement (pour l'animation d'arrivée).
  const [section, setSection] = useState<TvSection>('jeux')
  const [sectionDir, setSectionDir] = useState<1 | -1>(1)
  const sectionApi = useRef<TvSectionApi | null>(null)
  const [, setSectionKey] = useState('')
  const reportSection = useCallback((api: TvSectionApi) => {
    sectionApi.current = api
    setSectionKey(`${api.busy ? 'occupé|' : ''}${api.hints.map((h) => `${h.button}:${h.label}`).join('|')}`)
  }, [])
  const goSection = useCallback((next: TvSection) => {
    setSection((cur) => {
      if (cur === next) return cur
      const order = TV_SECTIONS.map((s) => s.id)
      setSectionDir(order.indexOf(next) > order.indexOf(cur) ? 1 : -1)
      sectionApi.current = null
      setSectionKey('')
      return next
    })
  }, [])
  // À l'entrée, le robot se réveille et s'envole vers le coin de l'écran (sauf animations réduites).
  const [intro, setIntro] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const introRef = useRef(intro)
  introRef.current = intro
  const endIntro = useCallback(() => setIntro(false), [])

  // Écran de veille : après un moment sans bouton, quand aucun jeu ne tourne et que rien n'est ouvert.
  const [saver, setSaver] = useState(false)
  const saverRef = useRef(saver)
  saverRef.current = saver
  const lastInput = useRef(performance.now())
  /** Toute action repousse la veille ; pendant la veille, elle la referme et s'arrête là. */
  const wake = useCallback((): boolean => {
    lastInput.current = performance.now()
    if (!saverRef.current) return false
    setSaver(false)
    return true
  }, [])
  const saverMinutes = props.saverMinutes
  const quiet = !intro && !saver && playing.size === 0
  useEffect(() => {
    if (saverMinutes <= 0 || !quiet) return
    const timer = window.setInterval(() => {
      const idle = performance.now() - lastInput.current >= saverMinutes * 60_000
      if (idle && !panelRef.current && !sectionApi.current?.busy && document.visibilityState === 'visible' && !document.querySelector(APP_LAYERS)) setSaver(true)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [saverMinutes, quiet])
  const game = focusedGame(focus, shelves)
  const row = Math.min(focus.row, Math.max(0, shelves.length - 1))

  useEffect(() => onDeviceChange((id) => setDevice(padStyle(id === 'clavier' ? null : id))), [])

  // Une rangée qui apparaît ou disparaît (un jeu passé « à finir », un favori) ne déplace pas la sélection.
  const shelfId = useRef<string | null>(null)
  const seenShelves = useRef(shelves)
  useEffect(() => {
    if (seenShelves.current !== shelves) {
      seenShelves.current = shelves
      const index = shelfId.current ? shelves.findIndex((s) => s.id === shelfId.current) : -1
      if (index >= 0 && index !== row) {
        setFocus((f) => ({ ...f, row: index }))
        return
      }
    }
    shelfId.current = shelves[row]?.id ?? null
  }, [shelves, row])

  const sound = useCallback((name: TvSound) => playTvSound(name, sounds), [sounds])
  const move = useCallback(
    (m: Parameters<typeof moveFocus>[1]) => {
      setFocus((f) => {
        const next = moveFocus(f, m, shelves)
        const changed = next.row !== f.row || focusedGame(next, shelves) !== focusedGame(f, shelves)
        sound(changed ? 'move' : 'error')
        return next
      })
    },
    [shelves, sound]
  )

  const play = useCallback(
    (g: Game) => {
      sound('select')
      if (props.playing.has(g.id)) props.onFocusGame(g)
      else props.onLaunch(g)
    },
    [props, sound]
  )

  /** Amène la sélection sur un jeu : sa rangée « tous les jeux » (ou la première qui le contient). */
  const select = useCallback(
    (g: Game) => {
      const preferred = shelves.findIndex((s) => (s.id === 'installed' || s.id === 'others') && s.games.includes(g))
      const index = preferred >= 0 ? preferred : shelves.findIndex((s) => s.games.includes(g))
      if (index < 0) return
      goSection('jeux')
      const shelf = shelves[index]
      setFocus((f) => ({ row: index, cols: { ...f.cols, [shelf.id]: shelf.games.indexOf(g) } }))
    },
    [shelves, goSection]
  )

  const menuItems = useMemo(
    () => [
      { label: t('Rechercher un jeu'), run: () => setPanel({ kind: 'search', text: '', zone: 'keys', key: { row: 1, col: 0 }, result: 0 }) },
      { label: t('À quoi jouer ? Tirer au sort'), run: props.onPick },
      { label: props.onlineFriends > 0 ? tn(props.onlineFriends, 'Amis · {n} connecté', 'Amis · {n} connectés') : t('Amis'), run: props.onFriends },
      { label: t('Bilan de l’année {year}', { year: props.recapYear }), run: props.onRecap },
      { label: t('Réglages'), run: () => goSection('reglages') },
      { label: t('Quitter le mode télé'), run: props.onExit },
      { label: t('Fermer Relais'), run: props.onQuit }
    ],
    [props.onPick, props.onFriends, props.onRecap, goSection, props.onExit, props.onQuit, props.onlineFriends, props.recapYear]
  )

  const optionItems = useMemo(() => {
    if (!game) return []
    const current = status[game.id] ?? null
    const nextStatus = (step: 1 | -1): GameStatus | null => {
      const cycle: (GameStatus | null)[] = [null, ...GAME_STATUSES]
      return cycle[(cycle.indexOf(current) + step + cycle.length) % cycle.length]
    }
    return [
      { label: playing.has(game.id) ? t('Revenir au jeu') : game.installed ? t('Jouer') : t('Installer avec {platform}', { platform: PLATFORM_LABELS[game.platform] }), run: () => play(game) },
      { label: t('Fiche du jeu'), run: () => props.onOpenPage(game) },
      { label: props.favorites.has(game.id) ? t('Retirer des favoris') : t('Ajouter aux favoris'), run: () => props.onToggleFavorite(game), keep: true },
      {
        label: t('Suivi : {status}', { status: current ? GAME_STATUS_LABELS[current] : t('aucun') }),
        run: () => props.onStatusChange(game, nextStatus(1)),
        cycle: (step: 1 | -1) => props.onStatusChange(game, nextStatus(step)),
        keep: true
      },
      { label: t('Collections…'), run: () => props.onCollections(game) }
    ]
  }, [game, status, playing, props, play])

  const searchResults = useMemo(() => {
    if (panel?.kind !== 'search' || !panel.text.trim()) return []
    return games
      .filter((g) => !hidden.has(g.id) && matches(g.name, panel.text))
      .sort((a, b) => Number(b.installed) - Number(a.installed) || (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || a.name.localeCompare(b.name, locale()))
      .slice(0, 24)
  }, [panel, games, hidden])

  const typeKey = useCallback(
    (key: string) => {
      setPanel((p) => {
        if (p?.kind !== 'search') return p
        if (key === 'effacer') return { ...p, text: p.text.slice(0, -1), result: 0 }
        if (key === 'espace') return { ...p, text: p.text.endsWith(' ') || !p.text ? p.text : `${p.text} `, result: 0 }
        if (key === 'ok') return { ...p, zone: 'results', result: 0 }
        return { ...p, text: (p.text + key.toLowerCase()).slice(0, 40), result: 0 }
      })
      sound(key === 'effacer' ? 'back' : 'move')
    },
    [sound]
  )

  /** Toutes les commandes passent par ici : manette, clavier et souris. */
  const handle = useCallback(
    (intent: PadIntent): boolean => {
      if (wake()) return true
      // Un bouton pendant l'animation d'entrée la passe.
      if (introRef.current) {
        setIntro(false)
        return true
      }
      // Une fenêtre de l'application est ouverte par-dessus : elle garde la manette (sauf Menu, sans effet).
      if (document.querySelector(APP_LAYERS)) return intent === 'menu'

      if (panel?.kind === 'menu' || panel?.kind === 'options') {
        const items = panel.kind === 'menu' ? menuItems : optionItems
        const i = Math.min(panel.index, items.length - 1)
        if (intent === 'up' || intent === 'down') {
          const next = Math.max(0, Math.min(items.length - 1, i + (intent === 'up' ? -1 : 1)))
          sound(next === i ? 'error' : 'move')
          setPanel({ ...panel, index: next })
        } else if ((intent === 'left' || intent === 'right') && panel.kind === 'options') {
          const item = optionItems[i] as { cycle?: (step: 1 | -1) => void } | undefined
          if (item?.cycle) {
            item.cycle(intent === 'left' ? -1 : 1)
            sound('move')
          }
        } else if (intent === 'a') {
          const item = items[i] as { run: () => void; keep?: boolean }
          sound('select')
          if (!item.keep) setPanel(null)
          item.run()
        } else if (intent === 'b' || (intent === 'menu' && panel.kind === 'menu') || (intent === 'view' && panel.kind === 'options')) {
          sound('back')
          setPanel(null)
        }
        return true
      }

      if (panel?.kind === 'search') {
        if (intent === 'x') typeKey('effacer')
        else if (intent === 'y') typeKey('espace')
        else if (intent === 'b' || intent === 'menu') {
          sound('back')
          setPanel(null)
        } else if (panel.zone === 'results') {
          const n = searchResults.length
          if (intent === 'left' || intent === 'right') {
            const next = Math.max(0, Math.min(n - 1, panel.result + (intent === 'left' ? -1 : 1)))
            sound(next === panel.result ? 'error' : 'move')
            setPanel({ ...panel, result: next })
          } else if (intent === 'down') {
            sound('move')
            setPanel({ ...panel, zone: 'keys' })
          } else if (intent === 'a' && searchResults[panel.result]) {
            sound('select')
            select(searchResults[panel.result])
            setPanel(null)
          }
        } else {
          if (intent === 'up' && panel.key.row === 0 && searchResults.length > 0) {
            sound('move')
            setPanel({ ...panel, zone: 'results', result: Math.min(panel.result, searchResults.length - 1) })
          } else if (intent === 'up' || intent === 'down' || intent === 'left' || intent === 'right') {
            sound('move')
            setPanel({ ...panel, key: moveKey(panel.key, intent) })
          } else if (intent === 'a') typeKey(keyboardRows()[panel.key.row][panel.key.col])
        }
        return true
      }

      if (intent === 'lb' || intent === 'rb') {
        const next = sectionStep(section, intent === 'lb' ? -1 : 1)
        if (next) {
          sound('open')
          goSection(next)
        } else sound('error')
        return true
      }
      if (intent === 'menu') {
        sound('open')
        setPanel({ kind: 'menu', index: 0 })
        return true
      }
      if (section !== 'jeux') {
        if (sectionApi.current?.handle(intent)) return true
        // Rien à fermer dans la rubrique : B ramène aux jeux.
        if (intent === 'b') {
          sound('back')
          goSection('jeux')
        } else sound('error')
        return true
      }

      switch (intent) {
        case 'up':
        case 'down':
        case 'left':
        case 'right':
          move(intent)
          break
        case 'lt':
          move('page-left')
          break
        case 'rt':
          move('page-right')
          break
        case 'a':
          if (game) play(game)
          break
        case 'x':
          if (game) {
            sound('open')
            props.onOpenPage(game)
          }
          break
        case 'y':
          sound('open')
          setPanel({ kind: 'search', text: '', zone: 'keys', key: { row: 1, col: 0 }, result: 0 })
          break
        case 'view':
          if (game) {
            sound('open')
            setPanel({ kind: 'options', index: 0 })
          }
          break
        case 'b':
          // Rien à fermer : B ne quitte pas le mode télé (c'est le rôle du menu).
          sound('error')
          break
      }
      return true
    },
    [panel, menuItems, optionItems, searchResults, game, move, play, props, select, sound, typeKey, section, goSection]
  )

  const handleRef = useRef(handle)
  handleRef.current = handle
  useEffect(() => {
    setPadInterceptor((intent) => handleRef.current(intent))
    return () => setPadInterceptor(null)
  }, [])

  // Le clavier suit les mêmes règles que la manette.
  useEffect(() => {
    const keys: Record<string, PadIntent> = {
      ArrowUp: 'up',
      ArrowDown: 'down',
      ArrowLeft: 'left',
      ArrowRight: 'right',
      Enter: 'a',
      Backspace: 'b',
      ' ': 'view',
      Tab: 'menu',
      PageUp: 'lb',
      PageDown: 'rb',
      Home: 'lt',
      End: 'rt'
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.altKey || e.metaKey || document.querySelector(APP_LAYERS)) return
      if (wake()) {
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      if (introRef.current) {
        e.preventDefault()
        e.stopImmediatePropagation()
        setIntro(false)
        return
      }
      const search = panelRef.current?.kind === 'search'
      // Recherche ouverte : les lettres s'écrivent directement, Entrée passe aux résultats.
      if (search && e.key === 'Enter' && panelRef.current?.kind === 'search' && panelRef.current.zone === 'keys') {
        e.preventDefault()
        typeKeyRef.current('ok')
        return
      }
      if (search && e.key === 'Backspace') {
        e.preventDefault()
        typeKeyRef.current('effacer')
        return
      }
      if (search && e.key.length === 1) {
        e.preventDefault()
        typeKeyRef.current(e.key === ' ' ? 'espace' : /[a-z0-9]/i.test(e.key) ? e.key.toUpperCase() : e.key)
        return
      }
      // Échap ferme le panneau ouvert ; sans panneau, il quitte le mode télé (géré par l'application).
      if (e.key === 'Escape') {
        if (panelRef.current || sectionRef.current !== 'jeux') {
          e.preventDefault()
          e.stopImmediatePropagation()
          handleRef.current('b')
        }
        return
      }
      const letter = e.key.toLowerCase()
      const intent = keys[e.key] ?? (!search && letter === 'f' ? 'x' : !search && letter === 'r' ? 'y' : undefined)
      if (!intent) return
      e.preventDefault()
      handleRef.current(intent)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  const panelRef = useRef(panel)
  panelRef.current = panel
  const sectionRef = useRef(section)
  sectionRef.current = section
  const typeKeyRef = useRef(typeKey)
  typeKeyRef.current = typeKey

  // La molette fait défiler les rangées.
  const wheelLock = useRef(0)
  const onWheel = (e: React.WheelEvent): void => {
    if (panel || Math.abs(e.deltaY) < 10 || performance.now() < wheelLock.current) return
    wheelLock.current = performance.now() + 180
    handle(e.deltaY > 0 ? 'down' : 'up')
  }

  const hints: Hint[] = panel?.kind === 'search' && device === 'clavier'
    ? [
        { button: 'south', label: panel.zone === 'results' ? t('Choisir') : t('Résultats'), run: () => handle('a') },
        { button: 'escape', label: t('Fermer'), run: () => handle('b') }
      ]
    : panel?.kind === 'search'
    ? [
        { button: 'south', label: panel.zone === 'results' ? t('Choisir') : t('Taper'), run: () => handle('a') },
        { button: 'west', label: t('Effacer'), run: () => handle('x') },
        { button: 'north', label: t('Espace'), run: () => handle('y') },
        { button: 'east', label: t('Fermer'), run: () => handle('b') }
      ]
    : panel
      ? [
          { button: 'south', label: t('Choisir'), run: () => handle('a') },
          { button: 'east', label: t('Fermer'), run: () => handle('b') }
        ]
      : section !== 'jeux'
      ? [
          ...(sectionApi.current?.hints ?? []).map((h) => ({ ...h, run: () => handle(BUTTON_INTENT[h.button]) })),
          { button: 'menu', label: t('Menu'), run: () => handle('menu') }
        ]
      : [
          ...(game ? [{ button: 'south' as const, label: playing.has(game.id) ? t('Revenir au jeu') : game.installed ? t('Jouer') : t('Installer'), run: () => handle('a') }] : []),
          ...(game ? [{ button: 'west' as const, label: t('Fiche'), run: () => handle('x') }] : []),
          { button: 'north', label: t('Rechercher'), run: () => handle('y') },
          ...(game ? [{ button: 'view' as const, label: t('Options'), run: () => handle('view') }] : []),
          { button: 'menu', label: t('Menu'), run: () => handle('menu') }
        ]

  return (
    <div className={`tv tv--${section}${intro ? ' tv--intro' : ''}`} onWheel={onWheel} onMouseMove={() => (lastInput.current = performance.now())}>
      <Backdrop game={section === 'jeux' ? game : null} />
      <header className="tv__top">
        <img className="tv__logo" src={robotUrl} alt="" draggable={false} />
        <span className="tv__brand">Relais</span>
        <SectionNav
          section={section}
          device={device}
          onPick={(s) => {
            sound('open')
            goSection(s)
          }}
        />
        <span className="tv__spacer" />
        {props.onlineFriends > 0 && (
          <span className="tv__friends">
            <span className="tv__dot" aria-hidden />
            {tn(props.onlineFriends, '{n} ami connecté', '{n} amis connectés')}
          </span>
        )}
        <Clock />
      </header>

      {section === 'jeux' && (
        <div className={`tv-page tv-page--${sectionDir > 0 ? 'from-left' : 'from-right'}`} key="jeux">
      {game ? <GameInfo game={game} playing={playing.has(game.id)} launching={props.launching.has(game.id)} favorite={props.favorites.has(game.id)} status={status[game.id] ?? null} /> : <EmptyInfo />}

      <div className="tv__shelves" aria-label={t('Jeux')}>
        <div className="tv__shelves-track" style={{ transform: `translateY(calc(${row} * -1 * var(--tv-row)))` }}>
          {shelves.map((shelf, r) => (
            <ShelfRow
              key={shelf.id}
              shelf={shelf}
              active={r === row}
              near={Math.abs(r - row) <= 2}
              col={Math.min(focus.cols[shelf.id] ?? 0, shelf.games.length - 1)}
              playing={playing}
              onTileClick={(c) => {
                const selected = r === row && c === Math.min(focus.cols[shelf.id] ?? 0, shelf.games.length - 1)
                if (selected) play(shelf.games[c])
                else {
                  sound('move')
                  setFocus((f) => ({ row: r, cols: { ...f.cols, [shelf.id]: c } }))
                }
              }}
            />
          ))}
        </div>
      </div>
        </div>
      )}
      {section !== 'jeux' && (
        <div className={`tv-page tv-page--section tv-page--${sectionDir > 0 ? 'from-right' : 'from-left'}`} key={section}>
          {section === 'stats' ? (
            <TvStats games={games} hidden={hidden} recapYear={props.recapYear} onOpenPage={props.onOpenPage} onRecap={props.onRecap} report={reportSection} sound={sound} />
          ) : section === 'captures' ? (
            <TvCaptures games={games} onOpenPage={props.onOpenPage} report={reportSection} sound={sound} />
          ) : section === 'profil' ? (
            <TvProfile games={games.filter((g) => !hidden.has(g.id))} prefs={props.prefs} onOpenPage={props.onOpenPage} onLaunch={props.onLaunch} report={reportSection} sound={sound} />
          ) : (
            <TvSettings prefs={props.prefs} onChange={props.onPrefsChange} onMore={props.onSettings} report={reportSection} sound={sound} />
          )}
        </div>
      )}

      <footer className="tv__hints">
        {hints.map((h) => (
          <button key={`${h.button}-${h.label}`} type="button" className="tv-hint" onClick={h.run} tabIndex={-1}>
            <ButtonGlyph button={h.button} style={device} />
            {h.label}
          </button>
        ))}
      </footer>

      {intro && <TvIntro sounds={sounds} onDone={endIntro} />}
      {saver && (
        <TvSaver
          games={games.filter((g) => !hidden.has(g.id) && g.installed)}
          mode={props.saverMode}
          sound={props.saverSound}
          library={games}
          favorites={favoriteOrder}
          hidden={hidden}
          onWake={wake}
        />
      )}

      {panel?.kind === 'menu' && (
        <SidePanel side="left" title={t('Menu')} items={menuItems.map((m) => m.label)} index={panel.index} onPick={(i) => setPanel({ kind: 'menu', index: i })} onRun={() => handle('a')} onClose={() => handle('b')} />
      )}
      {panel?.kind === 'options' && game && (
        <SidePanel
          side="right"
          title={game.name}
          items={optionItems.map((o) => o.label)}
          index={panel.index}
          onPick={(i) => setPanel({ kind: 'options', index: i })}
          onRun={() => handle('a')}
          onClose={() => handle('b')}
        />
      )}
      {panel?.kind === 'search' && (
        <SearchPanel
          text={panel.text}
          zone={panel.zone}
          keyPos={panel.key}
          result={panel.result}
          results={searchResults}
          onKey={(row, col) => {
            setPanel({ ...panel, zone: 'keys', key: { row, col } })
            typeKey(keyboardRows()[row][col])
          }}
          onResult={(g) => {
            sound('select')
            select(g)
            setPanel(null)
          }}
          onClose={() => {
            sound('back')
            setPanel(null)
          }}
        />
      )}
    </div>
  )
}

/** Image du jeu choisi en plein écran, avec un fondu quand la sélection change. */
function Backdrop({ game }: { game: Game | null }): React.JSX.Element {
  // Un court délai : en faisant défiler vite, on ne charge pas l'image de chaque jeu traversé.
  const [shown, setShown] = useState(game)
  useEffect(() => {
    const t = window.setTimeout(() => setShown(game), 140)
    return () => window.clearTimeout(t)
  }, [game])
  const sources = useMemo(() => (shown ? [...heroArt(shown).hero] : []), [shown])
  const hero = useFallbacks(sources)
  const cover = useFallbacks(shown ? [shown.artwork, shown.artworkFallback].filter((s): s is string => !!s) : [])
  return (
    <div className="tv__backdrop" aria-hidden>
      {hero.src ? (
        <img key={hero.src} className="tv__backdrop-img" src={hero.src} alt="" onError={hero.next} draggable={false} />
      ) : cover.src ? (
        <img key={cover.src} className="tv__backdrop-img tv__backdrop-img--blur" src={cover.src} alt="" onError={cover.next} draggable={false} />
      ) : null}
      <div className="tv__shade" />
    </div>
  )
}

function GameInfo({ game, playing, launching, favorite, status }: { game: Game; playing: boolean; launching: boolean; favorite: boolean; status: GameStatus | null }): React.JSX.Element {
  const logo = useFallbacks(useMemo(() => heroArt(game).logo, [game]))
  const meta = [
    PLATFORM_LABELS[game.platform],
    game.installed ? formatSize(game.sizeBytes) : t('Non installé'),
    formatPlaytime(game.playtimeMinutes) && t('{time} de jeu', { time: formatPlaytime(game.playtimeMinutes) ?? '' }),
    game.lastPlayed && t('joué {when}', { when: formatLastPlayed(game.lastPlayed) ?? '' })
  ].filter(Boolean)
  return (
    <section className="tv__info" key={game.id}>
      {logo.src ? (
        <img className="tv__game-logo" src={logo.src} alt={game.name} onError={logo.next} draggable={false} />
      ) : (
        <h1 className="tv__game-name">{game.name}</h1>
      )}
      <p className="tv__meta">{meta.join(' · ')}</p>
      <p className="tv__chips">
        {playing && <span className="tv-chip tv-chip--live">{t('En jeu')}</span>}
        {launching && !playing && <span className="tv-chip">{t('Ouverture…')}</span>}
        {status && <span className={`tv-chip tv-chip--${status}`}>{GAME_STATUS_LABELS[status]}</span>}
        {favorite && <span className="tv-chip">{t('★ Favori')}</span>}
      </p>
    </section>
  )
}

function EmptyInfo(): React.JSX.Element {
  return (
    <section className="tv__info">
      <h1 className="tv__game-name">{t('Aucun jeu pour l’instant')}</h1>
      <p className="tv__meta">{t('Installe un jeu avec Steam, Epic Games, Battle.net ou Ubisoft Connect : il apparaîtra ici.')}</p>
    </section>
  )
}

const ShelfRow = memo(function ShelfRow({
  shelf,
  active,
  near,
  col,
  playing,
  onTileClick
}: {
  shelf: Shelf
  active: boolean
  near: boolean
  col: number
  playing: ReadonlySet<string>
  onTileClick: (col: number) => void
}): React.JSX.Element {
  return (
    <section className={`tv-row${active ? ' tv-row--active' : ''}`}>
      <h2 className="tv-row__title">
        {shelf.title}
        {active && <span className="tv-row__count">{shelf.games.length > 1 ? `${col + 1} / ${shelf.games.length}` : ''}</span>}
      </h2>
      <div className="tv-row__strip" style={{ transform: `translateX(calc(${col} * -1 * var(--tv-step)))` }}>
        {shelf.games.map((g, c) =>
          // Seules les jaquettes proches de l'écran sont dessinées : une bibliothèque de 800 jeux reste fluide.
          near && c >= col - 2 && c <= col + 14 ? (
            <TvTile key={g.id} game={g} selected={active && c === col} playing={playing.has(g.id)} onClick={() => onTileClick(c)} index={c} />
          ) : null
        )}
      </div>
    </section>
  )
})

const TvTile = memo(function TvTile({ game, selected, playing, index, onClick }: { game: Game; selected: boolean; playing: boolean; index: number; onClick: () => void }): React.JSX.Element {
  const art = useFallbacks(useMemo(() => [game.artwork, game.artworkFallback].filter((s): s is string => !!s), [game]))
  return (
    <button
      type="button"
      tabIndex={-1}
      className={`tv-tile${selected ? ' tv-tile--selected' : ''}${game.installed ? '' : ' tv-tile--absent'}`}
      style={{ left: `calc(${index} * var(--tv-step))` }}
      onClick={onClick}
      aria-label={game.name}
    >
      {art.src ? (
        <img src={art.src} alt="" onError={art.next} draggable={false} />
      ) : (
        <span className="tv-tile__fallback">
          {game.icon && <img className="tv-tile__icon" src={game.icon} alt="" draggable={false} />}
          {game.name}
        </span>
      )}
      {playing && <span className="tv-tile__live">{t('En jeu')}</span>}
    </button>
  )
})

function SidePanel({
  side,
  title,
  items,
  index,
  onPick,
  onRun,
  onClose
}: {
  side: 'left' | 'right'
  title: string
  items: string[]
  index: number
  onPick: (i: number) => void
  onRun: () => void
  onClose: () => void
}): React.JSX.Element {
  return (
    <div className="tv-layer" onClick={onClose}>
      <nav className={`tv-panel tv-panel--${side}`} onClick={(e) => e.stopPropagation()} aria-label={title}>
        <h2 className="tv-panel__title">{title}</h2>
        {items.map((label, i) => (
          <button
            key={label}
            type="button"
            tabIndex={-1}
            className={`tv-panel__item${i === index ? ' tv-panel__item--selected' : ''}`}
            onMouseEnter={() => onPick(i)}
            onClick={() => {
              onPick(i)
              onRun()
            }}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  )
}

function SearchPanel({
  text,
  zone,
  keyPos,
  result,
  results,
  onKey,
  onResult,
  onClose
}: {
  text: string
  zone: 'keys' | 'results'
  keyPos: { row: number; col: number }
  result: number
  results: Game[]
  onKey: (row: number, col: number) => void
  onResult: (game: Game) => void
  onClose: () => void
}): React.JSX.Element {
  const labels: Record<string, string> = { espace: t('Espace'), effacer: t('⌫ Effacer'), ok: t('Résultats') }
  const rows = keyboardRows()
  return (
    <div className="tv-layer tv-layer--search" onClick={onClose}>
      <div className="tv-search" onClick={(e) => e.stopPropagation()}>
        <div className="tv-search__field" aria-live="polite">
          {text ? <span>{text}</span> : <span className="tv-search__placeholder">{t('Nom du jeu')}</span>}
          <span className="tv-search__caret" aria-hidden />
        </div>
        <div className={`tv-search__results${zone === 'results' ? ' tv-search__results--active' : ''}`}>
          {results.length === 0 ? (
            <p className="tv-search__empty">{text.trim() ? t('Aucun jeu ne correspond.') : t('Tape le début du nom : les jeux apparaissent ici.')}</p>
          ) : (
            <div className="tv-search__track" style={{ transform: `translateX(calc(${Math.max(0, result - 5)} * -13.1vh))` }}>
            {results.map((g, i) => (
              <button
                key={g.id}
                type="button"
                tabIndex={-1}
                className={`tv-search__result${zone === 'results' && i === result ? ' tv-search__result--selected' : ''}`}
                onClick={() => onResult(g)}
              >
                <SearchThumb game={g} />
                <span>{g.name}</span>
              </button>
            ))}
            </div>
          )}
        </div>
        <div className="tv-keys">
          {rows.map((r, ri) => (
            <div key={ri} className={`tv-keys__row${ri === rows.length - 1 ? ' tv-keys__row--actions' : ''}`}>
              {r.map((k, ci) => (
                <button
                  key={k}
                  type="button"
                  tabIndex={-1}
                  className={`tv-key${zone === 'keys' && keyPos.row === ri && keyPos.col === ci ? ' tv-key--selected' : ''}`}
                  onClick={() => onKey(ri, ci)}
                >
                  {labels[k] ?? k}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function SearchThumb({ game }: { game: Game }): React.JSX.Element {
  const art = useFallbacks(useMemo(() => [game.artwork, game.artworkFallback].filter((s): s is string => !!s), [game]))
  if (art.src) return <img className="tv-search__thumb" src={art.src} alt="" onError={art.next} draggable={false} />
  if (game.icon) return <img className="tv-search__thumb tv-search__thumb--icon" src={game.icon} alt="" draggable={false} />
  return <span className="tv-search__thumb" />
}

/** Barre des rubriques : un repère glisse sous la rubrique affichée. */
function SectionNav({ section, device, onPick }: { section: TvSection; device: PadStyle; onPick: (s: TvSection) => void }): React.JSX.Element {
  const nav = useRef<HTMLElement>(null)
  const [mark, setMark] = useState<{ left: number; width: number } | null>(null)
  useLayoutEffect(() => {
    const place = (): void => {
      const el = nav.current?.querySelector<HTMLElement>('.tv-nav__item--active')
      if (el) setMark({ left: el.offsetLeft, width: el.offsetWidth })
    }
    place()
    // La police et les glyphes de la manette changent la largeur des onglets après coup.
    const observer = new ResizeObserver(place)
    if (nav.current) observer.observe(nav.current)
    void document.fonts.ready.then(place)
    return () => observer.disconnect()
  }, [section, device])
  return (
    <nav className="tv-nav" ref={nav} aria-label={t('Rubriques')}>
      <ButtonGlyph button="lb" style={device} />
      {mark && <span className="tv-nav__mark" style={{ transform: `translateX(${mark.left}px)`, width: mark.width }} aria-hidden />}
      {TV_SECTIONS.map((s) => (
        <button
          key={s.id}
          type="button"
          tabIndex={-1}
          className={`tv-nav__item${s.id === section ? ' tv-nav__item--active' : ''}`}
          aria-current={s.id === section ? 'page' : undefined}
          onClick={() => onPick(s.id)}
        >
          {s.label}
        </button>
      ))}
      <ButtonGlyph button="rb" style={device} />
    </nav>
  )
}

function Clock(): React.JSX.Element {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15000)
    return () => window.clearInterval(t)
  }, [])
  return <span className="tv__clock">{now.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</span>
}

/** Symbole d'un bouton, dessiné comme sur la manette branchée (ou la touche du clavier, nommée dans la langue choisie). */
function glyphs(style: PadStyle): Record<TvButton, string> {
  if (style === 'xbox') return { south: 'A', east: 'B', west: 'X', north: 'Y', menu: '≡', view: '⧉', escape: 'B', lb: 'LB', rb: 'RB' }
  return { south: t('Entrée'), east: t('Échap'), west: 'F', north: 'R', menu: 'Tab', view: t('Espace'), escape: t('Échap'), lb: 'Pg ↑', rb: 'Pg ↓' }
}

/** Menu et Vue sont dessinés : les caractères des polices n'ont pas tous la même taille. */
const SHAPES: Partial<Record<string, React.JSX.Element>> = {
  '≡': <path d="M3.5 5h9M3.5 8h9M3.5 11h9" />,
  '⧉': <path d="M3.5 3.5h6v6h-6zM6.5 6.5h6v6h-6z" strokeLinejoin="round" />
}

function ButtonGlyph({ button, style }: { button: TvButton; style: PadStyle }): React.JSX.Element {
  const face = button === 'south' || button === 'east' || button === 'west' || button === 'north' || button === 'escape'
  const symbol = glyphs(style)[button]
  const kind = style === 'clavier' ? 'key' : face ? `face tv-glyph--${style}-${button === 'escape' ? 'east' : button}` : 'small'
  const shape = style === 'clavier' ? undefined : SHAPES[symbol]
  return (
    <span className={`tv-glyph tv-glyph--${kind}`} aria-label={symbol}>
      {shape ? (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
          {shape}
        </svg>
      ) : (
        symbol
      )}
    </span>
  )
}
