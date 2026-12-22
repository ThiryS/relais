import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { t } from '@shared/i18n'
import type { Cipher } from '../secureStore'

export type { Cipher }

export interface StoredAccount {
  apiKey: string
  steamId: string
  personaName: string | null
  avatar: string | null
}

interface AccountFile {
  version: 1
  /** Clé API chiffrée avec DPAPI, en base64 : illisible hors de cette session Windows. */
  apiKeyEncrypted: string
  steamId: string
  personaName: string | null
  avatar: string | null
}

/**
 * Compte Steam enregistré sur le disque. La clé API n'est jamais écrite en clair :
 * sans chiffrement disponible, l'enregistrement est refusé.
 */
export class SteamAccountStore {
  private cache: StoredAccount | null | undefined

  constructor(
    private readonly file: string,
    private readonly cipher: Cipher
  ) {}

  async get(): Promise<StoredAccount | null> {
    if (this.cache !== undefined) return this.cache
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8')) as AccountFile
      this.cache = {
        apiKey: this.cipher.decrypt(Buffer.from(data.apiKeyEncrypted, 'base64')),
        steamId: data.steamId,
        personaName: data.personaName ?? null,
        avatar: data.avatar ?? null
      }
    } catch {
      this.cache = null
    }
    return this.cache
  }

  async save(account: StoredAccount): Promise<void> {
    if (!this.cipher.isAvailable()) {
      throw new Error(
        process.platform === 'linux'
          ? t('Aucun trousseau de clés (GNOME Keyring ou KWallet) n’est disponible\u00a0: la clé ne peut pas être enregistrée de façon sûre.')
          : t('Le chiffrement de Windows n’est pas disponible\u00a0: la clé ne peut pas être enregistrée de façon sûre.')
      )
    }
    const data: AccountFile = {
      version: 1,
      apiKeyEncrypted: this.cipher.encrypt(account.apiKey).toString('base64'),
      steamId: account.steamId,
      personaName: account.personaName,
      avatar: account.avatar
    }
    const tmp = `${this.file}.tmp`
    await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
    await rename(tmp, this.file)
    this.cache = { ...account }
  }

  async remove(): Promise<void> {
    await rm(this.file, { force: true })
    this.cache = null
  }
}
