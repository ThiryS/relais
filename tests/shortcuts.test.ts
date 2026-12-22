import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APP_USER_MODEL_ID, DEV_APP_USER_MODEL_ID, removeStaleShortcuts, type ShortcutFs } from '../src/main/shortcuts'

const DIR = 'C:\\Menu\\Programs'

function fakeFs(links: Record<string, string | undefined>): ShortcutFs & { removed: string[] } {
  const removed: string[] = []
  return {
    removed,
    readShortcutLink(path) {
      if (!(path in links)) throw new Error('absent')
      return { appUserModelId: links[path] }
    },
    unlink(path) {
      removed.push(path)
    }
  }
}

describe('raccourcis périmés du menu Démarrer', () => {
  it('retire Electron.lnk et l’ancien nom quand ils portent l’identifiant de Relais', () => {
    const fs = fakeFs({
      [join(DIR, 'Electron.lnk')]: APP_USER_MODEL_ID,
      [join(DIR, 'Programme centralisation Steam Battle.net Epic Games Store.lnk')]: APP_USER_MODEL_ID,
      [join(DIR, 'Relais.lnk')]: APP_USER_MODEL_ID
    })
    expect(removeStaleShortcuts(DIR, fs)).toEqual(['Electron.lnk', 'Programme centralisation Steam Battle.net Epic Games Store.lnk'])
    expect(fs.removed).not.toContain(join(DIR, 'Relais.lnk'))
  })

  it('ne touche pas au raccourci Electron d’un autre programme', () => {
    const fs = fakeFs({ [join(DIR, 'Electron.lnk')]: 'com.squirrel.autre' })
    expect(removeStaleShortcuts(DIR, fs)).toEqual([])
    expect(fs.removed).toEqual([])
  })

  it('sans raccourci, ou sans identifiant, il ne se passe rien', () => {
    expect(removeStaleShortcuts(DIR, fakeFs({}))).toEqual([])
    expect(removeStaleShortcuts(DIR, fakeFs({ [join(DIR, 'Electron.lnk')]: undefined }))).toEqual([])
  })

  it('l’instance de développement a un identifiant à elle', () => {
    expect(DEV_APP_USER_MODEL_ID).not.toBe(APP_USER_MODEL_ID)
  })
})
