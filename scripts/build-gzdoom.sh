#!/bin/bash
# Builds GZDoom g4.14.2 + ZMusic 1.3.0 from source (inside slmec-box) and installs them portably into vendor/gzdoom
# (RUNPATH $ORIGIN/lib, every non-system library bundled). Takes a while. Needs network (git clone) at build time only.
# Source paths are mapped to "src" so the binaries do not carry the builder's folder names.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/build/gzdoom-src"; PREFIX="$ROOT/build/gzdoom-prefix"
OUT="${VENDOR_DIR:-$ROOT/vendor}/gzdoom"
GZ_TAG=g4.14.2; ZM_TAG=1.3.0
if [ -x "$OUT/gzdoom" ] && [ "${FORCE:-}" != 1 ]; then echo "==> GZDoom already in $OUT (FORCE=1 rebuilds)"; exit 0; fi
mkdir -p "$SRC" "$PREFIX"
MAP="-ffile-prefix-map=$SRC=src -ffile-prefix-map=$ROOT=."

fetch() { # name url tag
  [ -d "$SRC/$1/.git" ] || git clone --depth 1 --branch "$3" "$2" "$SRC/$1"
  git -C "$SRC/$1" checkout -f "$3"
}

echo "==> ZMusic $ZM_TAG"
fetch zmusic https://github.com/ZDoom/ZMusic "$ZM_TAG"
cmake -S "$SRC/zmusic" -B "$SRC/zmusic/b" -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$PREFIX" \
  -DCMAKE_C_FLAGS="$MAP" -DCMAKE_CXX_FLAGS="$MAP"
cmake --build "$SRC/zmusic/b" && cmake --install "$SRC/zmusic/b"

echo "==> GZDoom $GZ_TAG"
fetch gzdoom https://github.com/ZDoom/gzdoom "$GZ_TAG"
rm -rf "$SRC/gzdoom/b"
cmake -S "$SRC/gzdoom" -B "$SRC/gzdoom/b" -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DNO_GTK=ON -DCMAKE_PREFIX_PATH="$PREFIX" -DZMUSIC_INCLUDE_DIR="$PREFIX/include" \
  -DZMUSIC_LIBRARIES="$PREFIX/lib/libzmusic.so" -DDYN_OPENAL=ON -DDYN_SNDFILE=ON -DDYN_MPG123=ON \
  -DCMAKE_C_FLAGS="$MAP" -DCMAKE_CXX_FLAGS="$MAP"
cmake --build "$SRC/gzdoom/b"

# --- install portable ---
B="$SRC/gzdoom/b"
rm -rf "$OUT"; mkdir -p "$OUT/lib"
install -m755 "$B/gzdoom" "$OUT/gzdoom"
install -m644 "$B"/*.pk3 "$OUT/"
[ -d "$B/soundfonts" ] && cp -r "$B/soundfonts" "$OUT/"
[ -d "$B/fm_banks" ]  && cp -r "$B/fm_banks" "$OUT/"
echo "$GZ_TAG" > "$OUT/VERSION"

# bundle non-system shared libs (incl. ones GZDoom dlopens at runtime)
SKIP='linux-vdso|ld-linux|/libc\.|/libm\.|/libdl|/libpthread|/librt|/libutil|libstdc\+\+|libgcc_s|libGL|libEGL|libvulkan|libX|libxcb|libwayland|libdrm|libgbm|libasound|libpulse|libjack|libsystemd|libdbus'
collect() { ldd "$1" 2>/dev/null | awk '/=> \//{print $3}' | grep -Ev "$SKIP" || true; }
declare -A seen
queue=("$OUT/gzdoom" "$PREFIX/lib/libzmusic.so")
for dl in libopenal.so.1 libsndfile.so.1 libmpg123.so.0 libfluidsynth.so.3; do
  p=$(ldconfig -p | awk -v n="$dl" '$1==n{print $NF; exit}'); [ -n "$p" ] && queue+=("$p")
done
while [ ${#queue[@]} -gt 0 ]; do
  f="${queue[0]}"; queue=("${queue[@]:1}")
  case "$f" in "$OUT"/*) ;; *) [ -n "${seen[$f]:-}" ] && continue; seen[$f]=1; cp -L "$f" "$OUT/lib/";; esac
  while read -r d; do [ -n "$d" ] && [ -z "${seen[$d]:-}" ] && queue+=("$d"); done < <(collect "$f")
done
cp -L "$PREFIX/lib/libzmusic.so"* "$OUT/lib/" 2>/dev/null || true
for l in "$OUT"/lib/*.so*; do patchelf --set-rpath '$ORIGIN' "$l" 2>/dev/null || true; done
patchelf --set-rpath '$ORIGIN/lib' "$OUT/gzdoom"
if grep -rlaE '/home/' "$OUT/gzdoom" "$OUT"/lib/libzmusic* >/dev/null 2>&1; then echo "WARNING: a /home path is still embedded in the GZDoom build" >&2; fi
echo "==> installed to $OUT ($(du -sh "$OUT" | cut -f1))"
