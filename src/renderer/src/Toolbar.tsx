import { forwardRef } from 'react'
import {
  PLATFORMS,
  PLATFORM_LABELS,
  SHOW_FILTERS,
  type Library,
  type Platform,
  type PlatformFilter,
  type ShowFilter,
  type SortKey
} from '@shared/types'
import { t } from '@shared/i18n'
import { byShow } from './filter'

const SORT_KEYS: readonly SortKey[] = ['name', 'lastPlayed', 'playtime', 'size']

function sortLabel(key: SortKey): string {
  switch (key) {
    case 'name':
      return t('Nom')
    case 'lastPlayed':
      return t('Dernière partie')
    case 'playtime':
      return t('Temps de jeu')
    case 'size':
      return t('Taille')
  }
}

interface Props {
  library: Library
  query: string
  onQueryChange: (query: string) => void
  platform: PlatformFilter
  onPlatformChange: (platform: PlatformFilter) => void
  show: ShowFilter
  onShowChange: (show: ShowFilter) => void
  sort: SortKey
  onSortChange: (sort: SortKey) => void
}

export const Toolbar = forwardRef<HTMLInputElement, Props>(function Toolbar(
  { library, query, onQueryChange, platform, onPlatformChange, show, onShowChange, sort, onSortChange },
  searchRef
) {
  const shown = byShow(library.games, show)
  const total = shown.length
  const countFor = (p: Platform): number => shown.filter((g) => g.platform === p).length
  const hasNotInstalled = library.games.some((g) => !g.installed)

  return (
    <div className="toolbar">
      <div className="search">
        <svg className="search__icon" viewBox="0 0 16 16" width="15" height="15" aria-hidden>
          <path
            d="M7 1.5a5.5 5.5 0 0 1 4.38 8.82l3.15 3.15a.75.75 0 1 1-1.06 1.06l-3.15-3.15A5.5 5.5 0 1 1 7 1.5Zm0 1.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"
            fill="currentColor"
          />
        </svg>
        <input
          ref={searchRef}
          className="search__input"
          type="search"
          placeholder={t('Rechercher un jeu')}
          aria-label={t('Rechercher un jeu')}
          value={query}
          spellCheck={false}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              onQueryChange('')
              e.currentTarget.blur()
            }
          }}
        />
        {query ? (
          <button type="button" className="search__clear" onClick={() => onQueryChange('')} aria-label={t('Effacer la recherche')}>
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden>
              <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        ) : (
          <kbd className="search__hint">Ctrl+F</kbd>
        )}
      </div>

      <div className="filters" role="radiogroup" aria-label={t('Plateforme')}>
        <FilterChip active={platform === 'all'} onClick={() => onPlatformChange('all')} label={t('Toutes')} detail={String(total)} />
        {PLATFORMS.map((p) => {
          const status = library.platforms[p]
          const detail = status.error ? t('Erreur') : status.detected ? String(countFor(p)) : t('Non installé')
          return (
            <FilterChip
              key={p}
              platform={p}
              active={platform === p}
              disabled={!status.detected}
              error={!!status.error}
              title={status.error ?? (status.detected ? undefined : t('{platform} n’est pas installé sur ce PC', { platform: PLATFORM_LABELS[p] }))}
              onClick={() => onPlatformChange(platform === p ? 'all' : p)}
              label={PLATFORM_LABELS[p]}
              detail={detail}
            />
          )
        })}
      </div>

      {hasNotInstalled && (
        <div className="segmented" role="radiogroup" aria-label={t('Jeux affichés')}>
          {SHOW_FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={show === value}
              className={`segmented__option${show === value ? ' segmented__option--active' : ''}`}
              onClick={() => onShowChange(value)}
            >
              {value === 'all' ? t('Tous') : t('Installés')}
            </button>
          ))}
        </div>
      )}

      <label className="sort">
        <span className="sort__label">{t('Trier par')}</span>
        <select className="sort__select" title={t('Trier par')} value={sort} onChange={(e) => onSortChange(e.target.value as SortKey)}>
          {SORT_KEYS.map((key) => (
            <option key={key} value={key}>
              {sortLabel(key)}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
})

interface ChipProps {
  label: string
  detail: string
  active: boolean
  onClick: () => void
  platform?: string
  disabled?: boolean
  error?: boolean
  title?: string
}

function FilterChip({ label, detail, active, onClick, platform, disabled, error, title }: ChipProps): React.JSX.Element {
  const classes = ['chip', platform ? `chip--${platform}` : '', active ? 'chip--active' : '', error ? 'chip--error' : '']
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      className={classes.filter(Boolean).join(' ')}
      onClick={onClick}
      disabled={disabled}
      title={title}
    >
      {platform && <span className="chip__dot" aria-hidden />}
      <span className="chip__label">{label}</span>
      <span className="chip__detail">{detail}</span>
    </button>
  )
}
