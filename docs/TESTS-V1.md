# Relais : tests avant la 1.0

Ce que je ne peux pas vérifier moi-même : tout ce qui passe par tes comptes, ta manette, ton presse-papiers
ou la version installée. Compte un quart d'heure pour la partie 1, le reste au fil des jours.
Note ce qui coince (une capture, ou juste une phrase) : je corrige, puis on sort la 1.0.0.

Si quelque chose échoue : **Réglages › Général › Journal des erreurs › Ouvrir le journal**, et copie-moi
les dernières lignes (les clés et codes y sont masqués).

## 1. Le quart d'heure

**Mise à jour** (validé par Simon le 17 déc.)
- [x] Ouvre ta version installée : elle propose la nouvelle version (sinon : Réglages › Général › Rechercher).
- [x] « Installer et redémarrer » : Relais se ferme, s'installe, se rouvre seul.
- [x] Tes favoris, collections, notes, suivi et temps de jeu sont toujours là.

**Compte Steam** (validé) (Réglages › Steam, ta clé API)
- [x] La bibliothèque montre aussi tes jeux non installés, avec leur temps de jeu.
- [x] Fiche d'un jeu Steam (clic droit › Fiche du jeu) : la section « Succès » liste tes succès un par un.
- [x] Panneau Amis : tes amis Steam apparaissent ; le bouton « Jeux en commun » à côté d'un ami liste vos jeux en commun.
- [x] Accueil : la rangée « Liste de souhaits » apparaît (ta liste doit être publique sur ton profil Steam).

**Compte Epic** (validé) (Réglages › Epic Games › Se connecter)
- [x] La connexion se fait dans la fenêtre d'Epic, sans rien me donner.
- [x] Tes jeux Epic non installés apparaissent ; tes amis Epic dans le panneau Amis.

**Images**
- [ ] Captures › une capture › « Copier l'image », puis colle-la dans Discord ou Paint.
- [ ] Statistiques › « Bilan 2026 » › « Enregistrer en image » : le fichier PNG s'ouvre dans l'Explorateur et l'image est nette.

**Manette** (branchée avant d'ouvrir Relais)
- [ ] F11 : le mode télé s'ouvre avec l'entrée en scène du robot ; un bouton la passe.
- [ ] Le stick et la croix parcourent les rangées ; A lance le jeu, X ouvre sa fiche, B referme.
- [ ] Bouton Menu : le menu s'ouvre à gauche ; bouton Vue : les options du jeu à droite.
- [ ] Y : le clavier virtuel ; écris quelques lettres, remonte sur les résultats, A amène sur le jeu.
- [ ] Les sons sont discrets (sinon : Réglages › Général › Sons du mode télé).
- [ ] Réglages › Mode télé › « Avec une manette » : Relais ouvert, allume la manette, le mode télé s'ouvre.
- [ ] Lance un jeu depuis le mode télé, quitte-le : Relais revient devant.
- [ ] Une capture ouverte en grand : gauche/droite passent à la suivante, B ferme.
- [ ] Le tirage au sort (le dé) se joue entièrement à la manette.
- [ ] Mode télé laissé 10 minutes sans toucher à rien : l'écran de veille arrive (images des jeux, robot
  endormi) ; le premier bouton le referme sans lancer de jeu.

**Nouveautés de la 0.28.0**
- [ ] Après la mise à jour : plus d'onglet Warframe, ni au mode télé ; l'accueil et le profil s'affichent normalement.
- [ ] Si la page Warframe était ouverte à la fermeture de Relais, il rouvre sur l'Accueil.
- [ ] Mon profil : la vitrine Warframe a disparu sans laisser de case vide.

**Nouveautés de la 0.27.0** (sur un PC Linux, si tu en as un ; sinon rien ne change sous Windows)
- [ ] Sous Windows : Relais se met à jour en 0.27.0 et tout fonctionne comme avant (bibliothèque, jeu en cours, Battle.net).
- [ ] Sur le site, depuis Linux : le bouton principal propose l'AppImage ; une fois exécutable, elle s'ouvre.
- [ ] Sous Linux : les jeux Steam apparaissent, et ceux de Heroic ou Lutris s'ils sont installés.
- [ ] Sous Linux : lancer un jeu Steam ou Heroic l'affiche « En cours » ; « Retour au jeu » réduit Relais.
- [ ] Sous Linux : la clé Steam s'enregistre (le bureau a un trousseau) ; Réglages › Démarrer avec la session.

**Nouveautés de la 0.26.0**
- [ ] Réglages › Général › Langue › English : toute l'interface passe en anglais sans redémarrer ; l'icône près de l'horloge et le lanceur rapide (Ctrl+Alt+Espace) aussi.
- [ ] Même chose depuis les Réglages du mode télé : on reste en mode télé après le changement.
- [ ] En anglais : une fiche Steam montre la description en anglais.
- [ ] Retour à « Comme Windows » : Relais revient en français.
- [ ] relais.tawnygames.com : le sélecteur FR | EN change de langue et s'en souvient à la visite suivante.

**Nouveautés de la 0.25.4**
- [ ] Mode télé › Profil, avec un fond Steam animé puis avec le fond du jeu : le fond va du haut au bas de l'écran, la barre des rubriques et l'aide des boutons restent par-dessus, le contenu défile normalement.

**Nouveautés de la 0.25.3**
- [ ] Après la mise à jour : la barre des tâches montre l'icône de Relais, et une notification est titrée « Relais » (et non « Electron »).
- [ ] Menu Démarrer : plus de raccourci « Electron » ; le raccourci « Relais » est toujours là.

**Nouveautés de la 0.25.2**
- [ ] Effet verre activé, Statistiques › Bilan 2026 (ou la carte de l'accueil) : chaque page du bilan est sur fond sombre, l'accueil ne se voit pas derrière.
- [ ] Le site relais.tawnygames.com : présentation, captures en grand au clic, page des notes de mise à jour.

**Nouveautés de la 0.25.1**
- [ ] Fenêtre agrandie sur tout l'écran : mêmes proportions qu'en petite fenêtre (jaquettes, textes, cartes) ; les boutons de Windows en haut à droite sont alignés sur la barre.
- [ ] Revenue à sa taille d'avant, la fenêtre retrouve sa taille normale.
- [ ] Ctrl+Alt+Espace : le lanceur rapide a sa taille habituelle et montre les jaquettes.

**Nouveautés de la 0.25.0**
- [ ] Chaque rubrique (Accueil, Bibliothèque, Captures, Statistiques, profil) : le verre est lisible, l'image floutée du jeu mis en avant est derrière.
- [ ] Fiche d'un jeu, Réglages, menu clic droit, palette (Ctrl+K) : fenêtres en verre, la page floutée dessous.
- [ ] Mode télé : barre des rubriques et aide des boutons en verre ; Espace ouvre le panneau d'options en verre flouté ; la recherche aussi.
- [ ] Réglages > Général > « Effet verre » décoché : l'habillage sombre d'avant revient aussitôt.
- [ ] Ça reste fluide (défilement de la bibliothèque, mode télé).

**Nouveautés de la 0.24.0**
- [ ] Personnaliser > Fond > « Fond Steam animé » : ton fond Steam bouge derrière tout le profil.
- [ ] Personnaliser > Image de profil > « Avatar Steam animé » : l'avatar bouge, aussi en petit dans la barre de titre.
- [ ] Le cadre d'avatar Steam s'affiche autour, et la case « Cadre » le retire.
- [ ] « Image, GIF ou vidéo… » pour l'image et pour le fond : un GIF et une vidéo MP4 choisis s'affichent et bougent ; ils restent après un redémarrage.
- [ ] Un fichier trop lourd ou d'un autre type est refusé avec un message clair.

**Nouveautés de la 0.23.1**
- [ ] The Division 2 a sa jaquette dans la bibliothèque, sur l'accueil et dans le lanceur rapide.

**Nouveautés de la 0.23.0**
- [ ] L'avatar en haut à droite ouvre « Mon profil » : pseudo Steam, avatar Steam, niveau et badge en avant.
- [ ] « Personnaliser » : changer pseudo, phrase, image (robot, initiales, jaquette), fond et couleur ; tout reste après un redémarrage.
- [ ] Ajouter, ranger et retirer des vitrines ; choisir le jeu favori, 8 jeux de vitrine, 6 captures, une collection.
- [ ] « Mes plateformes » : niveau Steam, badges et ancienneté corrects ; « Profil Steam » ouvre la page Steam.
- [ ] Jeu favori Steam : le nombre de succès s'affiche.
- [ ] Mode télé : rubrique « Profil », haut et bas font défiler.

**Nouveautés de la 0.22.1**
- [ ] Une fois la vérification d'Epic terminée, « Actualiser » : Fortnite apparaît sous Epic Games, avec sa jaquette.
- [ ] Un clic sur Fortnite le lance par Epic.

**Nouveautés de la 0.22.0**
- [ ] Bibliothèque › filtre « Ubisoft Connect » : The Division 2 avec sa jaquette et sa taille.
- [ ] Un clic sur The Division 2 le lance par Ubisoft Connect ; la pastille « En jeu » apparaît.
- [ ] Après une partie, son temps de jeu s'affiche (mesuré par Relais, Relais ouvert ou dans la zone de notification).
- [ ] Clic droit › « Désinstaller avec Ubisoft Connect… » : Ubisoft Connect demande confirmation (répondre non).
- [ ] Panneau Amis : la section Ubisoft Connect ouvre le launcher.

**Nouveautés de la 0.21.0**
- [ ] https://relais.tawnygames.com s'ouvre depuis un téléphone en 4G (hors du Wi-Fi) et télécharge l'installeur.
- [ ] Sur un autre PC (celui de ton frère), l'installeur s'installe après « Exécuter quand même ».
- [ ] À la version suivante, ce PC-là propose la mise à jour, montre le téléchargement en pour cent, puis se relance à jour.

**Nouveautés de la 0.15.0**
- [ ] Mode télé : LB / RB passent de Jeux à Statistiques, Captures, Profil et Réglages ; B revient aux jeux.
- [ ] Statistiques : gauche / droite parcourent les 14 jours, bas puis A ouvre la fiche d'un jeu du mois.
- [ ] Captures : A ouvre en grand, Y lance le diaporama, X filtre par jeu.
- [ ] Réglages : gauche / droite changent une option ; « Comptes, sauvegardes… » ouvre les réglages complets.

**Nouveautés de la 0.14.0**
- [ ] Réglages › Général › Pendant la veille › « Bandes-annonces », son activé : la veille du mode télé passe
  les bandes-annonces de tes favoris et de ta liste de souhaits, le volume est raisonnable, un bouton coupe tout.

**Nouveautés de la 0.13.0**
- [ ] Lance un jeu pas joué depuis plus de deux semaines : la carte « Précédemment dans… » apparaît.
- [ ] Tirage au sort › « 45 min » : après quelques jours de jeu, seuls restent des jeux à sessions courtes.
- [ ] Accueil : la rangée « Le rayon des oubliés » a des jeux que tu avais vraiment oubliés.
- [ ] Le robot porte ses premiers accessoires ; Réglages › Général › Garde-robe permet de les changer.

## 2. Au fil des jours

- [ ] **Ami qui lance un jeu** : active la cloche à côté d'un ami ; une notification arrive quand il lance un jeu.
- [ ] **Rappel de pause** : après 2 h de jeu d'affilée (ou le réglage choisi), une notification.
- [ ] **Bilan du dimanche** : dimanche soir, la notification résume ta semaine.
- [ ] **Jeux offerts par Epic** : jeudi vers 17 h, la notification du nouveau jeu.
- [ ] **Soldes** : quand un jeu de ta liste de souhaits passe en solde, une notification.
- [ ] **Ton jeu est prêt** : à la fin d'un téléchargement ou d'une mise à jour Steam, une notification ; un clic lance le jeu.

## 3. Le quotidien

- [ ] **Démarrer avec Windows** (Réglages › Général) : après un redémarrage, Relais est dans la zone de
  notification, sans fenêtre ; le temps d'un jeu Battle.net lancé ensuite est bien compté.
- [ ] **Fermer la fenêtre** : Relais reste dans la zone de notification ; clic droit sur l'icône › Quitter l'arrête.
- [ ] **Lanceur rapide** : Ctrl+Alt+Espace depuis n'importe où, quelques lettres, Entrée lance le jeu.
- [ ] **Barre des tâches** : clic droit sur l'icône de Relais, un jeu récent se lance directement.
- [ ] **Disque débranché** (si tu en as un pour les jeux) : lancer un de ses jeux affiche « Le disque … est
  introuvable : rebranche-le » au lieu de ne rien faire.
