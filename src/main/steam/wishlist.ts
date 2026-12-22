import { readFile, rename, writeFile } from 'node:fs/promises'
import { language, t, type Language } from '@shared/i18n'
import { errorText } from '../netError'
import type { WishlistItem, WishlistResult } from '@shared/types'
import type { FetchLike } from './api'
import type { SteamCredentials } from './details'

/** Les prix changent rarement plus d'une fois par jour : relecture toutes les 6 heures. */
const REFRESH_MS = 6 * 60 * 60 * 1000
const TIMEOUT_MS = 15_000
const STORE_ASSETS = 'https://shared.akamai.steamstatic.com/store_item_assets/'

interface SavedState {
  /** Réduction déjà signalée, par jeu : une notification par nouvelle réduction (ou réduction plus forte). */
  notified: Record<string, number>
  /** Première lecture faite : les soldes déjà en cours à ce moment ne sont pas annoncées. */
  primed: boolean
}

/**
 * Liste de souhaits Steam (publique, sans clé) et prix du moment, avec une notification quand un
 * jeu passe en solde. Les prix viennent de la boutique française (euros).
 */
export class SteamWishlist {
  /** Dernier résultat, dans la langue où il a été lu (noms des jeux, message d'erreur). */
  private last: { at: number; lang: Language; result: WishlistResult } | null = null
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(
    private readonly fetchFn: FetchLike,
    private readonly credentials: SteamCredentials,
    private readonly stateFile: string,
    private readonly onSale: (items: WishlistItem[]) => void,
    private readonly alertsEnabled: () => boolean,
    private readonly now: () => number = Date.now
  ) {}

  start(): void {
    this.timer ??= setInterval(() => void this.get(true), REFRESH_MS)
    setTimeout(() => void this.get(true), 60_000)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  async get(force = false): Promise<WishlistResult> {
    if (!force && this.last && this.last.lang === language() && this.now() - this.last.at < REFRESH_MS) return this.last.result
    const result = await this.fetch()
    if (result.state !== 'error' || !this.last) this.last = { at: this.now(), lang: language(), result }
    if (result.state === 'ok') await this.checkSales(result.items)
    return this.last.result
  }

  private async fetch(): Promise<WishlistResult> {
    const creds = await this.credentials()
    if (!creds) return { state: 'not-configured' }
    try {
      const list = await this.json<{ response?: { items?: { appid?: number; priority?: number }[] } }>(
        `https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=${creds.steamId}`
      )
      const ids = (list?.response?.items ?? [])
        .filter((i) => Number.isInteger(i.appid))
        .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
        .map((i) => i.appid!)
        .slice(0, 300)
      const [names, prices] = await Promise.all([this.names(ids), this.prices(ids)])
      const items = ids.map((id) => toItem(id, names.get(id), prices.get(id)))
      return { state: 'ok', items, fetchedAt: this.now() }
    } catch (err) {
      return { state: 'error', error: errorText(err) }
    }
  }

  /** Noms et jaquettes, par paquets de 100. */
  private async names(ids: number[]): Promise<Map<number, { name: string; art: string | null }>> {
    const out = new Map<number, { name: string; art: string | null }>()
    for (let i = 0; i < ids.length; i += 100) {
      const input = {
        ids: ids.slice(i, i + 100).map((appid) => ({ appid })),
        // Noms des jeux dans la langue de l'interface ; le pays reste la France (prix en euros).
        context: { language: language() === 'en' ? 'english' : 'french', country_code: 'FR' },
        data_request: { include_assets: true }
      }
      const data = await this.json<{ response?: { store_items?: RawStoreItem[] } }>(
        `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`
      )
      for (const item of data?.response?.store_items ?? []) {
        if (!item.appid || !item.name) continue
        const format = item.assets?.asset_url_format
        const capsule = item.assets?.library_capsule_2x ?? item.assets?.library_capsule
        out.set(item.appid, { name: item.name, art: format && capsule ? STORE_ASSETS + format.replace('${FILENAME}', capsule) : null })
      }
    }
    return out
  }

  /** Prix en euros, par paquets de 50 (la boutique accepte plusieurs jeux pour le seul prix). */
  private async prices(ids: number[]): Promise<Map<number, RawPrice>> {
    const out = new Map<number, RawPrice>()
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50)
      const data = await this.json<Record<string, { success?: boolean; data?: { price_overview?: RawPrice } | [] }>>(
        `https://store.steampowered.com/api/appdetails?appids=${chunk.join(',')}&filters=price_overview&cc=fr`
      )
      for (const id of chunk) {
        const entry = data?.[id]?.data
        if (entry && !Array.isArray(entry) && entry.price_overview) out.set(id, entry.price_overview)
      }
    }
    return out
  }

  /** Notifie les nouvelles soldes, une fois chacune ; la première lecture ne fait que mémoriser. */
  private async checkSales(items: WishlistItem[]): Promise<void> {
    const state = await this.readState()
    const fresh = newSales(items, state.notified)
    const notified: Record<string, number> = {}
    for (const item of items) if (item.discount > 0) notified[item.appId] = Math.max(item.discount, state.notified[item.appId] ?? 0)
    await this.writeState({ notified, primed: true })
    if (state.primed && fresh.length > 0 && this.alertsEnabled()) this.onSale(fresh)
  }

  private async readState(): Promise<SavedState> {
    try {
      const raw = JSON.parse(await readFile(this.stateFile, 'utf8')) as Partial<SavedState>
      return { notified: raw.notified && typeof raw.notified === 'object' ? raw.notified : {}, primed: raw.primed === true }
    } catch {
      return { notified: {}, primed: false }
    }
  }

  private async writeState(state: SavedState): Promise<void> {
    try {
      await writeFile(`${this.stateFile}.tmp`, JSON.stringify(state), 'utf8')
      await rename(`${this.stateFile}.tmp`, this.stateFile)
    } catch {
      // Au pire, une solde sera annoncée deux fois.
    }
  }

  private async json<T>(url: string): Promise<T | null> {
    const res = await this.fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.status === 403 || res.status === 401) throw new Error(t('La liste de souhaits Steam est privée.'))
    if (!res.ok) throw new Error(t('Steam a répondu {code}', { code: res.status }))
    return (await res.json()) as T
  }
}

interface RawStoreItem {
  appid?: number
  name?: string
  assets?: { asset_url_format?: string; library_capsule?: string; library_capsule_2x?: string }
}

interface RawPrice {
  discount_percent?: number
  initial_formatted?: string
  final_formatted?: string
}

export function toItem(appId: number, info: { name: string; art: string | null } | undefined, price: RawPrice | undefined): WishlistItem {
  const discount = Math.max(0, Math.min(100, Math.round(price?.discount_percent ?? 0)))
  return {
    appId: String(appId),
    name: info?.name ?? t('Jeu Steam {id}', { id: appId }),
    art: info?.art ?? null,
    price: price?.final_formatted ? price.final_formatted.replace(/(\d)€/, '$1 €') : null,
    initialPrice: discount > 0 && price?.initial_formatted ? price.initial_formatted.replace(/(\d)€/, '$1 €') : null,
    discount
  }
}

/** Jeux en solde qui n'ont pas encore été annoncés à ce niveau de réduction. */
export function newSales(items: WishlistItem[], notified: Record<string, number>): WishlistItem[] {
  return items.filter((i) => i.discount > 0 && i.discount > (notified[i.appId] ?? 0))
}
