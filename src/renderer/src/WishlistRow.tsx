import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { WishlistItem } from '@shared/types'
import { t, tn } from '@shared/i18n'

const TILE_MIN = 136
const TILE_GAP = 16

/** Liste de souhaits Steam sur l'accueil : les soldes d'abord, avec le prix du moment. */
export function WishlistRow(): React.JSX.Element | null {
  const [items, setItems] = useState<WishlistItem[] | null>(null)
  const strip = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(8)

  useEffect(() => {
    let alive = true
    const load = (): void => void window.api.getWishlist().then((r) => alive && setItems(r.state === 'ok' ? r.items : null))
    load()
    const timer = window.setInterval(load, 30 * 60_000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [])

  useLayoutEffect(() => {
    const el = strip.current
    if (!el) return
    const measure = (): void => setColumns(Math.max(1, Math.floor((el.clientWidth + TILE_GAP) / (TILE_MIN + TILE_GAP))))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [items === null])

  const sorted = useMemo(() => (items ? [...items].sort((a, b) => b.discount - a.discount) : []), [items])
  if (!items || items.length === 0) return null
  const onSale = items.filter((i) => i.discount > 0).length

  return (
    <section className="row">
      <div className="row__head">
        <h2 className="row__title">
          {t('Liste de souhaits')}
          <span className="row__count">{onSale > 0 ? t('{n} en solde', { n: onSale }) : tn(items.length, '{n} jeu', '{n} jeux')}</span>
        </h2>
      </div>
      <div className="row__strip" ref={strip} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {sorted.slice(0, columns).map((item) => (
          <button
            key={item.appId}
            type="button"
            className="tile tile--wish"
            onClick={() => void window.api.openStorePage(item.appId)}
            title={`${item.name}\n${t('Ouvrir dans la boutique Steam')}`}
            aria-label={t('{game} : ouvrir dans la boutique Steam', {
              game: `${item.name}${item.price ? `, ${item.price}` : ''}${item.discount ? `, ${t('moins {n} %', { n: item.discount })}` : ''}`
            })}
          >
            {item.art ? (
              <img className="tile__art" src={item.art} alt="" loading="lazy" decoding="async" draggable={false} />
            ) : (
              <span className="tile__placeholder">
                <span className="tile__name">{item.name}</span>
              </span>
            )}
            {item.price && (
              <span className="tile__price">
                {item.discount > 0 && <span className="tile__discount">{t('-{n} %', { n: item.discount })}</span>}
                {item.initialPrice && <s>{item.initialPrice}</s>}
                <span>{item.price}</span>
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  )
}
