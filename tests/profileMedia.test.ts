import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { profile } from '../src/main/preferences'
import { importProfileMedia, parseRange, serveProfileMedia } from '../src/main/profileMedia'
import { itemUrl, toProfileItems } from '../src/main/steam/online'

describe('fichiers du profil', () => {
  let dir: string
  let src: string
  beforeEach(async () => {
    src = await mkdtemp(join(tmpdir(), 'relais-media-src-'))
    dir = join(src, 'profil')
  })
  afterEach(async () => {
    await rm(src, { recursive: true, force: true })
  })

  it('copie le fichier sous un nom neuf et retire l’ancien de cet emplacement seulement', async () => {
    await writeFile(join(src, 'Mon Avatar.GIF'), 'gif')
    await writeFile(join(src, 'fond.webm'), 'video')
    const first = await importProfileMedia(join(src, 'Mon Avatar.GIF'), 'avatar', dir, [], 1000)
    expect(first).toEqual({ ok: true, file: `avatar-${(1000).toString(36)}.gif` })
    const bg = await importProfileMedia(join(src, 'fond.webm'), 'fond', dir, [], 2000)
    const second = await importProfileMedia(join(src, 'Mon Avatar.GIF'), 'avatar', dir, [], 3000)
    expect((await readdir(dir)).sort()).toEqual([(bg as { file: string }).file, (second as { file: string }).file].sort())
  })

  it('refuse un type inconnu ou un fichier trop lourd', async () => {
    await writeFile(join(src, 'virus.exe'), 'x')
    expect(await importProfileMedia(join(src, 'virus.exe'), 'avatar', dir, [])).toMatchObject({ ok: false })
    const big = join(src, 'gros.png')
    await writeFile(big, Buffer.alloc(21 * 1024 * 1024))
    expect(await importProfileMedia(big, 'avatar', dir, [])).toMatchObject({ ok: false, error: expect.stringContaining('20 Mo') })
  })

  it('sert les plages d’octets d’une vidéo et rien hors du dossier', async () => {
    await writeFile(join(src, 'v.mp4'), '0123456789')
    const r = await importProfileMedia(join(src, 'v.mp4'), 'fond', dir, [])
    const file = (r as { file: string }).file
    const whole = await serveProfileMedia(dir, file, null)
    expect(whole.status).toBe(200)
    expect(whole.headers.get('content-type')).toBe('video/mp4')
    const part = await serveProfileMedia(dir, file, 'bytes=2-5')
    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe('bytes 2-5/10')
    expect(await part.text()).toBe('2345')
    expect((await serveProfileMedia(dir, file, 'bytes=20-')).status).toBe(416)
    expect((await serveProfileMedia(dir, '../v.mp4', null)).status).toBe(404)
    expect(parseRange('bytes=-3', 10)).toEqual([7, 9])
    expect(parseRange('bytes=4-', 10)).toEqual([4, 9])
  })

  it('les réglages ne gardent que des fichiers du bon emplacement', () => {
    expect(profile({ avatar: { kind: 'fichier', file: 'avatar-abc.gif' } }).avatar).toEqual({ kind: 'fichier', file: 'avatar-abc.gif' })
    expect(profile({ avatar: { kind: 'fichier', file: 'fond-abc.gif' } }).avatar).toEqual({ kind: 'steam' })
    expect(profile({ avatar: { kind: 'fichier', file: '../avatar-abc.gif' } }).avatar).toEqual({ kind: 'steam' })
    expect(profile({ backdrop: 'fichier', backdropFile: 'fond-x1.webm' })).toMatchObject({ backdrop: 'fichier', backdropFile: 'fond-x1.webm' })
    expect(profile({ backdrop: 'fichier', backdropFile: null }).backdrop).toBe('jeu')
    expect(profile({ backdrop: 'steam', avatarFrame: false })).toMatchObject({ backdrop: 'steam', avatarFrame: false })
  })
})

describe('objets Steam équipés', () => {
  it('construit les adresses du CDN de la communauté et écarte les chemins suspects', () => {
    const items = toProfileItems({
      profile_background: { item_title: 'Paragon', image_large: 'items/1/a.jpg', movie_webm: 'items/1/b.webm', movie_mp4: 'items/1/c.mp4' },
      animated_avatar: { name: 'Guerrier', image_small: 'items/2/d.gif', image_large: 'items/2/e.jpg' },
      avatar_frame: { item_title: 'Damned', image_large: 'https://ailleurs.example/f.png', image_small: 'items/3/g.png' }
    })
    const base = 'https://cdn.akamai.steamstatic.com/steamcommunity/public/images/items'
    expect(items).toEqual({
      background: { name: 'Paragon', image: `${base}/1/a.jpg`, webm: `${base}/1/b.webm`, mp4: `${base}/1/c.mp4` },
      animatedAvatar: { name: 'Guerrier', image: `${base}/2/d.gif`, still: `${base}/2/e.jpg` },
      frame: { name: 'Damned', image: `${base}/3/g.png` }
    })
    expect(toProfileItems({})).toEqual({ background: null, animatedAvatar: null, frame: null })
    expect(itemUrl('items/1/../../x.jpg')).toBeNull()
  })
})
