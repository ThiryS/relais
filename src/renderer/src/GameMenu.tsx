import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PLATFORM_LABELS, type Game } from '@shared/types'
import { t } from '@shared/i18n'

export interface MenuState {
  game: Game
  x: number
  y: number
}

interface Props {
  menu: MenuState
  favorite: boolean
  hidden: boolean
  onClose: () => void
  onLaunch: (game: Game) => void
  onToggleFavorite: (game: Game) => void
  onToggleHidden: (game: Game) => void
  onOpenFolder: (game: Game) => void
  onUninstall: (game: Game) => void
  onCollections: (game: Game) => void
  onOpenPage: (game: Game) => void
}

/** Menu du clic droit sur une carte de jeu. */
export function GameMenu(props: Props): React.JSX.Element {
  const { menu, favorite, hidden, onClose } = props
  const { game } = menu
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: menu.x, top: menu.y })

  // Le menu reste dans la fenêtre, même ouvert près d'un bord.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    setPosition({
      left: Math.min(menu.x, window.innerWidth - width - 8),
      top: Math.min(menu.y, window.innerHeight - height - 8)
    })
    el.querySelector<HTMLButtonElement>('button')?.focus()
  }, [menu.x, menu.y])

  useEffect(() => {
    const close = (): void => onClose()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
        const i = items.indexOf(document.activeElement as HTMLButtonElement)
        items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    document.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
      document.removeEventListener('scroll', close, true)
    }
  }, [onClose])

  const item = (label: string, action: () => void, danger = false): React.JSX.Element => (
    <button
      type="button"
      role="menuitem"
      className={`menu__item${danger ? ' menu__item--danger' : ''}`}
      onClick={() => {
        onClose()
        action()
      }}
    >
      {label}
    </button>
  )

  return (
    <div className="menu-layer" onMouseDown={onClose} onContextMenu={(e) => (e.preventDefault(), onClose())}>
      <div
        ref={ref}
        className="menu"
        role="menu"
        aria-label={game.name}
        style={position}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <p className="menu__title">{game.name}</p>
        {item(game.installed ? t('Jouer') : t('Installer avec {platform}', { platform: PLATFORM_LABELS[game.platform] }), () => props.onLaunch(game))}
        {item(t('Fiche du jeu'), () => props.onOpenPage(game))}
        {item(favorite ? t('Retirer des favoris') : t('Ajouter aux favoris'), () => props.onToggleFavorite(game))}
        {item(t('Collections…'), () => props.onCollections(game))}
        {item(hidden ? t('Remettre dans la bibliothèque') : t('Masquer de la bibliothèque'), () => props.onToggleHidden(game))}
        {game.installPath && (
          <>
            <span className="menu__separator" />
            {item(t('Ouvrir le dossier'), () => props.onOpenFolder(game))}
            {item(t('Désinstaller avec {platform}…', { platform: PLATFORM_LABELS[game.platform] }), () => props.onUninstall(game), true)}
          </>
        )}
      </div>
    </div>
  )
}

/** Message affiché après « Désinstaller » : chaque plateforme garde la main sur ses jeux. */
export function uninstallHint(game: Game): string {
  switch (game.platform) {
    case 'steam':
      return t('Steam demande de confirmer la désinstallation de {name}.', { name: game.name })
    case 'epic':
      return t('Epic Games s’ouvre sur ta bibliothèque : « … » sur {name}, puis « Désinstaller ».', { name: game.name })
    case 'battlenet':
      return t('Battle.net s’ouvre : choisis {name}, roue dentée à côté de « Jouer », puis « Désinstaller ».', { name: game.name })
    case 'ubisoft':
      return t('Ubisoft Connect demande de confirmer la désinstallation de {name}.', { name: game.name })
  }
}
