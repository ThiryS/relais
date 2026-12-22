// Site de Relais (https://relais.tawnygames.com) : page de présentation et notes de mise à jour,
// dans le même habillage en verre que l'application. Construit par publish-pi.mjs avant l'envoi au Pi ;
// seul, pour le regarder en local : node scripts/site.mjs <dossier>
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const NBSP = '\u00a0'
/** Dépôt public du code source. */
const REPO = 'https://github.com/ThiryS/relais'
export const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const anchor = (version) => `v${version.replaceAll('.', '-')}`

/** Date et titre de chaque version, d'après l'historique git : le commit qui a posé ce numéro dans package.json. */
export function versionInfo(versions) {
  const info = {}
  for (const v of versions) {
    const r = spawnSync('git', ['log', '--reverse', '--format=%ad%x09%s', '--date=short', `-S"version": "${v}"`, '--', 'package.json'], { encoding: 'utf8' })
    const line = (r.stdout ?? '').split('\n').find(Boolean)
    if (!line) {
      info[v] = { date: null, title: null }
      continue
    }
    const [date, subject] = line.split('\t')
    const escaped = v.replaceAll('.', '\\.')
    const m = new RegExp(`^(?:Version )?${escaped}\\s*:\\s*(.+)$`).exec(subject) ?? new RegExp(`^(.+?)\\s*\\(${escaped}\\)$`).exec(subject)
    const title = m ? m[1].trim() : null
    info[v] = { date, title: title ? (title[0].toUpperCase() + title.slice(1)).replaceAll("'", '’') : null }
  }
  return info
}

const css = `
:root { color-scheme: dark; --text: #f2f2f4; --dim: #a3a7b0; --faint: #7c808a; --accent: #5b9dff;
  --glass: rgba(255,255,255,.075); --glass-hover: rgba(255,255,255,.13); --float: rgba(28,30,38,.55);
  --rim: inset 0 1px 0 rgba(255,255,255,.26), inset 1px 0 0 rgba(255,255,255,.07), inset -1px 0 0 rgba(255,255,255,.07), inset 0 -1px 0 rgba(255,255,255,.05);
  --sheen: radial-gradient(120% 70% at 16% 0%, rgba(255,255,255,.1), transparent 55%);
  --blur: blur(26px) saturate(185%); }
* { box-sizing: border-box; }
html { scroll-behavior: smooth; scroll-padding-top: 96px; }
body { margin: 0; min-height: 100vh; background: #08090b; color: var(--text);
  font: 16px/1.6 'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, sans-serif; -webkit-font-smoothing: antialiased; }
a { color: inherit; }
img { display: block; max-width: 100%; }
h1, h2, h3 { font-family: 'Segoe UI Variable Display', 'Segoe UI', system-ui, -apple-system, sans-serif; letter-spacing: -.015em; margin: 0; }
p { margin: 0; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }

/* Ambiance : l'accueil de Relais, flou, derrière tout le site. */
.ambient { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
.ambient img { position: absolute; inset: -6%; width: 112%; height: 112%; object-fit: cover; filter: blur(40px) saturate(1.6) brightness(.8); }
.ambient::after { content: ''; position: absolute; inset: 0;
  background: linear-gradient(180deg, rgba(8,9,11,.1), rgba(8,9,11,.4) 45%, rgba(8,9,11,.72)); }

.glass { background: var(--sheen), var(--glass); box-shadow: var(--rim); }
.float { background: var(--sheen), var(--float); backdrop-filter: var(--blur); -webkit-backdrop-filter: var(--blur);
  box-shadow: var(--rim), 0 18px 44px rgba(0,0,0,.34); }

/* Barre du haut : une pilule de verre qui flotte. */
.bar { position: sticky; top: 16px; z-index: 10; width: min(1160px, calc(100% - 32px)); margin: 16px auto 0;
  display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 16px; border-radius: 999px; }
.brand { display: flex; align-items: center; gap: 10px; font-weight: 600; text-decoration: none; margin-right: auto; }
.brand img { width: 28px; height: 28px; }
.bar nav { display: flex; gap: 2px; }
.bar nav a { padding: 8px 14px; border-radius: 999px; color: rgba(255,255,255,.8); text-decoration: none; font-size: 14px; }
.bar nav a:hover { background: rgba(255,255,255,.08); color: #fff; }
.langs { display: flex; padding: 3px; border-radius: 999px; background: rgba(255,255,255,.06); box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
.langs a { padding: 5px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-decoration: none; color: rgba(255,255,255,.65); }
.langs a:hover { color: #fff; }
.langs a[aria-current] { background: rgba(255,255,255,.2); color: #fff; box-shadow: inset 0 1px 0 rgba(255,255,255,.3); }
.bar nav a[aria-current] { background: rgba(255,255,255,.22); box-shadow: inset 0 1px 0 rgba(255,255,255,.35); color: #fff; }

.button { display: inline-flex; align-items: center; gap: 10px; padding: 12px 24px; border-radius: 999px; border: 0;
  font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; color: #fff; background: var(--sheen), var(--glass); box-shadow: var(--rim);
  transition: background .15s, transform .15s; }
.button:hover { background: var(--sheen), var(--glass-hover); }
.button:active { transform: translateY(1px); }
.button--primary { background: #fff; color: #0b0c10; box-shadow: inset 0 1px 0 rgba(255,255,255,.9), 0 10px 30px rgba(255,255,255,.18); }
.button--primary:hover { background: #eef1f6; }
.button--small { padding: 8px 16px; font-size: 14px; }
.button svg { width: 18px; height: 18px; }

main { width: min(1160px, calc(100% - 32px)); margin: 0 auto; padding-bottom: 64px; }

/* En-tête de la présentation */
.intro { display: grid; gap: 28px; justify-items: center; text-align: center; padding: 88px 0 40px; }
.intro .logo { width: 104px; height: 104px; filter: drop-shadow(0 16px 36px rgba(91,157,255,.3)); }
.intro h1 { font-size: clamp(40px, 6vw, 68px); line-height: 1.02; font-weight: 700; }
.intro .lead { max-width: 680px; color: var(--dim); font-size: 19px; }
.platforms { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.platforms span { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 999px; font-size: 14px; }
.platforms i { width: 8px; height: 8px; border-radius: 50%; }
.download { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 12px 18px; }
.meta { color: var(--faint); font-size: 14px; }
.other-system { display: block; margin-top: 6px; }
.other-system a { color: var(--dim); }
.panel-sub { margin: 26px 0 10px; font-size: 18px; }
.panel code { font-size: .92em; padding: 1px 5px; border-radius: 5px; background: rgba(255,255,255,.08); }

/* Captures dans un cadre de verre */
.shot { position: relative; display: block; padding: 0; border: 0; border-radius: 22px; overflow: hidden; cursor: zoom-in; background: #0d0e12;
  box-shadow: inset 0 0 0 1px rgba(255,255,255,.12), 0 30px 80px rgba(0,0,0,.5); }
.shot img { width: 100%; height: auto; transition: transform .4s cubic-bezier(.2,.8,.2,1); }
.shot::after { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
  background: linear-gradient(160deg, rgba(255,255,255,.14), transparent 30%); box-shadow: inset 0 1px 0 rgba(255,255,255,.3); }
.shot:hover img { transform: scale(1.015); }
.hero-shot { margin: 8px auto 0; max-width: 1160px; }

/* Rubriques : texte et capture côte à côte */
.feature { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 40px; align-items: center; margin-top: 120px; }
.feature--flip { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); }
.feature--flip .feature__text { order: 2; }
.eyebrow { color: var(--accent); font-size: 13px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; margin-bottom: 10px; }
.feature h2, .section-title { font-size: clamp(28px, 3.4vw, 40px); line-height: 1.1; font-weight: 700; }
.feature p { margin-top: 14px; color: var(--dim); }
.feature ul { margin: 18px 0 0; padding: 0; list-style: none; display: grid; gap: 10px; }
.feature li { position: relative; padding-left: 26px; color: var(--dim); }
.feature li::before { content: ''; position: absolute; left: 4px; top: .6em; width: 9px; height: 9px; border-radius: 50%;
  background: var(--accent); box-shadow: 0 0 12px rgba(91,157,255,.6); }
.feature li b { color: var(--text); font-weight: 600; }
.stack { display: grid; gap: 16px; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }

/* Mode télé */
.tv { margin-top: 140px; text-align: center; }
.tv > p { max-width: 720px; margin: 14px auto 0; color: var(--dim); }
.tv .hero-shot { margin-top: 36px; }
.tv-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 16px; }

/* Et aussi : petites cartes de verre */
.more { margin-top: 140px; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 14px; margin-top: 28px; }
.card { padding: 20px 22px; border-radius: 22px; }
.card h3 { font-size: 17px; font-weight: 600; }
.card p { margin-top: 6px; color: var(--dim); font-size: 15px; }
kbd { font: 600 12px/1 'Segoe UI', system-ui, sans-serif; padding: 3px 6px; border-radius: 6px;
  background: rgba(255,255,255,.12); box-shadow: inset 0 -1px 0 rgba(0,0,0,.3); }

/* Installation et dernière version */
.split { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 140px; }
.panel { padding: 28px 30px; border-radius: 26px; }
.panel h2 { font-size: 22px; font-weight: 700; margin-bottom: 14px; }
.panel ol, .panel ul { margin: 0; padding-left: 22px; color: var(--dim); }
.panel li + li { margin-top: 8px; }
.panel .after { margin-top: 18px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
q { color: var(--text); }

footer { width: min(1160px, calc(100% - 32px)); margin: 0 auto; padding: 28px 0 48px; color: var(--faint); font-size: 12px;
  border-top: 1px solid rgba(255,255,255,.08); display: grid; gap: 6px; }
footer code { word-break: break-all; }

/* Notes de mise à jour */
.notes-head { padding: 80px 0 28px; display: grid; gap: 14px; }
.notes-head h1 { font-size: clamp(36px, 5vw, 56px); font-weight: 700; }
.notes-head p { color: var(--dim); max-width: 720px; }
.notes { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 28px; align-items: start; }
.toc { position: sticky; top: 96px; max-height: calc(100vh - 120px); overflow: auto; padding: 10px; border-radius: 22px;
  scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.2) transparent; }
.toc a { display: flex; justify-content: space-between; gap: 8px; padding: 7px 12px; border-radius: 12px; text-decoration: none; font-size: 14px; color: var(--dim); }
.toc a:hover { background: rgba(255,255,255,.08); color: #fff; }
.toc a[aria-current] { background: rgba(255,255,255,.16); box-shadow: inset 0 1px 0 rgba(255,255,255,.25); color: #fff; }
.toc a span { color: var(--faint); font-size: 12px; }
.releases { display: grid; gap: 16px; }
.release { padding: 26px 30px; border-radius: 26px; }
.release header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 14px; margin-bottom: 14px; }
.release h2 { font-size: 26px; font-weight: 700; }
.release h3 { width: 100%; font-size: 17px; font-weight: 600; color: var(--text); }
.release time { color: var(--faint); font-size: 14px; }
.badge { padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #fff; color: #0b0c10; }
.release ul { margin: 0; padding-left: 22px; color: var(--dim); }
.release li + li { margin-top: 7px; }
.release:target { box-shadow: var(--rim), 0 0 0 2px rgba(91,157,255,.7); }

/* Visionneuse */
.viewer { position: fixed; inset: 0; z-index: 50; display: none; place-items: center; padding: 32px; background: rgba(3,4,6,.82);
  backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); cursor: zoom-out; }
.viewer.open { display: grid; }
.viewer img { max-width: 100%; max-height: calc(100vh - 110px); border-radius: 18px; box-shadow: 0 30px 80px rgba(0,0,0,.6); }
.viewer figcaption { margin-top: 14px; color: var(--dim); text-align: center; }

@media (max-width: 900px) {
  .bar nav { display: none; }
  .feature, .feature--flip, .split, .notes { grid-template-columns: 1fr; }
  .feature--flip .feature__text { order: 0; }
  .feature { margin-top: 80px; }
  .tv-grid { grid-template-columns: 1fr; }
  .toc { position: static; max-height: none; display: flex; flex-wrap: wrap; }
}
@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } .shot img { transition: none; } }
@media (prefers-reduced-transparency: reduce) { .float { backdrop-filter: none; background: rgba(28,30,38,.96); } }
`

const icon = {
  download:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14"/></svg>'
}

/**
 * Textes du site, par langue. Le français est à la racine du site, l'anglais dans /en/.
 * `root` : chemin vers la racine depuis la page (les images et la feuille de style y sont partagées).
 */
const LANGS = {
  fr: {
    code: 'fr',
    root: '',
    locale: 'fr-FR',
    notesFile: 'nouveautes.html',
    nav: { label: 'Rubriques', home: 'Présentation', tv: 'Mode télé', notes: 'Notes de mise à jour' },
    download: 'Télécharger',
    downloadVersion: (v) => `Télécharger Relais ${v}`,
    size: (mo) => `${mo}${NBSP}Mo`,
    windows: 'Windows 10 et 11',
    linux: 'Linux 64 bits',
    downloadLinux: 'Version Linux (AppImage)',
    downloadWindows: 'Version Windows',
    source: 'Code source',
    openSource: (repo) => `Relais est open source, sous licence GPL-3.0${NBSP}: <a href="${repo}">code source sur GitHub</a>.`,
    footer: (v, linux) =>
      `Relais ${v} pour Windows 10 et 11${linux ? ' et Linux' : ''}. Gratuit, pas d’inscription. Temps de jeu, notes et réglages sont enregistrés sur ton PC.`,
    sha: `SHA-512 de l’installeur${NBSP}:`,
    shaLinux: `SHA-512 de l’AppImage${NBSP}:`,
    viewer: 'Capture agrandie',
    title: (v) => `Relais ${v} · Steam, Epic, Battle.net et Ubisoft Connect dans une seule application`,
    notesTitle: 'Relais · notes de mise à jour',
    h1: 'Steam, Epic, Battle.net et Ubisoft<br>dans une seule bibliothèque',
    lead: 'Relais affiche les jeux de tes launchers dans une seule liste et les lance directement. Il compte aussi ton temps de jeu et a un mode télé pour jouer à la manette.',
    allNotes: 'Notes de mise à jour',
    alt: {
      accueil: 'L’accueil de Relais : le dernier jeu lancé en grand, les jeux joués récemment et les nouvelles du moment',
      bibliotheque: 'La bibliothèque : favoris, puis les jeux installés, avec un filtre par plateforme',
      fiche: 'La fiche de Warframe : temps de jeu, suivi, note et informations',
      fiche2: 'Suite de la fiche : à propos, images de la boutique et annonces',
      statistiques: 'Les statistiques : temps de jeu par jour et jeux les plus joués',
      'bilan-jeu': 'Bilan de l’année : le jeu de l’année',
      'bilan-top': 'Bilan de l’année : les cinq jeux les plus joués',
      profil: 'La page Mon profil : jeu favori, chiffres et badges',
      'tv-accueil': 'Le mode télé : le jeu sélectionné en grand et les jeux joués récemment',
      'tv-stats': 'Mode télé : statistiques',
      'tv-profil': 'Mode télé : le profil'
    },
    features: [
      {
        eyebrow: 'Bibliothèque',
        title: 'Une liste pour tous les launchers',
        text: 'Relais lit les jeux installés de chaque launcher. Si tu relies tes comptes Steam et Epic, il ajoute aussi les jeux que tu possèdes sans les avoir installés, et la recherche porte sur l’ensemble.',
        points: [
          '<b>Filtres</b> par plateforme, jeux installés ou non, favoris et collections',
          '<b>Lancement direct</b>, sans ouvrir chaque launcher',
          '<b>Lanceur rapide</b> de n’importe où avec <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>Espace</kbd>'
        ]
      },
      {
        eyebrow: 'Fiche de jeu',
        title: 'Une fiche par jeu',
        text: 'Chaque jeu a sa page avec le temps de jeu semaine par semaine, son statut, une note perso, les annonces des développeurs et les images de la boutique.',
        points: ['<b>Suivi</b> : à faire, en cours, fini ou abandonné', '<b>Ma note</b> : où tu en es, un code d’ami, ce qu’il reste à faire', '<b>Annonces</b> et images de la boutique Steam']
      },
      {
        eyebrow: 'Temps de jeu',
        title: 'Statistiques et bilan de l’année',
        text: 'Relais note le temps passé dans chaque jeu, y compris ceux lancés depuis Battle.net et Ubisoft Connect. Tu le retrouves dans les statistiques et dans un bilan de fin d’année.',
        points: ['<b>Statistiques</b> au jour, à la semaine et depuis toujours', '<b>Bilan de l’année</b> : jeu de l’année, top 5, jeux finis', '<b>Rappel de pause</b> et bilan du dimanche soir, si tu veux']
      },
      {
        eyebrow: 'Profil',
        title: 'Un profil comme sur Steam',
        text: 'Tu choisis et ranges des vitrines, tu gagnes des badges et des niveaux en jouant, et tu peux mettre un fond et une image de profil animés.',
        points: ['<b>Vitrines</b> : jeu favori, chiffres, activité, badges, captures…', '<b>Fond animé</b> : celui de ton profil Steam ou une vidéo à toi', '<b>Badges</b> et niveau gagnés en jouant']
      }
    ],
    tv: {
      eyebrow: 'Mode télé',
      title: 'Une interface pour la télé',
      text: 'Avec F11, ou en allumant une manette, Relais passe en plein écran dans une interface prévue pour la télé. Jeux, statistiques, captures et profil s’utilisent entièrement à la manette.'
    },
    more: {
      eyebrow: 'Et aussi',
      title: 'Autres fonctions',
      cards: [
        ['Amis en ligne', 'Qui joue à quoi sur Steam et Epic, et une notification quand un ami suivi lance un jeu.'],
        ['Jeux offerts par Epic', 'Le jeu gratuit de la semaine sur l’accueil, et un rappel quand il change.'],
        ['Prêt à jouer', 'Une notification quand Steam a fini une installation ou une mise à jour.'],
        ['Captures', 'Toutes tes captures d’écran Steam réunies, par jeu et par date.'],
        [`À quoi jouer${NBSP}?`, 'Un tirage au sort parmi tes jeux, ou ta pile de jeux jamais lancés.'],
        ['Palette de commandes', '<kbd>Ctrl</kbd> <kbd>K</kbd> pour tout faire au clavier.'],
        ['Le robot Relais', 'Il cligne des yeux, s’endort et gagne des accessoires au fil de tes parties.'],
        ['Mises à jour', 'Relais te prévient quand une nouvelle version est disponible et l’installe en un clic.'],
        ['En français ou en anglais', 'Relais suit la langue de Windows, ou celle que tu choisis dans les réglages.']
      ]
    },
    install: {
      title: 'Installer Relais',
      steps: [
        'Télécharge l’installeur et lance-le.',
        `Windows affiche <q>Windows a protégé votre ordinateur</q>${NBSP}: l’installeur n’est pas signé. Clique sur <q>Informations complémentaires</q>, puis sur <q>Exécuter quand même</q>.`,
        'Choisis le dossier d’installation, puis ouvre Relais. Tes comptes Steam et Epic se relient dans les réglages.'
      ],
      linuxTitle: 'Sous Linux',
      linuxSteps: [
        `Télécharge l’AppImage et rends-la exécutable (clic droit › Propriétés, ou <code>chmod +x</code>), puis lance-la.`,
        'Les jeux Steam sont lus directement. Les jeux Epic le sont s’ils sont installés avec Heroic ou Lutris, ceux de Battle.net et d’Ubisoft Connect s’ils le sont avec Lutris.'
      ]
    },
    latest: (v) => `Nouveautés de la ${v}`,
    allNotesButton: 'Toutes les notes de mise à jour',
    notesHead: {
      eyebrow: 'Notes de mise à jour',
      title: 'Historique des versions',
      text: (n) => `Les notes des ${n} versions publiées, de la plus récente à la plus ancienne. Elles s’affichent aussi dans l’application après chaque mise à jour.`
    },
    versionsLabel: 'Versions',
    version: (v) => `Version ${v}`,
    latestBadge: 'Dernière version',
    quotes: `'«${NBSP}' '${NBSP}»'`
  },
  en: {
    code: 'en',
    root: '../',
    locale: 'en-US',
    notesFile: 'notes.html',
    nav: { label: 'Sections', home: 'Overview', tv: 'TV mode', notes: 'Release notes' },
    download: 'Download',
    downloadVersion: (v) => `Download Relais ${v}`,
    size: (mo) => `${mo} MB`,
    windows: 'Windows 10 and 11',
    linux: '64-bit Linux',
    downloadLinux: 'Linux version (AppImage)',
    downloadWindows: 'Windows version',
    source: 'Source code',
    openSource: (repo) => `Relais is open source, under the GPL-3.0 license: <a href="${repo}">source code on GitHub</a>.`,
    footer: (v, linux) => `Relais ${v} for Windows 10 and 11${linux ? ' and Linux' : ''}. Free, no sign-up. Playtime, notes and settings are saved on your PC.`,
    sha: 'Installer SHA-512:',
    shaLinux: 'AppImage SHA-512:',
    viewer: 'Enlarged screenshot',
    title: (v) => `Relais ${v} · Steam, Epic, Battle.net and Ubisoft Connect in one app`,
    notesTitle: 'Relais · release notes',
    h1: 'Steam, Epic, Battle.net and Ubisoft<br>in one library',
    lead: 'Relais lists the games from your launchers in one place and starts them directly. It also tracks your playtime and has a TV mode for playing with a controller.',
    allNotes: 'Release notes',
    alt: {
      accueil: 'The Relais home screen: your last game front and center, recently played games and the latest news',
      bibliotheque: 'The library: favorites, then installed games, with a filter for each platform',
      fiche: 'The Warframe game page: playtime, tracking, notes and details',
      fiche2: 'More of the game page: about, store images and announcements',
      statistiques: 'Stats: playtime per day and most played games',
      'bilan-jeu': 'Year in review: game of the year',
      'bilan-top': 'Year in review: your five most played games',
      profil: 'My profile: favorite game, numbers and badges',
      'tv-accueil': 'TV mode: the selected game, big, and your recently played games',
      'tv-stats': 'TV mode: stats',
      'tv-profil': 'TV mode: profile'
    },
    features: [
      {
        eyebrow: 'Library',
        title: 'One list for every launcher',
        text: 'Relais reads the installed games from each launcher. If you link your Steam and Epic accounts, it also adds the games you own but haven’t installed, and search covers all of them.',
        points: [
          '<b>Filters</b> by platform, installed or not, favorites and collections',
          '<b>Launch directly</b>, without opening each launcher',
          '<b>Quick launcher</b> from anywhere with <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>Space</kbd>'
        ]
      },
      {
        eyebrow: 'Game page',
        title: 'A page for each game',
        text: 'Each game has a page with its playtime week by week, its status, your own notes, developer announcements and store images.',
        points: ['<b>Tracking</b>: to play, playing, finished or dropped', '<b>My notes</b>: where you left off, a friend code, what’s left to do', '<b>Announcements</b> and Steam store images']
      },
      {
        eyebrow: 'Playtime',
        title: 'Stats and year in review',
        text: 'Relais records the time you spend in each game, including games started from Battle.net and Ubisoft Connect. You’ll find it in the stats and in a year-end review.',
        points: ['<b>Stats</b> by day, by week and all time', '<b>Year in review</b>: game of the year, top 5, games finished', '<b>Break reminder</b> and a Sunday evening recap, if you like']
      },
      {
        eyebrow: 'Profile',
        title: 'A Steam-style profile',
        text: 'You pick and arrange showcases, earn badges and levels by playing, and can set an animated background and avatar.',
        points: ['<b>Showcases</b>: favorite game, numbers, activity, badges, screenshots…', '<b>Animated background</b>: your Steam profile’s, or a video of your own', '<b>Badges</b> and levels earned by playing']
      }
    ],
    tv: {
      eyebrow: 'TV mode',
      title: 'An interface for the TV',
      text: 'Press F11, or turn on a controller, and Relais switches to a full-screen interface designed for the TV. Games, stats, screenshots and your profile all work with a controller.'
    },
    more: {
      eyebrow: 'And also',
      title: 'Other features',
      cards: [
        ['Friends online', 'Who’s playing what on Steam and Epic, and a notification when a friend you follow starts a game.'],
        ['Free games from Epic', 'This week’s free game on the home screen, and a reminder when it changes.'],
        ['Ready to play', 'A notification when Steam finishes an install or an update.'],
        ['Screenshots', 'All your Steam screenshots in one place, by game and by date.'],
        ['What should I play?', 'A random pick from your games, or from your pile of never-played ones.'],
        ['Command palette', '<kbd>Ctrl</kbd> <kbd>K</kbd> to do everything from the keyboard.'],
        ['The Relais robot', 'It blinks, falls asleep and earns accessories as you play.'],
        ['Updates', 'Relais lets you know when a new version is available and installs it in one click.'],
        ['In English or French', 'Relais follows your Windows language, or the one you pick in Settings.']
      ]
    },
    install: {
      title: 'Install Relais',
      steps: [
        'Download the installer and run it.',
        'Windows shows <q>Windows protected your PC</q>: the installer isn’t signed. Click <q>More info</q>, then <q>Run anyway</q>.',
        'Choose the install folder, then open Relais. Link your Steam and Epic accounts in Settings.'
      ],
      linuxTitle: 'On Linux',
      linuxSteps: [
        'Download the AppImage and make it executable (right-click › Properties, or <code>chmod +x</code>), then run it.',
        'Steam games are read directly. Epic games are found if they’re installed with Heroic or Lutris, Battle.net and Ubisoft Connect games if they’re installed with Lutris.'
      ]
    },
    latest: (v) => `What’s new in ${v}`,
    allNotesButton: 'All release notes',
    notesHead: {
      eyebrow: 'Release notes',
      title: 'Version history',
      text: (n) => `Notes for all ${n} released versions, newest first. They also show up in the app after each update.`
    },
    versionsLabel: 'Versions',
    version: (v) => `Version ${v}`,
    latestBadge: 'Latest version',
    quotes: `'“' '”'`
  }
}

/** Lien vers la même page dans l'autre langue. */
function otherLangHref(L, page) {
  if (L.code === 'fr') return page === 'notes' ? 'en/notes.html' : 'en/'
  return page === 'notes' ? '../nouveautes.html' : '../'
}

function layout({ L, title, current, body, feed }) {
  const r = L.root
  const other = L.code === 'fr' ? 'en' : 'fr'
  // Première visite à la racine depuis un navigateur qui n'est pas en français : la version anglaise.
  // Un choix fait avec le sélecteur de langue est retenu.
  const redirect =
    L.code === 'fr'
      ? `<script>
  try {
    const chosen = localStorage.getItem('relais-langue')
    if (chosen ? chosen === 'en' : !/^fr\\b/i.test(navigator.language || '')) location.replace('${otherLangHref(L, current)}' + location.hash)
  } catch {}
</script>`
      : ''
  return `<!DOCTYPE html>
<html lang="${L.code}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escape(title)}</title>
<link rel="icon" href="${r}relais.png">
<link rel="stylesheet" href="${r}site.css">
<link rel="alternate" hreflang="${other}" href="${otherLangHref(L, current)}">
<style>q { quotes: ${L.quotes}; }</style>
${redirect}
</head>
<body>
<div class="ambient" aria-hidden="true"><img src="${r}captures/mini/accueil.jpg" alt=""></div>
<header class="bar float">
  <a class="brand" href="./"><img src="${r}relais.png" alt="">Relais</a>
  <nav aria-label="${L.nav.label}">
    <a href="./"${current === 'accueil' ? ' aria-current="page"' : ''}>${L.nav.home}</a>
    <a href="./#mode-tele">${L.nav.tv}</a>
    <a href="${L.notesFile}"${current === 'notes' ? ' aria-current="page"' : ''}>${L.nav.notes}</a>
  </nav>
  <div class="langs" role="group" aria-label="Langue / Language">
    <a href="${L.code === 'fr' ? '#' : otherLangHref(L, current)}" data-lang="fr" lang="fr"${L.code === 'fr' ? ' aria-current="true"' : ''}>FR</a>
    <a href="${L.code === 'en' ? '#' : otherLangHref(L, current)}" data-lang="en" lang="en"${L.code === 'en' ? ' aria-current="true"' : ''}>EN</a>
  </div>
  <a class="button button--primary button--small" href="${r}${escape(feed.file)}"${linuxAttr(feed, r)} download>${icon.download}${L.download}</a>
</header>
${body}
<footer>
  <span>${escape(L.footer(feed.version, !!feed.linux))}</span>
  <span>${L.openSource(REPO)}</span>
  <span>${L.sha} <code>${escape(feed.sha512)}</code></span>
  ${feed.linux ? `<span>${L.shaLinux} <code>${escape(feed.linux.sha512)}</code></span>` : ''}
</footer>
<div class="viewer" role="dialog" aria-modal="true" aria-label="${L.viewer}"><figure><img alt=""><figcaption></figcaption></figure></div>
<script>
  // Sous Linux, les boutons de téléchargement principaux donnent l'AppImage.
  if (/Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)) {
    document.querySelectorAll('a[data-linux]').forEach((a) => { a.href = a.dataset.linux })
  }
  // Le choix de langue est retenu pour les visites suivantes.
  document.querySelectorAll('.langs a').forEach((a) => a.addEventListener('click', (e) => {
    try { localStorage.setItem('relais-langue', a.dataset.lang) } catch {}
    if (a.getAttribute('href') === '#') e.preventDefault()
    else a.href += location.hash
  }))

  // Une capture s'ouvre en grand ; un clic, Échap ou Retour la referme.
  const viewer = document.querySelector('.viewer')
  const big = viewer.querySelector('img')
  const caption = viewer.querySelector('figcaption')
  let opener = null
  document.querySelectorAll('.shot').forEach((b) => b.addEventListener('click', () => {
    opener = b
    big.src = b.dataset.full
    big.alt = b.querySelector('img').alt
    caption.textContent = b.querySelector('img').alt
    viewer.classList.add('open')
    viewer.tabIndex = -1
    viewer.focus()
  }))
  const close = () => { viewer.classList.remove('open'); big.removeAttribute('src'); opener?.focus() }
  viewer.addEventListener('click', close)
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && viewer.classList.contains('open')) close() })

  // Notes : le sommaire suit la version en cours de lecture.
  const toc = document.querySelector('.toc')
  if (toc) {
    const links = new Map([...toc.querySelectorAll('a')].map((a) => [a.hash.slice(1), a]))
    const seen = new IntersectionObserver((entries) => {
      const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (!top) return
      links.forEach((a) => a.removeAttribute('aria-current'))
      const a = links.get(top.target.id)
      a.setAttribute('aria-current', 'true')
      // Le sommaire défile seul, sans entraîner la page.
      if (a.offsetTop < toc.scrollTop || a.offsetTop > toc.scrollTop + toc.clientHeight - 40) toc.scrollTop = a.offsetTop - toc.clientHeight / 2
    }, { rootMargin: '-90px 0px -60% 0px' })
    document.querySelectorAll('.release').forEach((r) => seen.observe(r))
  }
</script>
</body>
</html>
`
}

/** Une capture cliquable : miniature dans la page, grande image dans la visionneuse. */
function shotFor(L, folder) {
  return (name, { eager = false } = {}) => {
    const [w, h] = SIZES[name]
    const base = `${L.root}${folder(name)}`
    return `<button class="shot" type="button" data-full="${base}/${name}.jpg"><img src="${base}/mini/${name}.jpg" srcset="${base}/mini/${name}.jpg 960w, ${base}/${name}.jpg ${w}w" sizes="(max-width: 900px) 100vw, 60vw" width="${w}" height="${h}" alt="${escape(L.alt[name])}"${eager ? '' : ' loading="lazy"'} decoding="async"></button>`
  }
}
const SIZES = {
  accueil: [1920, 1044], bibliotheque: [1920, 1044], fiche: [1920, 1044], fiche2: [1920, 1044], statistiques: [1920, 1044],
  profil: [1920, 1044], 'bilan-jeu': [1080, 780], 'bilan-top': [1080, 780],
  'tv-accueil': [1920, 1080], 'tv-stats': [1920, 1080], 'tv-profil': [1920, 1080]
}

function feature({ eyebrow, title, text, points }, media, flip = false) {
  return `<section class="feature${flip ? ' feature--flip' : ''}">
  <div class="feature__text">
    <div class="eyebrow">${eyebrow}</div>
    <h2>${title}</h2>
    <p>${text}</p>
    <ul>${points.map((p) => `<li>${p}</li>`).join('')}</ul>
  </div>
  <div class="stack">${media}</div>
</section>`
}

/** Adresse de l'AppImage, prise par le script de la page quand le visiteur est sous Linux. */
function linuxAttr(feed, root) {
  return feed.linux ? ` data-linux="${root}${escape(feed.linux.file)}"` : ''
}

function homePage(L, feed, history, info, folder) {
  const shot = shotFor(L, folder)
  const r = L.root
  const megabytes = (bytes) => L.size(new Intl.NumberFormat(L.locale, { maximumFractionDigits: 0 }).format(bytes / 1048576))
  const size = megabytes(feed.size)
  const linuxSize = feed.linux ? megabytes(feed.linux.size) : null
  const day = (iso) => new Intl.DateTimeFormat(L.locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso))
  const latest = history[feed.version] ?? []
  const [library, gamePage, playtime, profile] = L.features
  const body = `<main>
<section class="intro">
  <img class="logo" src="${r}relais.png" alt="">
  <h1>${L.h1}</h1>
  <p class="lead">${L.lead}</p>
  <div class="platforms">
    <span class="glass"><i style="background:#66c0f4"></i>Steam</span>
    <span class="glass"><i style="background:#e6e6e6"></i>Epic Games</span>
    <span class="glass"><i style="background:#148eff"></i>Battle.net</span>
    <span class="glass"><i style="background:#9d7bff"></i>Ubisoft Connect</span>
  </div>
  <div class="download">
    <a class="button button--primary" href="${r}${escape(feed.file)}"${linuxAttr(feed, r)} download>${icon.download}${escape(L.downloadVersion(feed.version))}</a>
    <a class="button" href="${L.notesFile}">${L.allNotes}</a>
    <a class="button" href="${REPO}">${L.source}</a>
  </div>
  <span class="meta">${L.windows} · ${size}${linuxSize ? ` · ${L.linux} · ${linuxSize}` : ''} · ${day(feed.date)}</span>
  ${feed.linux ? `<span class="meta other-system"><a href="${r}${escape(feed.file)}" download>${L.downloadWindows}</a> · <a href="${r}${escape(feed.linux.file)}" download>${L.downloadLinux}</a></span>` : ''}
</section>
<div class="hero-shot">${shot('accueil', { eager: true })}</div>

${feature(library, shot('bibliotheque'))}
${feature(gamePage, `${shot('fiche')}<div class="pair">${shot('fiche2')}${shot('statistiques')}</div>`, true)}
${feature(playtime, `<div class="pair">${shot('bilan-jeu')}${shot('bilan-top')}</div>`)}
${feature(profile, shot('profil'), true)}

<section class="tv" id="mode-tele">
  <div class="eyebrow">${L.tv.eyebrow}</div>
  <h2 class="section-title">${L.tv.title}</h2>
  <p>${L.tv.text}</p>
  <div class="hero-shot">${shot('tv-accueil')}</div>
  <div class="tv-grid">${shot('tv-stats')}${shot('tv-profil')}</div>
</section>

<section class="more">
  <div class="eyebrow">${L.more.eyebrow}</div>
  <h2 class="section-title">${L.more.title}</h2>
  <div class="cards">
    ${L.more.cards.map(([title, text]) => `<div class="card glass"><h3>${title}</h3><p>${text}</p></div>`).join('\n    ')}
  </div>
</section>

<section class="split" id="installer">
  <div class="panel float">
    <h2>${L.install.title}</h2>
    <ol>
      ${L.install.steps.map((step) => `<li>${step}</li>`).join('\n      ')}
    </ol>
    <div class="after"><a class="button button--primary" href="${r}${escape(feed.file)}" download>${icon.download}${L.downloadWindows}</a><span class="meta">${size}</span></div>
    ${
      feed.linux
        ? `<h3 class="panel-sub">${L.install.linuxTitle}</h3>
    <ol>
      ${L.install.linuxSteps.map((step) => `<li>${step}</li>`).join('\n      ')}
    </ol>
    <div class="after"><a class="button" href="${r}${escape(feed.linux.file)}" download>${icon.download}${L.downloadLinux}</a><span class="meta">${linuxSize}</span></div>`
        : ''
    }
  </div>
  <div class="panel float">
    <h2>${escape(L.latest(feed.version))}</h2>
    ${info[feed.version]?.title ? `<p style="margin-bottom:12px">${escape(info[feed.version].title)}</p>` : ''}
    <ul>${latest.map((n) => `<li>${escape(n)}</li>`).join('')}</ul>
    <div class="after"><a class="button" href="${L.notesFile}">${L.allNotesButton}</a></div>
  </div>
</section>
</main>`
  return layout({ L, title: L.title(feed.version), current: 'accueil', body, feed })
}

function notesPage(L, feed, history, info) {
  const versions = Object.keys(history)
  const day = (iso) => new Intl.DateTimeFormat(L.locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso))
  const short = (iso) => new Intl.DateTimeFormat(L.locale, { day: 'numeric', month: 'short' }).format(new Date(iso))
  const body = `<main>
<section class="notes-head">
  <div class="eyebrow">${L.notesHead.eyebrow}</div>
  <h1>${L.notesHead.title}</h1>
  <p>${escape(L.notesHead.text(versions.length))}</p>
</section>
<div class="notes">
  <nav class="toc float" aria-label="${L.versionsLabel}">
    ${versions.map((v) => `<a href="#${anchor(v)}">${escape(v)}${info[v]?.date ? `<span>${escape(short(info[v].date))}</span>` : ''}</a>`).join('\n    ')}
  </nav>
  <div class="releases">
    ${versions
      .map(
        (v) => `<article class="release float" id="${anchor(v)}">
      <header>
        <h2>${escape(L.version(v))}</h2>
        ${v === feed.version ? `<span class="badge">${L.latestBadge}</span>` : ''}
        ${info[v]?.date ? `<time datetime="${info[v].date}">${day(info[v].date)}</time>` : ''}
        ${info[v]?.title ? `<h3>${escape(info[v].title)}</h3>` : ''}
      </header>
      <ul>${history[v].map((n) => `<li>${escape(n)}</li>`).join('')}</ul>
    </article>`
      )
      .join('\n    ')}
  </div>
</div>
</main>`
  return layout({ L, title: L.notesTitle, current: 'notes', body, feed })
}

/**
 * Écrit le site dans `dir` : pages françaises à la racine, anglaises dans en/, feuille de style, icône et captures.
 * `historyEn` : nouveautes.en.json ; `titlesEn` : titre anglais de chaque version (site/titres.en.json).
 * Les captures anglaises (site/captures-en) servent quand elles existent, sinon les françaises.
 */
export function buildSite(dir, feed, history, historyEn, titlesEn) {
  const info = versionInfo(Object.keys(history))
  const infoEn = Object.fromEntries(Object.entries(info).map(([v, i]) => [v, { date: i.date, title: titlesEn[v] ?? null }]))
  mkdirSync(join(dir, 'en'), { recursive: true })
  writeFileSync(join(dir, 'site.css'), css.trim() + '\n', 'utf8')
  writeFileSync(join(dir, 'index.html'), homePage(LANGS.fr, feed, history, info, () => 'captures'), 'utf8')
  writeFileSync(join(dir, 'nouveautes.html'), notesPage(LANGS.fr, feed, history, info), 'utf8')
  const en = (name) => (existsSync(join('site', 'captures-en', `${name}.jpg`)) ? 'captures-en' : 'captures')
  writeFileSync(join(dir, 'en', 'index.html'), homePage(LANGS.en, feed, historyEn, infoEn, en), 'utf8')
  writeFileSync(join(dir, 'en', 'notes.html'), notesPage(LANGS.en, feed, historyEn, infoEn), 'utf8')
  copyFileSync('resources/icon.png', join(dir, 'relais.png'))
  cpSync('site/captures', join(dir, 'captures'), { recursive: true })
  if (existsSync('site/captures-en')) cpSync('site/captures-en', join(dir, 'captures-en'), { recursive: true })
}

/** Les textes du site, lus depuis la racine du projet. */
export function readSiteTexts() {
  const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
  return { history: json('nouveautes.json'), historyEn: json('nouveautes.en.json'), titlesEn: json('site/titres.en.json') }
}

// Lancé seul : construit le site pour le regarder en local.
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/').split('/').pop())) {
  const out = process.argv[2]
  if (!out) {
    console.error('Usage : node scripts/site.mjs <dossier>')
    process.exit(1)
  }
  const feed = JSON.parse(readFileSync('release/mise-a-jour.json', 'utf8'))
  const { history, historyEn, titlesEn } = readSiteTexts()
  buildSite(out, feed, history, historyEn, titlesEn)
  console.log(`Site écrit dans ${out}`)
}
