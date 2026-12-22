import { createHash } from 'node:crypto'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { UpdateStatus } from '@shared/types'
import { FEED_FILE, UpdateService, cleanDownloads, folderSource, isNewer, parseFeed, webSource } from '../src/main/updater'

const INSTALLER = Buffer.from('installeur factice')
const SHA = createHash('sha512').update(INSTALLER).digest('base64')

function feed(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: '0.4.0',
    file: 'Centralisation-jeux-0.4.0-installation.exe',
    sha512: SHA,
    size: INSTALLER.length,
    date: '2026-12-16T10:00:00.000Z',
    notes: ['Nouveauté'],
    ...overrides
  }
}

describe('mises à jour', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'centralisation-maj-'))
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  const publish = async (overrides: Record<string, unknown> = {}, installer: Buffer = INSTALLER): Promise<void> => {
    const f = feed(overrides)
    await writeFile(join(dir, f.file as string), installer)
    await writeFile(join(dir, FEED_FILE), JSON.stringify(f))
  }

  it('compare les versions chiffre par chiffre', () => {
    expect(isNewer('0.10.0', '0.9.9')).toBe(true)
    expect(isNewer('1.0.0', '0.99.0')).toBe(true)
    expect(isNewer('0.3.0', '0.3.0')).toBe(false)
    expect(isNewer('0.2.9', '0.3.0')).toBe(false)
  })

  it('refuse une annonce qui pointe hors du dossier ou mal formée', () => {
    expect(parseFeed(feed())).not.toBeNull()
    expect(parseFeed(feed({ file: '..\\autre.exe' }))).toBeNull()
    expect(parseFeed(feed({ file: 'C:/Windows/x.exe' }))).toBeNull()
    expect(parseFeed(feed({ file: 'script.bat' }))).toBeNull()
    expect(parseFeed(feed({ version: 'v1' }))).toBeNull()
    expect(parseFeed(feed({ sha512: 'abc' }))).toBeNull()
    expect(parseFeed(null)).toBeNull()
  })

  it('lit la version Linux dans l’objet « linux » de l’annonce', () => {
    const linux = { file: 'Relais-0.4.0-x86_64.AppImage', sha512: SHA, size: 7 }
    expect(parseFeed(feed({ linux }), 'linux')).toMatchObject({ version: '0.4.0', file: 'Relais-0.4.0-x86_64.AppImage', size: 7, notes: ['Nouveauté'] })
    // Windows garde l'installeur de premier niveau.
    expect(parseFeed(feed({ linux }))?.file).toBe('Centralisation-jeux-0.4.0-installation.exe')
    // Une annonce sans version Linux ne propose rien sous Linux, et un .exe n'y est jamais accepté.
    expect(parseFeed(feed(), 'linux')).toBeNull()
    expect(parseFeed(feed({ linux: { ...linux, file: 'Relais.exe' } }), 'linux')).toBeNull()
    expect(parseFeed(feed({ linux: { ...linux, file: '../Relais.AppImage' } }), 'linux')).toBeNull()
  })

  it('ne propose rien sans dossier, sans annonce ou pour une version déjà installée', async () => {
    expect(new UpdateService(null, '0.3.0', () => {}).get()).toEqual({ state: 'unsupported' })
    const service = new UpdateService(folderSource(dir), '0.3.0', () => {}, () => 42)
    expect(await service.check()).toEqual({ state: 'none', checkedAt: 42 })
    await publish({ version: '0.3.0' })
    expect((await service.check()).state).toBe('none')
  })

  it('propose une version plus récente, prévient l’interface et vérifie l’installeur', async () => {
    const seen: UpdateStatus[] = []
    const service = new UpdateService(folderSource(dir), '0.3.0', (s) => seen.push(s))
    await publish()
    const status = await service.check()
    expect(status).toMatchObject({ state: 'available', version: '0.4.0', notes: ['Nouveauté'] })
    await service.check()
    expect(seen.filter((s) => s.state === 'available')).toHaveLength(1)

    const ready = await service.prepare()
    expect(ready).toEqual({ ok: true, installer: join(dir, 'Centralisation-jeux-0.4.0-installation.exe'), version: '0.4.0' })
    expect(service.get()).toEqual({ state: 'installing', version: '0.4.0' })
    // Pendant l'installation, les vérifications ne changent plus rien.
    expect((await service.check()).state).toBe('installing')
  })

  it('refuse un installeur modifié ou absent', async () => {
    const service = new UpdateService(folderSource(dir), '0.3.0', () => {})
    // Même taille annoncée, contenu différent : l'empreinte trahit le changement.
    await publish({ size: Buffer.from('installeur modifié').length })
    await writeFile(join(dir, 'Centralisation-jeux-0.4.0-installation.exe'), Buffer.from('installeur modifié'))
    const tampered = await service.prepare()
    expect(tampered.ok).toBe(false)
    expect(service.get().state).toBe('available')

    await rm(join(dir, 'Centralisation-jeux-0.4.0-installation.exe'))
    expect(await service.prepare()).toEqual({ ok: false, error: 'L’installeur de la mise à jour est introuvable.' })
  })

  it('signale une annonce illisible puis repropose la version après un échec de lancement', async () => {
    const service = new UpdateService(folderSource(dir), '0.3.0', () => {})
    await writeFile(join(dir, FEED_FILE), '{ pas du json')
    expect((await service.check()).state).toBe('error')

    await publish()
    expect((await service.prepare()).ok).toBe(true)
    service.failed('refusé')
    await new Promise((r) => setTimeout(r, 20))
    expect(service.get().state).toBe('available')
  })

  describe('depuis le site de téléchargement', () => {
    const URL_FEED = 'https://relais.example/mise-a-jour.json'

    /** Faux serveur : l'annonce et l'installeur, servi en deux morceaux. */
    function server(f: Record<string, unknown> | null, body: Buffer = INSTALLER) {
      const calls: string[] = []
      const fetchFn = async (url: string): Promise<Response> => {
        calls.push(url)
        if (url === URL_FEED) return f ? new Response(JSON.stringify(f)) : new Response('absent', { status: 404 })
        if (url === `https://relais.example/${f?.file as string}`) {
          const half = Math.floor(body.length / 2)
          return new Response(
            new ReadableStream({
              start(c) {
                c.enqueue(new Uint8Array(body.subarray(0, half)))
                c.enqueue(new Uint8Array(body.subarray(half)))
                c.close()
              }
            })
          )
        }
        return new Response('?', { status: 404 })
      }
      return { fetchFn, calls }
    }

    it('ne propose rien sans annonce et signale un serveur injoignable', async () => {
      const none = new UpdateService(webSource(URL_FEED, dir, server(null).fetchFn), '0.3.0', () => {}, () => 7)
      expect(await none.check()).toEqual({ state: 'none', checkedAt: 7 })
      const down = new UpdateService(
        webSource(URL_FEED, dir, async () => {
          throw new Error('hors ligne')
        }),
        '0.3.0',
        () => {}
      )
      expect(await down.check()).toEqual({ state: 'error', error: 'Le serveur des mises à jour est injoignable pour l’instant.' })
    })

    it('télécharge l’installeur, montre la progression et le vérifie', async () => {
      const seen: UpdateStatus[] = []
      const { fetchFn, calls } = server(feed())
      const service = new UpdateService(webSource(URL_FEED, dir, fetchFn), '0.3.0', (s) => seen.push(s))
      expect((await service.check()).state).toBe('available')
      const ready = await service.prepare()
      expect(ready).toEqual({ ok: true, installer: join(dir, 'Centralisation-jeux-0.4.0-installation.exe'), version: '0.4.0' })
      const steps = seen.flatMap((s) => (s.state === 'installing' && s.progress !== undefined ? [s.progress] : []))
      expect(steps.length).toBeGreaterThanOrEqual(2)
      expect(steps.at(-1)).toBe(1)
      expect(service.get()).toEqual({ state: 'installing', version: '0.4.0' })
      expect(await readdir(dir)).toEqual(['Centralisation-jeux-0.4.0-installation.exe'])

      // Un second essai réutilise le fichier déjà vérifié.
      const again = new UpdateService(webSource(URL_FEED, dir, fetchFn), '0.3.0', () => {})
      await again.check()
      expect((await again.prepare()).ok).toBe(true)
      expect(calls.filter((c) => c.endsWith('.exe'))).toHaveLength(1)
    })

    it('refuse un installeur altéré et n’en laisse aucune trace', async () => {
      const altered = Buffer.from('installeur piégé')
      const { fetchFn } = server(feed({ size: altered.length }), altered)
      const service = new UpdateService(webSource(URL_FEED, dir, fetchFn), '0.3.0', () => {})
      await service.check()
      const result = await service.prepare()
      expect(result).toEqual({ ok: false, error: 'L’installeur ne correspond pas à la version annoncée. Réessaie dans un moment.' })
      expect(service.get().state).toBe('available')
      expect(await readdir(dir)).toEqual([])
    })

    it('arrête un téléchargement plus long qu’annoncé', async () => {
      const { fetchFn } = server(feed({ size: 4 }))
      const service = new UpdateService(webSource(URL_FEED, dir, fetchFn), '0.3.0', () => {})
      await service.check()
      expect((await service.prepare()).ok).toBe(false)
      expect(await readdir(dir)).toEqual([])
    })
  })

  it('efface les installeurs téléchargés d’une version déjà installée', async () => {
    for (const v of ['0.3.0', '0.4.0', '0.5.0']) await writeFile(join(dir, `Relais-${v}-installation.exe`), 'x')
    await writeFile(join(dir, 'Relais-0.3.1-installation.exe.partiel'), 'x')
    await cleanDownloads(dir, '0.4.0')
    expect(await readdir(dir)).toEqual(['Relais-0.5.0-installation.exe'])
    await cleanDownloads(join(dir, 'absent'), '0.4.0')
  })
})
