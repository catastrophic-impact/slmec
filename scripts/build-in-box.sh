#!/bin/bash
# Runs INSIDE the box (called by install.sh): fetch tools, build the addon and GZDoom, build the AppImage, copy it to portable/.
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/fetch-vendor.sh
npm install --no-audit --no-fund
sh scripts/build-addon.sh
bash scripts/build-gzdoom.sh
npm run build:linux
mkdir -p portable
cp -f dist/SLMEC-*-x86_64.AppImage portable/
echo "==> done: $(ls portable/*.AppImage)"
