import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from '@babel/parser'
import { afterEach, describe, expect, it } from 'vitest'
import { resolveLanguage, setLanguage, t, tn } from '../src/shared/i18n'
import * as parts from '../src/shared/locales/en/index'
import { core } from '../src/shared/locales/en/core'
import { mainRest } from '../src/shared/locales/en/main-rest'
import { linux } from '../src/shared/locales/en/linux'
import { profileStats } from '../src/shared/locales/en/profile-stats'
import { shell } from '../src/shared/locales/en/shell'
import { tvHome } from '../src/shared/locales/en/tv-home'

const EN = parts.EN
const LOTS = { core, linux, mainRest, profileStats, shell, tvHome }

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'locales' ? [] : sources(path)
    return /\.tsx?$/.test(name) && !name.endsWith('.d.ts') ? [path] : []
  })
}

interface Use {
  file: string
  line: number
  text: string | null
}

/** Tous les textes passés à `t` (1er argument) et à `tn` (2e et 3e), lus avec l'analyseur de Babel. */
function uses(): Use[] {
  const found: Use[] = []
  // i18n.ts lui-même passe des variables à `t` (dans `tn`) : il est le seul à pouvoir le faire.
  for (const file of sources('src').filter((f) => !/i18n\.ts$/.test(f))) {
    const ast = parse(readFileSync(file, 'utf8'), { sourceType: 'module', plugins: ['typescript', 'jsx'] })
    const visit = (node: unknown): void => {
      if (!node || typeof node !== 'object') return
      if (Array.isArray(node)) return node.forEach(visit)
      const n = node as { type?: string; callee?: { type: string; name?: string }; arguments?: Node[] }
      if (n.type === 'CallExpression' && n.callee?.type === 'Identifier' && (n.callee.name === 't' || n.callee.name === 'tn')) {
        const args = n.callee.name === 't' ? n.arguments!.slice(0, 1) : n.arguments!.slice(1, 3)
        for (const arg of args) {
          const text =
            arg.type === 'StringLiteral' ? arg.value! : arg.type === 'TemplateLiteral' && arg.expressions!.length === 0 ? arg.quasis![0].value.cooked : null
          found.push({ file, line: arg.loc!.start.line, text })
        }
      }
      for (const [key, value] of Object.entries(node)) if (key !== 'loc' && key !== 'start' && key !== 'end') visit(value)
    }
    visit(ast.program)
  }
  return found
}

interface Node {
  type: string
  value?: string
  expressions?: unknown[]
  quasis?: { value: { cooked: string } }[]
  loc?: { start: { line: number } }
}

const placeholders = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('traduction anglaise', () => {
  const all = uses()

  it('chaque appel à t ou tn reçoit un texte écrit en clair (pas une variable)', () => {
    expect(all.filter((u) => u.text === null).map((u) => `${u.file}:${u.line}`)).toEqual([])
  })

  it('chaque texte a sa traduction anglaise', () => {
    const missing = [...new Set(all.filter((u) => u.text !== null && !(u.text in EN)).map((u) => `${u.file}:${u.line} ${u.text}`))]
    expect(missing).toEqual([])
  })

  it('les variables {…} sont les mêmes dans les deux langues', () => {
    const wrong = Object.entries(EN).filter(([fr, en]) => placeholders(fr).join() !== placeholders(en).join())
    expect(wrong).toEqual([])
  })

  it('aucune traduction vide, et aucune clé en double avec deux traductions différentes', () => {
    expect(Object.entries(EN).filter(([, en]) => !en.trim())).toEqual([])
    const seen = new Map<string, string>()
    const conflicts: string[] = []
    for (const [lot, dict] of Object.entries(LOTS)) {
      for (const [fr, en] of Object.entries(dict)) {
        const before = seen.get(fr)
        if (before !== undefined && before !== en) conflicts.push(`${lot} : ${fr}`)
        seen.set(fr, en)
      }
    }
    expect(conflicts).toEqual([])
  })

  it('aucune traduction orpheline (texte qui n’est plus dans le code)', () => {
    const used = new Set(all.map((u) => u.text))
    expect(Object.keys(EN).filter((fr) => !used.has(fr))).toEqual([])
  })
})

describe('choix de la langue', () => {
  afterEach(() => setLanguage('fr'))

  it('automatique : français si Windows est en français, anglais sinon', () => {
    expect(resolveLanguage('auto', 'fr-BE')).toBe('fr')
    expect(resolveLanguage('auto', 'fr')).toBe('fr')
    expect(resolveLanguage('auto', 'en-US')).toBe('en')
    expect(resolveLanguage('auto', 'nl-BE')).toBe('en')
    expect(resolveLanguage('fr', 'en-US')).toBe('fr')
    expect(resolveLanguage('en', 'fr-FR')).toBe('en')
  })

  it('remplace les variables et choisit le pluriel selon la langue', () => {
    expect(t('{a} et {b}', { a: 1, b: 2 })).toBe('1 et 2')
    // Textes absents du dictionnaire : le français sert, mais le choix du pluriel suit la langue.
    expect(tn(1, '{n} essai de test', '{n} essais de test')).toBe('1 essai de test')
    expect(tn(0, '{n} essai de test', '{n} essais de test')).toBe('0 essai de test')
    setLanguage('en')
    expect(tn(0, '{n} essai de test', '{n} essais de test')).toBe('0 essais de test')
  })
})
