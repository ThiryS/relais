// Publie la version construite dans les releases du dépôt GitHub : installeur Windows, AppImage Linux
// et notes de version en français et en anglais. Lancé par `npm run dist` ; seul : `npm run publier-github`.
// Le commit de la version doit déjà être poussé : la release pose son tag (v<version>) dessus.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const REPO = 'ThiryS/relais'
const GH = process.env.GH_PATH ?? (existsSync('E:\\Programmes\\GitHub CLI\\bin\\gh.exe') ? 'E:\\Programmes\\GitHub CLI\\bin\\gh.exe' : 'gh')

const run = (cmd, args, options = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...options })
const fail = (message) => {
  console.error(message)
  process.exit(1)
}

const feed = JSON.parse(readFileSync('release/mise-a-jour.json', 'utf8'))
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
if (feed.version !== version) fail(`release/mise-a-jour.json annonce la ${feed.version}, package.json est en ${version} : relance npm run dist.`)
const tag = `v${version}`
const files = [`release/${feed.file}`, ...(feed.linux ? [`release/${feed.linux.file}`] : [])]
for (const f of files) if (!existsSync(f)) fail(`Fichier absent : ${f}`)

// Le tag doit désigner le code de cette version, déjà présent sur GitHub.
const head = run('git', ['rev-parse', 'HEAD']).stdout.trim()
run('git', ['fetch', '--quiet', 'origin'])
const pushed = run('git', ['merge-base', '--is-ancestor', head, 'origin/main']).status === 0
if (!pushed) {
  fail(
    `Release GitHub ${tag} non publiée : le commit actuel (${head.slice(0, 7)}) n'est pas encore sur GitHub.\n` +
      'Pousse-le (git push), puis lance : npm run publier-github'
  )
}

const list = (notes) => notes.map((n) => `- ${n}`).join('\n')
const body = [
  '## Nouveautés',
  list(feed.notes ?? []),
  '',
  '## What’s new',
  list(feed.notesEn ?? []),
  '',
  '## Télécharger · Download',
  `- **Windows 10 / 11** : \`${feed.file}\``,
  ...(feed.linux ? [`- **Linux** (x86_64) : \`${feed.linux.file}\` — \`chmod +x\`, puis lance-la · then run it`] : []),
  '',
  'L’installeur Windows n’est pas signé : « Informations complémentaires », puis « Exécuter quand même ». · The Windows installer isn’t signed: “More info”, then “Run anyway”.',
  '',
  '<details><summary>SHA-512</summary>',
  '',
  `- \`${feed.file}\` : \`${feed.sha512}\``,
  ...(feed.linux ? [`- \`${feed.linux.file}\` : \`${feed.linux.sha512}\``] : []),
  '',
  '</details>'
].join('\n')

const dir = mkdtempSync(join(tmpdir(), 'relais-release-'))
const notesFile = join(dir, 'notes.md')
writeFileSync(notesFile, body, 'utf8')
try {
  const exists = run(GH, ['release', 'view', tag, '--repo', REPO]).status === 0
  const result = exists
    ? // Release déjà là (nouvel essai) : notes à jour, fichiers remplacés.
      run(GH, ['release', 'edit', tag, '--repo', REPO, '--notes-file', notesFile], { stdio: 'inherit' }).status === 0 &&
      run(GH, ['release', 'upload', tag, ...files, '--repo', REPO, '--clobber'], { stdio: 'inherit' }).status === 0
    : run(GH, ['release', 'create', tag, ...files, '--repo', REPO, '--target', head, '--title', `Relais ${version}`, '--notes-file', notesFile], {
        stdio: 'inherit'
      }).status === 0
  if (!result) fail(`La release GitHub ${tag} a échoué. Relance : npm run publier-github`)
  console.log(`Release ${tag} publiée : https://github.com/${REPO}/releases/tag/${tag}`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
