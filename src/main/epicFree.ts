import { readFile, rename, writeFile } from 'node:fs/promises'
import { t } from '@shared/i18n'
import type { EpicFreeGame } from '@shared/types'

/** Liste publique utilisée par la page « Jeux gratuits » de la boutique Epic (aucun compte, aucune donnée envoyée). */
export const FREE_GAMES_URL =
  'https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=fr&country=FR&allowCountries=FR'
const STORE = 'https://store.epicgames.com/fr'
const REFRESH_MS = 6 * 3600_000

interface RawOffer {
  startDate?: string
  endDate?: string
  discountSetting?: { discountPercentage?: number }
}
interface RawElement {
  id?: string
  title?: string
  productSlug?: string | null
  catalogNs?: { mappings?: { pageSlug?: string; pageType?: string }[] | null }
  offerMappings?: { pageSlug?: string; pageType?: string }[] | null
  keyImages?: { type?: string; url?: string }[]
  promotions?: {
    promotionalOffers?: { promotionalOffers?: RawOffer[] }[]
    upcomingPromotionalOffers?: { promotionalOffers?: RawOffer[] }[]
  } | null
}

const SLUG = /^[a-z0-9-]+$/

/** Ne garde que les jeux offerts (réduction de 100 %, notée 0 par Epic), en cours ou annoncés. */
export function parseFreeGames(raw: unknown, now = Date.now()): EpicFreeGame[] {
  const elements = (raw as { data?: { Catalog?: { searchStore?: { elements?: RawElement[] } } } })?.data?.Catalog?.searchStore?.elements
  if (!Array.isArray(elements)) throw new Error(t('Réponse inattendue de la boutique Epic.'))
  const games: EpicFreeGame[] = []
  for (const e of elements) {
    if (!e.id || !e.title) continue
    const pick = (groups?: { promotionalOffers?: RawOffer[] }[]): RawOffer | undefined =>
      groups?.flatMap((g) => g.promotionalOffers ?? []).find((o) => o.discountSetting?.discountPercentage === 0)
    const current = pick(e.promotions?.promotionalOffers)
    const upcoming = pick(e.promotions?.upcomingPromotionalOffers)
    const offer = current ?? upcoming
    const start = Date.parse(offer?.startDate ?? '')
    const end = Date.parse(offer?.endDate ?? '')
    if (!offer || !Number.isFinite(start) || !Number.isFinite(end) || end <= now) continue
    const slug = [
      ...(e.catalogNs?.mappings ?? []).map((m) => m.pageSlug),
      ...(e.offerMappings ?? []).map((m) => m.pageSlug),
      e.productSlug
    ].find((s): s is string => typeof s === 'string' && SLUG.test(s))
    const image = ['OfferImageTall', 'DieselStoreFrontTall', 'Thumbnail', 'OfferImageWide', 'DieselStoreFrontWide']
      .map((type) => e.keyImages?.find((k) => k.type === type)?.url)
      .find((u): u is string => typeof u === 'string' && /^https:\/\/[\w.-]+\.epicgames\.com\//.test(u))
    const mystery = /mystery game/i.test(e.title)
    games.push({
      id: e.id,
      title: mystery ? t('Jeu mystère') : e.title,
      image: mystery ? null : (image ?? null),
      url: slug && !mystery ? `${STORE}/p/${slug}` : `${STORE}/free-games`,
      start,
      end,
      current: start <= now
    })
  }
  return games.sort((a, b) => Number(b.current) - Number(a.current) || a.start - b.start)
}

interface CacheFile {
  fetchedAt: number
  games: EpicFreeGame[]
  /** Jeux déjà signalés par une notification. */
  notified: string[]
}

/**
 * Jeux offerts par Epic. Relevé toutes les 6 heures, et une minute après le prochain changement
 * (fin ou début d'une offre) pour annoncer le nouveau jeu dès sa sortie.
 */
export class EpicFreeGames {
  private cache: CacheFile | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private loading: Promise<EpicFreeGame[]> | null = null

  constructor(
    private readonly file: string,
    private readonly fetchFn: (url: string) => Promise<Response>,
    /** Appelé une fois par jeu offert ; renvoie faux pour réessayer plus tard (notification impossible). */
    private readonly onNew: (game: EpicFreeGame) => boolean,
    private readonly onChange: (games: EpicFreeGame[]) => void,
    private readonly now: () => number = Date.now
  ) {}

  start(): void {
    void this.refresh()
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  /** Jeux connus (du cache s'il est récent), dont les offres encore valables. */
  async get(): Promise<EpicFreeGame[]> {
    const cache = await this.read()
    if (cache && this.now() - cache.fetchedAt < REFRESH_MS) return this.fresh(cache.games)
    return this.refresh()
  }

  find(id: string): EpicFreeGame | undefined {
    return this.cache?.games.find((g) => g.id === id)
  }

  refresh(): Promise<EpicFreeGame[]> {
    this.loading ??= this.doRefresh().finally(() => (this.loading = null))
    return this.loading
  }

  private async doRefresh(): Promise<EpicFreeGame[]> {
    const previous = await this.read()
    let games: EpicFreeGame[]
    try {
      const res = await this.fetchFn(FREE_GAMES_URL)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      games = parseFreeGames(await res.json(), this.now())
    } catch {
      // Hors ligne : on garde la dernière liste et on réessaie dans une heure.
      this.schedule(3600_000)
      return this.fresh(previous?.games ?? [])
    }
    const cache: CacheFile = { fetchedAt: this.now(), games, notified: previous?.notified ?? [] }
    this.cache = cache
    await this.announce(cache)
    await this.write(cache)
    const changed = JSON.stringify(games) !== JSON.stringify(previous?.games)
    if (changed) this.onChange(games)
    // Prochain relevé : dans 6 heures, ou juste après le prochain changement d'offre s'il arrive avant.
    const nextChange = Math.min(...games.flatMap((g) => [g.current ? g.end : g.start]).filter((t) => t > this.now()))
    this.schedule(Math.min(REFRESH_MS, (Number.isFinite(nextChange) ? nextChange - this.now() : REFRESH_MS) + 60_000))
    return this.fresh(games)
  }

  private async announce(cache: CacheFile): Promise<void> {
    let added = false
    for (const g of this.fresh(cache.games)) {
      if (!g.current || cache.notified.includes(g.id)) continue
      if (this.onNew(g)) {
        cache.notified.push(g.id)
        added = true
      }
    }
    // On ne garde que les signalements récents.
    cache.notified = cache.notified.slice(-50)
    if (added) await this.write(cache)
  }

  /** Recalcule « en cours » à l'instant présent et retire les offres terminées. */
  private fresh(games: EpicFreeGame[]): EpicFreeGame[] {
    const now = this.now()
    return games.filter((g) => g.end > now).map((g) => ({ ...g, current: g.start <= now }))
  }

  private schedule(ms: number): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.refresh(), Math.max(60_000, ms))
  }

  private async read(): Promise<CacheFile | null> {
    if (this.cache) return this.cache
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as CacheFile
      if (Array.isArray(raw.games)) this.cache = { fetchedAt: Number(raw.fetchedAt) || 0, games: raw.games, notified: raw.notified ?? [] }
    } catch {
      // Pas encore de cache.
    }
    return this.cache
  }

  private async write(cache: CacheFile): Promise<void> {
    try {
      await writeFile(`${this.file}.tmp`, JSON.stringify(cache), 'utf8')
      await rename(`${this.file}.tmp`, this.file)
    } catch {
      // Le cache sera réécrit au prochain relevé.
    }
  }
}
