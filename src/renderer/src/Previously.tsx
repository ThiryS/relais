import { useEffect, useState } from 'react'
import { GAME_STATUS_LABELS, type AchievementInfo, type CaptureItem, type Game, type GameStatus } from '@shared/types'
import { locale, t, tn } from '@shared/i18n'
import { firstOfMonth, formatLastPlayed } from './format'
import { CloseIcon } from './Modal'
import { localDay } from './gameTracking'
import { formatSession, lastSession, unlockedOn } from './sessionMath'

/** La carte reste ce temps à l'écran (le jeu se lance pendant ce temps). */
const SHOW_MS = 25_000

interface Recap {
  day: number
  seconds: number | null
  achievements: AchievementInfo[]
  capture: CaptureItem | null
}

const dayFormat = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
const shortDay = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long' })

/**
 * « Précédemment dans… » : quand on relance un jeu délaissé, un rappel façon générique de série,
 * le temps que le jeu démarre : la dernière partie, les succès de ce jour-là, la dernière capture, ta note.
 */
export function Previously({ game, status, note, onClose }: { game: Game; status: GameStatus | null; note: string; onClose: () => void }): React.JSX.Element | null {
  const [recap, setRecap] = useState<Recap | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [history, captures, page] = await Promise.all([
        window.api.getPlayHistory(),
        window.api.getCaptures().catch(() => [] as CaptureItem[]),
        game.platform === 'steam' ? window.api.getGamePage(game.id).catch(() => null) : Promise.resolve(null)
      ])
      if (cancelled) return
      const last = lastSession(history, game.id)
      // La date de la plateforme fait foi ; la durée vient de Relais, s'il a mesuré cette journée-là.
      const day = game.lastPlayed ?? (last ? new Date(`${last.day}T12:00`).getTime() : Date.now())
      const key = localDay(day)
      setRecap({
        day,
        seconds: last?.day === key ? last.seconds : null,
        achievements: page?.achievements ? unlockedOn(page.achievements, key) : [],
        capture: captures.filter((c) => c.gameId === game.id).sort((a, b) => b.takenAt - a.takenAt)[0] ?? null
      })
    })()
    const timer = window.setTimeout(onClose, SHOW_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [game, onClose])

  if (!recap) return null
  const duration = recap.seconds && recap.seconds >= 60 ? formatSession(Math.round(recap.seconds / 60)) : null
  const shown = recap.achievements.slice(0, 3)
  return (
    <aside className="previously" role="status" aria-label={t('Précédemment dans {name}', { name: game.name })}>
      <button type="button" className="icon-button previously__close" onClick={onClose} aria-label={t('Fermer')}>
        <CloseIcon />
      </button>
      <p className="previously__eyebrow">{t('Précédemment dans…')}</p>
      <h2 className="previously__name">{game.name}</h2>
      <p className="previously__line">
        {duration
          ? t('Ta dernière partie, {date}, {duration}', { date: firstOfMonth(dayFormat.format(recap.day)), duration })
          : t('Ta dernière partie, {date}', { date: firstOfMonth(dayFormat.format(recap.day)) })}{' '}
        <span className="previously__dim">({formatLastPlayed(recap.day)})</span>
      </p>
      {recap.capture && (
        <figure className="previously__capture">
          <img src={`jaquette://capture-mini/${recap.capture.id}`} alt="" draggable={false} />
          <figcaption>{t('Ta dernière capture, le {date}', { date: firstOfMonth(shortDay.format(recap.capture.takenAt)) })}</figcaption>
        </figure>
      )}
      {shown.length > 0 && (
        <p className="previously__line">
          {tn(recap.achievements.length, 'Ce jour-là, un succès\u00a0: {list}', 'Ce jour-là, {n} succès\u00a0: {list}', {
            list: shown.map((a) => t('«\u00a0{name}\u00a0»', { name: a.name })).join(', ')
          })}
          {recap.achievements.length > shown.length ? '…' : '.'}
        </p>
      )}
      {status && <p className="previously__line">{t('Suivi\u00a0: {status}', { status: GAME_STATUS_LABELS[status] })}</p>}
      {note.trim() && <blockquote className="previously__note">{note.trim()}</blockquote>}
      <span className="previously__timer" style={{ animationDuration: `${SHOW_MS}ms` }} aria-hidden />
    </aside>
  )
}
