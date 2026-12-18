#!/bin/sh
# Builds the libretro N-API addon -> vendor/emu/libretro.node. Run inside slmec-box (after npm install): ./run.sh sh scripts/build-addon.sh
set -e
cd "$(dirname "$0")/.."
mkdir -p vendor/emu
g++ -std=c++17 -O2 -fPIC -shared -DNAPI_VERSION=8 -DNAPI_CPP_EXCEPTIONS \
	-Inode_modules/node-api-headers/include -Inode_modules/node-addon-api -Isrc/emu/addon \
	src/emu/addon/libretro_addon.cc -o vendor/emu/libretro.node -ldl
echo "built vendor/emu/libretro.node"
