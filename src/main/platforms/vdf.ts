import { t } from '@shared/i18n'

/**
 * Lecteur du format texte KeyValues de Valve (fichiers .vdf et .acf).
 * Les clés sont ramenées en minuscules, car Steam n'est pas constant sur la casse
 * (`LastPlayed`, `lastplayed`…).
 */
export type VdfValue = string | VdfObject
export interface VdfObject {
  [key: string]: VdfValue
}

export function parseVdf(text: string): VdfObject {
  const tokens = tokenize(text)
  let pos = 0

  function readObject(): VdfObject {
    const obj: VdfObject = {}
    while (pos < tokens.length) {
      const token = tokens[pos++]
      if (token.type === 'close') return obj
      if (token.type !== 'string') throw new Error(t('VDF invalide\u00a0: «\u00a0{\u00a0» inattendu'))
      const key = token.value.toLowerCase()
      const next = tokens[pos++]
      if (!next) throw new Error(t('VDF invalide\u00a0: valeur manquante pour «\u00a0{cle}\u00a0»', { cle: token.value }))
      if (next.type === 'open') obj[key] = readObject()
      else if (next.type === 'string') obj[key] = next.value
      else throw new Error(t('VDF invalide\u00a0: «\u00a0}\u00a0» inattendu après «\u00a0{cle}\u00a0»', { cle: token.value }))
    }
    return obj
  }

  return readObject()
}

type Token = { type: 'string'; value: string } | { type: 'open' } | { type: 'close' }

function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < text.length) {
    const c = text[i]
    if (c === '"') {
      let value = ''
      i++
      while (i < text.length && text[i] !== '"') {
        if (text[i] === '\\' && i + 1 < text.length) {
          const n = text[i + 1]
          value += n === 'n' ? '\n' : n === 't' ? '\t' : n
          i += 2
        } else {
          value += text[i++]
        }
      }
      i++
      tokens.push({ type: 'string', value })
    } else if (c === '{') {
      tokens.push({ type: 'open' })
      i++
    } else if (c === '}') {
      tokens.push({ type: 'close' })
      i++
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++
    } else if (/\s/.test(c)) {
      i++
    } else {
      // Valeur sans guillemets (rare, mais tolérée par Steam).
      let value = ''
      while (i < text.length && !/[\s{}"]/.test(text[i])) value += text[i++]
      tokens.push({ type: 'string', value })
    }
  }
  return tokens
}

export function vdfString(obj: VdfObject | undefined, key: string): string | undefined {
  const v = obj?.[key.toLowerCase()]
  return typeof v === 'string' ? v : undefined
}

export function vdfObject(obj: VdfObject | undefined, key: string): VdfObject | undefined {
  const v = obj?.[key.toLowerCase()]
  return typeof v === 'object' ? v : undefined
}
