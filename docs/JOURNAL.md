# Journal technique de Relais

Notes de développement, version par version (en français). La présentation du projet est dans le
[README](../README.md).

Nom interne : Programme centralisation Steam Battle.net Epic Games Store. Il reste inchangé, car il fixe
le dossier des données (`%APPDATA%`), le dossier d'installation et la mise à jour automatique ;
seul le nom affiché est « Relais » (`APP_DISPLAY_NAME`, raccourcis, installeur).

Une application de bureau Windows qui réunit les bibliothèques Steam, Battle.net, Epic Games
Store et Ubisoft Connect : jeux installés et possédés, lancement, jaquettes, temps de jeu, amis et leur activité.

Le besoin, ce qui est faisable sur chaque plateforme et le découpage en lots sont décrits dans
[CAHIER_DES_CHARGES.md](CAHIER_DES_CHARGES.md).

## État : lots 1 à 5 terminés, plus les ajouts des versions suivantes

**Dépôt public (22 décembre 2026)** : https://github.com/ThiryS/relais, licence GPL-3.0-or-later
- Publié en un seul commit à partir de la 0.28.0. Les commits suivent avec l'adresse noreply de GitHub.
- `README.md` (français) et `README.en.md` (anglais) présentent le projet ; ce journal reprend les notes
  techniques qui étaient dans le README. Le site affiche un bouton « Code source » et une ligne sur la licence.
- `npm run dist` publie aussi la release GitHub (`scripts/publish-github.mjs` : installeur, AppImage, notes
  en français et en anglais, empreintes). Le commit de la version doit être poussé avant ; sinon la release
  est refusée et se relance avec `npm run publier-github`. `-- --sans-github` s'en passe. Le script utilise
  `gh` (`E:\Programmes\GitHub CLI\bin\gh.exe` sur la machine du mainteneur, ou `GH_PATH`).

**Retrait de la 0.28.0** : module Warframe
- Supprimés : `src/main/warframe/` (lecture d'AlecaFrame, maîtrise, fonderie, reliques et prix, état du monde,
  alertes, suivi des nouveaux objets, objectifs), `Warframe.tsx`, `TvWarframe.tsx`, `WarframeRow.tsx`,
  `Platinum.tsx`, `platinumMath.ts`, `masteryPlan.ts`, `src/shared/mastery.ts`, `src/shared/worldCycles.ts`,
  les canaux IPC `warframe:*`, les préférences `warframeAlerts` et `warframeNewItems`, la vitrine `warframe`
  et le badge `tenno` du profil, la rubrique `warframe` (bureau et mode télé), leurs styles et traductions.
- Préférences déjà enregistrées : `normalize` ramène une rubrique ou une vitrine inconnue à sa valeur par défaut,
  et ignore les clés qui n'existent plus. Le badge mis en avant retombe sur un autre s'il n'existe plus.
- Les fichiers que le module écrivait dans `%APPDATA%` (`suivi-inventaire-warframe.json`,
  `objectifs-et-progression-warframe.json`, `alertes-warframe.json`, `prix-warframe-market.json`) ne sont plus
  lus ni écrits ; Relais ne les supprime pas.

**Ajouts de la 0.27.0** : Relais sous Linux
- `npm run dist` construit aussi l'AppImage Linux, dans la distribution WSL `relais-linux` (Ubuntu 24.04, sur
  `E:\Programmes\WSL\relais-linux`) : `scripts/dist-linux.sh` y copie le projet, fait `npm ci` puis
  `electron-builder --linux`, et dépose `release/Relais-<version>-x86_64.AppImage`. `-- --sans-linux` s'en passe.
- `mise-a-jour.json` gagne un objet `linux` (`file`, `sha512`, `size`) ; `parseFeed(raw, 'linux')` ne lit que lui
  et n'accepte qu'un `.AppImage`. La mise à jour remplace le fichier `APPIMAGE` (copie à côté, puis `rename`), puis
  un petit shell relance la nouvelle AppImage une fois Relais fermé, avec un environnement nettoyé
  (`cleanAppImageEnv`) et sans les descripteurs hérités : sinon l'ancienne image ne se démonte pas.
- Sources Linux : `src/main/linux.ts` (dossiers de Steam, `/proc` pour les programmes en cours, chemins Wine
  `Z:\…`, `registry.vdf` pour le jeu Steam en cours, démarrage par `~/.config/autostart/relais.desktop`),
  `platforms/heroic.ts` (Legendary : `installed.json`, catalogue `store_cache/legendary_library.json`, lancement
  `heroic://launch?appName=…&runner=legendary`), `platforms/lutris.ts` (`pga.db` en lecture seule par `node:sqlite`,
  services `battlenet`, `ubisoft`, `egs`, temps de jeu de Lutris, lancement `lutris:rungameid/<id>`).
- Secrets : sous Linux, `safeStorage` en `basic_text` (pas de trousseau) compte comme indisponible.
- Renderer : `window.api.platform`, `IS_LINUX` (`src/renderer/src/system.ts`) pour les textes et réglages propres
  à Linux ; traductions dans `src/shared/locales/en/linux.ts`.
- Tester : `wsl -d relais-linux -u testeur`, avec une fausse bibliothèque (Steam, Heroic, Lutris) dans
  `/home/testeur` ; l'interface s'affiche par WSLg et se pilote par CDP (`--remote-debugging-port`).

**Ajouts de la 0.26.0** : Relais en anglais
- `src/shared/i18n.ts` : le texte français sert de clé. `t('…', { vars })`, `tn(n, un, plusieurs)`, `locale()`
  pour `Intl`. Les traductions sont dans `src/shared/locales/en/` (un fichier par partie de l'app) ; un texte
  absent reste en français.
- `tests/i18n.test.ts` lit tout `src/` (avec `@babel/parser`) : arguments littéraux seulement, chaque texte traduit,
  mêmes variables, aucune traduction orpheline ni en conflit entre deux fichiers.
- Aucun `t()` au chargement d'un module : les libellés fixes sont des fonctions ou des accesseurs. Le renderer fixe
  la langue avant d'importer `App` ; changer de langue recharge la fenêtre (`reloadWindow`, car `will-navigate`
  bloque `location.reload()`) et le mode télé revient (`isFullScreen`).
- Main : langue de Windows au démarrage, puis `Preferences.language` ; menu de l'icône, lanceur rapide et liste de
  raccourcis suivent. Boutique et liste de souhaits Steam en `l=english` (cache par langue), état du monde Warframe
  en `language=en`, noms d'objets anglais tirés de la base d'AlecaFrame.
- `nouveautes.en.json` : notes anglaises, envoyées dans `mise-a-jour.json` (`notesEn`). `site/titres.en.json` :
  titres anglais des versions pour le site, dont la version anglaise est dans `/en/`.

**Correctif 0.25.4** : fond du profil en mode télé
- Le fond était enfermé dans la zone de contenu (`.tvp`, entre 10 vh et 91 vh) : bords nets et bande noire en bas.
  `.tv-profile .profile-backdrop` passe en `position: fixed` ; l'animation d'arrivée va sur `.profile__scroll`, car une
  transformation sur `.tvp` ferait de lui le bloc conteneur du fond.

**Correctif 0.25.3** : « Electron » dans la barre des tâches et les notifications
- Windows tire le nom et l'icône d'une application du raccourci du menu Démarrer qui porte son identifiant
  (`fr.simon.centralisation-jeux`). Un `Electron.lnk` laissé par le développement (cible : electron.exe du projet)
  le portait aussi, ainsi que le raccourci de l'ancien nom. `shortcuts.ts` les retire au démarrage de la version
  installée, seulement s'ils portent cet identifiant. L'instance de développement prend `….dev`.

**Correctif 0.25.2** : bilan de l'année avec l'effet verre
- `glass.css` rendait le voile des fenêtres translucide, bilan compris : l'accueil se voyait derrière. `.overlay--recap`
  garde son voile sombre et flou d'origine. Le site (`scripts/site.mjs`) devient une présentation en verre avec
  captures, plus une page de toutes les notes de mise à jour.

**Correctif 0.25.1** : interface à l'échelle des grands écrans
- `uiScale.ts` : facteur de zoom = min(largeur / 1500, hauteur / 860), au vingtième, entre 1 et 1,75 ; appliqué
  par `setZoomFactor` au redimensionnement, avec la hauteur des boutons de Windows (`setTitleBarOverlay`).
  Le plein écran (mode télé) garde 1,3.
- Le zoom de Chromium vaut pour toute une origine : le lanceur rapide passe dans sa propre session
  (`LAUNCHER_PARTITION`, qui reçoit aussi le protocole `jaquette:`) pour ne pas grossir avec la fenêtre.

**Ajouts de la 0.25.0** : effet verre (façon « Liquid Glass »)
- `glass.css`, chargée après `styles.css` : toutes ses règles sont sous `html.glass` (un test le vérifie), l'option
  `glass` désactivée rend l'habillage d'origine. `GlassAmbient` (Glass.tsx) pose derrière l'application l'affiche
  floutée du jeu mis en avant (`pickFeatured`).
- Le flou d'arrière-plan est réservé à ce qui passe sur une image nette (barres, fenêtres, menus, notifications) ;
  posées sur l'ambiance déjà floue, les surfaces sont seulement translucides (`--bg-raised` devient du verre).
- Un voile qui floute ou s'anime en opacité devient la limite du flou de ses enfants : sous `html.glass`,
  `.overlay` et `.tv-layer` s'assombrissent en couleur, sans `backdrop-filter`.
- Replis : `prefers-reduced-transparency` (verre opaque, sans flou), `forced-colors` (pas d'ambiance).

**Ajouts de la 0.24.0** : fonds et images de profil animés
- `IPlayerService/GetProfileItemsEquipped` (avec le profil Steam, gardé 30 minutes) : fond équipé (image, WebM, MP4), avatar
  animé (GIF) et cadre d'avatar, sur `cdn.akamai.steamstatic.com/steamcommunity/public/images/items/…`.
- Fichiers choisis par l'utilisateur : `profileMedia.ts` les copie dans `profil\` (dossier de Relais) sous un nom neuf
  (`avatar-…`, `fond-…`), retire ceux que plus rien n'utilise et les sert à `jaquette://profil/<nom>` avec les plages
  d'octets (le schéma a le privilège `stream`). Images 20 Mo, vidéos 150 Mo au plus. Non compris dans les sauvegardes.
- `ProfileSettings` : `avatar` `{ kind: 'fichier' }`, `backdrop` (`jeu`, `steam`, `fichier`), `backdropFile`, `avatarFrame`.
  La CSP autorise `jaquette:` et `*.steamstatic.com` en `media-src`.

**Correctif 0.23.1** : jaquettes Ubisoft
- La CSP de la page autorise `ubistatic3-a.akamaihd.net` (images d'Ubisoft Connect), aussi lu pour la couleur d'ambiance.
- `useFallbacks` (fichier à part) repart de la première image quand la liste change : la carte, le lanceur rapide et les
  statistiques l'utilisent, une jaquette Steam trouvée après coup n'est plus bloquée par l'échec d'une image précédente.

**Ajouts de la 0.23.0** : page « Mon profil »
- Rubrique `profile` (avatar de la barre de titre, Ctrl+K, onglet « Profil » du mode télé) : `Profile.tsx`, calculs purs
  dans `profileMath.ts` (chiffres, 11 badges à paliers, niveau à la Steam : 100 points par niveau jusqu'au 10, 200 jusqu'au 20…).
- Réglages dans `Preferences.profile` (`ProfileSettings`, nettoyés par `profile()` dans `preferences.ts`) : pseudo, phrase,
  à propos, image (avatar Steam, robot, initiales, jaquette), fond, couleur, badge en avant, vitrines ordonnées, vitrine de jeux,
  captures, collection.
- `steam:profile` : `IPlayerService/GetBadges` + `GetPlayerSummaries` (niveau, expérience, badges, ancienneté, pays), gardés
  30 minutes ; le pseudo et l'avatar enregistrés suivent ceux de Steam.

**Correctif 0.22.1** : nouveau launcher Epic (EGL v2)
- Depuis décembre 2026, le launcher Epic (`%LOCALAPPDATA%\com.epicgames.eglv2`) reprend les fiches `.item` de
  `ProgramData\Epic\EpicGamesLauncher\Data\Manifests` puis les retire. `scanEpic` lit aussi son journal
  `installations.jsonl` (dernière ligne de chaque installation ; seulement les installations complètes, sans
  contenu rattaché, moteur ni plugin) et son catalogue `cache\prod\catalog-cache.json` (nom, images).

**Ajouts de la 0.22.0** : Ubisoft Connect, quatrième plateforme
- `main/platforms/ubisoft.ts` : jeux installés lus dans les entrées de désinstallation « Uplay Install <id> »
  (`uplay://uninstall/<id>`), lancés par `uplay://launch/<id>/0`. Nom et images (vignette, fond, logo, sur
  `ubistatic3-a.akamaihd.net`) tirés du catalogue local du launcher
  (`%LOCALAPPDATA%\Ubisoft Game Launcher\cache\configuration\configurations`, messages protobuf avec une
  description YAML). Ni jeux possédés ni amis : Ubisoft n'ouvre aucune API. Le fichier de possession
  (`cache\ownership`) est chiffré et n'est pas lu.
- `main/ubisoft/steamMatch.ts` : jeu Steam du même nom, cherché une fois par la recherche publique de la boutique
  (`ubisoft-sur-steam.json`) ; sa jaquette 600 × 900, son fond et son logo passent devant ceux d'Ubisoft.
- Temps de jeu et jeu en cours mesurés comme pour Battle.net ; captures de l'overlay (`Images\UbisoftConnect`).

**Ajouts de la 0.21.0** : site de téléchargement sur le Raspberry Pi
- `npm run dist` publie ensuite la version sur https://relais.tawnygames.com (`scripts/publish-pi.mjs`,
  aussi seul : `npm run publier` ; `npm run dist -- --sans-pi` s'en passe) : installeur, page de
  téléchargement avec les nouveautés, puis `mise-a-jour.json`, en dernier. Le Pi garde les 3 derniers installeurs.
- Sur le Pi : `~/relais` (`deploy/serveur.py`, serveur de fichiers en Python standard sur 127.0.0.1:8500,
  sans liste de dossier ; `deploy/run.sh`, chien de garde lancé par cron ; `deploy/cloudflare.sh`, règle du tunnel).
- `updater.ts` : deux sources, `folderSource` (le dossier `release\`, sur le PC qui construit) et `webSource`
  (le site, sur tout autre PC). L'installeur est téléchargé dans `%APPDATA%\…\mise-a-jour` avec sa progression,
  vérifié (taille, SHA-512), puis lancé comme avant ; ceux d'une version déjà installée sont effacés.

**Ajouts de la 0.20.0** : reliques en main, objets à une pièce près, objectifs, progression
- `relics.ts` : `parseRelicDb` indexe les reliques par récompense (`sources`) ; `ownedRelicSources` donne
  celles en main qui donnent une pièce ou son schéma. `computeItemBuild` les ajoute à chaque ligne manquante.
- `computeMasteryPlan` (`progress.ts`, IPC `warframe:plan`) : objets manquants à une pièce près (sauf un
  simple schéma du Marché), et ressources et crédits additionnés des objets prêts, pièces en schéma comprises.
- `journal.ts` (`objectifs-et-progression-warframe.json`) : objectifs suivis (retirés une fois maîtrisés) et un
  relevé de maîtrise par jour. `newsMessage` met un objectif en tête de la notification.
- Page Maîtrise : sections Objectifs, Progression (30 jours), À une pièce près, Ressources des objets prêts ;
  le bandeau dit le plus court vers le rang suivant (`masteryPlan.ts`). Codex télé : objectifs en tête,
  objets à une pièce près remontés, relique en main sous l'objet choisi.

**Ajouts de la 0.19.0** : la case d'un objet manquant se déplie
- `computeItemBuild` (`progress.ts`, IPC `warframe:item-build`) : schéma principal, pièces et ressources de la
  recette, avec ce qui est en main, en schéma, en fabrication (`pending` de la fonderie) et où trouver le reste.
- Page Maîtrise : le clic qui gardait l'aperçu déplie aussi la case d'un objet manquant (`ItemBuildPanel`) ;
  mode télé : la ligne choisie du Codex montre ses pièces (`TvPickParts`, lues 160 ms après l'arrêt).
- `sourceOf` compte les pièces demandées en double (`itemCount`) avant de dire « prêt à construire ».

**Ajouts de la 0.18.0** : schémas, pièces et fonderie suivis
- `computeTrackedParts` (`progress.ts`) : schémas (principal et de pièce) et pièces (composants, armes
  demandées) de chaque objet manquant, avec leur nombre ; les ressources n'y sont pas.
- `tracker.ts` : `diffParts` regroupe par objet ce qui est arrivé (`parts`, détail « Châssis ×2 ») et repère
  les objets manquants passés en « prêt » dans la fonderie (`ready`), sauf ceux déjà en fabrication.
  `finished` signale les fabrications arrivées à terme (`built`), vérifiées chaque minute puisque le fichier
  d'AlecaFrame ne change pas à ce moment ; au premier passage, celles déjà finies sont seulement notées.
  Une nouveauté a une clé (`item:`, `parts:`, `ready:`, `built:`) : l'objet arrivé efface ses pièces.

**Ajouts de la 0.17.0** : nouveaux objets Warframe, cycles recalculés
- `src/main/warframe/tracker.ts` : à chaque inventaire relu (surveillance du dossier d'AlecaFrame, démarrée
  15 s après le lancement), compare l'état de chaque objet suivi à celui de la lecture précédente, gardé dans
  `suivi-inventaire-warframe.json`. Manquant → possédé = « nouveau », → rang max = « maîtrisé ». Le premier
  passage ne fait que relever l'état. Nouveautés cumulées jusqu'au « C'est vu ».
- Notification (réglage `warframeNewItems`) ; son clic envoie `warframe:news` (vrai) : page Maîtrise sur
  la section des nouveautés, ou au mode télé rubrique Warframe ouverte sur le Codex (nouveautés en tête).
- `src/shared/worldCycles.ts` : `liveCycle` prolonge un cycle expiré d'après l'ordre et la durée de ses
  états ; `serviceLate` repère un warframestat.us en retard (`sourceAt`, champ `timestamp` de l'API).

**Ajouts de la 0.16.0** : aperçu des points de maîtrise, Warframe façon Codex
- `src/shared/mastery.ts` : `rankThreshold` (partagé avec le processus principal), `pointsLeft` (tout pour
  un objet manquant, le reste des rangs pour un objet en cours), `previewGain` (place un gain sur la barre du
  rang ; part au moins du seuil du rang atteint, les nœuds de la carte n'étant pas comptés) et `gainSentence`.
- Page Maîtrise : survol ou focus d'un objet, d'une catégorie ou d'une source = segment doré sur la barre de
  rang ; clic sur un objet = aperçu gardé (Échap le retire) ; la source filtrée sert d'aperçu par défaut.
  Une barre fine (`wf-strip`) reste collée en haut quand le bandeau sort de l'écran.
- Style Codex (`.wf-codex`, repris de `rapport.html`) : or, panneaux biseautés, sceau en losange, titres en
  capitales Bahnschrift, statuts en losanges, grille dorée en fond. Même esprit au mode télé (`.tvw`).
- Mode télé : la carte Maîtrise ouvre `MasteryDetail` (sceau, barre, liste `masteryPicks` : objets en cours
  puis manquants du plus simple à obtenir) ; haut / bas changent l'objet montré. Seul un vrai mouvement de
  souris choisit une ligne, pas la liste qui défile sous une souris immobile.

**Ajouts de la 0.15.0** : tout Relais dans le mode télé
- Barre de rubriques en haut du mode télé (`TV_SECTIONS` dans `tvMath.ts`) : Jeux, Statistiques, Captures,
  Warframe, Réglages. LB / RB (Pg ↑ / Pg ↓ au clavier) passent de l'une à l'autre, sans boucler ; LT / RT
  (Début / Fin) sautent toujours dans les rangées. B ramène aux jeux quand la rubrique n'a rien à fermer.
- Chaque rubrique (`TvStats`, `TvCaptures`, `TvWarframe`, `TvSettings`) donne ses commandes et l'aide de
  ses boutons au mode télé par `useTvSection` (`tvSection.ts`) ; le mode télé garde la barre, le menu,
  la recherche et la veille. Un diaporama en cours tient la veille à l'écart (`busy`).
- Statistiques : chiffres qui montent à l'arrivée, 14 jours choisis un à un avec leur détail, cinq jeux
  les plus joués du mois. Captures : grille de 4 colonnes (rangées hors champ non dessinées), visionneuse
  plein écran, diaporama (6,5 s par capture), filtre par jeu. Warframe : cycles en direct, Baro, Sortie,
  Archonte, Parcours de l'Acier, fissures, invasions, maîtrise et fonderie, détail de chacun avec A.
  Réglages : les options du canapé changées avec gauche / droite ; le reste ouvre les réglages complets.
- Fond des rubriques (`TvParts.tsx`) : image floutée du sujet, deux lueurs qui dérivent, un voile.
  Les pages n'ont ni z-index ni transformation durable, pour que leurs calques passent devant la barre.

**Ajouts de la 0.14.0** : veille en bandes-annonces
- Réglage `tvSaverMode` (`images` par défaut, ou `videos`) et `tvSaverSound` (coupé par défaut).
- `saverMath.ts` : liste des favoris (y compris Battle.net ou Epic vendus sur Steam, par `artAppId`) et de
  la liste de souhaits Steam, sans doublon ni jeu masqué, mélangée. Bande-annonce lue par
  `getTrailer` (boutique publique seule, sans annonces ni succès).
- `TvSaver.tsx` : image du jeu le temps que la vidéo démarre, fondu croisé 2,5 s avant la fin (150 s au
  plus), son en fondu à 60 %, pause fenêtre cachée ; vidéo qui ne démarre pas en 12 s passée ; aucune
  bande-annonce trouvée : retour aux images. Le flux HLS passe par `attachHls`, partagé avec `Trailer.tsx`.

**Ajouts de la 0.13.0** : six idées originales
- **« J'ai devant moi… »** (tirage au sort) : `sessionMath.ts` estime la durée habituelle d'une session
  par jeu (médiane des journées de plus de 5 min mesurées par Relais, au moins deux) ; `fitsIn` garde les
  jeux qui tiennent dans 20 min, 45 min ou 1 h 30 (marge de 10 %).
- **« Précédemment dans… »** (`Previously.tsx`) : au lancement d'un jeu délaissé depuis 14 jours,
  carte de 25 s avec la dernière journée de jeu, la dernière capture, les succès Steam de ce jour-là, le
  suivi et la note. Réglage `previously`.
- **Le rayon des oubliés** (`forgottenGames`) : jamais lancés ou délaissés depuis un an, sauf finis,
  abandonnés ou en cours ; ordre mélangé chaque jour. Rangée de l'accueil et du mode télé.
- **Garde-robe du robot** (`wardrobe.ts`, dessins dans `RobotWear.tsx`) : cinq accessoires gagnés par
  paliers (7 journées de jeu, 100 h, un jeu fini, un an de Relais, 1 000 h), un par emplacement, portés
  par la mascotte et dans l'entrée en scène du mode télé. Réglages `robotWear` et `robotSeen` ; un
  accessoire gagné est annoncé une fois et mis s'il a la place.
- **« Ton jeu est prêt »** (`main/steamDownloads.ts`) : relevé des manifestes Steam toutes les 20 s ;
  un jeu qui passe à « installé et à jour » déclenche une notification, dont le clic lance le jeu.
  Réglage `downloadAlerts`.
- **Écran de veille du mode télé** (`TvSaver.tsx`) : après `tvSaver` minutes sans bouton (0, 5, 10 ou
  20), sans jeu en cours ni panneau ouvert ; images des jeux en fondu avec un lent travelling, horloge et
  robot endormi qui changent de coin à chaque image. Le premier bouton la referme sans autre effet.

**Ajouts de la 0.12.0** : mode télé
- **Interface à part** (`TvMode.tsx`, logique pure dans `tvMath.ts`) : affichée à la place de l'interface
  habituelle quand la fenêtre est en plein écran (F11). Rangées construites par `buildShelves`, sélection
  par `moveFocus` (chaque rangée retient sa colonne), image de fond avec un délai de 140 ms.
- **Manette** : `gamepad.ts` passe chaque bouton à `setPadInterceptor` avant son rôle habituel ; le mode
  télé le prend tant qu'aucune fenêtre de l'application n'est ouverte par-dessus. Symboles Xbox pour
  toutes les manettes, touches du clavier sinon (`padStyle`).
- **Panneaux** Menu et Options, **clavier virtuel** AZERTY (`KEYBOARD_ROWS`, `moveKey`).
- **Entrée en scène** (`TvIntro.tsx`, styles « tvi ») : scène SVG en 16:9 mesurée en vh, 3,95 s, passée
  par n'importe quelle touche, absente si les animations sont réduites.
- **Sons** synthétisés (`tvSound.ts`), réglage `tvSounds` ; ouverture automatique `tvAuto`
  (`jamais`, `demarrage`, `manette`).
- **Retour après une partie** (`main/tvReturn.ts`) : en plein écran, quand la dernière partie suivie se
  termine, la fenêtre revient devant.

**Ajouts de la 0.11.0** (préparation de la 1.0)
- **Journal** (`main/logger.ts`) : `journaux\journal.log` dans le dossier des données (1 Mo, plus
  `journal.1.log`). Y vont : le démarrage, les exceptions non rattrapées, les échecs des appels de
  l'interface (`handle` enveloppe `ipcMain.handle` : exceptions et `{ ok: false, error }`), les services
  en panne (`{ state: 'error' }`, noté quand la panne commence et cesse), les plateformes illisibles,
  les erreurs JavaScript de l'interface et les plantages d'écran (`ErrorBoundary.tsx`). `redact`
  masque clés, codes et jetons. Résumé et bouton d'ouverture dans Réglages › Général.
- **Cas difficiles** : `gameFolder.ts` (dossier ou disque disparu, launcher désinstallé),
  `netError.ts` (erreurs réseau en français), icône gardée en secours des jaquettes distantes.
  Vérifié : premier lancement à vide, hors ligne (`--proxy-server=127.0.0.1:9`), mémoire dans la durée.
- **Bandes-annonces** : démarrage et boucle à 6 s (`SKIP_SECONDS`), après le carton ESRB/PEGI.
- **docs/TESTS-V1.md** : ce que Simon doit vérifier avec ses comptes avant la 1.0.

**Ajouts de la 0.10.1**
- **Images Battle.net** (`BATTLENET_ART` dans `main/platforms/battlenet.ts`, `renderer/src/art.ts`) :
  Battle.net ne fournit aucune image. Pour les jeux aussi vendus sur Steam, on prend la jaquette,
  l'image de fond et le logo de la boutique Steam (`artAppId`) ; pour les autres, la jaquette de la
  boîte sur Wikipédia (`upload.wikimedia.org`, ajouté à la CSP). Sans entrée, l'icône du jeu reste.
- **Textes** : espaces insécables (U+00A0 avant « : » et dans « », U+202F avant « ? ! ; ») dans
  tous les textes de l'interface et des notifications. Les caractères sont écrits tels quels
  dans le code : copier un texte depuis le code pour le chercher les conserve.

**Ajouts de la 0.10.0**
- **Captures** (`main/captures.ts`, `Captures.tsx`) : Steam (`userdata\<compte>\760\remote\<appid>\screenshots`,
  date lue dans le nom), Xbox Game Bar (`Vidéos\Captures`, jeu reconnu d'après le titre de la fenêtre)
  et, pour Epic et Battle.net, les dossiers « Screenshots » du dossier d'installation ou de
  `Documents\<jeu>` (trois niveaux, plus un sous-dossier). L'interface ne reçoit qu'une empreinte :
  `jaquette://capture/<id>` sert l'image, `jaquette://capture-mini/<id>` une miniature de 480 px
  calculée par Windows et gardée en mémoire. Relu au plus toutes les 2 minutes.
- **Tirage au sort** (`Picker.tsx`, `recapMath.ts`) : jeux installés, visibles et pas déjà en cours ;
  jamais deux fois de suite le même gagnant. Pas de durée de vie des jeux : HowLongToBeat n'a pas
  d'API ouverte.
- **Bilan de l'année** (`YearRecap.tsx`, `recapMath.ts`) : jeux lancés dans l'année (date de dernière
  partie ou temps mesuré), temps mesuré par Relais (`historique-jeu.json`), jeux marqués « Fini »
  (date gardée dans `finishedAt`). Jeu de l'année : le plus mesuré dès 5 h, sinon le plus joué au
  total. « Enregistrer en image » capture la carte (`capturePage`) et demande où l'enregistrer.
- **Mises à jour en attente** : carte de l'accueil tirée du `StateFlags` des manifestes Steam ;
  `steam://open/downloads`. Trois cartes au plus sur l'affiche.
- **Rappel de pause** (`breakReminder.ts`) : un rappel par palier de jeu d'affilée, d'après l'heure
  de début du jeu en cours ; réglage `breakReminder` (0, 60, 90, 120 ou 180 minutes).

**Ajouts de la 0.9.0**
- **Fiche d'un jeu** (`GamePage.tsx`) : statut, note personnelle (2 000 caractères, enregistrée en
  quittant le champ), temps par semaine sur 12 semaines (tiré de `historique-jeu.json`), taille et
  dossier. Pour Steam : `appdetails` en français (description, genres, studio, sortie, captures,
  nombre de DLC, gardé 24 h), cinq dernières annonces, succès un par un (`GetSchemaForGame` +
  `GetPlayerAchievements`, avec la clé ; un succès caché non débloqué garde son secret).
- **Suivi** : `gameStatus` et `gameNotes` dans `preferences.json` ; rangée « À finir » (en cours,
  puis à faire).
- **Ctrl+K** (`CommandPalette.tsx`) : jeux (même classement que le lanceur rapide) et actions.
- **Liste de souhaits Steam** (`steam/wishlist.ts`) : `IWishlistService/GetWishlist` (public, sans
  clé), noms et jaquettes par `IStoreBrowseService/GetItems`, prix en euros par `appdetails`
  (`filters=price_overview&cc=fr`, par 50). Relue toutes les 6 h ; une notification par nouvelle
  réduction (ou réduction plus forte), les soldes déjà en cours à la première lecture ne sont pas
  annoncées (`souhaits-steam.json`).
- **Jeux en commun** avec un ami Steam : `GetOwnedGames` de l'ami (profil public), croisé avec le
  cache de la bibliothèque.
- **Bilan de la semaine** (`weeklyRecap.ts`) : le dimanche à partir de 19 h, une fois
  (`bilan-semaine.json`), s'il y a eu au moins 10 minutes de jeu.
- **Sauvegardes** (`backup.ts`) : chaque jour, `preferences.json`, `historique-jeu.json` et
  `temps-de-jeu.json` sont copiés dans `sauvegardes\AAAA-MM-JJ` (14 jours gardés). Jamais
  `compte-steam.json` ni `compte-epic.bin`. Restaurer garde d'abord l'état actuel dans
  `…-avant-restauration`, puis redémarre l'application sans réécrire les fichiers.
- **Robot Relais** (`Mascot.tsx`) : l'image du robot détourée (`assets/relais-robot.png`), l'œil
  redessiné en CSS par-dessus (regard, clignement, sommeil après 90 s d'inactivité, œil doré
  pendant un lancement), astuces au clic, aussi sur les écrans vides. Réglage « Le robot Relais ».

**Ajouts de la 0.7.0**
- **Couleur d'ambiance** : la couleur dominante de l'affiche (moyenne pondérée par la saturation,
  calculée par le processus principal sur une image réduite à 32 px, hôtes d'images autorisés
  seulement) teinte le fond, le bas de l'affiche et l'ombre de la jaquette choisie.
- **Bande-annonce** : flux HLS de la fiche Steam (`appdetails`, gardé 24 h), lu par hls.js (version
  allégée, chargée à la demande) après 5 s sans souris ni clavier. Jamais fenêtre cachée ou sans
  focus, menu ou fenêtre ouverte, partie en cours, ni avec « réduire les animations » de Windows.
  Réglage « Bandes-annonces sur l'accueil ».
- **Transition** : la jaquette cliquée devient l'affiche (View Transitions) ; parallaxe de l'image
  de fond au défilement.
- **Affiche** : dernière annonce officielle Steam (`ISteamNews`, gardée 3 h, ouverte dans le
  navigateur), succès Steam (`GetPlayerAchievements`, avec la clé API, gardés 30 min), « En jeu
  depuis… » et « Revenir au jeu » (ramène au premier plan la fenêtre du processus lancé depuis le
  dossier du jeu). Image large Epic (`DieselGameBox`, `OfferImageWide`…) en fond.
- **Mises à jour Steam en attente** (`StateFlags` et octets à télécharger du manifeste) : repère sur
  les jaquettes, les cartes et l'affiche.
- **Warframe aujourd'hui** : rangée de l'accueil quand Warframe est installé.
- **Collections** (`preferences.json`, 50 au plus) : fenêtre ouverte par le clic droit, une rangée
  par collection non vide.
- **Grand écran** (devenu le mode télé en 0.12.0) : plein écran zoomé à 130 % (F11, Échap pour sortir) ; manette lue par l'API
  Gamepad seulement quand la fenêtre a le focus, navigation spatiale entre les éléments.


**Nouveau design de la 0.6.0** (direction « Cinéma », choisie parmi quatre maquettes)

- Onglet **Accueil** : le jeu à reprendre en grand (celui qui tourne, sinon le dernier joué), avec
  l'image de fond et le logo du cache de Steam (`jaquette://steam-hero/<id>`, `jaquette://steam-logo/<id>`,
  puis le CDN de Steam). Sans image de fond (Epic, Battle.net), la jaquette floutée remplit l'affiche.
- Rangées « Joués récemment », « Favoris », « Ta bibliothèque » : seulement les jaquettes qui tiennent
  en largeur ; clic = afficher en grand, double-clic = lancer, clic droit = menu habituel.
- Fond plus profond et neutre, boutons et onglets en pilule, Amis et Réglages en icônes dans la barre
  de titre, boutons de Windows transparents pour laisser passer l'affiche.

**Ajouts de la 0.5.0**
- **Clic droit sur une jaquette** : Jouer ou Installer, favori, Masquer (section « Masqués »
  repliable en bas de la bibliothèque, liste dans `preferences.json`), ouvrir le dossier,
  désinstaller par la plateforme (Steam : `steam://uninstall/<id>` ; Epic et Battle.net :
  ouverture du launcher, qui seul sait désinstaller).
- **Jeux récents dans la barre des tâches** (version installée) : catégorie « Joués récemment »
  de la jump list Windows, cinq derniers jeux non masqués ; l'argument `--lancer=<id>` lance le
  jeu sans afficher la fenêtre.
- **Lanceur rapide** : fenêtre flottante ouverte par Ctrl+Alt+Espace, ou le premier raccourci
  libre parmi Ctrl+Maj+Espace, Alt+Maj+Espace et Ctrl+Alt+J. Réglage dans Général.
- **Statistiques** (onglet) : historique local du temps de jeu (`historique-jeu.json`, alimenté
  par la détection du jeu en cours, 400 jours gardés), heures par jour sur 30 jours, jeux les
  plus joués, et place occupée sur chaque disque avec la liste des jeux à désinstaller.
- **Jeux offerts par Epic** : liste publique de la boutique Epic (sans compte), relue toutes les
  6 heures et juste après chaque changement d'offre (`jeux-gratuits-epic.json`). Bandeau dans la
  bibliothèque (fermé jusqu'aux jeux suivants) et notification Windows une fois par jeu.
- **Alertes Warframe** (toutes les 10 minutes) : invasion qui donne une pièce ou un schéma qui te
  manque pour la maîtrise, Baro Ki'Teer qui vend un objet que tu n'as pas. Chaque alerte n'est
  montrée qu'une fois (`alertes-warframe.json`).
- **Reliques et platine** (onglet Warframe) : pièces Prime en trop (tout ce qui sert à un objet
  déjà construit ; pour un objet qui manque, on garde de quoi le construire), avec prix et
  ducats ; reliques possédées avec leur valeur moyenne à l'ouverture. Prix de l'API publique
  warframe.market (médiane des trois ventes les moins chères des joueurs connectés), demandés à
  moins de 3 par seconde et gardés 12 heures (`prix-warframe-market.json`). Les fissures
  affichent le nombre de reliques possédées de chaque ère.
- **Amis qui lancent un jeu** : notification Windows (vérification chaque minute, regroupée si
  plusieurs amis se lancent ensemble, pas de répétition pour le même jeu dans la demi-heure).
  Tous les amis, seulement ceux suivis (cloche dans le panneau Amis) ou jamais.

Le lot 4 est écrit et testé avec un faux serveur Epic, mais il n'a pas encore été essayé avec
un vrai compte Epic.

**Installer l'application :** lancer `release\Relais-<version>-installation.exe`
(fabriqué par `npm run dist`). Le dossier proposé est `E:\Programmes\Centralisation des jeux`.
L'installeur n'est pas signé : Windows SmartScreen affiche un avertissement au premier
lancement (« Informations complémentaires », puis « Exécuter quand même »).

**Jeu en cours (0.4.0)** : pastille « En jeu » dans la barre de titre et carte entourée de vert.
Steam écrit son jeu en cours dans le registre (`HKCU\Software\Valve\Steam\RunningAppID`) ;
pour Epic et Battle.net, l'application cherche toutes les 15 secondes un programme du dossier
d'un jeu installé parmi les processus (même méthode que la mesure du temps de jeu).

**Mises à jour (depuis la 0.3.0)** : `npm run dist` écrit, après l'installeur,
`release\mise-a-jour.json` (version, nom et empreinte SHA-512 de l'installeur, nouveautés tirées
de `nouveautes.json`). La version installée relit ce fichier au démarrage puis toutes les
30 minutes ; une version plus récente apparaît en pastille dans la barre de titre et dans
Réglages › Général. « Installer et redémarrer » vérifie l'empreinte, lance l'installeur en
silence (`/S --updated --force-run`), ferme l'application, qui se rouvre une fois à jour. Le
dossier surveillé est fixé à la compilation (`release\` de ce projet). Depuis la 0.21.0, une copie
installée sur un PC où ce dossier n'existe pas lit `https://relais.tawnygames.com/mise-a-jour.json`
et télécharge l'installeur avant de le vérifier. Pour essayer : `CENTRALISATION_MAJ` (un dossier) ou
`CENTRALISATION_MAJ_URL` (une annonce en ligne). Avant `npm run dist`, ajouter les nouveautés de la
version dans `nouveautes.json`.

**Lot 5, finitions** (bouton « Réglages », onglet Général)
- Temps de jeu Battle.net mesuré par l'application : chaque minute, elle regarde si un
  programme du dossier d'un jeu tourne (`tasklist`, puis confirmation du chemin par
  PowerShell seulement si un nom correspond). Résultat dans `temps-de-jeu.json`. La mesure
  ne compte que pendant que l'application est ouverte ou dans la zone de notification.
- « Garder l'application ouverte à la fermeture » (activé par défaut) : la fenêtre se range
  dans la zone de notification, un message l'explique la première fois. Clic droit sur
  l'icône pour quitter.
- « Démarrer avec Windows » (version installée seulement) : l'application s'ouvre dans la
  zone de notification à l'ouverture de session.
- Icône de l'application : le robot compagnon (`scripts/icon.png`, image générée en local avec ComfyUI et FLUX, choisie par Simon), déclinée en `.ico` par `npm run icon`.

**Lot 4, Epic en ligne** (bouton « Réglages », onglet Epic Games)
- Connexion sur la page officielle d'Epic, ouverte dans une fenêtre de l'application (session
  en mémoire, effacée après) ; l'application ne reçoit qu'un code à usage unique, échangé
  contre des jetons chiffrés par Windows dans `compte-epic.bin`. Les jetons sont rafraîchis
  automatiquement ; « Déconnecter » les efface et ferme la session chez Epic.
- Connexion de secours : ouvrir la page dans le navigateur et coller le code obtenu.
- Jeux possédés non installés (sans les DLC ni les contenus Unreal Engine), jaquettes
  verticales du catalogue Epic, temps de jeu ; un clic ouvre l'installation dans Epic.
- Amis Epic dans le panneau « Amis », avec leur présence en direct par le service de
  discussion d'Epic (XMPP). Tant que l'application est ouverte, le compte apparaît en ligne.
- API non officielles, celles de Legendary et Heroic (`src/main/epic/constants.ts`) : Epic
  peut les changer sans prévenir. Sans réseau, la dernière liste reçue reste affichée
  (`cache-epic.json`).

**Lot 3, Steam en ligne** (bouton « Réglages », onglet Steam)
- Connexion par clé API Steam : la clé est vérifiée auprès de Steam, puis chiffrée par Windows
  (DPAPI) dans `compte-steam.json`. Le profil est détecté depuis le client Steam du PC.
- Jeux possédés non installés, dans une section « Non installés » ; un clic ouvre leur
  installation dans Steam. Choix « Tous / Installés » dans la barre d'outils.
- Jaquettes officielles 600×900 de la boutique, temps de jeu total et des deux dernières
  semaines, tri par temps de jeu.
- Panneau « Amis » : amis Steam en jeu, en ligne, hors ligne (rafraîchi chaque minute), clic
  pour écrire dans Steam. Battle.net : bouton qui ouvre Battle.net.
- Sans réseau, la dernière liste de jeux reçue reste affichée (`cache-steam.json`).
- La liste d'amis Steam doit être publique dans les réglages de confidentialité du profil.

**Lot 2, navigation**
- Recherche par nom (Ctrl+F, Échap pour effacer), insensible aux accents, à la casse et à la
  ponctuation : « assassins » trouve « Assassin's Creed ».
- Filtre par plateforme, tri par nom, dernière partie ou taille.
- Favoris (étoile sur chaque jaquette), regroupés en haut de la liste.
- Favoris, tri et filtre sont conservés dans `%APPDATA%\Programme centralisation Steam Battle.net Epic Games Store\preferences.json`.

**Lot 1, bibliothèque locale**

- Détection des jeux installés : Steam (toutes les bibliothèques), Epic Games (manifestes du
  launcher) et Battle.net (registre Windows).
- Grille de jaquettes (cache local de Steam, puis CDN Steam ; icône du jeu sinon), taille sur
  le disque, date de dernière partie (Steam et Battle.net).
- Lancement de chaque jeu par son launcher, et bouton qui ouvre Battle.net pour les amis.
- La taille des jeux Battle.net est mesurée en arrière-plan, puis gardée en cache une journée.

## Développement

Electron + React + TypeScript, avec electron-vite. Le cache npm est sur E: (voir `.npmrc`).

```powershell
npm install
```

Si le binaire Electron n'a pas été téléchargé (dossier `node_modules\electron\dist` absent) :

```powershell
$env:electron_config_cache = 'E:\Programmes\caches\electron'; node node_modules/electron/install.js
```

| Commande | Rôle |
|---|---|
| `npm run dev` | Lance l'application avec rechargement à chaud |
| `npm run build` puis `npm start` | Compile puis lance la version compilée |
| `npm test` | Tests (détection des jeux, filtres, Steam, Epic, temps de jeu, préférences, mises à jour) |
| `npm run typecheck` | Vérification des types |
| `npm run dist` | Fabrique l'installeur dans `release\`, annonce la version à l'application installée, puis la publie sur le Pi ; caches et fichiers temporaires sur `E:\Programmes\caches` |
| `npm run publier` | Publie la dernière version construite sur https://relais.tawnygames.com (Pi, par SSH) |
| `npm run icon` | Régénère `resources/icon.ico`, `icon.png` et le logo de la barre de titre depuis `scripts/icon.png` |

## Organisation

- `src/main/platforms/` : lecture des données de chaque launcher (`steam.ts`, `epic.ts`,
  `battlenet.ts`, `vdf.ts` pour le format de Valve).
- `src/main/steam/`, `src/main/epic/` : comptes en ligne (API, cache, fusion avec les jeux
  installés, présence des amis Epic).
- `src/main/secureStore.ts` : fichiers chiffrés par Windows pour les secrets.
- `src/main/library.ts` : assemble la bibliothèque, icônes, tailles mesurées.
- `src/main/playtime.ts` : mesure du temps de jeu Battle.net ; `src/main/tray.ts` : zone de
  notification.
- `electron-builder.yml`, `build/installer.nsh`, `scripts/dist.mjs` : installeur Windows.
- `src/main/nowPlaying.ts` : jeu en cours.
- `src/main/updater.ts`, `src/renderer/src/Update.tsx` : mises à jour automatiques.
- `src/main/index.ts` : fenêtre, lancement des jeux, protocole `jaquette://` pour les images locales.
- `src/preload/` : pont sécurisé entre l'interface et le processus principal.
- `src/renderer/` : interface React.
