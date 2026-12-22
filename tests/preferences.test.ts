import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { DEFAULT_PREFERENCES } from '@shared/types'
import { PreferencesStore, sanitize } from '../src/main/preferences'

const dir = mkdtempSync(join(tmpdir(), 'centralisation-prefs-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('préférences', () => {
  it('écarte les valeurs invalides', () => {
    expect(
      sanitize({ favorites: ['steam:1', 'steam:1', 42, 'n’importe quoi'], sort: 'pif', platform: 'gog', show: 'tout', closeToTray: 'oui' })
    ).toEqual({ ...DEFAULT_PREFERENCES, favorites: ['steam:1'] })
    expect(sanitize(null)).toEqual(DEFAULT_PREFERENCES)
    expect(sanitize({ startWithWindows: true, closeToTray: false })).toMatchObject({ startWithWindows: true, closeToTray: false })
    expect(sanitize({ sort: 'playtime', show: 'installed' })).toMatchObject({ sort: 'playtime', show: 'installed' })
  })

  it('repart des valeurs par défaut si le fichier est abîmé, puis enregistre', async () => {
    const file = join(dir, 'preferences.json')
    writeFileSync(file, '{ abîmé')
    const store = new PreferencesStore(file)
    expect(await store.get()).toEqual(DEFAULT_PREFERENCES)

    await store.update({ sort: 'size' })
    const saved = await store.update({ favorites: ['battlenet:auks'] })
    expect(saved).toEqual({ ...DEFAULT_PREFERENCES, favorites: ['battlenet:auks'], sort: 'size' })
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(saved)
    expect(await new PreferencesStore(file).get()).toEqual(saved)
  })
})

describe('Préférences de la 0.13.0', () => {
  it('garde les accessoires connus, sans doublon, et des valeurs de veille prévues', () => {
    const prefs = sanitize({ robotWear: ['casque', 'chapeau', 'casque', 3], robotSeen: 'casque', tvSaver: 7, downloadAlerts: false, previously: 'oui' })
    expect(prefs.robotWear).toEqual(['casque'])
    expect(prefs.robotSeen).toEqual([])
    expect(prefs.tvSaver).toBe(DEFAULT_PREFERENCES.tvSaver)
    expect(prefs.downloadAlerts).toBe(false)
    expect(prefs.previously).toBe(true)
    expect(sanitize({ tvSaver: 0 }).tvSaver).toBe(0)
  })
})

describe('Veille en bandes-annonces (préférences)', () => {
  it('accepte les deux contenus prévus, images par défaut, son coupé par défaut', () => {
    expect(sanitize({ tvSaverMode: 'videos', tvSaverSound: true })).toMatchObject({ tvSaverMode: 'videos', tvSaverSound: true })
    expect(sanitize({ tvSaverMode: 'films' })).toMatchObject({ tvSaverMode: 'images', tvSaverSound: false })
  })

  it('relit sans erreur les préférences d’avant le retrait du module Warframe', () => {
    const old = sanitize({ view: 'warframe', warframeAlerts: true, warframeNewItems: false, profile: { showcases: ['warframe', 'stats'] } })
    expect(old.view).toBe('home')
    expect(old.profile.showcases).toEqual(['stats'])
    expect(old).not.toHaveProperty('warframeAlerts')
    expect(old).not.toHaveProperty('warframeNewItems')
  })
})
