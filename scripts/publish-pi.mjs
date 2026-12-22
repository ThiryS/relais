// Publie la version construite sur le site de téléchargement (Raspberry Pi, https://relais.tawnygames.com) :
// installeur, site (présentation, notes de mise à jour, captures ; voir site.mjs), puis l'annonce lue par les copies installées ailleurs que sur ce PC.
// Appelé par `npm run dist` ; seul : `npm run publier`. Le Pi se choisit avec RELAIS_PI (user@hôte).
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildSite, readSiteTexts } from './site.mjs'

const PI = process.env.RELAIS_PI ?? 'grind@grindbackend.local'
const SITE = 'https://relais.tawnygames.com'
/** Nombre d'installeurs gardés sur le Pi (le plus récent et les précédents). */
const KEEP = 3

const feed = JSON.parse(readFileSync('release/mise-a-jour.json', 'utf8'))
const installer = join('release', feed.file)
/** Fichiers à télécharger : l'installeur Windows et, s'il y en a une, l'AppImage Linux. */
const builds = [feed, ...(feed.linux ? [feed.linux] : [])]
const { history, historyEn, titlesEn } = readSiteTexts()

// Fichiers à envoyer, préparés sur E: (règle : rien sur C:).
const stage = 'E:\\Programmes\\caches\\temp\\relais-pi'
rmSync(stage, { recursive: true, force: true })
mkdirSync(join(stage, 'deploy'), { recursive: true })
// Le site (présentation, notes de mise à jour, captures) est construit dans son propre dossier.
buildSite(join(stage, 'site'), feed, history, historyEn, titlesEn)
writeFileSync(join(stage, 'site', 'robots.txt'), 'User-agent: *\nDisallow: /\n', 'utf8')
copyFileSync('release/mise-a-jour.json', join(stage, 'mise-a-jour.json'))
for (const f of ['serveur.py', 'verifier.py', 'run.sh', 'cloudflare.sh']) copyFileSync(join('deploy', 'pi', f), join(stage, 'deploy', f))

const run = (command, args) => {
  const result = spawnSync(command, args, { stdio: 'inherit' })
  if (result.status !== 0) {
    console.error(`\nÉchec de l’envoi au Pi (${command}). La version reste construite ici ; relance plus tard : npm run publier`)
    process.exit(1)
  }
}
const ssh = (script) => run('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', PI, script])

console.log(`Envoi de la version ${feed.version} sur ${PI}…`)
ssh('mkdir -p ~/relais/public ~/relais/deploy ~/relais/logs ~/relais/.envoi && rm -rf ~/relais/.envoi/*')
const scp = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-q']
// Un fichier n'est renvoyé que s'il n'est pas déjà en place.
for (const build of builds) {
  const present = spawnSync('ssh', ['-o', 'BatchMode=yes', PI, `test "$(stat -c %s ~/relais/public/${build.file} 2>/dev/null)" = "${build.size}"`])
  if (present.status !== 0) run('scp', [...scp, join('release', build.file), `${PI}:relais/.envoi/`])
}
run('scp', [...scp, '-r', join(stage, 'deploy'), join(stage, 'site'), join(stage, 'mise-a-jour.json'), `${PI}:relais/.envoi/`])

// Mise en place dans l'ordre : l'installeur d'abord, l'annonce en dernier. Une copie installée ne
// voit donc jamais une version dont l'installeur manquerait. Les vieux installeurs partent ensuite.
ssh(
  [
    'set -e',
    'cd ~/relais',
    ...builds.map((b) => `if [ -f .envoi/${b.file} ]; then mv .envoi/${b.file} public/; fi`),
    'cp .envoi/deploy/* deploy/ && chmod +x deploy/*.sh',
    ...builds.map((b) => `python3 deploy/verifier.py public/${b.file} ${b.size} ${b.sha512}`),
    // Les pages du site et leurs captures remplacent les précédentes ; les installeurs restent.
    // mv ne remplace pas un dossier déjà présent et non vide : les dossiers du site partent d'abord.
    'rm -rf public/captures public/en',
    'mv .envoi/site/captures public/',
    'mv .envoi/site/* public/',
    'mv .envoi/mise-a-jour.json public/mise-a-jour.json',
    `ls -1 public/*.exe | sort -V | head -n -${KEEP} | xargs -r rm -f`,
    `ls -1 public/*.AppImage 2>/dev/null | sort -V | head -n -${KEEP} | xargs -r rm -f`,
    'rm -rf .envoi',
    // Le serveur est relancé pour prendre une éventuelle nouvelle version de serveur.py. Le motif entre
    // crochets ne se reconnaît pas lui-même : pkill ne tue pas le shell qui porte cette commande.
    'pkill -f "[r]elais/deploy/serveur.py --port 8500" || true',
    'sleep 1',
    'bash deploy/run.sh',
    'sleep 2',
    'curl -fs -m 5 http://127.0.0.1:8500/mise-a-jour.json | grep -q \'"version": "' + feed.version + '"\''
  ].join(' && ')
)
console.log(`Version ${feed.version} publiée : ${SITE}`)
