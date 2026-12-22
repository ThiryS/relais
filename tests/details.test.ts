import { describe, expect, it } from 'vitest'
import { ambientColor } from '../src/main/artColor'
import { SteamGameDetails, countAchievements, pickNews, pickTrailer } from '../src/main/steam/details'
import { updatePending } from '../src/main/platforms/steam'
import { sanitize } from '../src/main/preferences'

const NEWS_URL = 'https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1'
const HLS = 'https://video.akamai.steamstatic.com/store_trailers/1/2/3/hls_264_master.m3u8?t=1'

describe('Informations Steam de l’affiche', () => {
  it('garde la dernière annonce officielle, avec une adresse Steam', () => {
    const news = pickNews([
      { title: 'Article de presse', url: 'https://www.pcgamer.com/x', date: 300, feed_type: 0 },
      { title: 'Ancienne annonce', url: NEWS_URL, date: 100, feed_type: 1 },
      { title: ' Mise à jour 42 ', url: NEWS_URL, date: 200, feed_type: 1 },
      { title: 'Lien piégé', url: 'https://exemple.com/x', date: 400, feed_type: 1 }
    ])
    expect(news).toEqual({ title: 'Mise à jour 42', url: NEWS_URL, date: 200_000 })
    expect(pickNews([])).toBeNull()
  })

  it('préfère la bande-annonce mise en avant et refuse les autres hôtes', () => {
    expect(pickTrailer([{ hls_h264: 'https://exemple.com/a.m3u8', highlight: true }, { hls_h264: HLS }])).toBe(HLS)
    expect(pickTrailer([{ hls_h264: HLS.replace('1/2', '9/9') }, { hls_h264: HLS, highlight: true }])).toBe(HLS)
    expect(pickTrailer([])).toBeNull()
  })

  it('compte les succès, et rien pour un jeu qui n’en a pas', () => {
    expect(countAchievements({ success: true, achievements: [{ achieved: 1 }, { achieved: 0 }, { achieved: 1 }] })).toEqual({ unlocked: 2, total: 3 })
    expect(countAchievements({ success: true, achievements: [] })).toBeNull()
    expect(countAchievements({ success: false })).toBeNull()
  })

  it('ne demande les succès qu’avec une clé, et garde les réponses en mémoire', async () => {
    const calls: string[] = []
    const fetchFn = async (url: string): Promise<Response> => {
      calls.push(url)
      if (url.includes('GetNewsForApp')) return Response.json({ appnews: { newsitems: [{ title: 'Annonce', url: NEWS_URL, date: 10, feed_type: 1 }] } })
      if (url.includes('appdetails')) return Response.json({ '730': { success: true, data: { movies: [{ hls_h264: HLS, highlight: true }] } } })
      return new Response('', { status: 400 })
    }
    const details = new SteamGameDetails(fetchFn, async () => null)
    expect(await details.get('730')).toEqual({ news: { title: 'Annonce', date: 10_000 }, trailer: HLS, achievements: null })
    await details.get('730')
    expect(calls).toHaveLength(2)
    expect(calls.some((c) => c.includes('GetPlayerAchievements'))).toBe(false)
    expect(details.newsUrl('730')).toBe(NEWS_URL)
    expect(await details.get('../x')).toEqual({ news: null, trailer: null, achievements: null })
  })
})

describe('Couleur d’ambiance', () => {
  const bitmap = (pixels: [number, number, number][]): Uint8Array => new Uint8Array(pixels.flatMap(([r, g, b]) => [b, g, r, 255]))

  it('retient la couleur vive plutôt que le gris qui domine', () => {
    const color = ambientColor(bitmap([...Array(20).fill([40, 40, 40]), ...Array(4).fill([200, 30, 30])]))!
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
    expect(r).toBeGreaterThan(g * 2)
    expect(r).toBeGreaterThan(b * 2)
  })

  it('donne un gris neutre pour une image sans couleur', () => {
    expect(ambientColor(bitmap(Array(8).fill([90, 90, 90])))).toBe('#737373')
  })
})

describe('Mises à jour Steam en attente', () => {
  it('lit StateFlags et les octets à télécharger', () => {
    expect(updatePending(4, { bytestodownload: '0', bytesdownloaded: '0' })).toBe(false)
    expect(updatePending(6, {})).toBe(true)
    expect(updatePending(4, { bytestodownload: '1000', bytesdownloaded: '10' })).toBe(true)
    expect(updatePending(4, { bytestodownload: '1000', bytesdownloaded: '1000' })).toBe(false)
  })
})

describe('Collections', () => {
  it('ne garde que des collections valides', () => {
    const prefs = sanitize({
      collections: [
        { id: 'vr', name: ' VR ', games: ['steam:620980', 'steam:620980', 42, 'pif'] },
        { id: 'vr', name: 'Doublon', games: [] },
        { id: '../x', name: 'Piège', games: [] },
        { id: 'vide', name: '   ', games: [] },
        'pas un objet'
      ]
    })
    expect(prefs.collections).toEqual([{ id: 'vr', name: 'VR', games: ['steam:620980'] }])
    expect(prefs.heroTrailers).toBe(true)
  })
})
