<p align="center"><img src="resources/icon.png" width="96" alt=""></p>

<h1 align="center">Relais</h1>

<p align="center">
Steam, Epic Games, Battle.net et Ubisoft Connect dans une seule application de bureau, pour Windows et Linux.
</p>

<p align="center">
<a href="https://relais.tawnygames.com">Télécharger</a> ·
<a href="https://github.com/ThiryS/relais/releases">Versions</a> ·
<a href="README.en.md">English</a>
</p>

![L'accueil de Relais](site/captures/mini/accueil.jpg)

Relais lit les jeux installés par chaque launcher, les réunit dans une seule bibliothèque et les lance
directement. Il compte aussi ton temps de jeu, y compris pour Battle.net et Ubisoft Connect, qui ne le
donnent pas, et propose un mode télé pour jouer à la manette.

L'application est en français et en anglais.

## Fonctions

- **Bibliothèque commune** : filtres par plateforme, jeux installés ou non, favoris, collections, recherche.
  Avec tes comptes Steam et Epic reliés, elle montre aussi les jeux que tu possèdes sans les avoir installés.
- **Lancement direct**, sans ouvrir chaque launcher, et un lanceur rapide disponible partout
  (<kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>Espace</kbd>).
- **Fiche de jeu** : temps de jeu semaine par semaine, statut (à faire, en cours, fini, abandonné), note perso,
  annonces des développeurs et images de la boutique Steam.
- **Temps de jeu et statistiques** : au jour, à la semaine et depuis toujours, avec un bilan de fin d'année.
- **Mode télé** : avec <kbd>F11</kbd> ou en allumant une manette, une interface plein écran utilisable
  entièrement à la manette.
- **Profil** façon Steam : vitrines, badges, niveaux, fond animé.
- **Et aussi** : amis en ligne sur Steam et Epic, jeux offerts par Epic, notification quand Steam a fini une
  mise à jour, captures d'écran Steam réunies, tirage au sort d'un jeu, palette de commandes
  (<kbd>Ctrl</kbd> <kbd>K</kbd>), mises à jour automatiques.

## Plateformes prises en charge

| | Windows | Linux |
|---|---|---|
| **Steam** | jeux installés ; avec une clé API Steam : jeux possédés, temps de jeu, amis | pareil (installation classique, Flatpak ou Snap) |
| **Epic Games** | jeux installés ; avec ton compte : jeux possédés et amis | jeux installés avec Heroic ou Lutris |
| **Battle.net** | jeux installés, temps de jeu mesuré par Relais | jeux installés avec Lutris, temps de jeu de Lutris |
| **Ubisoft Connect** | jeux installés, temps de jeu mesuré par Relais | jeux installés avec Lutris, temps de jeu de Lutris |

Pas encore de version Mac : il faudrait un Mac pour la construire et la tester.

## Installer

Télécharge la dernière version sur [relais.tawnygames.com](https://relais.tawnygames.com) ou dans les
[versions du dépôt](https://github.com/ThiryS/relais/releases).

- **Windows** : lance `Relais-<version>-installation.exe`. L'installeur n'est pas signé, Windows affiche donc
  « Windows a protégé votre ordinateur » : clique sur « Informations complémentaires », puis sur
  « Exécuter quand même ».
- **Linux** : rends `Relais-<version>-x86_64.AppImage` exécutable (`chmod +x`), puis lance-la.

Relais se met ensuite à jour tout seul.

## Vie privée

- Tes données restent sur ton PC, dans le dossier de l'application (`%APPDATA%` sous Windows, `~/.config`
  sous Linux). Pas de compte Relais, pas de statistiques d'utilisation envoyées.
- La clé API Steam et la connexion Epic sont chiffrées par Windows, ou sous Linux par le trousseau du bureau
  (GNOME Keyring, KWallet). Sans trousseau, Relais refuse de les enregistrer plutôt que de les écrire en clair.
- Relais contacte seulement les services de Steam et d'Epic (comptes, boutiques, images, amis), les serveurs
  d'images d'Ubisoft et de Wikipédia (jaquettes), et relais.tawnygames.com pour savoir s'il existe une nouvelle
  version.

## Compiler depuis les sources

Il faut [Node.js](https://nodejs.org) 24 ou plus récent.

```sh
npm ci
npm run dev        # lance l'application avec rechargement à chaud
npm test           # tests
npm run typecheck  # vérification des types
npm run build      # compile dans out/
```

Pour fabriquer un installeur Windows : `npm run build`, puis `npx electron-builder --win`. Pour l'AppImage,
sous Linux : `npm run build`, puis `npx electron-builder --linux`. Le script `npm run dist` sert à publier les
versions officielles : il est réglé pour la machine du mainteneur.

Une copie compilée par toi vérifie les mises à jour sur relais.tawnygames.com. Si tu publies ta propre
version, change `UPDATE_URL` dans `src/main/index.ts`.

## Organisation du code

- `src/main/` : processus principal d'Electron. Lecture des launchers (`platforms/`), comptes Steam et Epic
  (`steam/`, `epic/`), bibliothèque, temps de jeu, jeu en cours, mises à jour, Linux (`linux.ts`).
- `src/preload/` : pont entre l'interface et le processus principal.
- `src/renderer/` : interface React (bureau et mode télé).
- `src/shared/` : types communs, traductions (`locales/en/`).
- `tests/` : tests Vitest.
- `docs/` : [cahier des charges](docs/CAHIER_DES_CHARGES.md), [journal technique](docs/JOURNAL.md) version
  par version, [tests à faire à la main](docs/TESTS-V1.md).

Les textes de l'interface passent par `t()` avec le texte français comme clé ; chaque nouveau texte doit avoir
sa traduction dans `src/shared/locales/en/`, ce que vérifie `tests/i18n.test.ts`.

## Contribuer

Relais est un projet perso, partagé tel quel. Les signalements de bugs et les propositions sont les bienvenus
dans les [issues](https://github.com/ThiryS/relais/issues), sans garantie de réponse rapide.

## Licence

Relais est un logiciel libre, distribué sous la licence publique générale GNU, version 3 ou toute version
ultérieure (GPL-3.0-or-later). Le texte complet est dans [LICENSE](LICENSE).

Relais n'est affilié ni à Valve, ni à Epic Games, ni à Blizzard, ni à Ubisoft. Les noms des plateformes et des
jeux appartiennent à leurs propriétaires.
