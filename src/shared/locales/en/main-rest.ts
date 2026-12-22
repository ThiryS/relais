/** Traductions anglaises : texte français (tel qu'écrit dans `t('…')`) → texte anglais. */
export const mainRest: Record<string, string> = {
  // Durées (rappel de pause, bilan de la semaine)
  '{m} min': '{m} min',
  '{h} h': '{h}h',
  '{h} h {m}': '{h}h {m}m',
  // Rappel de pause
  '{duree} sur {jeu}': '{duree} of {jeu}',
  'Une petite pause\u202f? {conseil}': 'Time for a break? {conseil}',
  'Lève-toi, étire-toi et bois un verre d’eau.': 'Get up, stretch and drink a glass of water.',
  'Regarde au loin quelques secondes\u00a0: tes yeux te diront merci.': 'Look into the distance for a few seconds: your eyes will thank you.',
  'Une petite marche jusqu’à la cuisine\u202f?': 'A little walk to the kitchen?',
  'Relâche les épaules et fais quelques pas.': 'Relax your shoulders and take a few steps.',
  // Erreurs réseau
  'Pas de connexion Internet pour l’instant.': 'No internet connection right now.',
  'Le service ne répond pas. Réessaie dans un moment.': 'The service isn’t responding. Try again in a moment.',
  // Dossier du jeu, lancement
  'Le disque {disque} de {jeu} est introuvable\u00a0: rebranche-le, puis réessaie.': 'The {disque} drive for {jeu} can’t be found: plug it back in, then try again.',
  'Le dossier de {jeu} est introuvable ({dossier})\u00a0: le jeu a peut-être été supprimé ou déplacé.':
    'The folder for {jeu} can’t be found ({dossier}): the game may have been deleted or moved.',
  'Steam n’a pas pu être ouvert. Est-il toujours installé sur ce PC\u202f?': 'Steam couldn’t be opened. Is it still installed on this PC?',
  'Le launcher Epic Games n’a pas pu être ouvert. Est-il toujours installé sur ce PC\u202f?':
    'The Epic Games Launcher couldn’t be opened. Is it still installed on this PC?',
  'Windows n’a pas pu ouvrir le lien ({erreur}).': 'Windows couldn’t open the link ({erreur}).',
  'Programme introuvable ({programme})\u00a0: le launcher a peut-être été désinstallé ou déplacé. Actualise la bibliothèque.':
    'Program not found ({programme}): the launcher may have been uninstalled or moved. Refresh the library.',
  'Windows a refusé de lancer {programme}.': 'Windows refused to launch {programme}.',
  // Bilan de la semaine
  'Ouvre Relais pour voir le détail.': 'Open Relais to see the details.',
  'Surtout {jeu} ({duree}), puis {jeu2} ({duree2}).': 'Mostly {jeu} ({duree}), then {jeu2} ({duree2}).',
  'Surtout {jeu} ({duree}).': 'Mostly {jeu} ({duree}).',
  'Ta semaine\u00a0: {duree} de jeu': 'Your week: {duree} of gaming',
  // Amis qui lancent un jeu
  '{ami} joue à {jeu}': '{ami} is playing {jeu}',
  'Clique pour ouvrir la liste de tes amis.': 'Click to open your friends list.',
  '{n} ami vient de lancer un jeu': '{n} friend just started a game',
  '{n} amis viennent de lancer un jeu': '{n} friends just started a game',
  '{ami}\u00a0: {jeu}': '{ami}: {jeu}',
  // Image et fond du profil
  'Images, GIF et vidéos': 'Images, GIFs and videos',
  'Ce type de fichier n’est pas pris en charge : choisis une image (PNG, JPEG, GIF, WebP, AVIF) ou une vidéo (MP4, WebM).':
    'This file type isn’t supported: choose an image (PNG, JPEG, GIF, WebP, AVIF) or a video (MP4, WebM).',
  'Ce fichier est illisible.': 'This file can’t be read.',
  'Ce fichier est trop lourd : une vidéo peut faire {n} Mo au plus.': 'This file is too large: a video can be {n} MB at most.',
  'Ce fichier est trop lourd : une image peut faire {n} Mo au plus.': 'This file is too large: an image can be {n} MB at most.',
  // Jeux offerts par Epic
  'Réponse inattendue de la boutique Epic.': 'Unexpected response from the Epic Games Store.',
  'Jeu mystère': 'Mystery game',
  // Lanceur rapide
  Maj: 'Shift',
  Espace: 'Space',
  'Lancer un jeu': 'Launch a game',
  // Captures d'écran
  'Jeu Steam': 'Steam game',
  Capture: 'Screenshot',
  // Mise à jour de l'application
  'Le fichier de mise à jour est illisible.': 'The update file can’t be read.',
  'L’installeur ne correspond pas à la version annoncée. Réessaie dans un moment.':
    'The installer doesn’t match the announced version. Try again in a moment.',
  'L’installeur ne correspond pas à la version annoncée. Reconstruis-le puis réessaie.':
    'The installer doesn’t match the announced version. Rebuild it, then try again.',
  'Le serveur des mises à jour est injoignable pour l’instant.': 'The update server can’t be reached right now.',
  'L’installeur de la mise à jour est introuvable.': 'The update installer can’t be found.',
  'Le téléchargement a été interrompu. Réessaie dans un moment.': 'The download was interrupted. Try again in a moment.',
  'Aucune mise à jour à installer.': 'No update to install.',
  'La mise à jour n’a pas pu être préparée.': 'The update couldn’t be prepared.',
  // Compte Epic Games
  'Epic Games ne répond pas. Vérifie ta connexion Internet.': 'Epic Games isn’t responding. Check your internet connection.',
  'Epic Games limite les requêtes. Réessaie dans quelques minutes.': 'Epic Games is limiting requests. Try again in a few minutes.',
  'Epic Games a répondu par une erreur ({code}).': 'Epic Games returned an error ({code}).',
  'Epic Games a envoyé une réponse illisible.': 'Epic Games sent an unreadable response.',
  'Ce code de connexion Epic n’est plus valable. Recommence la connexion.': 'This Epic sign-in code is no longer valid. Sign in again.',
  'La connexion à Epic Games a expiré. Reconnecte ton compte.': 'Your Epic Games sign-in has expired. Reconnect your account.',
  'Epic Games a envoyé une réponse de connexion incomplète.': 'Epic Games sent an incomplete sign-in response.',
  'Connexion à Epic Games': 'Sign in to Epic Games',
  'Le code de connexion Epic compte 32 caractères (chiffres et lettres de a à f).':
    'The Epic sign-in code is 32 characters long (digits and letters from a to f).',
  'Le chiffrement de Windows n’est pas disponible\u00a0: la connexion ne peut pas être enregistrée.':
    'Windows encryption isn’t available: the sign-in can’t be saved.',
  'Joueur Epic': 'Epic player',
  'Le statut en ligne de tes amis Epic est momentanément indisponible.': 'Your Epic friends’ online status is temporarily unavailable.',
  'Connexion au statut en ligne de tes amis…': 'Connecting to your friends’ online status…',
  'Le chiffrement de Windows n’est pas disponible\u00a0: la connexion ne peut pas être enregistrée de façon sûre.':
    'Windows encryption isn’t available: the sign-in can’t be saved securely.',
  'Le chiffrement de Windows n’est pas disponible\u00a0: la clé ne peut pas être enregistrée de façon sûre.':
    'Windows encryption isn’t available: the key can’t be saved securely.',
  // Lecture des bibliothèques
  'Lecture des jeux Epic impossible\u00a0: {erreur}': 'Couldn’t read Epic games: {erreur}',
  'Lecture de la bibliothèque Steam impossible\u00a0: {erreur}': 'Couldn’t read the Steam library: {erreur}',
  'VDF invalide\u00a0: «\u00a0{\u00a0» inattendu': 'Invalid VDF: unexpected “{”',
  'VDF invalide\u00a0: valeur manquante pour «\u00a0{cle}\u00a0»': 'Invalid VDF: missing value for “{cle}”',
  'VDF invalide\u00a0: «\u00a0}\u00a0» inattendu après «\u00a0{cle}\u00a0»': 'Invalid VDF: unexpected “}” after “{cle}”',
  // Compte Steam
  'Ce profil Steam n’est pas reconnu. Indique ton SteamID64, ton nom de profil ou l’adresse de ton profil.':
    'This Steam profile isn’t recognized. Enter your SteamID64, your profile name or your profile URL.',
  'Aucun profil Steam ne s’appelle «\u00a0{nom}\u00a0».': 'No Steam profile is called “{nom}”.',
  'Les détails de jeu de ton profil Steam sont privés\u00a0: Steam ne donne pas la liste de tes jeux.':
    'Your Steam profile’s game details are private: Steam won’t share your list of games.',
  'Ta liste d’amis Steam est privée.': 'Your Steam friends list is private.',
  'Steam est injoignable. Vérifie ta connexion Internet.': 'Steam can’t be reached. Check your internet connection.',
  'Steam refuse la clé API. Vérifie-la sur steamcommunity.com/dev/apikey.': 'Steam rejected the API key. Check it at steamcommunity.com/dev/apikey.',
  'Steam limite le nombre de requêtes. Réessaie dans quelques minutes.': 'Steam is limiting requests. Try again in a few minutes.',
  'Steam a répondu par une erreur ({code}).': 'Steam returned an error ({code}).',
  'Steam a renvoyé une réponse illisible.': 'Steam sent an unreadable response.',
  'Cette adresse de profil Steam n’est pas valide.': 'This Steam profile URL isn’t valid.',
  'La clé API Steam compte 32 caractères (chiffres et lettres de A à F).': 'The Steam API key is 32 characters long (digits and letters from A to F).',
  'Indique ton profil Steam.': 'Enter your Steam profile.',
  'Ce profil Steam n’existe pas.': 'This Steam profile doesn’t exist.',
  'Ce profil Steam n’existe plus.': 'This Steam profile no longer exists.',
  'Jeu Steam {id}': 'Steam game {id}',
  'La liste de souhaits Steam est privée.': 'Your Steam wishlist is private.',
  'Steam a répondu {code}': 'Steam responded with {code}',
  // Fiche d'un jeu Steam : succès
  'Succès caché': 'Hidden achievement',
  Succès: 'Achievements',
  'Il se dévoile une fois débloqué.': 'It’s revealed once unlocked.',
  // Fenêtre principale, zone de notification
  'L’application reste ouverte': 'The app is still running',
  'Elle continue dans la zone de notification pour mesurer le temps de jeu Battle.net et Ubisoft Connect. Clic droit sur son icône pour la quitter.':
    'It keeps running in the notification area to track Battle.net and Ubisoft Connect playtime. Right-click its icon to quit.',
  // Liste de raccourcis de la barre des tâches
  'Lancer {jeu}': 'Launch {jeu}',
  'Joués récemment': 'Recently played',
  // Messages renvoyés à l'interface
  'Jeu introuvable. Actualise la bibliothèque.': 'Game not found. Refresh the library.',
  'Dossier inconnu. Actualise la bibliothèque.': 'Unknown folder. Refresh the library.',
  'Ce jeu n’est pas installé.': 'This game isn’t installed.',
  'Jeu Steam inconnu.': 'Unknown Steam game.',
  'Jeu Ubisoft inconnu.': 'Unknown Ubisoft game.',
  'Jeu introuvable.': 'Game not found.',
  'Battle.net n’est pas installé sur ce PC.': 'Battle.net isn’t installed on this PC.',
  'Ubisoft Connect n’est pas installé sur ce PC.': 'Ubisoft Connect isn’t installed on this PC.',
  'Ami inconnu.': 'Unknown friend.',
  'Dossier du jeu inconnu.': 'Unknown game folder.',
  'La fenêtre du jeu est introuvable.': 'The game window can’t be found.',
  'Windows a refusé de passer au jeu.': 'Windows refused to switch to the game.',
  'L’installeur n’a pas pu démarrer\u00a0: {erreur}': 'The installer couldn’t start: {erreur}',
  // Notifications
  'Gratuit sur Epic Games': 'Free on Epic Games',
  '{jeu}, à récupérer jusqu’au {date}.': '{jeu}, free to claim until {date}.',
  '{jeu} est en solde': '{jeu} is on sale',
  '{n} jeu de ta liste de souhaits est en solde': '{n} game on your wishlist is on sale',
  '{n} jeux de ta liste de souhaits sont en solde': '{n} games on your wishlist are on sale',
  '-{n} %, {prix} sur Steam.': '-{n}%, {prix} on Steam.',
  '-{n} % sur Steam.': '-{n}% on Steam.',
  '{jeu} (-{n} %)': '{jeu} (-{n}%)',
  '{jeu} est prêt': '{jeu} is ready',
  'Installation terminée\u00a0: clique pour jouer.': 'Installation complete: click to play.',
  'Mise à jour terminée\u00a0: clique pour jouer.': 'Update complete: click to play.',
  // Boîtes de dialogue
  'Image de profil': 'Profile picture',
  'Fond du profil': 'Profile background',
  'Enregistrer le bilan': 'Save the recap',
  'Relais - bilan {annee}.png': 'Relais - {annee} recap.png',
  'Image PNG': 'PNG image',
  // Libellés partagés (types.ts)
  'Dossier du jeu': 'Game folder',
  'À faire': 'To do',
  'En cours': 'In progress',
  Fini: 'Finished',
  Abandonné: 'Dropped',
}
