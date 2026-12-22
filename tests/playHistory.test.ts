import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { PlayHistoryStore, dayKey } from '../src/main/playHistory'

const dir = mkdtempSync(join(tmpdir(), 'centralisation-historique-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('historique du temps de jeu', () => {
  it('compte le temps entre deux relevés où le jeu tournait, pas le reste', async () => {
    const t0 = new Date(2026, 11, 17, 20, 0, 0).getTime()
    const file = join(dir, 'h1.json')
    const store = new PlayHistoryStore(file, () => t0)
    await store.record(['steam:230410'], t0)
    await store.record(['steam:230410', 'battlenet:fen'], t0 + 15_000)
    await store.record(['steam:230410', 'battlenet:fen'], t0 + 30_000)
    // Mise en veille : 10 minutes sans relevé ne comptent pas.
    await store.record(['steam:230410'], t0 + 630_000)
    await store.record([], t0 + 645_000)
    const h = await store.get()
    expect(h.days[dayKey(t0)]).toEqual({ 'steam:230410': 30, 'battlenet:fen': 15 })
  })

  it('range chaque relevé dans son jour et l’écrit sur le disque', async () => {
    const midnight = new Date(2026, 11, 18, 0, 0, 5).getTime()
    const file = join(dir, 'h2.json')
    const store = new PlayHistoryStore(file, () => midnight)
    await store.record(['epic:a'], midnight - 10_000)
    await store.record(['epic:a'], midnight + 5_000)
    store.flushSync()
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    expect(saved.days[dayKey(midnight)]).toEqual({ 'epic:a': 15 })
    expect(await new PlayHistoryStore(file).get()).toEqual(saved)
  })
})
