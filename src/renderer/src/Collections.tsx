import { useState } from 'react'
import type { Collection, Game } from '@shared/types'
import { t } from '@shared/i18n'
import { Modal } from './Modal'

/** Identifiant court et stable d'une nouvelle collection. */
function newId(): string {
  return `c${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
}

/**
 * Collections d'un jeu : cocher celles qui le contiennent, en créer une, renommer ou supprimer.
 * Chaque collection non vide a sa rangée sur l'accueil.
 */
export function CollectionsModal({
  game,
  collections,
  onChange,
  onClose
}: {
  game: Game
  collections: Collection[]
  onChange: (next: Collection[]) => void
  onClose: () => void
}): React.JSX.Element {
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const trimmed = name.trim()
  const exists = collections.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())

  const toggle = (c: Collection): void =>
    onChange(
      collections.map((x) => (x.id !== c.id ? x : { ...x, games: x.games.includes(game.id) ? x.games.filter((g) => g !== game.id) : [...x.games, game.id] }))
    )

  const create = (): void => {
    if (!trimmed || exists || collections.length >= 50) return
    onChange([...collections, { id: newId(), name: trimmed.slice(0, 40), games: [game.id] }])
    setName('')
  }

  const rename = (c: Collection): void => {
    const next = draft.trim().slice(0, 40)
    if (next && next !== c.name) onChange(collections.map((x) => (x.id === c.id ? { ...x, name: next } : x)))
    setEditing(null)
  }

  return (
    <Modal title={t('Collections · {name}', { name: game.name })} onClose={onClose}>
      <p className="collections__hint">{t('Chaque collection a sa rangée sur l’accueil. Coche celles qui contiennent ce jeu.')}</p>
      {collections.length > 0 && (
        <ul className="collections">
          {collections.map((c) => (
            <li key={c.id} className="collections__item">
              {editing === c.id ? (
                <input
                  className="field__input collections__rename"
                  value={draft}
                  autoFocus
                  maxLength={40}
                  aria-label={t('Nouveau nom de {name}', { name: c.name })}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={() => rename(c)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') rename(c)
                    if (e.key === 'Escape') {
                      e.stopPropagation()
                      setEditing(null)
                    }
                  }}
                />
              ) : (
                <label className="collections__check">
                  <input type="checkbox" checked={c.games.includes(game.id)} onChange={() => toggle(c)} />
                  <span className="collections__name">{c.name}</span>
                  <span className="collections__count">{c.games.length}</span>
                </label>
              )}
              <button
                type="button"
                className="icon-button"
                aria-label={t('Renommer {name}', { name: c.name })}
                title={t('Renommer')}
                onClick={() => {
                  setDraft(c.name)
                  setEditing(c.id)
                }}
              >
                <PenIcon />
              </button>
              <button
                type="button"
                className="icon-button icon-button--danger"
                aria-label={t('Supprimer la collection {name}', { name: c.name })}
                title={t('Supprimer la collection (les jeux restent dans la bibliothèque)')}
                onClick={() => onChange(collections.filter((x) => x.id !== c.id))}
              >
                <TrashIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="collections__new"
        onSubmit={(e) => {
          e.preventDefault()
          create()
        }}
      >
        <input
          className="field__input"
          value={name}
          maxLength={40}
          placeholder={t('Nouvelle collection, par exemple « VR » ou « Coop »')}
          aria-label={t('Nom de la nouvelle collection')}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="button button--primary" disabled={!trimmed || exists}>
          {t('Créer')}
        </button>
      </form>
      {exists && <p className="collections__error">{t('Une collection porte déjà ce nom.')}</p>}
    </Modal>
  )
}

function PenIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
      <path d="M10.5 2.5l3 3L6 13H3v-3l7.5-7.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

function TrashIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
      <path
        d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 9h6.6l.7-9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
