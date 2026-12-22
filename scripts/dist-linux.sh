#!/usr/bin/env bash
# Construit l'AppImage Linux dans la distribution WSL « relais-linux » (Ubuntu, sur E:) et la dépose
# dans release/. Appelé par scripts/dist.mjs ; seul : wsl -d relais-linux -u testeur -- bash scripts/dist-linux.sh
# Le projet est copié dans le disque Linux de la distribution : node_modules y reste propre à Linux.
set -euo pipefail

SRC="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$HOME/relais-construction"

mkdir -p "$WORK"
# Copie du projet sans ce qui est propre à Windows ou reconstruit (dépendances, sorties, versions publiées).
tar -C "$SRC" --exclude=./node_modules --exclude=./out --exclude=./release --exclude=./.git -cf - . | tar -C "$WORK" -xf -
cd "$WORK"

# Dépendances installées une fois, puis seulement quand la liste change.
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.relais-installe ]; then
  npm ci --no-audit --no-fund
  touch node_modules/.relais-installe
fi

npx electron-vite build
rm -rf release
npx electron-builder --linux --publish never

VERSION="$(node -p "require('./package.json').version")"
cp "release/Relais-$VERSION-x86_64.AppImage" "$SRC/release/"
echo "AppImage : release/Relais-$VERSION-x86_64.AppImage"
