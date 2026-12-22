import { useEffect, useRef, useState } from 'react'
import { t } from '@shared/i18n'
import type { Game, Preferences } from '@shared/types'
import { ProfileView } from './Profile'
import { useTvSection, type TvSectionProps } from './tvSection'

interface Props extends TvSectionProps {
  games: Game[]
  prefs: Preferences
  onOpenPage: (game: Game) => void
  onLaunch: (game: Game) => void
}

/** Le profil au mode télé : le même qu'au bureau, agrandi, en lecture seule ; haut et bas le font défiler. */
export function TvProfile({ games, prefs, onOpenPage, onLaunch, report, sound }: Props): React.JSX.Element {
  const root = useRef<HTMLDivElement>(null)
  // Le profil est dessiné pour un écran de bureau : on l'agrandit à la hauteur de la télé.
  const [zoom, setZoom] = useState(() => Math.max(1, window.innerHeight / 820))
  useEffect(() => {
    const onResize = (): void => setZoom(Math.max(1, window.innerHeight / 820))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useTvSection(report, {
    hints: [{ button: 'south', label: t('Faire défiler') }],
    handle: (intent) => {
      const scroller = root.current?.querySelector<HTMLElement>('.profile__scroll')
      if (!scroller || !['up', 'down', 'a'].includes(intent)) return false
      const step = scroller.clientHeight * 0.6 * (intent === 'up' ? -1 : 1)
      const before = scroller.scrollTop
      const atEnd = before + scroller.clientHeight >= scroller.scrollHeight - 2
      // A au bas de la page remonte en haut.
      const target = intent === 'a' && atEnd ? 0 : before + step
      if (Math.round(target) === Math.round(before) || (intent !== 'a' && ((step < 0 && before <= 0) || (step > 0 && atEnd)))) {
        sound('error')
        return true
      }
      scroller.scrollTo({ top: target, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      sound('move')
      return true
    }
  })

  return (
    <div className="tvp" ref={root} style={{ zoom }}>
      <ProfileView
        className="tv-profile"
        games={games}
        settings={prefs.profile}
        collections={prefs.collections}
        gameStatus={prefs.gameStatus}
        finishedAt={prefs.finishedAt}
        favorites={new Set(prefs.favorites)}
        onOpenPage={onOpenPage}
        onLaunch={onLaunch}
      />
    </div>
  )
}
