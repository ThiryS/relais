/** Traductions anglaises des textes propres à Linux : texte français (tel qu'écrit dans `t('…')`) → texte anglais. */
export const linux: Record<string, string> = {
  // Trousseau de clés (le chiffrement des secrets sous Linux)
  'Aucun trousseau de clés (GNOME Keyring ou KWallet) n’est disponible\u00a0: la connexion ne peut pas être enregistrée.':
    'No keyring (GNOME Keyring or KWallet) is available: the sign-in can’t be saved.',
  'Aucun trousseau de clés (GNOME Keyring ou KWallet) n’est disponible\u00a0: la clé ne peut pas être enregistrée.':
    'No keyring (GNOME Keyring or KWallet) is available: the key can’t be saved.',
  'Aucun trousseau de clés (GNOME Keyring ou KWallet) n’est disponible\u00a0: la connexion ne peut pas être enregistrée de façon sûre.':
    'No keyring (GNOME Keyring or KWallet) is available: the sign-in can’t be saved securely.',
  'Aucun trousseau de clés (GNOME Keyring ou KWallet) n’est disponible\u00a0: la clé ne peut pas être enregistrée de façon sûre.':
    'No keyring (GNOME Keyring or KWallet) is available: the key can’t be saved securely.',
  'L’application lit tes jeux possédés, ton temps de jeu et ta liste d’amis avec l’API officielle de Steam. La clé est chiffrée par le trousseau de ton bureau sur ce PC.':
    'The app reads your owned games, your playtime and your friends list through the official Steam API. The key is encrypted by your desktop’s keyring on this PC.',
  'Avec une clé API Steam, l’application affiche aussi les jeux que tu possèdes sans les avoir installés, ton temps de jeu et l’activité de tes amis. La clé reste sur ce PC, chiffrée par le trousseau de ton bureau.':
    'With a Steam API key, the app also shows the games you own but haven’t installed, your playtime and what your friends are up to. The key stays on this PC, encrypted by your desktop’s keyring.',
  'L’application lit tes jeux possédés, ton temps de jeu et tes amis Epic. La session est chiffrée par le trousseau de ton bureau sur ce PC\u202f; ton mot de passe n’a jamais transité par l’application.':
    'The app reads your owned games, your playtime and your Epic friends. The session is encrypted by your desktop’s keyring on this PC; your password never went through the app.',

  // Lancement et fenêtres
  'Aucun programme n’ouvre ce lien ({erreur}). Le launcher du jeu (Steam, Heroic ou Lutris) est-il installé\u00a0?':
    'No program opens this link ({erreur}). Is the game’s launcher (Steam, Heroic or Lutris) installed?',
  'Le système a refusé de lancer {programme}.': 'The system refused to start {programme}.',
  'Sous Linux, ce jeu se désinstalle depuis {app}.': 'On Linux, uninstall this game from {app}.',
  'Lecture des jeux de Lutris impossible\u00a0: {erreur}': 'Couldn’t read the Lutris games: {erreur}',
  'La nouvelle version n’a pas pu remplacer l’ancienne\u00a0: {erreur}': 'The new version couldn’t replace the old one: {erreur}',

  // Warframe

  // Bibliothèque
  'Installé avec Lutris': 'Installed with Lutris',

  // Réglages
  'La langue de l’interface, des notifications et des menus. «\u00a0Comme le système\u00a0» suit la langue de ton ordinateur.':
    'The language of the interface, notifications and menus. “Same as system” follows your computer’s language.',
  'Comme le système': 'Same as system',
  'Démarrer avec la session': 'Start when I log in',
  'Elle continue dans la zone de notification pour suivre tes parties et tes amis. Clic droit sur son icône pour la quitter.':
    'It keeps running in the notification area to follow your games and friends. Right-click its icon to quit.',
  'Fermer la fenêtre la range dans la zone de notification. L’application continue d’y suivre tes parties et tes amis.':
    'Closing the window tucks it into the notification area, where the app keeps following your games and friends.',
  'Une notification quand Epic Games offre un nouveau jeu (en général le jeudi à 17\u00a0h). La liste vient de la boutique publique d’Epic, sans ton compte.':
    'A notification when Epic Games gives away a new game (usually Thursdays at 5 PM). The list comes from Epic’s public store, without your account.',
  'Une notification après ce temps de jeu d’affilée, puis à nouveau à chaque palier.':
    'A notification after this much playtime in a row, then again at each step.',
  'Une notification quand un ami Steam ou Epic commence une partie (vérifié chaque minute).':
    'A notification when a Steam or Epic friend starts a game (checked every minute).',
  'Les comptes Steam et Epic, les sauvegardes, la tenue du robot, le démarrage avec la session et le journal\u00a0: tous les réglages de Relais.':
    'Steam and Epic accounts, backups, the robot’s outfit, starting when you log in and the log: all of Relais’s settings.'
}
