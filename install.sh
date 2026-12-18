#!/bin/bash
# Builds a portable SLMEC AppImage into ./portable/ (needs distrobox + podman or docker, and internet for the BUILD only;
# the finished app never uses a network). Everything is built inside a distrobox named slmec-box (Ubuntu 22.04) with its own
# fake home at ~/boxes/slmec-box, so your real home and system stay clean. Re-run any time: finished steps are skipped.
set -euo pipefail
cd "$(dirname "$0")"; ROOT="$PWD"
BOX="${SLMEC_BOX:-slmec-box}"; BOXHOME="$HOME/boxes/$BOX"
HOST=""
if ! command -v distrobox >/dev/null 2>&1; then
  if command -v flatpak-spawn >/dev/null 2>&1; then HOST="flatpak-spawn --host"
  else echo "distrobox is not installed. Install distrobox (and podman or docker) first: https://distrobox.it" >&2; exit 1; fi
fi
if ! $HOST distrobox list 2>/dev/null | grep -qw "$BOX"; then
  echo "==> creating box $BOX (home $BOXHOME)"
  mkdir -p "$BOXHOME"
  $HOST distrobox create --yes --name "$BOX" --image docker.io/library/ubuntu:22.04 --home "$BOXHOME"
fi
if [ ! -e "$BOXHOME/.slmec-provisioned" ]; then
  echo "==> installing build tools in the box (once, needs sudo inside the box)"
  $HOST distrobox enter "$BOX" -- bash "$ROOT/scripts/setup-box.sh"
  touch "$BOXHOME/.slmec-provisioned"
fi
$HOST distrobox enter "$BOX" -- bash "$ROOT/scripts/build-in-box.sh"
echo
echo "Your portable build is in: $ROOT/portable/"
echo "Run it from there: its config/ folder is created next to the AppImage."
