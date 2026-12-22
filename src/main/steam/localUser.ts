import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseVdf, vdfObject, vdfString } from '../platforms/vdf'
import { STEAM_ID64 } from './api'

/** SteamID du compte le plus récemment connecté au client Steam de ce PC (`config/loginusers.vdf`). */
export async function detectLocalSteamId(steamPath: string | null): Promise<string | null> {
  if (!steamPath) return null
  try {
    const users = vdfObject(parseVdf(await readFile(join(steamPath, 'config', 'loginusers.vdf'), 'utf8')), 'users')
    const ids = Object.keys(users ?? {}).filter((id) => STEAM_ID64.test(id))
    const recent = ids.find((id) => vdfString(vdfObject(users, id), 'MostRecent') === '1')
    return recent ?? (ids.length === 1 ? ids[0] : null)
  } catch {
    return null
  }
}
