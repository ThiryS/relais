<p align="center"><img src="resources/icon.png" width="96" alt=""></p>

<h1 align="center">Relais</h1>

<p align="center">
Steam, Epic Games, Battle.net and Ubisoft Connect in a single desktop app, for Windows and Linux.
</p>

<p align="center">
<a href="https://relais.tawnygames.com/en/">Download</a> ·
<a href="https://github.com/ThiryS/relais/releases">Releases</a> ·
<a href="README.md">Français</a>
</p>

![The Relais home page](site/captures-en/mini/accueil.jpg)

Relais reads the games each launcher has installed, puts them in one library and starts them directly. It also
tracks your playtime, including for Battle.net and Ubisoft Connect, which don't report it, and has a TV mode
for playing with a controller.

The app is available in English and French.

## Features

- **One library**: filter by platform, installed or not, favorites, collections, search. Link your Steam and
  Epic accounts and it also shows the games you own but haven't installed.
- **Direct launch**, without opening each launcher, and a quick launcher available anywhere
  (<kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>Space</kbd>).
- **Game page**: playtime week by week, status (to play, playing, finished, dropped), personal notes,
  developer announcements and Steam store images.
- **Playtime and stats**: by day, by week and all time, plus a year in review.
- **TV mode**: press <kbd>F11</kbd> or turn on a controller for a full-screen interface you can use entirely
  with a controller.
- **Steam-style profile**: showcases, badges, levels, animated background.
- **And more**: friends online on Steam and Epic, Epic's free games, a notification when Steam finishes an
  update, all your Steam screenshots in one place, a random game picker, a command palette
  (<kbd>Ctrl</kbd> <kbd>K</kbd>), automatic updates.

## Supported platforms

| | Windows | Linux |
|---|---|---|
| **Steam** | installed games; with a Steam API key: owned games, playtime, friends | same (regular install, Flatpak or Snap) |
| **Epic Games** | installed games; with your account: owned games and friends | games installed with Heroic or Lutris |
| **Battle.net** | installed games, playtime measured by Relais | games installed with Lutris, playtime from Lutris |
| **Ubisoft Connect** | installed games, playtime measured by Relais | games installed with Lutris, playtime from Lutris |

No Mac version yet: it would take a Mac to build and test it.

## Install

Download the latest version from [relais.tawnygames.com](https://relais.tawnygames.com/en/) or from the
[repository's releases](https://github.com/ThiryS/relais/releases).

- **Windows**: run `Relais-<version>-installation.exe`. The installer isn't signed, so Windows shows
  "Windows protected your PC": click "More info", then "Run anyway".
- **Linux**: make `Relais-<version>-x86_64.AppImage` executable (`chmod +x`), then run it.

Relais then keeps itself up to date.

## Privacy

- Your data stays on your PC, in the app's folder (`%APPDATA%` on Windows, `~/.config` on Linux). There's no
  Relais account and no usage statistics are sent.
- Your Steam API key and Epic sign-in are encrypted by Windows, or on Linux by your desktop's keyring
  (GNOME Keyring, KWallet). Without a keyring, Relais refuses to save them rather than storing them in plain
  text.
- Relais only contacts Steam and Epic services (accounts, stores, images, friends), Ubisoft's and Wikipedia's
  image servers (cover art), and relais.tawnygames.com to check for a new version.

## Build from source

You need [Node.js](https://nodejs.org) 24 or newer.

```sh
npm ci
npm run dev        # run the app with hot reload
npm test           # tests
npm run typecheck  # type checking
npm run build      # build into out/
```

To make a Windows installer: `npm run build`, then `npx electron-builder --win`. For the AppImage, on Linux:
`npm run build`, then `npx electron-builder --linux`. The `npm run dist` script publishes the official
releases and is set up for the maintainer's machine.

A copy you build yourself checks for updates on relais.tawnygames.com. If you publish your own version,
change `UPDATE_URL` in `src/main/index.ts`.

## Code layout

- `src/main/`: Electron's main process. Launcher readers (`platforms/`), Steam and Epic accounts (`steam/`,
  `epic/`), library, playtime, now playing, updates, Linux support (`linux.ts`).
- `src/preload/`: bridge between the interface and the main process.
- `src/renderer/`: React interface (desktop and TV mode).
- `src/shared/`: shared types, translations (`locales/en/`).
- `tests/`: Vitest tests.
- `docs/`: project notes in French: [specification](docs/CAHIER_DES_CHARGES.md),
  [technical log](docs/JOURNAL.md) for each version, [manual test checklist](docs/TESTS-V1.md).

The code, its comments and the docs are in French. Interface text goes through `t()` with the French text as
the key; every new string needs its translation in `src/shared/locales/en/`, which `tests/i18n.test.ts`
checks.

## Contributing

Relais is a personal project, shared as is. Bug reports and suggestions are welcome in the
[issues](https://github.com/ThiryS/relais/issues), with no promise of a quick reply.

## License

Relais is free software, released under the GNU General Public License, version 3 or any later version
(GPL-3.0-or-later). The full text is in [LICENSE](LICENSE).

Relais isn't affiliated with Valve, Epic Games, Blizzard or Ubisoft. Platform and game names belong to their
owners.
