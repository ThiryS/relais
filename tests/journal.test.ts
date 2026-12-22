import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { AppLog, formatEntry, redact, summarize } from '../src/main/logger'

const dirs: string[] = []
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })))
function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'journal-'))
  dirs.push(d)
  return d
}

describe('Journal des erreurs', () => {
  it('masque les clés, codes et jetons', () => {
    const key = '0123456789ABCDEF0123456789ABCDEF'
    expect(redact(`GET https://api.steampowered.com/x?key=${key}&steamid=1`)).toBe('GET https://api.steampowered.com/x?key=[masqué]&steamid=1')
    expect(redact(`code ${key.toLowerCase()} refusé`)).toBe('code [masqué] refusé')
    expect(redact('Authorization: bearer eg1~abcdefghijklmnop')).toBe('Authorization: bearer [masqué]')
    expect(redact('{"access_token":"abc","x":1}')).toBe('{"access_token":"[masqué]","x":1}')
  })

  it('écrit une ligne par entrée, la pile en retrait', () => {
    const at = new Date(2026, 11, 17, 15, 4, 2).getTime()
    expect(formatEntry(at, 'erreur', 'games:launch', 'Boum\nat a (x.js:1)\n  at b (y.js:2)')).toBe(
      '2026-12-17 15:04:02 [erreur] [games:launch] Boum\n    at a (x.js:1)\n    at b (y.js:2)\n'
    )
  })

  it('compte les erreurs de la semaine et garde la dernière', () => {
    const now = new Date(2026, 11, 17, 12, 0, 0).getTime()
    const text = [
      '2026-12-01 10:00:00 [erreur] [vieux] trop ancienne',
      '2026-12-16 10:00:00 [erreur] [a] première',
      '    at pile',
      '2026-12-16 11:00:00 [info] [démarrage] Relais',
      '2026-12-17 09:30:00 [erreur] [bibliothèque epic] seconde'
    ].join('\n')
    expect(summarize(text, now)).toEqual({ errorsThisWeek: 2, last: { at: new Date(2026, 11, 17, 9, 30).getTime(), source: 'bibliothèque epic', message: 'seconde' } })
    expect(summarize('', now)).toEqual({ errorsThisWeek: 0, last: null })
  })

  it('écrit dans l’ordre, ne répète pas une panne et passe au fichier suivant quand il est plein', async () => {
    const dir = tempDir()
    const log = new AppLog(dir, () => new Date(2026, 11, 17, 12).getTime(), 400)
    await log.info('démarrage', 'Relais 0.11.0')
    await log.change('bibliothèque epic', 'erreur', 'Epic illisible')
    await log.change('bibliothèque epic', 'erreur', 'Epic illisible')
    let text = readFileSync(join(dir, 'journal.log'), 'utf8')
    expect(text.match(/Epic illisible/g)).toHaveLength(1)
    await log.change('bibliothèque epic', 'erreur', null)
    expect(readFileSync(join(dir, 'journal.log'), 'utf8')).toMatch(/\[info\] \[bibliothèque epic\] De nouveau en ordre\./)
    expect((await log.summary()).errorsThisWeek).toBe(1)
    for (let i = 0; i < 10; i++) void log.error('test', new Error(`numéro ${i}`))
    await log.summary()
    expect(existsSync(join(dir, 'journal.1.log'))).toBe(true)
    text = readFileSync(join(dir, 'journal.log'), 'utf8')
    expect(text).toMatch(/numéro 9/)
    expect(text.length).toBeLessThanOrEqual(400)
  })
})

describe('Dossier de jeu disparu', async () => {
  const { missingFolderError } = await import('../src/main/gameFolder')
  const game = { name: 'Call of Duty', installed: true, installPath: 'G:\\Games\\Call of Duty' }
  it('ne dit rien quand le dossier est là, ou pour un jeu non installé', () => {
    expect(missingFolderError(game, () => true)).toBeNull()
    expect(missingFolderError({ ...game, installed: false }, () => false)).toBeNull()
  })
  // Les lettres de lecteur n'existent que sous Windows.
  it.skipIf(process.platform !== 'win32')('distingue le disque débranché du dossier supprimé', () => {
    expect(missingFolderError(game, () => false)).toBe('Le disque G: de Call of Duty est introuvable\u00a0: rebranche-le, puis réessaie.')
    expect(missingFolderError(game, (p) => p === 'G:\\')).toMatch(/^Le dossier de Call of Duty est introuvable \(G:\\Games\\Call of Duty\)\u00a0: le jeu/)
  })
})

describe('Launcher absent', async () => {
  const { launchError } = await import('../src/main/gameFolder')
  it('explique en français au lieu de l’erreur de Windows', () => {
    expect(launchError({ kind: 'uri', uri: 'steam://rungameid/1' }, new Error('Failed to open'))).toMatch(/^Steam n’a pas pu être ouvert/)
    expect(launchError({ kind: 'uri', uri: 'com.epicgames.launcher://apps/x?action=launch' }, new Error('x'))).toMatch(/Epic Games/)
    const err = Object.assign(new Error('spawn C:\\B\\Battle.net.exe ENOENT'), { code: 'ENOENT' })
    expect(launchError({ kind: 'exec', exe: 'C:\\B\\Battle.net.exe', args: [] }, err)).toMatch(/^Programme introuvable \(C:\\B\\Battle\.net\.exe\)/)
  })
})
