import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { t } from '@shared/i18n'

/** Chiffrement injecté : `safeStorage` d'Electron en production (DPAPI sous Windows, trousseau du bureau sous Linux). */
export interface Cipher {
  isAvailable(): boolean
  encrypt(text: string): Buffer
  decrypt(data: Buffer): string
}

/**
 * Objet JSON entièrement chiffré sur le disque. Sert aux secrets (jetons Epic) :
 * sans chiffrement disponible, l'enregistrement est refusé plutôt qu'écrit en clair.
 */
export class EncryptedJsonStore<T> {
  private cache: T | null | undefined

  constructor(
    private readonly file: string,
    private readonly cipher: Cipher
  ) {}

  async get(): Promise<T | null> {
    if (this.cache !== undefined) return this.cache
    try {
      const raw = await readFile(this.file)
      this.cache = JSON.parse(this.cipher.decrypt(raw)) as T
    } catch {
      this.cache = null
    }
    return this.cache
  }

  async save(value: T): Promise<void> {
    if (!this.cipher.isAvailable()) {
      throw new Error(
        process.platform === 'linux'
          ? t('Aucun trousseau de clés (GNOME Keyring ou KWallet) n’est disponible\u00a0: la connexion ne peut pas être enregistrée de façon sûre.')
          : t('Le chiffrement de Windows n’est pas disponible\u00a0: la connexion ne peut pas être enregistrée de façon sûre.')
      )
    }
    const tmp = `${this.file}.tmp`
    await writeFile(tmp, this.cipher.encrypt(JSON.stringify(value)))
    await rename(tmp, this.file)
    this.cache = value
  }

  async remove(): Promise<void> {
    await rm(this.file, { force: true })
    this.cache = null
  }
}
