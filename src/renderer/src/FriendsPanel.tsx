import { useEffect, useState } from 'react'
import {
  PLATFORM_LABELS,
  friendKey,
  type CommonGamesResult,
  type Friend,
  type FriendState,
  type FriendsOverview,
  type FriendsResult
} from '@shared/types'
import { t, tn } from '@shared/i18n'
import { formatLastPlayed } from './format'
import { CloseIcon } from './Modal'

type OnlinePlatform = 'steam' | 'epic'

interface Props {
  friends: FriendsOverview | null
  loading: boolean
  battlenetInstalled: boolean
  ubisoftInstalled: boolean
  epicDetected: boolean
  onClose: () => void
  onRefresh: () => void
  onOpenSettings: (platform: OnlinePlatform) => void
  onOpenBattlenet: () => void
  onOpenUbisoft: () => void
  onChat: (friend: Friend) => void
  /** Mode « seulement les amis suivis » : une cloche par ami. */
  follow: Follow | null
  /** Ouvre la fiche d'un jeu en commun. */
  onOpenGame: (gameId: string) => void
}

interface Follow {
  keys: ReadonlySet<string>
  onToggle: (friend: Friend) => void
}


const groups = (): { title: string; states: FriendState[] }[] => [
  { title: t('En jeu'), states: ['playing'] },
  { title: t('En ligne'), states: ['online', 'busy', 'away'] },
  { title: t('Hors ligne'), states: ['offline'] }
]

export function FriendsPanel(props: Props): React.JSX.Element {
  const { friends, loading, battlenetInstalled, ubisoftInstalled, epicDetected, onClose, onRefresh, onOpenSettings, onOpenBattlenet, onOpenUbisoft, onChat, follow, onOpenGame } = props

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const anyList = friends?.steam.state === 'ok' || friends?.epic.state === 'ok'
  const showEpic = epicDetected || (!!friends && friends.epic.state !== 'not-configured')

  return (
    <div className="overlay overlay--drawer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={t('Amis')}>
        <header className="drawer__header">
          <h2>{t('Amis')}</h2>
          <div className="drawer__tools">
            {anyList && (
              <button type="button" className="icon-button" onClick={onRefresh} disabled={loading} aria-label={t('Actualiser les amis')} title={t('Actualiser')}>
                <span className={`refresh-icon${loading ? ' refresh-icon--spinning' : ''}`} aria-hidden />
              </button>
            )}
            <button type="button" className="icon-button" onClick={onClose} aria-label={t('Fermer')}>
              <CloseIcon />
            </button>
          </div>
        </header>

        <div className="drawer__body">
          {follow && follow.keys.size === 0 && anyList && (
            <p className="drawer__hint">{t('Clique sur la cloche à côté d’un ami pour être prévenu quand il lance un jeu.')}</p>
          )}
          <h3 className="drawer__platform drawer__platform--steam">Steam</h3>
          <PlatformFriends
            platform="steam"
            result={friends?.steam ?? null}
            loading={loading}
            onOpenSettings={() => onOpenSettings('steam')}
            onRetry={onRefresh}
            onChat={onChat}
            follow={follow}
            onOpenGame={onOpenGame}
          />

          {showEpic && (
            <>
              <h3 className="drawer__platform drawer__platform--epic">Epic Games</h3>
              <PlatformFriends
                platform="epic"
                result={friends?.epic ?? null}
                loading={loading}
                onOpenSettings={() => onOpenSettings('epic')}
                onRetry={onRefresh}
                onChat={null}
                follow={follow}
                onOpenGame={null}
              />
            </>
          )}

          {battlenetInstalled && (
            <>
              <h3 className="drawer__platform drawer__platform--battlenet">Battle.net</h3>
              <div className="notice">
                <p>{t('Battle.net ne permet à aucune autre application de lire ta liste d’amis.')}</p>
                <button type="button" className="button" onClick={onOpenBattlenet}>
                  {t('Ouvrir Battle.net')}
                </button>
              </div>
            </>
          )}

          {ubisoftInstalled && (
            <>
              <h3 className="drawer__platform drawer__platform--ubisoft">Ubisoft Connect</h3>
              <div className="notice">
                <p>{t('Ubisoft Connect ne permet à aucune autre application de lire ta liste d’amis.')}</p>
                <button type="button" className="button" onClick={onOpenUbisoft}>
                  {t('Ouvrir Ubisoft Connect')}
                </button>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  )
}

function PlatformFriends({
  platform,
  result,
  loading,
  onOpenSettings,
  onRetry,
  onChat,
  follow,
  onOpenGame
}: {
  platform: OnlinePlatform
  result: FriendsResult | null
  loading: boolean
  onOpenSettings: () => void
  onRetry: () => void
  /** `null` : la plateforme ne permet pas d'ouvrir une discussion depuis l'extérieur. */
  onChat: ((friend: Friend) => void) | null
  follow: Follow | null
  /** `null` : pas de jeux en commun pour cette plateforme. */
  onOpenGame: ((gameId: string) => void) | null
}): React.JSX.Element {
  const label = PLATFORM_LABELS[platform]
  const [openCommon, setOpenCommon] = useState<string | null>(null)
  if (!result || (loading && result.state !== 'ok')) {
    return <p className="drawer__empty">{t('Chargement des amis…')}</p>
  }
  if (result.state === 'not-configured') {
    return (
      <div className="notice">
        <p>{t('Connecte ton compte {platform} pour voir tes amis et à quoi ils jouent.', { platform: label })}</p>
        <button type="button" className="button button--primary" onClick={onOpenSettings}>
          {t('Connecter {platform}', { platform: label })}
        </button>
      </div>
    )
  }
  if (result.state === 'private') {
    return (
      <div className="notice">
        <p>
          {t('Ta liste d’amis Steam est privée, donc Steam ne la donne pas à l’application. Pour l’afficher, mets')}{' '}
          <strong>{t('Liste d’amis')}</strong> {t('sur')} <strong>Public</strong> {t('dans les paramètres de confidentialité de ton profil.')}
        </p>
        <div className="notice__actions">
          <button type="button" className="button" onClick={() => window.api.openExternalPage('steam-privacy')}>
            {t('Ouvrir les réglages')}
          </button>
          <button type="button" className="button button--ghost" onClick={onRetry}>
            {t('Réessayer')}
          </button>
        </div>
      </div>
    )
  }
  if (result.state === 'error') {
    return (
      <div className="notice notice--error">
        <p>{result.error}</p>
        <div className="notice__actions">
          <button type="button" className="button" onClick={onRetry}>
            {t('Réessayer')}
          </button>
          <button type="button" className="button button--ghost" onClick={onOpenSettings}>
            {t('Compte {platform}', { platform: label })}
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      {result.notice && <p className="drawer__hint">{result.notice}</p>}
      {result.friends.length === 0 ? (
        <p className="drawer__empty">{t('Aucun ami sur {platform}.', { platform: label })}</p>
      ) : (
        groups().map((group) => {
          const list = result.friends.filter((f) => group.states.includes(f.state))
          if (list.length === 0) return null
          return (
            <section key={group.title} className="friends">
              <h4 className="friends__title">
                {group.title} <span className="section__count">{list.length}</span>
              </h4>
              <ul className="friends__list">
                {list.map((f) => (
                  <li
                    key={f.id}
                    className={`friends__item${follow ? ' friends__item--follow' : ''}${onOpenGame ? ' friends__item--common' : ''}`}
                  >
                    <div className="friends__row">
                      {onChat ? (
                        <button type="button" className={`friend friend--${f.state}`} onClick={() => onChat(f)} title={t('Écrire à {name} dans {platform}', { name: f.name, platform: label })}>
                          <FriendContent friend={f} />
                        </button>
                      ) : (
                        <div className={`friend friend--static friend--${f.state}`}>
                          <FriendContent friend={f} />
                        </div>
                      )}
                      {onOpenGame && (
                        <CommonButton
                          friend={f}
                          on={openCommon === f.id}
                          shifted={!!follow}
                          onToggle={() => setOpenCommon((id) => (id === f.id ? null : f.id))}
                        />
                      )}
                      {follow && <FollowButton friend={f} on={follow.keys.has(friendKey(f))} onToggle={() => follow.onToggle(f)} />}
                    </div>
                    {onOpenGame && openCommon === f.id && <CommonGames friend={f} onOpenGame={onOpenGame} />}
                  </li>
                ))}
              </ul>
            </section>
          )
        })
      )}
    </>
  )
}

function CommonButton({ friend, on, shifted, onToggle }: { friend: Friend; on: boolean; shifted: boolean; onToggle: () => void }): React.JSX.Element {
  const label = t('Jeux en commun avec {name}', { name: friend.name })
  return (
    <button
      type="button"
      className={`friend__follow friend__common${shifted ? ' friend__common--shifted' : ''}${on ? ' friend__follow--on' : ''}`}
      onClick={onToggle}
      aria-expanded={on}
      aria-label={label}
      title={label}
    >
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
        <rect x="1.75" y="4.5" width="12.5" height="7.5" rx="3.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
        <path d="M5 7v2.5M3.75 8.25h2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        <circle cx="10.6" cy="7.4" r=".85" fill="currentColor" />
        <circle cx="11.9" cy="9.2" r=".85" fill="currentColor" />
      </svg>
    </button>
  )
}

/** Jeux possédés des deux côtés, lus à la demande (une requête Steam par ami). */
function CommonGames({ friend, onOpenGame }: { friend: Friend; onOpenGame: (gameId: string) => void }): React.JSX.Element {
  const [result, setResult] = useState<CommonGamesResult | null>(null)
  const [all, setAll] = useState(false)
  useEffect(() => {
    let alive = true
    void window.api.getCommonGames(friend.id).then((r) => alive && setResult(r))
    return () => {
      alive = false
    }
  }, [friend.id])
  if (!result) return <p className="common common--empty">{t('Recherche des jeux en commun…')}</p>
  if (result.state === 'private') return <p className="common common--empty">{t('{name} garde sa liste de jeux privée.', { name: friend.name })}</p>
  if (result.state !== 'ok') return <p className="common common--empty">{result.state === 'error' ? result.error : t('Connecte ton compte Steam.')}</p>
  if (result.games.length === 0) return <p className="common common--empty">{t('Aucun jeu en commun sur ses {n} jeux.', { n: result.theirCount })}</p>
  const shown = all ? result.games : result.games.slice(0, 10)
  return (
    <div className="common">
      <p className="common__title">{tn(result.games.length, '{n} jeu en commun', '{n} jeux en commun')}</p>
      <div className="common__list">
        {shown.map((g) => (
          <button key={g.id} type="button" className="common__game" onClick={() => onOpenGame(g.id)} title={t('Ouvrir la fiche du jeu')}>
            {g.name}
          </button>
        ))}
        {result.games.length > 10 && (
          <button type="button" className="common__more" onClick={() => setAll((v) => !v)}>
            {all ? t('Moins') : `+ ${result.games.length - 10}`}
          </button>
        )}
      </div>
    </div>
  )
}

function FollowButton({ friend, on, onToggle }: { friend: Friend; on: boolean; onToggle: () => void }): React.JSX.Element {
  const label = on ? t('Ne plus être prévenu quand {name} lance un jeu', { name: friend.name }) : t('Être prévenu quand {name} lance un jeu', { name: friend.name })
  return (
    <button type="button" className={`friend__follow${on ? ' friend__follow--on' : ''}`} onClick={onToggle} aria-pressed={on} aria-label={label} title={label}>
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
        <path
          d="M8 1.75a4.25 4.25 0 0 0-4.25 4.25v2.6L2.5 11h11l-1.25-2.4V6A4.25 4.25 0 0 0 8 1.75ZM6.25 12.5a1.75 1.75 0 0 0 3.5 0"
          fill={on ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )
}

function FriendContent({ friend: f }: { friend: Friend }): React.JSX.Element {
  return (
    <>
      <span className="friend__avatar">
        {f.avatar ? (
          <img src={f.avatar} alt="" loading="lazy" />
        ) : (
          <span className="friend__initial" aria-hidden>
            {f.name.trim().charAt(0).toUpperCase() || '?'}
          </span>
        )}
        <span className="friend__dot" aria-hidden />
      </span>
      <span className="friend__text">
        <span className="friend__name">{f.name}</span>
        <span className="friend__status">{statusText(f)}</span>
      </span>
    </>
  )
}

function statusText(f: Friend): string {
  switch (f.state) {
    case 'playing':
      return f.game ?? t('En jeu')
    case 'online':
      return t('En ligne')
    case 'busy':
      return t('Occupé')
    case 'away':
      return t('Absent')
    case 'offline': {
      const seen = formatLastPlayed(f.lastOnline)
      return seen ? t('Vu {when}', { when: seen }) : t('Hors ligne')
    }
  }
}
