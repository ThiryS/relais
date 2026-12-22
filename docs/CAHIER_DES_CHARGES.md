# Cahier des charges

**Projet :** Programme centralisation Steam Battle.net Epic Games Store
**Date :** 16 décembre 2026
**Statut :** lots 1 à 5 terminés le 16 décembre 2026 (lot 4 à valider avec un vrai compte Epic)

## 1. Objectif

Une application de bureau Windows qui réunit en un seul endroit les bibliothèques de jeux
Steam, Battle.net et Epic Games Store de ce PC, avec la possibilité de lancer chaque jeu.

## 2. Besoin exprimé par Simon

| Sujet | Choix |
|---|---|
| Jeux affichés | Jeux installés **et** jeux possédés non installés |
| Forme | Application de bureau Windows |
| Lancement | Lancer n'importe quel jeu depuis l'application |
| Présentation | Jaquettes, informations, taille sur le disque, plateforme |
| Navigation | Recherche par nom, tri, filtre par plateforme, favoris |
| Statistiques | Temps de jeu et date de dernière partie |
| Social | Liste d'amis et leur activité (en ligne, jeu en cours, etc.) |

## 3. Ce qui est possible, plateforme par plateforme

Relevé fait le 16 décembre 2026 sur ce PC : Steam est installé dans `G:\steam`, le launcher
Epic est présent mais ne compte aucun jeu installé pour l'instant, et Battle.net est installé
avec Call of Duty.

| Fonction | Steam | Epic Games Store | Battle.net |
|---|---|---|---|
| Jeux installés | ✅ Fichiers locaux (`libraryfolders.vdf`, `appmanifest_*.acf`) | ✅ Manifestes `C:\ProgramData\Epic\...\Manifests\*.item` | ✅ `product.db` + registre Windows |
| Jeux possédés | ✅ API Web officielle (clé API + SteamID) | ⚠️ API non officielle, connexion au compte Epic | ❌ Aucune API. Seulement les jeux installés ou une liste saisie à la main |
| Lancement | ✅ `steam://rungameid/<id>` | ✅ `com.epicgames.launcher://apps/<id>?action=launch` | ✅ `Battle.net.exe --exec="launch <code>"` |
| Jaquettes | ✅ Cache local de Steam, puis CDN Steam | ✅ Fournies par l'API Epic | ⚠️ Pas d'API : images fournies avec l'application |
| Temps de jeu | ✅ API Web (total et 2 dernières semaines) | ⚠️ API non officielle | ❌ Non disponible. Option : le mesurer quand le jeu est lancé depuis l'application |
| Dernière partie | ✅ Manifestes locaux (`LastPlayed`) | ⚠️ API non officielle | ✅ `%APPDATA%\Battle.net\Battle.net.config` |
| Liste d'amis | ✅ API Web (le profil doit être public) | ⚠️ API non officielle | ❌ Aucune API publique |
| Activité des amis | ✅ En ligne, jeu en cours (API Web) | ⚠️ Présence via XMPP, plus difficile | ❌ Impossible |
| Discuter avec les amis | ❌ Pas d'API publique de messagerie | ❌ | ❌ |

Légende : ✅ fiable et officiel · ⚠️ possible mais non officiel, peut cesser de fonctionner ·
❌ impossible proprement.

**Points de vigilance**

- Les API Epic utilisées par les launchers alternatifs (Legendary, Heroic) ne sont pas
  documentées. Elles fonctionnent aujourd'hui, mais Epic peut les modifier sans prévenir.
- Battle.net ne propose rien pour les amis ni pour les jeux possédés. L'application le dira
  clairement au lieu d'afficher une liste vide.
- Les secrets (clé API Steam, jetons Epic) sont stockés chiffrés avec DPAPI (`safeStorage`
  d'Electron), jamais en clair ni dans le dépôt git.

## 4. Choix techniques

- **Electron + React + TypeScript**, avec electron-vite pour le développement.
  Node 24 est déjà installé, il n'y a rien à ajouter sur le PC. L'interface peut être aussi
  soignée qu'une page web, tout en lisant les fichiers locaux et en lançant des programmes.
- **Stockage local :** de petits fichiers JSON dans le dossier de l'application suffisent pour
  les préférences et les tailles mesurées. SQLite ne sera ajouté que si le temps de jeu mesuré
  (lot 5) le demande, car c'est un module natif à recompiler pour Electron.
- **Emplacements :** le code se trouve dans `E:\Projets\centralisation-steam-battlenet-epic`.
  Le cache npm et les fichiers générés restent sur E:. Rien n'est installé sur C:.

## 5. Découpage en lots

1. **Lot 1 : bibliothèque locale.** Détection des jeux installés sur les trois plateformes,
   affichage en grille avec la plateforme et la taille, lancement des jeux.
2. **Lot 2 : navigation.** Recherche, tri, filtres par plateforme, favoris.
3. **Lot 3 : Steam en ligne.** Clé API, jeux possédés, jaquettes, temps de jeu, amis et
   leur activité.
4. **Lot 4 : Epic en ligne.** Connexion au compte, jeux possédés, jaquettes, temps de jeu, amis.
5. **Lot 5 : finitions.** Temps de jeu mesuré pour Battle.net, icône, installeur, démarrage
   avec Windows (option).

## 6. Décisions du 16 décembre 2026

- **Amis Battle.net :** un bouton ouvre Battle.net, puisque la liste ne peut pas être récupérée.
- **Epic :** les API non officielles sont acceptées, en connaissant le risque qu'elles cessent
  de fonctionner.
- **Lot 1 :** lancé.

## 7. Constats du lot 3 (16 décembre 2026)

- Le compte de Simon possède 359 jeux Steam. La boutique fournit la jaquette officielle de
  349 d'entre eux (`IStoreBrowseService/GetItems`). Les 10 autres sont des jeux retirés ou des
  serveurs de test : l'application affiche alors leur nom.
- La liste d'amis Steam de Simon est privée : Steam répond 401 à `GetFriendList`. Elle doit
  passer en « Public » dans les réglages de confidentialité du profil pour que le panneau Amis
  la montre.

## 8. Constats du lot 4 (16 décembre 2026)

- Epic refuse (403) toute requête qui ne se présente pas comme son launcher : l'application
  envoie l'en-tête `User-Agent` du launcher, comme Legendary et Heroic.
- Les API d'Epic n'ont pas été interrogées pendant le développement (refus de l'outil de
  permissions de Claude Code, puis choix de Simon) : le code suit les formats documentés par
  Legendary et Heroic et il est testé contre un faux serveur. Les écarts éventuels se verront
  à la première connexion de Simon.
- La page de connexion d'Epic s'affiche bien dans la fenêtre de l'application, captcha compris.
- La présence des amis passe par le service de discussion d'Epic : l'application y annonce le
  compte « en ligne », comme le launcher. Les autres données sont lues sans rien modifier.

## 9. Choix du lot 5 (16 décembre 2026)

- **Temps de jeu Battle.net :** Battle.net ne le donne nulle part. L'application le mesure en
  surveillant les programmes des dossiers de jeu, une fois par minute, pendant qu'elle tourne.
  Pour que la mesure soit utile, fermer la fenêtre la range par défaut dans la zone de
  notification (option désactivable), et l'application peut démarrer avec Windows (option).
- **Installeur :** NSIS par electron-builder, installation pour l'utilisateur seul, dossier
  proposé `E:\Programmes\Centralisation des jeux`. Pas de signature de code : SmartScreen
  avertit au premier lancement. Les données (comptes, préférences, temps mesurés) restent
  dans `%APPDATA%` après une désinstallation.

## 10. Après le lot 5 (16 décembre 2026)

- **Barre de titre intégrée** : la barre système est remplacée par une barre sombre de
  l'application, avec les boutons natifs de Windows 11. Elle porte la navigation entre les
  rubriques (Bibliothèque, Warframe).
- **Module Warframe**, demandé par Simon pour retrouver dans l'application l'essentiel
  d'AlecaFrame. Parties retenues : maîtrise, fonderie, état du monde. Écartées pour l'instant :
  reliques et prix warframe.market, rivens, échanges. Les données viennent des fichiers
  qu'AlecaFrame garde sur le PC : l'application ne lit pas la mémoire du jeu et ne contacte pas
  les serveurs de Digital Extremes.

## 11. Mises à jour automatiques (16 décembre 2026)

- Demandé par Simon : ne plus relancer l'installeur à la main à chaque version.
- Choix : pas de serveur ni de publication en ligne. L'application installée surveille le
  dossier `release\` du projet, où chaque `npm run dist` dépose l'installeur et une annonce
  (`mise-a-jour.json`). Simple et privé, mais lié à ce PC ; si l'application doit un jour
  servir ailleurs, il faudra publier les versions (dépôt GitHub ou serveur du Pi).
- Sécurité : l'annonce ne peut désigner qu'un `.exe` du même dossier, dont la taille et
  l'empreinte SHA-512 sont vérifiées juste avant le lancement.
- La 0.3.0 doit encore être installée à la main une fois : c'est elle qui apporte la fonction.

## 12. Jeu en cours (16 décembre 2026)

- Simon, connecté à Steam et Epic, ne voyait nulle part qu'il était en jeu : l'application
  n'affichait que l'activité des amis. Ajout d'une détection locale du jeu en cours, sans
  passer par les comptes en ligne, donc aussi pour Battle.net.

## 13. Version 0.5.0 (17 décembre 2026)

Simon a validé d'un bloc neuf idées proposées après la 0.4.0 :

1. Masquer les applications qui ne sont pas des jeux (clic droit, section « Masqués »).
2. Jeux récents dans la barre des tâches (jump list Windows).
3. Lanceur rapide au clavier. Ctrl+Alt+Espace est déjà pris sur le PC de Simon : l'application
   prend le premier raccourci libre d'une courte liste et l'affiche dans les réglages.
4. Statistiques de jeu : historique local, tenu par la détection du jeu en cours.
5. Ménage du disque : place par disque et jeux peu joués. La désinstallation passe par chaque
   plateforme, la seule à savoir désinstaller proprement.
6. Jeux offerts par Epic : liste publique de la boutique, sans le compte Epic.
7. Alertes Warframe : invasions et Baro croisés avec la maîtrise. Les fissures ne déclenchent
   pas de notification (il y en a en permanence) : elles affichent le nombre de reliques
   possédées par ère.
8. Reliques et platine : prix de l'API publique warframe.market, avec un nom d'application
   dans les requêtes (le site refuse celles qui n'en ont pas) et moins de 3 requêtes par
   seconde comme il le demande. Le premier chargement prend quelques minutes, puis les prix
   sont gardés 12 heures.
9. Notifications quand un ami lance un jeu, avec choix des amis suivis.

En chemin : la mise à jour d'AlecaFrame du 16 décembre a changé le format de l'inventaire
(enveloppé dans `InventoryJson`). Le module Warframe voyait un inventaire vide, sans erreur.
Les deux formats sont maintenant lus, et un test couvre le nouveau.

## 20. Version 0.11.0 (17 décembre 2026) : solidité avant la 1.0

- Journal des erreurs, consultable depuis les réglages ; écran de secours si l'interface plante.
- Passe « cas difficiles » : premier lancement sans compte (propre), hors ligne (messages en français,
  icônes de secours, état du monde « Pas de connexion Internet »), disque débranché, jeu supprimé,
  launcher désinstallé. Mémoire : environ 450 Mo privés en tout, stable dans la durée.
- Bandes-annonces lancées après le carton de classification.
- Liste de tests pour Simon : docs/TESTS-V1.md. La 1.0.0 sortira après ces tests.

## 43. Version 0.28.0 (22 décembre 2026) : retrait du module Warframe

Décision de Simon : il garde AlecaFrame à côté de Relais, le module Warframe fait donc double emploi.
- Retirés : l'onglet Warframe (maîtrise, fonderie, reliques et platine, état du monde), sa rubrique au mode
  télé, la rangée « Warframe aujourd'hui » et le bouton « Reliques et alertes » de l'accueil, la vitrine
  et le badge Warframe du profil, les réglages et notifications Warframe.
- Warframe reste un jeu de la bibliothèque comme les autres.
- Contexte : un module sans AlecaFrame aurait demandé de récupérer l'inventaire comme le fait AlecaFrame
  (lecture du jeton de connexion dans la mémoire du jeu), ce que Relais ne fait pas. Le profil public de
  Warframe ne donne que la maîtrise, et l'identifiant du joueur n'a pas pu y être vérifié.

## 42. Version 0.27.0 (20 décembre 2026) : Relais sous Linux

Demande de Simon, après un retour d'utilisateur : une version Linux (et Mac plus tard, s'il y a un Mac pour la tester).
- Paquet : une AppImage x86_64, sur le site à côté de l'installeur Windows. Le site propose l'AppImage aux
  visiteurs sous Linux et explique comment la lancer.
- Steam : lu directement (installation classique, Flatpak, Snap), jeu en cours compris.
- Epic : par Heroic (Legendary) ou Lutris. Battle.net et Ubisoft Connect : par Lutris, qui fournit aussi leur temps
  de jeu ; Relais ne le mesure pas lui-même (le préfixe Wine est partagé avec le launcher).
- Jeu en cours des jeux Heroic : programmes lus dans `/proc`, y compris sous Wine.
- Comptes Steam et Epic chiffrés par le trousseau du bureau ; sans trousseau, enregistrement refusé.
- Mises à jour automatiques : l'AppImage se remplace et redémarre.
- Démarrer avec la session (fichier d'autostart), zone de notification, notifications du bureau.
- Ce qui ne se fait pas sous Linux : passer à la fenêtre du jeu (Relais se réduit à la place), désinstaller depuis
  Relais (Heroic ou Lutris s'en chargent), l'inventaire Warframe (AlecaFrame n'existe que sous Windows : le module
  s'ouvre sur l'état du monde).
- Mac : pas pour l'instant. Il faut un Mac pour construire l'app et la tester, et un compte développeur Apple pour
  qu'elle s'ouvre sans manipulation.

## 41. Version 0.26.0 (19 décembre 2026) : Relais en anglais

Demande de Simon : tout traduire en anglais, laisser le choix de la langue dans les paramètres, et le site aussi.
- Réglages › Général › Langue (et Réglages du mode télé) : « Comme Windows » par défaut, Français ou English.
  Le changement s'applique tout de suite, en restant en mode télé si on y était.
- Traduits : toutes les rubriques, le mode télé (clavier virtuel en QWERTY, noms des touches), les notifications,
  le menu de l'icône, le lanceur rapide, la liste de raccourcis, les notes de mise à jour.
- Formats anglais : dates, heures (5:00 PM), nombres (1,500), tailles (GB), durées (2h 30m).
- Warframe avec les noms officiels anglais (Mastery, Foundry, Relics, objets et pièces).
- Site : pages anglaises dans `/en/`, sélecteur FR | EN, première visite dans la langue du navigateur.
- Restent en français : le journal des erreurs et les commentaires du code.

## 40. Version 0.25.4 (19 décembre 2026) : profil du mode télé

- Correctif trouvé en refaisant les captures du site : en mode télé, le fond du profil s'arrêtait au-dessus de l'aide
  des boutons (bande noire) et sous la barre des rubriques (bord net). Il couvre désormais tout l'écran.

## 39. Version 0.25.3 (19 décembre 2026) : le nom « Relais » dans Windows

Retour de Simon : l'icône de la barre des tâches et l'en-tête des notifications disaient « Electron ».
- Cause : un raccourci « Electron » du menu Démarrer, créé pendant le développement, portait l'identifiant de Relais.
- Relais retire au démarrage les raccourcis périmés qui portent son identifiant ; le développement a le sien.

## 38. Version 0.25.2 (19 décembre 2026) : bilan et site

- Correctif : avec l'effet verre, le bilan de l'année garde son fond sombre (l'accueil transparaissait derrière).
- Demande de Simon : le site relais.tawnygames.com devient une page de présentation dans le style verre de l'app,
  avec des captures de chaque rubrique et du mode télé, et une page de toutes les notes de mise à jour.

## 37. Version 0.25.1 (19 décembre 2026) : grands écrans

Retour de Simon : belle en petite fenêtre, moins bien agrandie sur tout l'écran (jaquettes trop petites).
- L'interface grandit avec la fenêtre, dans la même proportion partout, à partir d'environ 1500 × 860 et jusqu'à 175 %.
- Le lanceur rapide garde sa taille (il grossissait déjà avec le mode télé).

## 36. Version 0.25.0 (19 décembre 2026) : effet verre

Demande de Simon : un design « crystal » comme Apple. Trois pistes maquettées (`docs/maquettes/`) ; il a choisi la A,
« verre liquide », pour toute l'application et le mode télé.

- Derrière l'application, l'affiche floutée et assombrie du jeu mis en avant.
- Onglets dans une pilule de verre, boutons en pilules translucides avec un liseré de lumière en haut, bouton
  principal blanc ; panneaux, fiches, fenêtres, menus et notifications en verre ; coins plus ronds ; reflet sur les jaquettes.
- Mode télé : barre des rubriques, aide des boutons, puces, panneau d'options, recherche et cartes en verre ;
  les rubriques sans image prennent l'ambiance de l'application.
- Option « Effet verre » (Général, et réglages du mode télé), active par défaut ; désactivée, l'habillage d'avant revient.
- Windows sans effets de transparence : verre opaque, sans flou.
- Correctif : fenêtre basse, l'accueil n'affiche plus que deux cartes à droite pour ne pas passer sous la barre de titre.

## 35. Version 0.24.0 (19 décembre 2026) : fonds et images de profil animés

Demande de Simon : des fonds d'écran animés comme sur Steam, et l'image de profil de Steam ou une au choix, animée si on veut.

- Fond : l'image d'un jeu (comme avant), le fond équipé sur Steam (vidéo s'il est animé), ou un fichier choisi (image, GIF,
  WebP, AVIF, MP4, WebM). Le fond Steam ou le fichier reste en place derrière tout le profil, comme sur Steam.
- Image de profil : avatar Steam (animé s'il l'est sur Steam), robot, initiales, jaquette d'un jeu, ou un fichier choisi.
- Cadre d'avatar Steam par-dessus l'image, désactivable.
- Les vidéos s'arrêtent quand la fenêtre est cachée ; avec « limiter les animations » de Windows, image fixe.
- Les fichiers choisis sont copiés dans le dossier de Relais ; ils ne font pas partie des sauvegardes (trop lourds).

## 34. Version 0.23.1 (19 décembre 2026) : jaquettes Ubisoft

Constat de Simon : The Division 2 sans image. Au premier lancement, la jaquette Ubisoft (bloquée par la politique de
sécurité de la page) échouait avant que la jaquette Steam soit trouvée, et la carte ne retentait plus. Les deux sont corrigés.

## 33. Version 0.23.0 (19 décembre 2026) : page « Mon profil »

Demande de Simon : une page profil personnalisable comme sur Steam, « au mieux et au plus complet ».

- En-tête : image de profil (avatar Steam, robot Relais habillé, initiales ou jaquette d'un jeu), pseudo (celui de Steam par
  défaut), phrase d'accroche, heures de jeu, nombre de jeux, ancienneté Steam, niveau Relais et badge mis en avant.
- Fond : l'image d'un jeu choisi, sinon du jeu favori. Huit couleurs d'accent.
- Niveau Relais : une expérience par heure de jeu, 50 par jeu fini, 100 par palier de badge.
- Badges à paliers : temps de jeu, bibliothèque, jeux lancés, jeux finis, heures sur un même jeu, plateformes, journées de jeu,
  ancienneté avec Relais, captures, collections, rang de maîtrise Warframe (seulement avec AlecaFrame).
- Vitrines (chacune une fois, dans l'ordre choisi) : jeu favori, en chiffres, activité récente, vitrine de jeux (8), les plus
  joués, badges, captures (6), jeux finis, collection, Warframe, mes plateformes, à propos de moi. Hors personnalisation, une
  vitrine vide est cachée.
- « Personnaliser » : tout se règle sur la page même, enregistré aussitôt.
- Mode télé : rubrique « Profil » en lecture seule, agrandie, qui défile à la manette.

## 32. Version 0.22.1 (19 décembre 2026) : nouveau launcher Epic

Constat de Simon : Fortnite, installé, n'apparaissait plus. Le nouveau launcher d'Epic, installé le 13 décembre,
a repris la liste des jeux de l'ancien et vidé le dossier que Relais lisait. Relais lit désormais les deux.
Un jeu à vérifier ou en cours de réparation dans Epic n'apparaît qu'une fois prêt à être lancé.

## 31. Version 0.22.0 (19 décembre 2026) : Ubisoft Connect

Demande de Simon : ajouter Ubisoft Connect avant la V1. Ce qui est possible : les jeux installés (registre
Windows), leur lancement et leur désinstallation par les adresses `uplay://`, leurs images (catalogue local
du launcher, ou celles de Steam quand le jeu y est vendu). Ce qui ne l'est pas : les jeux possédés, le temps de
jeu et les amis, qu'Ubisoft ne publie nulle part. Comme pour Battle.net, Relais mesure le temps de jeu et
un bouton ouvre Ubisoft Connect pour les amis. Le nom interne du produit ne change pas : il fixe le dossier
des données.

## 30. Version 0.21.0 (18 décembre 2026) : site de téléchargement

Demande de Simon : mettre l'installeur de chaque version sur son Raspberry Pi, accessible par internet et pas
seulement en local, pour pouvoir passer Relais à quelqu'un d'autre (son frère, par exemple). Chaque
`npm run dist` publie la version sur https://relais.tawnygames.com (tunnel Cloudflare du Pi), avec une page de
téléchargement. Une copie installée hors de ce PC se met à jour depuis ce site, en vérifiant l'empreinte
de l'installeur. L'installeur ne contient aucune clé ni donnée personnelle : chacun relie ses propres comptes.
Le mode télé sur une smart TV a été écarté : Simon passe par son Steam Link.

## 29. Version 0.20.0 (18 décembre 2026) : reliques, objets à une pièce près, objectifs, progression

Demande de Simon : tout ce qui a été proposé pour le module Warframe. Les reliques en main qui donnent une
pièce manquante, les objets à une pièce près, le total des ressources des objets prêts, des objectifs à
suivre (en tête de page, du Codex télé et des notifications), le plus court vers le rang suivant et une
courbe de progression. La vente des surplus Prime existait déjà (onglet « Reliques et platine »).
L'historique ne peut pas remonter avant cette version : l'inventaire ne date pas les gains.

## 28. Version 0.19.0 (18 décembre 2026) : la case d'un objet manquant se déplie

Demande de Simon : un clic sur une frame ou une arme manquante déplie sa case, avec les pièces qu'il a déjà
et ce qui manque. Au mode télé, l'objet choisi dans le Codex montre la même chose. En passant, un objet à
pièces doubles (Akjagara Prime, deux Canons) n'est plus classé « prêt à construire » avec une seule.

## 27. Version 0.18.0 (18 décembre 2026) : schémas, pièces et fonderie suivis

Demande de Simon : suivre aussi les schémas et les pièces, et les objets en fonderie. Seuls comptent les
morceaux d'objets qui manquent pour la maîtrise (pas les ressources). Trois nouvelles notifications : pièces
arrivées (regroupées par objet), objet prêt à construire, fabrication terminée en fonderie.

## 26. Version 0.17.0 (18 décembre 2026) : nouveaux objets Warframe, cycles recalculés

Demande de Simon : suivre le fichier d'AlecaFrame dès qu'il change, prévenir par une notification quand
des objets suivis s'ajoutent à l'inventaire, avec leur liste, et mener aux nouveautés d'un clic.
Et comprendre pourquoi les cycles affichaient « change… » : warframestat.us était resté bloqué deux heures
et demie sur des données anciennes. Les cycles étant réguliers, Relais les prolonge lui-même, et signale le
retard du service (fissures, invasions et missions ne peuvent pas être devinées).

## 25. Version 0.16.0 (18 décembre 2026) : aperçu des points de maîtrise, Warframe façon Codex

Demande de Simon : au survol ou au clic d'un objet du module Warframe, voir sur la barre l'XP de maîtrise
qu'il rapporterait, au mode télé aussi, et le module dans le style de son rapport HTML (`rapport.html`,
« Codex de maîtrise »).
- Le gain d'un objet en cours est ce qui reste de ses rangs ; un objet manquant rapporte tout.
- Les nœuds de la carte n'étant pas lus, la barre part au moins du seuil du rang déjà atteint.

## 24. Version 0.15.0 (17 décembre 2026) : tout Relais dans le mode télé

Demande de Simon : un mode télé plus beau, et tout ce que fait l'application (statistiques, réglages,
Warframe, captures…) accessible depuis le canapé, pensé pour un grand écran, ergonomique et moderne.
- Une barre de rubriques en haut (LB / RB), avec un repère qui glisse ; chaque rubrique a son écran télé.
- Effets : fond flouté et lueurs qui dérivent, cartes en verre dépoli, chiffres qui montent, barres qui
  poussent, reflet sur la jaquette choisie, fond du jeu qui s'approche lentement, pages qui glissent.
- Restent dans les réglages complets (ouverts depuis la rubrique Réglages) : comptes Steam et Epic,
  sauvegardes, garde-robe du robot, démarrage avec Windows, journal.

## 23. Version 0.14.0 (17 décembre 2026) : veille en bandes-annonces

Idée de Simon : en option, la veille du mode télé passe les bandes-annonces des favoris et de la liste de
souhaits, avec ou sans son selon le réglage. La veille en images reste le choix par défaut.
Non vérifié en vrai : la liste de souhaits (demande la clé Steam) et le son sur la télé.

## 22. Version 0.13.0 (17 décembre 2026) : six idées originales

Simon a retenu six des huit idées proposées après la 0.12.0 (« Tout sauf 1 et 2 ») :
- « J'ai devant moi… » : filtre de durée dans le tirage au sort, d'après la durée habituelle des sessions.
- « Précédemment dans… » : rappel de la dernière partie au retour sur un jeu délaissé.
- Le rayon des oubliés. Le prix par heure de jeu, prévu avec, est écarté : il demanderait de saisir le
  prix de chaque jeu à la main.
- Accessoires du robot débloqués par paliers.
- Notification « Ton jeu est prêt » à la fin d'un téléchargement ou d'une mise à jour Steam.
- Écran de veille du mode télé (images des jeux, robot endormi, rien de fixe pour les écrans OLED).
Non vérifié en vrai : la notification de fin de téléchargement (demande un vrai téléchargement Steam).

## 21. Version 0.12.0 (17 décembre 2026) : mode télé

- F11 ouvre une interface à part, pour le canapé : image du jeu en plein écran, rangées de jaquettes,
  aide des boutons en bas (symboles Xbox pour toutes les manettes, touches au clavier).
- Menu (recherche, tirage au sort, amis, bilan, réglages, quitter le mode télé, fermer Relais) et options
  du jeu (jouer, fiche, favori, suivi, collections), clavier virtuel pour la recherche.
- Entrée en scène : le robot joue dans son canapé, puis devient le logo (environ 4 s, passable).
- Sons de navigation désactivables ; ouverture automatique au démarrage ou à l'allumage d'une manette ;
  retour au premier plan à la fin d'une partie.
## 19. Version 0.10.1 (17 décembre 2026) : jaquettes Battle.net, relecture des textes

Deux finitions demandées par Simon avant la V1 :
- Jaquettes des jeux Battle.net : images de la boutique Steam quand le jeu y est aussi vendu
  (Call of Duty, Modern Warfare 2019, Black Ops Cold War, Vanguard, Overwatch 2, Diablo IV,
  Crash Bandicoot 4), sinon jaquette de la boîte sur Wikipédia (Diablo II: Resurrected, Diablo III,
  World of Warcraft, StarCraft, StarCraft II). Les autres gardent leur icône.
- Relecture de tous les textes (environ 900) : « Je sais pas à quoi jouer » devient
  « À quoi jouer ? », « Clique sur », « ta connexion Internet », « Ctrl+F », apostrophes courbes
  partout, et espaces insécables de la typographie française.

## 18. Version 0.10.0 (17 décembre 2026) : captures, tirage au sort, bilan de l'année

Proposées à Simon : mises à jour en attente, applis compagnes, jeux gratuits Epic, rappel de pause,
espace disque, galerie de captures, tirage au sort, bilan de l'année, statut Discord, mode manette.
Retenues : toutes sauf les applis compagnes et le statut Discord. Trois existaient déjà (jeux
gratuits Epic depuis la 0.5, ménage du disque dans Statistiques, mode manette depuis la 0.7) ; les
mises à jour en attente avaient leur repère sur chaque jeu, elles ont maintenant leur carte.
- Galerie de captures (Steam, Xbox Game Bar, dossiers des jeux), aussi dans la fiche de chaque jeu.
- Tirage au sort parmi les jeux à finir, jamais lancés ou installés. Sans durées : interroger
  HowLongToBeat demanderait de récupérer un jeton de sécurité de leur site, ce qui a été écarté.
- Bilan de l'année, enregistrable en image.
- Rappel de pause réglable.
Non vérifié en vrai : la copie d'une capture dans le presse-papiers et l'enregistrement du bilan
en image (une fenêtre Windows s'ouvre), la notification de pause.

## 17. Version 0.9.0 (17 décembre 2026) : fiche de jeu, suivi, Ctrl+K, souhaits, sauvegardes

Huit idées retenues par Simon (toutes sauf de nouvelles plateformes) :
- Fiche de chaque jeu : suivi, note, temps par semaine, et pour Steam boutique, annonces, DLC, succès.
- Statut par jeu (à faire, en cours, fini, abandonné) et rangée « À finir ».
- Jeux en commun avec un ami Steam.
- Liste de souhaits Steam avec prix et notification de solde.
- Recherche universelle Ctrl+K (jeux et actions).
- Bilan de la semaine le dimanche soir.
- Sauvegarde quotidienne (sans les comptes) et restauration en un clic.
- Robot Relais animé (regard, clignement, sommeil, joie au lancement, astuces).
Non vérifié en vrai : succès un par un et jeux en commun (demandent la clé Steam de Simon), sa
propre liste de souhaits, la notification du dimanche et celle des soldes.

## 16. Versions 0.7.1 et 0.8.0 (17 décembre 2026) : icône et nom

- Icône : le robot compagnon, choisi par Simon parmi des images générées en local (ComfyUI, FLUX).
- Nom affiché : « Relais » (l'app fait le relais entre les plateformes ; clin d'œil aux Relais de
  Warframe). Le nom interne ne change pas, pour garder les données et la mise à jour automatique.

## 15. Version 0.7.0 (17 décembre 2026) : accueil vivant, collections, grand écran

Onze idées retenues par Simon après la 0.6.0, toutes livrées :
- Couleur d'ambiance tirée de l'affiche ; bande-annonce muette après 5 s d'immobilité (réglable) ;
  transition de la jaquette vers l'affiche et parallaxe.
- Images larges Epic ; annonce Steam, succès Steam, durée de la partie et « Revenir au jeu ».
- Repère des mises à jour Steam en attente.
- Rangée Warframe sur l'accueil (Baro, plaines, invasions utiles, reliques).
- Collections personnelles, une rangée chacune.
- Mode grand écran et manette.
Non vérifié en vrai : manette physique, succès (demandent la clé Steam), plein écran sur le PC de Simon.

## 14. Version 0.6.0 (17 décembre 2026) : nouveau design

Quatre directions ont été maquettées (Épure, Cinéma, Barre latérale, Clair) ; Simon a choisi Cinéma.
- Accueil par défaut : affiche du jeu à reprendre (image de fond et logo Steam), carte des jeux offerts
  par Epic et des comptes à connecter, puis rangées de jaquettes.
- Le bandeau Epic de la bibliothèque est remplacé par la carte de l'accueil.
- Jetons de couleur neutres (#08090b), boutons en pilule, navigation en pastille translucide.
