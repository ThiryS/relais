import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { SteamAccountStore, type Cipher } from '../src/main/steam/account'
import { SteamApi, SteamApiError, type FetchLike } from '../src/main/steam/api'
import { mergeSteam } from '../src/main/steam/merge'
import { SteamOnline, compareFriends, toFriend } from '../src/main/steam/online'
import type { DetectedGame } from '../src/main/platforms/types'

const dir = mkdtempSync(join(tmpdir(), 'centralisation-steam-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const KEY = 'ABCDEF0123456789ABCDEF0123456789'
const ME = '76561198000000001'
const FRIEND = '76561198000000002'

/** Faux serveur Steam : chaque route renvoie un statut et un corps JSON. */
function fakeSteam(routes: Record<string, { status?: number; body?: unknown } | 'network'>): FetchLike & { calls: string[] } {
  const calls: string[] = []
  const fn = (async (url: string) => {
    calls.push(url)
    const path = new URL(url).pathname
    const route = routes[path]
    if (route === 'network') throw new TypeError('fetch failed')
    if (!route) return new Response('not found', { status: 404 })
    return new Response(JSON.stringify(route.body ?? {}), { status: route.status ?? 200 })
  }) as FetchLike & { calls: string[] }
  fn.calls = calls
  return fn
}

const OWNED = {
  '/IPlayerService/GetOwnedGames/v1/': {
    body: {
      response: {
        game_count: 2,
        games: [
          { appid: 730, name: 'Counter-Strike 2', playtime_forever: 3000, playtime_2weeks: 120, rtime_last_played: 1_800_000_000 },
          { appid: 620, name: 'Portal 2', playtime_forever: 900, rtime_last_played: 1_500_000_000 }
        ]
      }
    }
  }
}
const SUMMARIES = {
  '/ISteamUser/GetPlayerSummaries/v2/': {
    body: {
      response: {
        players: [
          { steamid: ME, personaname: 'Moi', avatarfull: 'https://avatars.steamstatic.com/moi.jpg', personastate: 1 },
          { steamid: FRIEND, personaname: 'Ami', personastate: 1, gameextrainfo: 'Warframe' }
        ]
      }
    }
  }
}
const ITEMS = {
  '/IStoreBrowseService/GetItems/v1/': {
    body: {
      response: {
        store_items: [
          { appid: 620, assets: { asset_url_format: 'steam/apps/620/abc/${FILENAME}?t=1', library_capsule: 'library_capsule.jpg' } },
          {
            appid: 730,
            assets: { asset_url_format: 'steam/apps/730/${FILENAME}', library_capsule: 'petite.jpg', library_capsule_2x: 'grande.jpg' }
          }
        ]
      }
    }
  }
}

describe('SteamApi', () => {
  it('reconnaît un SteamID64, une adresse de profil et un nom personnalisé', async () => {
    const fetchFn = fakeSteam({ '/ISteamUser/ResolveVanityURL/v1/': { body: { response: { success: 1, steamid: ME } } } })
    const api = new SteamApi(KEY, fetchFn)
    expect(await api.resolveProfile(ME)).toBe(ME)
    expect(await api.resolveProfile(`https://steamcommunity.com/profiles/${ME}/`)).toBe(ME)
    expect(fetchFn.calls).toHaveLength(0)
    expect(await api.resolveProfile('https://steamcommunity.com/id/Raymond_Pelletier')).toBe(ME)
    expect(fetchFn.calls[0]).toContain('vanityurl=Raymond_Pelletier')
  })

  it('signale un profil introuvable', async () => {
    const api = new SteamApi(KEY, fakeSteam({ '/ISteamUser/ResolveVanityURL/v1/': { body: { response: { success: 42 } } } }))
    await expect(api.resolveProfile('personne')).rejects.toMatchObject({ kind: 'not-found' })
  })

  it('traduit les erreurs de Steam en messages clairs', async () => {
    const refused = new SteamApi(KEY, fakeSteam({ '/ISteamUser/GetPlayerSummaries/v2/': { status: 403 } }))
    await expect(refused.getPlayerSummaries([ME])).rejects.toMatchObject({ kind: 'invalid-key' })
    const offline = new SteamApi(KEY, fakeSteam({ '/ISteamUser/GetPlayerSummaries/v2/': 'network' }))
    await expect(offline.getPlayerSummaries([ME])).rejects.toMatchObject({ kind: 'network' })
    const limited = new SteamApi(KEY, fakeSteam({ '/ISteamUser/GetPlayerSummaries/v2/': { status: 429 } }))
    await expect(limited.getPlayerSummaries([ME])).rejects.toMatchObject({ kind: 'rate-limit' })
  })

  it('détecte des détails de jeu privés et une liste d’amis privée', async () => {
    const api = new SteamApi(
      KEY,
      fakeSteam({
        '/IPlayerService/GetOwnedGames/v1/': { body: { response: {} } },
        '/ISteamUser/GetFriendList/v1/': { status: 401 }
      })
    )
    await expect(api.getOwnedGames(ME)).rejects.toMatchObject({ kind: 'private' })
    await expect(api.getFriendIds(ME)).rejects.toMatchObject({ kind: 'private' })
  })

  it('construit l’adresse de la jaquette officielle', async () => {
    const api = new SteamApi(KEY, fakeSteam(ITEMS))
    const capsules = await api.getLibraryCapsules([620, 730, 999])
    expect(capsules.get(620)).toBe('https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/620/abc/library_capsule.jpg?t=1')
    expect(capsules.get(730)).toBe('https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/730/grande.jpg')
    expect(capsules.has(999)).toBe(false)
  })
})

describe('mergeSteam', () => {
  const installed: DetectedGame = {
    game: {
      id: 'steam:730',
      platform: 'steam',
      name: 'Counter-Strike 2',
      installed: true,
      installPath: 'G:\\Steam\\steamapps\\common\\cs2',
      sizeBytes: 100,
      lastPlayed: 1_700_000_000_000,
      playtimeMinutes: null,
      playtimeRecentMinutes: null,
      artwork: 'jaquette://steam/730',
      artworkFallback: 'https://ancien-cdn/730.jpg'
    },
    launch: { kind: 'uri', uri: 'steam://rungameid/730' },
    iconSource: null,
    measureFolder: null
  }

  it('ajoute le temps de jeu aux jeux installés et crée les jeux non installés', () => {
    const games = mergeSteam({
      installed: [installed],
      owned: (OWNED['/IPlayerService/GetOwnedGames/v1/'].body.response.games as never[]) ?? [],
      capsules: new Map([[620, 'https://boutique/620.jpg']]),
      localArtwork: () => null
    })
    expect(games).toHaveLength(2)

    const cs = games[0].game
    expect(cs).toMatchObject({ installed: true, playtimeMinutes: 3000, playtimeRecentMinutes: 120, artwork: 'jaquette://steam/730' })
    expect(cs.lastPlayed).toBe(1_800_000_000_000)

    const portal = games[1]
    expect(portal.game).toMatchObject({
      id: 'steam:620',
      installed: false,
      playtimeMinutes: 900,
      artwork: 'https://boutique/620.jpg',
      lastPlayed: 1_500_000_000_000
    })
    expect(portal.launch).toEqual({ kind: 'uri', uri: 'steam://install/620' })
  })

  it('garde un jeu installé absent de la liste possédée', () => {
    const games = mergeSteam({ installed: [installed], owned: [], capsules: new Map(), localArtwork: () => null })
    expect(games.map((g) => g.game.id)).toEqual(['steam:730'])
  })
})

/** Faux chiffrement réversible, pour vérifier que la clé n'est jamais écrite en clair. */
const fakeCipher: Cipher = {
  isAvailable: () => true,
  encrypt: (text) => Buffer.from([...Buffer.from(text)].map((b) => b ^ 0x5a)),
  decrypt: (data) => Buffer.from([...data].map((b) => b ^ 0x5a)).toString()
}

describe('SteamAccountStore', () => {
  it('chiffre la clé sur le disque et la relit', async () => {
    const file = join(dir, 'compte.json')
    await new SteamAccountStore(file, fakeCipher).save({ apiKey: KEY, steamId: ME, personaName: 'Moi', avatar: null })
    expect(readFileSync(file, 'utf8')).not.toContain(KEY)
    expect(await new SteamAccountStore(file, fakeCipher).get()).toMatchObject({ apiKey: KEY, steamId: ME })
  })

  it('refuse d’enregistrer sans chiffrement', async () => {
    const store = new SteamAccountStore(join(dir, 'sans.json'), { ...fakeCipher, isAvailable: () => false })
    await expect(store.save({ apiKey: KEY, steamId: ME, personaName: null, avatar: null })).rejects.toThrow()
  })
})

describe('SteamOnline', () => {
  const make = (name: string, fetchFn: FetchLike): SteamOnline =>
    new SteamOnline(new SteamAccountStore(join(dir, `${name}.json`), fakeCipher), join(dir, `${name}-cache.json`), fetchFn, () => true)

  it('vérifie la clé avant de l’enregistrer', async () => {
    const online = make('verif', fakeSteam({ '/ISteamUser/GetPlayerSummaries/v2/': { status: 403 } }))
    expect(await online.save({ apiKey: 'trop-courte', profile: ME }, null)).toMatchObject({ ok: false })
    const refused = await online.save({ apiKey: KEY, profile: ME }, null)
    expect(refused).toMatchObject({ ok: false })
    expect((await online.account(null)).configured).toBe(false)
  })

  it('enregistre le compte, lit les jeux et retombe sur le cache hors ligne', async () => {
    const routes: Parameters<typeof fakeSteam>[0] = { ...OWNED, ...SUMMARIES, ...ITEMS }
    const online = make('complet', fakeSteam(routes))
    const saved = await online.save({ apiKey: KEY, profile: ME }, ME)
    expect(saved).toMatchObject({ ok: true, account: { configured: true, personaName: 'Moi', steamId: ME } })

    const first = await online.library()
    expect(first.status).toMatchObject({ state: 'ok', ownedCount: 2, stale: false })
    expect(first.capsules.get(620)).toContain('library_capsule.jpg')

    routes['/IPlayerService/GetOwnedGames/v1/'] = 'network'
    const offline = await online.library()
    expect(offline.status).toMatchObject({ state: 'ok', ownedCount: 2, stale: true })
    expect(offline.owned).toHaveLength(2)
    expect(offline.capsules.get(620)).toContain('library_capsule.jpg')

    const removed = await online.remove(ME)
    expect(removed).toMatchObject({ configured: false, detectedSteamId: ME })
    expect((await online.library()).status).toEqual({ state: 'not-configured' })
  })

  it('signale une liste d’amis privée', async () => {
    const online = make('amis', fakeSteam({ ...SUMMARIES, '/ISteamUser/GetFriendList/v1/': { status: 401 } }))
    await online.save({ apiKey: KEY, profile: ME }, null)
    expect(await online.friends()).toEqual({ state: 'private' })
  })

  it('liste les amis, ceux qui jouent en premier', async () => {
    const online = make(
      'amis-ok',
      fakeSteam({ ...SUMMARIES, '/ISteamUser/GetFriendList/v1/': { body: { friendslist: { friends: [{ steamid: FRIEND }] } } } })
    )
    await online.save({ apiKey: KEY, profile: ME }, null)
    const result = await online.friends()
    expect(result.state).toBe('ok')
    if (result.state === 'ok') expect(result.friends[0]).toMatchObject({ name: 'Ami', state: 'playing', game: 'Warframe' })
  })
})

describe('toFriend', () => {
  it('traduit les états de présence de Steam', () => {
    const base = { steamid: FRIEND, personaname: 'Ami' }
    expect(toFriend({ ...base, personastate: 0, lastlogoff: 1_700_000_000 })).toMatchObject({ state: 'offline', lastOnline: 1_700_000_000_000 })
    expect(toFriend({ ...base, personastate: 2 }).state).toBe('busy')
    expect(toFriend({ ...base, personastate: 4 }).state).toBe('away')
    expect(toFriend({ ...base, personastate: 6 }).state).toBe('online')
    const sorted = [toFriend({ ...base, personastate: 0 }), toFriend({ ...base, personastate: 1, gameextrainfo: 'X' })].sort(compareFriends)
    expect(sorted[0].state).toBe('playing')
  })

  it('expose une erreur typée', () => {
    expect(new SteamApiError('network', 'x')).toBeInstanceOf(Error)
  })
})
