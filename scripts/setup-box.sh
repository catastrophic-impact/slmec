#!/bin/bash
# Provision slmec-box (ubuntu 22.04). Host: flatpak-spawn --host distrobox create --yes --name slmec-box \
#   --image docker.io/library/ubuntu:22.04 --home ~/boxes/slmec-box
# Then: distrobox enter slmec-box -- bash scripts/setup-box.sh
set -e
sudo apt-get update
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y build-essential curl ca-certificates xz-utils git python3 \
  libfuse2 fakeroot strace libpulse0 xvfb \
  libgtk-3-0 libnss3 libasound2 libgbm1 libxss1 libxtst6 libatk-bridge2.0-0 libdrm2 libxkbcommon0 libx11-xcb1 \
  unzip cmake ninja-build nasm pkg-config patchelf libsdl2-dev libopenal-dev libvpx-dev libgtk-3-dev zlib1g-dev libbz2-dev \
  libjpeg-dev libfluidsynth-dev libgme-dev libwebp-dev libglib2.0-dev libasound2-dev libmpg123-dev libsndfile1-dev libvulkan-dev
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y nodejs
node -v; npm -v
