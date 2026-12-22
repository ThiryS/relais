import { useCallback, useEffect, useState } from 'react'
import type { UpdateStatus } from '@shared/types'
import { locale, t } from '@shared/i18n'
import { formatTime } from './format'
import { Modal } from './Modal'

/** État de la mise à jour, tenu à jour par le processus principal. */
export function useUpdate(): { status: UpdateStatus | null; check: () => Promise<void>; checking: boolean } {
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const [checking, setChecking] = useState(false)
  useEffect(() => {
    void window.api.getUpdate().then(setStatus)
    return window.api.onUpdateChanged(setStatus)
  }, [])
  const check = useCallback(async () => {
    setChecking(true)
    // Une vérification est souvent quasi instantanée : on laisse voir qu’elle a eu lieu.
    const [next] = await Promise.all([window.api.getUpdate(true), new Promise((r) => setTimeout(r, 450))])
    setStatus(next)
    setChecking(false)
  }, [])
  return { status, check, checking }
}

/** Texte d'une mise à jour en cours : téléchargement de l'installeur (depuis le site), puis installation. */
export function installingLabel(status: UpdateStatus): string {
  if (status.state === 'installing' && status.progress !== undefined) return t('Téléchargement… {percent} %', { percent: Math.round(status.progress * 100) })
  return t('Installation…')
}

/** Pastille de la barre de titre, visible seulement quand une version plus récente attend. */
export function UpdateBadge({ status, onOpen }: { status: UpdateStatus | null; onOpen: () => void }): React.JSX.Element | null {
  if (status?.state !== 'available' && status?.state !== 'installing') return null
  return (
    <button type="button" className="titlebar__update" onClick={onOpen} disabled={status.state === 'installing'}>
      <UpdateIcon />
      {status.state === 'installing' ? installingLabel(status) : t('Version {version} disponible', { version: status.version })}
    </button>
  )
}

export function UpdateModal({ status, onClose }: { status: UpdateStatus; onClose: () => void }): React.JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const installing = status.state === 'installing'

  const install = async (): Promise<void> => {
    setError(null)
    const result = await window.api.installUpdate()
    if (!result.ok) setError(result.error)
  }

  if (status.state !== 'available' && !installing) {
    return (
      <Modal title={t('Mise à jour')} onClose={onClose}>
        <p className="modal__text">{status.state === 'error' ? status.error : t('L’application est à jour.')}</p>
        <div className="modal__actions">
          <button type="button" className="button" onClick={onClose}>
            {t('Fermer')}
          </button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title={t('Version {version}', { version: status.version })} onClose={installing ? () => undefined : onClose}>
      {status.state === 'available' && (
        <>
          <p className="update__meta">
            {t('Construite le {date} · {size}', { date: formatDate(status.date), size: formatSize(status.size) })}
          </p>
          {status.notes.length > 0 && (
            <ul className="update__notes">
              {status.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
        </>
      )}
      <p className="modal__text">
        {t('L’application se ferme le temps de l’installation, puis se rouvre d’elle-même. Tes comptes, préférences et temps de jeu sont conservés.')}
      </p>
      {error && <p className="form__error">{error}</p>}
      <div className="modal__actions">
        <button type="button" className="button button--ghost" onClick={onClose} disabled={installing}>
          {t('Plus tard')}
        </button>
        <button type="button" className="button button--primary" onClick={install} disabled={installing}>
          {installing && <span className="spinner" />}
          {installing ? installingLabel(status) : t('Installer et redémarrer')}
        </button>
      </div>
    </Modal>
  )
}

/** Ligne « Mises à jour » de l'onglet Général des réglages. */
export function UpdateSetting({
  version,
  status,
  checking,
  onCheck,
  onOpen
}: {
  version: string | null
  status: UpdateStatus | null
  checking: boolean
  onCheck: () => void
  onOpen: () => void
}): React.JSX.Element {
  const line =
    status === null
      ? ''
      : status.state === 'unsupported'
        ? t('Les mises à jour concernent la version installée de l’application.')
        : status.state === 'available'
          ? t('La version {version} est prête à être installée.', { version: status.version })
          : status.state === 'installing'
            ? status.progress !== undefined
              ? t('Téléchargement de la version {version}… {percent} %', { version: status.version, percent: Math.round(status.progress * 100) })
              : t('Installation de la version {version}…', { version: status.version })
            : status.state === 'error'
              ? status.error
              : status.checkedAt
                ? t('À jour · vérifié à {time}', { time: formatTime(status.checkedAt) })
                : t('À jour.')
  return (
    <div className="update-setting">
      <span className="toggle__text">
        <span className="toggle__label">{t('Version {version}', { version: version ?? '…' })}</span>
        <span className={`toggle__hint${status?.state === 'error' ? ' update-setting__error' : ''}`}>{line}</span>
      </span>
      {status?.state === 'available' ? (
        <button type="button" className="button button--primary" onClick={onOpen}>
          {t('Mettre à jour')}
        </button>
      ) : (
        status?.state !== 'unsupported' && (
          <button type="button" className="button button--ghost" onClick={onCheck} disabled={checking || status?.state === 'installing'}>
            {checking && <span className="spinner" />}
            {checking ? t('Recherche…') : t('Rechercher')}
          </button>
        )
      )}
    </div>
  )
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return t('date inconnue')
  return t('{date} à {time}', { date: d.toLocaleDateString(locale(), { day: 'numeric', month: 'long' }), time: formatTime(d.getTime()) })
}

function formatSize(bytes: number): string {
  return t('{size} Mo', { size: (bytes / 1024 / 1024).toLocaleString(locale(), { maximumFractionDigits: 0 }) })
}

function UpdateIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
      <path
        d="M8 2.5v7.5m0 0L5 7m3 3l3-3M3 12.5h10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
