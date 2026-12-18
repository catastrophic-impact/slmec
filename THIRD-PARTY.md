# Third-party software

SLMEC itself is licensed GPL-3.0-or-later (`LICENSE`). This repository does not contain the binaries below; `install.sh` downloads or builds them for you.
They keep their own licenses. Where a license asks for source, the upstream source is at the links given.

| Component | Version | How it is obtained | License | Source |
|---|---|---|---|---|
| Electron | see `package-lock.json` | npm | MIT | https://github.com/electron/electron |
| electron-builder | see `package-lock.json` | npm (build only) | MIT | https://github.com/electron-userland/electron-builder |
| adm-zip, pixi.js | see `package-lock.json` | npm | MIT | https://github.com/cthackers/adm-zip , https://github.com/pixijs/pixijs |
| ffmpeg / ffprobe (static build) | 7.0.2 | johnvansickle.com, checksum pinned | GPLv3 | https://ffmpeg.org/ , build info on https://johnvansickle.com/ffmpeg/ |
| mpv (AppImage, extracted, network hooks removed) | 0.42.0 | pkgforge-dev/mpv-AppImage, checksum pinned | GPLv2+ / LGPL (see its bundled `share/licenses`) | https://github.com/mpv-player/mpv , https://github.com/pkgforge-dev/mpv-AppImage |
| GZDoom | g4.14.2 | built from source by `scripts/build-gzdoom.sh` | GPLv3 and the licenses listed in its repository | https://github.com/ZDoom/gzdoom |
| ZMusic | 1.3.0 | built from source | see its repository | https://github.com/ZDoom/ZMusic |
| SC Controller fork ("controls") | 1.0.2 | GitHub release of the fork, checksum pinned | GPLv2 | https://github.com/catastrophic-impact/sc-controller-updated |
| libretro cores (31) | latest nightly | buildbot.libretro.com (no published checksums; the hashes are recorded in `vendor/cores.sha256`) | vary per core: mostly GPL, some MPL/MIT/zlib/AGPL, and some with **non-commercial** terms (for example Snes9x, Genesis Plus GX, PicoDrive) | https://docs.libretro.com/ lists every core with its license and repository |
| libretro API header | - | included in `src/emu/addon/` | MIT | https://github.com/libretro/libretro-common |
| SLMP (music player code) | - | included in `src/music/` | GPL-3.0 (`src/music/LICENSE-SLMP`) | - |
| Inter font | - | included in `src/fonts/` | SIL OFL 1.1 (`src/fonts/OFL-Inter.txt`) | https://github.com/rsms/inter |
| Inter, JetBrains Mono, Noto Emoji, Noto Sans Symbols (music player fonts) | - | included in `src/music/fonts/` | SIL OFL 1.1 | https://github.com/rsms/inter , https://github.com/JetBrains/JetBrainsMono , https://github.com/googlefonts/noto-emoji , https://github.com/notofonts/symbols |

The bundled tools are used as separate programs (mpv, ffmpeg, GZDoom, controls) or as separately built libraries (the libretro cores); they are not modified by this project, apart from removing mpv's self-updater and yt-dlp download hooks so the app stays offline.
If you redistribute a built AppImage, you also redistribute these programs and must follow their license terms, including the non-commercial ones.
