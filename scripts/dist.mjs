// Compile l'application, fabrique l'installeur Windows dans release/, puis annonce la nouvelle
// version dans release/mise-a-jour.json : la version installée la propose alors d'elle-même.
// Enfin, la version part sur le site de téléchargement du Pi (scripts/publish-pi.mjs), pour les
// copies installées sur d'autres PC ; `npm run dist -- --sans-pi` s'en passe. Puis la release GitHub
// (`--sans-github` pour s'en passer).
// Les caches d'Electron et d'electron-builder vont sur E: (règle : rien sur C:).
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const temp = 'E:\\Programmes\\caches\\temp'
mkdirSync(temp, { recursive: true })

const env = {
  ...process.env,
  electron_config_cache: process.env.electron_config_cache ?? 'E:\\Programmes\\caches\\electron',
  ELECTRON_BUILDER_CACHE: process.env.ELECTRON_BUILDER_CACHE ?? 'E:\\Programmes\\caches\\electron-builder',
  // Les fichiers temporaires de construction aussi.
  TEMP: temp,
  TMP: temp,
  // Pas de certificat de signature : on n'en cherche pas.
  CSC_IDENTITY_AUTO_DISCOVERY: 'false'
}

for (const command of ['npx electron-vite build', 'npx electron-builder --win --publish never']) {
  const result = spawnSync(command, { stdio: 'inherit', env, shell: true })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

// L'AppImage Linux est construite dans Ubuntu sous WSL (distribution « relais-linux », sur E:).
// `--sans-linux` s'en passe : l'annonce ne propose alors pas de version Linux.
const withLinux = !process.argv.includes('--sans-linux')
if (withLinux) {
  const script = '/mnt/e/Projets/centralisation-steam-battlenet-epic/scripts/dist-linux.sh'
  const result = spawnSync('wsl.exe', ['-d', 'relais-linux', '-u', 'testeur', '--', 'bash', script], { stdio: 'inherit' })
  if (result.status !== 0) {
    console.error('La construction Linux a échoué. Relance, ou publie sans elle : npm run dist -- --sans-linux')
    process.exit(result.status ?? 1)
  }
}

// L'annonce n'est écrite qu'une fois l'installeur terminé, et d'un seul coup (fichier temporaire
// renommé) : l'application ne peut jamais voir une version dont l'installeur serait incomplet.
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const file = `Relais-${version}-installation.exe`
const installer = `release/${file}`
const notes = JSON.parse(readFileSync('nouveautes.json', 'utf8'))[version] ?? []
if (notes.length === 0) console.warn(`Aucune nouveauté pour la version ${version} dans nouveautes.json.`)
const notesEn = JSON.parse(readFileSync('nouveautes.en.json', 'utf8'))[version] ?? []
if (notesEn.length !== notes.length) console.warn(`Nouveautés de la ${version} : traduction anglaise absente ou incomplète dans nouveautes.en.json.`)
/** Taille et empreinte d'un fichier construit, telles que l'application les vérifie. */
const describe = (path) => ({ sha512: createHash('sha512').update(readFileSync(path)).digest('base64'), size: statSync(path).size })
const appImage = `Relais-${version}-x86_64.AppImage`
const feed = {
  version,
  file,
  ...describe(installer),
  date: new Date().toISOString(),
  notes,
  notesEn,
  // Les copies Linux lisent cette entrée ; les copies Windows l'ignorent.
  ...(withLinux && { linux: { file: appImage, ...describe(`release/${appImage}`) } })
}
writeFileSync('release/mise-a-jour.json.tmp', JSON.stringify(feed, null, 2) + '\n', 'utf8')
renameSync('release/mise-a-jour.json.tmp', 'release/mise-a-jour.json')
console.log(`Version ${version} annoncée dans release/mise-a-jour.json.`)

if (!process.argv.includes('--sans-pi')) {
  const published = spawnSync('node scripts/publish-pi.mjs', { stdio: 'inherit', shell: true })
  if (published.status !== 0) process.exit(published.status ?? 1)
}

// Release GitHub (installeur, AppImage, notes) : `--sans-github` s'en passe. Le commit de la version
// doit être poussé avant, sinon la release est refusée et se relance avec `npm run publier-github`.
if (!process.argv.includes('--sans-github')) {
  const released = spawnSync('node scripts/publish-github.mjs', { stdio: 'inherit', shell: true })
  if (released.status !== 0) process.exit(released.status ?? 1)
}
