import { readFile, rename, writeFile } from 'node:fs/promises'

/**
 * Jeu Steam du même nom qu'un jeu Ubisoft Connect, trouvé par la recherche publique de la boutique
 * Steam (sans clé). Ses images (jaquette 600 × 900, fond, logo) sont bien meilleures que la
 * vignette d'Ubisoft. Les réponses sont gardées dans un fichier : une recherche par jeu, une fois.
 */

/** Un jeu sans équivalent sur Steam est recherché de nouveau au bout d'une semaine. */
const MISS_TTL = 7 * 24 * 60 * 60 * 1000

interface Entry {
  appId: string | null
  checkedAt: number
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>

/** Nom réduit à l'essentiel pour comparer : sans accents, marques, apostrophes ni ponctuation. */
export function normalizeTitle(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[®™©'’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Le jeu (pas un contenu additionnel) dont le nom correspond exactement. */
export function pickSteamApp(items: unknown, name: string): string | null {
  if (!Array.isArray(items)) return null
  const wanted = normalizeTitle(name)
  for (const item of items as { type?: unknown; id?: unknown; name?: unknown }[]) {
    if (item.type !== 'app' || typeof item.name !== 'string' || typeof item.id !== 'number') continue
    if (normalizeTitle(item.name) === wanted) return String(item.id)
  }
  return null
}

export class SteamMatch {
  private entries: Record<string, Entry> = {}
  private loading: Promise<void> | null = null
  private pending = new Set<string>()

  constructor(
    private readonly file: string,
    private readonly fetchFn: FetchFn,
    private readonly now: () => number = Date.now
  ) {}

  load(): Promise<void> {
    this.loading ??= readFile(this.file, 'utf8')
      .then((raw) => {
        const parsed = JSON.parse(raw) as unknown
        if (parsed && typeof parsed === 'object') this.entries = parsed as Record<string, Entry>
      })
      .catch(() => undefined)
    return this.loading
  }

  /** Identifiant Steam déjà connu pour ce jeu, ou null. */
  get(key: string): string | null {
    return this.entries[key]?.appId ?? null
  }

  /**
   * Recherche, l'un après l'autre, les jeux encore inconnus (ou sans résultat depuis une semaine) ;
   * `onFound` est appelé pour chaque jeu trouvé.
   */
  async resolve(games: { key: string; name: string }[], onFound: (key: string, appId: string) => void): Promise<void> {
    await this.load()
    for (const { key, name } of games) {
      const known = this.entries[key]
      if (known && (known.appId || this.now() - known.checkedAt < MISS_TTL)) continue
      if (this.pending.has(key)) continue
      this.pending.add(key)
      try {
        const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(name)}&l=english&cc=FR`
        const response = await this.fetchFn(url, { signal: AbortSignal.timeout(15_000) })
        if (!response.ok) continue
        const body = (await response.json()) as { items?: unknown }
        const appId = pickSteamApp(body.items, name)
        this.entries[key] = { appId, checkedAt: this.now() }
        await this.save()
        if (appId) onFound(key, appId)
      } catch {
        // Hors ligne : on réessaiera au prochain relevé.
      } finally {
        this.pending.delete(key)
      }
    }
  }

  private async save(): Promise<void> {
    const tmp = `${this.file}.tmp`
    await writeFile(tmp, JSON.stringify(this.entries, null, 2), 'utf8')
    await rename(tmp, this.file)
  }
}
