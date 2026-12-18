#!/bin/bash
# Downloads the third-party tools SLMEC bundles into vendor/ (ffmpeg, mpv, libretro cores, controls AppImage) and checks them.
# Build time only: the finished app never talks to a network. Safe to re-run: what is already there is kept (FORCE=1 refetches).
# GZDoom: scripts/build-gzdoom.sh. libretro.node: scripts/build-addon.sh.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
V="${VENDOR_DIR:-$ROOT/vendor}"; TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
mkdir -p "$V"
get() { curl -fL --retry 3 -sS -o "$2" "$1"; }
check() { echo "$2  $1" | sha256sum -c --quiet - || { echo "CHECKSUM MISMATCH for $1 (expected $2). Not using it." >&2; exit 1; }; }
want() { [ "${FORCE:-}" = 1 ] || [ ! -e "$1" ]; }

# --- ffmpeg + ffprobe: static build 7.0.2 (johnvansickle.com, GPLv3). Pinned; if the site moves to a newer release this stops with a mismatch. ---
if want "$V/ffmpeg/ffprobe"; then
  echo "==> ffmpeg 7.0.2"
  get https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz "$TMP/ff.tar.xz"
  check "$TMP/ff.tar.xz" abda8d77ce8309141f83ab8edf0596834087c52467f6badf376a6a2a4c87cf67
  mkdir -p "$V/ffmpeg" && tar -xJf "$TMP/ff.tar.xz" -C "$V/ffmpeg" --strip-components=1 --wildcards '*/ffmpeg' '*/ffprobe' '*/GPLv3.txt' '*/readme.txt'
fi

# --- mpv 0.42.0: pkgforge-dev/mpv-AppImage, extracted. Its network hooks (yt-dlp download, self-updater) are DELETED: the app must stay offline. ---
if want "$V/mpv/app/AppRun"; then
  echo "==> mpv 0.42.0"
  TAG='v0.42.0%402026-12-11_1797008334'
  get "https://github.com/pkgforge-dev/mpv-AppImage/releases/download/$TAG/mpv-v0.42.0-anylinux-x86_64.AppImage" "$TMP/mpv.AppImage"
  check "$TMP/mpv.AppImage" 837b501955a2717e58cdf1575b2e488badd0935f35abcfd98607d6b33df0cf36
  chmod +x "$TMP/mpv.AppImage"; (cd "$TMP" && ./mpv.AppImage --appimage-extract >/dev/null)
  rm -rf "$V/mpv/app"; mkdir -p "$V/mpv"; mv "$(readlink -f "$TMP/squashfs-root")" "$V/mpv/app"
  find "$V/mpv/app" \( -name '*get-yt-dlp*' -o -name '*self-updater*' \) -delete
  if find "$V/mpv/app" \( -iname '*updater*' -o -iname '*get-yt-dlp*' \) | grep -q .; then echo "mpv still has an updater hook" >&2; exit 1; fi
fi

# --- libretro cores: latest nightly from buildbot.libretro.com. They publish no checksums, so this is trust-on-first-use: we record them. ---
CORES="bsnes clownmdemu fceumm gambatte gearboy gearsystem genesis_plus_gx gpsp handy hatari mednafen_lynx mednafen_ngp mednafen_pce_fast mednafen_pce mednafen_supergrafx mednafen_vb mednafen_wswan mgba mupen64plus_next nestopia parallel_n64 picodrive pokemini potator quicknes race smsplus snes9x2010 snes9x vbam virtualjaguar"
mkdir -p "$V/cores"
for c in $CORES; do
  want "$V/cores/${c}_libretro.so" || continue
  echo "==> core $c"
  get "https://buildbot.libretro.com/nightly/linux/x86_64/latest/${c}_libretro.so.zip" "$TMP/$c.zip"
  unzip -oq "$TMP/$c.zip" "${c}_libretro.so" -d "$V/cores"
done
(cd "$V/cores" && sha256sum ./*_libretro.so | sed 's|\./||' > ../cores.sha256)

# --- controls (SC Controller fork by this project's author), release 1.0.2, pinned ---
if want "$V/controls/controls.AppImage"; then
  echo "==> controls 1.0.2"
  get https://github.com/catastrophic-impact/sc-controller-updated/releases/download/1.0.2/SC-Controller-updated-1.0.2-x86_64.AppImage "$TMP/c.AppImage"
  check "$TMP/c.AppImage" 5f6c2dd839a78b96bea4015c6e3ec67b4c5a6ee776a17954af660b672e10f44e
  mkdir -p "$V/controls"; install -m755 "$TMP/c.AppImage" "$V/controls/controls.AppImage"
  echo "5f6c2dd839a78b96bea4015c6e3ec67b4c5a6ee776a17954af660b672e10f44e  vendor/controls/controls.AppImage" > "$V/controls/controls.sha256"
fi
echo "==> vendor ready in $V (still needed: scripts/build-addon.sh, scripts/build-gzdoom.sh)"
