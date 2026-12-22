import { useEffect, useMemo, useRef, useState } from 'react'
import { BREAK_REMINDER_CHOICES, TV_SAVER_CHOICES, type Preferences } from '@shared/types'
import { t } from '@shared/i18n'
import { Ambient } from './TvParts'
import { clamp, useTvSection, type SectionHint, type TvSectionProps } from './tvSection'
import { IS_LINUX } from './system'

type Row =
  | { kind: 'group'; label: string }
  | { kind: 'toggle'; key: keyof Preferences; label: string; hint: string }
  | { kind: 'choice'; key: keyof Preferences; label: string; hint: string; options: { value: string; label: string }[]; numeric?: boolean }
  | { kind: 'action'; label: string; hint: string }

type Item = Exclude<Row, { kind: 'group' }>

const hours = (m: number): string => (m === 0 ? t('Jamais') : m % 60 ? t('{h} h {m}', { h: Math.floor(m / 60), m: m % 60 }) : t('{h} h', { h: m / 60 }))

function buildRows(p: Preferences): Row[] {
  return [
    {
      kind: 'choice',
      key: 'language',
      label: t('Langue'),
      hint: IS_LINUX
        ? t('La langue de l’interface, des notifications et des menus. « Comme le système » suit la langue de ton ordinateur.')
        : t('La langue de l’interface, des notifications et des menus. « Comme Windows » suit la langue de ton ordinateur.'),
      options: [
        { value: 'auto', label: IS_LINUX ? t('Comme le système') : t('Comme Windows') },
        { value: 'fr', label: 'Français' },
        { value: 'en', label: 'English' }
      ]
    },
    { kind: 'group', label: t('Mode télé') },
    { kind: 'toggle', key: 'tvSounds', label: t('Sons de la manette'), hint: t('De petits sons quand la sélection bouge, s’ouvre ou se ferme, pour sentir la manette répondre.') },
    {
      kind: 'choice',
      key: 'tvSaver',
      label: t('Écran de veille'),
      numeric: true,
      hint: t('Sans bouton touché pendant ce temps, et sans jeu en cours, l’écran laisse place à tes jeux et le robot s’endort. Rien ne reste fixe, ce qui ménage les télés OLED.'),
      options: TV_SAVER_CHOICES.map((m) => ({ value: String(m), label: m === 0 ? t('Jamais') : t('Après {n} min', { n: m }) }))
    },
    ...(p.tvSaver > 0
      ? [
          {
            kind: 'choice' as const,
            key: 'tvSaverMode' as const,
            label: t('Pendant la veille'),
            hint:
              p.tvSaverMode === 'videos'
                ? t('Les bandes-annonces de tes favoris et de ta liste de souhaits Steam, dans le désordre. Sans bande-annonce à passer, les images reprennent.')
                : t('Les grandes images de tes jeux installés, en fondu lent.'),
            options: [
              { value: 'images', label: t('Images de tes jeux') },
              { value: 'videos', label: t('Bandes-annonces') }
            ]
          }
        ]
      : []),
    ...(p.tvSaver > 0 && p.tvSaverMode === 'videos'
      ? [{ kind: 'toggle' as const, key: 'tvSaverSound' as const, label: t('Son des bandes-annonces'), hint: t('Le son monte doucement à chaque vidéo, à un volume modéré. Coupé, elles passent en silence.') }]
      : []),
    {
      kind: 'choice',
      key: 'tvAuto',
      label: t('Ouvrir le mode télé'),
      hint: t('F11 l’ouvre et le referme à tout moment. Relais peut aussi s’ouvrir directement en mode télé, ou y passer dès qu’une manette s’allume.'),
      options: [
        { value: 'jamais', label: t('Avec F11') },
        { value: 'demarrage', label: t('À l’ouverture') },
        { value: 'manette', label: t('Avec une manette') }
      ]
    },
    { kind: 'group', label: t('Accueil et parties') },
    { kind: 'toggle', key: 'glass', label: t('Effet verre'), hint: t('Panneaux, onglets et boutons en verre translucide posés sur l’image du jeu. Désactivé : habillage sombre et opaque, plus léger.') },
    { kind: 'toggle', key: 'mascot', label: t('Le robot Relais'), hint: t('Il cligne des yeux sur l’accueil, s’endort quand tu t’absentes et s’anime quand un jeu se lance.') },
    {
      kind: 'toggle',
      key: 'heroTrailers',
      label: t('Bandes-annonces sur l’accueil'),
      hint: t('Sur l’accueil du bureau, l’affiche du jeu laisse place à sa bande-annonce, sans le son, après 5 secondes sans bouger la souris.')
    },
    {
      kind: 'toggle',
      key: 'previously',
      label: t('Précédemment dans…'),
      hint: t('Quand tu relances un jeu délaissé depuis deux semaines : ta dernière partie, tes succès de ce jour-là, ta dernière capture et ta note.')
    },
    {
      kind: 'choice',
      key: 'breakReminder',
      label: t('Rappel de pause'),
      numeric: true,
      hint: t('Une notification après ce temps de jeu d’affilée, puis à chaque palier.'),
      options: BREAK_REMINDER_CHOICES.map((m) => ({ value: String(m), label: hours(m) }))
    },
    { kind: 'group', label: t('Notifications') },
    { kind: 'toggle', key: 'downloadAlerts', label: t('Un jeu est prêt'), hint: t('Quand Steam a fini d’installer ou de mettre à jour un jeu. Un clic sur la notification le lance.') },
    { kind: 'toggle', key: 'notifyEpicFree', label: t('Jeux offerts par Epic'), hint: t('Quand Epic Games offre un nouveau jeu, en général le jeudi à 17 h.') },
    { kind: 'toggle', key: 'wishlistAlerts', label: t('Soldes de ta liste de souhaits'), hint: t('Quand un jeu de ta liste de souhaits Steam passe en solde, une fois par réduction.') },
    { kind: 'toggle', key: 'weeklyRecap', label: t('Bilan de la semaine'), hint: t('Le dimanche soir, ton temps de jeu de la semaine et tes jeux les plus joués.') },
    {
      kind: 'choice',
      key: 'friendAlerts',
      label: t('Quand un ami lance un jeu'),
      hint: t('Une notification quand un ami Steam ou Epic commence une partie. « Ceux que je suis » se choisit dans le panneau Amis.'),
      options: [
        { value: 'all', label: t('Tous mes amis') },
        { value: 'followed', label: t('Ceux que je suis') },
        { value: 'off', label: t('Jamais') }
      ]
    },
    { kind: 'group', label: t('Et le reste') },
    {
      kind: 'action',
      label: t('Comptes, sauvegardes, garde-robe du robot…'),
      hint: IS_LINUX
        ? t('Les comptes Steam et Epic, les sauvegardes, la tenue du robot, le démarrage avec la session et le journal : tous les réglages de Relais.')
        : t('Les comptes Steam et Epic, les sauvegardes, la tenue du robot, le démarrage avec Windows et le journal : tous les réglages de Relais.')
    }
  ]
}

interface Props extends TvSectionProps {
  prefs: Preferences
  onChange: (changes: Partial<Preferences>) => void
  onMore: () => void
}

/** Réglages du mode télé : les options utiles du canapé, chacune changée à la manette. */
export function TvSettings({ prefs, onChange, onMore, report, sound }: Props): React.JSX.Element {
  const rows = useMemo(() => buildRows(prefs), [prefs])
  const items = rows.filter((r): r is Item => r.kind !== 'group')
  const [index, setIndex] = useState(0)
  const i = clamp(index, 0, items.length - 1)
  const item = items[i]

  const value = (r: Item): string => (r.kind === 'action' ? '' : String(prefs[r.key]))
  const set = (r: Item, v: string): void => {
    if (r.kind === 'toggle') onChange({ [r.key]: v === 'true' } as Partial<Preferences>)
    else if (r.kind === 'choice') onChange({ [r.key]: r.numeric ? Number(v) : v } as Partial<Preferences>)
  }
  /** Gauche / droite : option voisine (sans boucler) ; A : option suivante (en boucle). */
  const step = (r: Item, dir: 1 | -1, wrap: boolean): boolean => {
    if (r.kind === 'toggle') {
      const next = wrap ? !prefs[r.key] : dir > 0
      if (next === prefs[r.key]) return false
      set(r, String(next))
      return true
    }
    if (r.kind !== 'choice') return false
    const at = r.options.findIndex((o) => o.value === value(r))
    const n = r.options.length
    const next = wrap ? (at + dir + n) % n : clamp(at + dir, 0, n - 1)
    if (next === at) return false
    set(r, r.options[next].value)
    return true
  }

  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    listRef.current?.querySelector('.tvset-row--selected')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [i])

  const hints: SectionHint[] = [{ button: 'south', label: item.kind === 'action' ? t('Ouvrir') : item.kind === 'toggle' ? (prefs[item.key] ? t('Désactiver') : t('Activer')) : t('Changer') }]
  useTvSection(report, {
    hints,
    handle: (intent) => {
      if (intent === 'up' || intent === 'down') {
        const next = clamp(i + (intent === 'up' ? -1 : 1), 0, items.length - 1)
        sound(next === i ? 'error' : 'move')
        setIndex(next)
        return true
      }
      if (intent === 'left' || intent === 'right') {
        sound(step(item, intent === 'left' ? -1 : 1, false) ? 'move' : 'error')
        return true
      }
      if (intent === 'a') {
        if (item.kind === 'action') {
          sound('open')
          onMore()
        } else sound(step(item, 1, true) ? 'select' : 'error')
        return true
      }
      return false
    }
  })

  let n = -1
  return (
    <div className="tvset">
      <Ambient game={null} />
      <header className="tvset__head">
        <p className="tv-eyebrow">{t('Réglages')}</p>
        <h1 className="tv-title">{t('Relais, à ta façon')}</h1>
      </header>
      <div className="tvset__body">
        <div className="tvset__list" ref={listRef}>
          {rows.map((r) => {
            if (r.kind === 'group')
              return (
                <h2 key={`g-${r.label}`} className="tvset__group">
                  {r.label}
                </h2>
              )
            const k = ++n
            const selected = k === i
            const v = value(r)
            return (
              <button
                key={r.kind === 'action' ? 'action' : r.key}
                type="button"
                tabIndex={-1}
                className={`tvset-row${selected ? ' tvset-row--selected' : ''}`}
                onMouseEnter={() => setIndex(k)}
                onClick={() => {
                  setIndex(k)
                  if (r.kind === 'action') onMore()
                  else step(r, 1, true)
                }}
              >
                <span className="tvset-row__label">{r.label}</span>
                {r.kind === 'toggle' && (
                  <span className={`tvset-switch${v === 'true' ? ' tvset-switch--on' : ''}`} aria-label={v === 'true' ? t('Activé') : t('Désactivé')}>
                    <i />
                  </span>
                )}
                {r.kind === 'choice' && (
                  <span className="tvset-choice">
                    <span className="tvset-choice__arrow" aria-hidden>
                      ‹
                    </span>
                    <span className="tvset-choice__value" key={v}>
                      {r.options.find((o) => o.value === v)?.label ?? v}
                    </span>
                    <span className="tvset-choice__arrow" aria-hidden>
                      ›
                    </span>
                    <span className="tvset-choice__dots" aria-hidden>
                      {r.options.map((o) => (
                        <i key={o.value} className={o.value === v ? 'on' : undefined} />
                      ))}
                    </span>
                  </span>
                )}
                {r.kind === 'action' && (
                  <span className="tvset-row__go" aria-hidden>
                    ›
                  </span>
                )}
              </button>
            )
          })}
        </div>
        <aside className="tvset__about" key={i}>
          <h3>{item.label}</h3>
          <p>{item.hint}</p>
        </aside>
      </div>
    </div>
  )
}
