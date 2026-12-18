# SLMEC - Simple Local Media Entertainment Center

One fullscreen app for an offline media PC (Linux x86_64, AppImage). A Kodi-like sidebar with one tab per kind of media, driven by keyboard, mouse or gamepad.
It never talks to a network: no telemetry, no online metadata, no cover-art downloads. All art is generated or taken from your own files.

## Tabs
- **Movies & Shows**: browse your folders like a file explorer, as a list or as tiles. Preview images are frames taken from your own videos (never the intro or the credits) and saved next to the app. Custom views, details page, playback in mpv.
- **Music**: the SLMP player (visualizers, playlists) inside the app.
- **Emulation**: browse ROM folders, per-system emulator (libretro core) choice, built-in player with gamepad support.
- **DOOM**: GZDoom launcher for your WADs and mods.
- **Controls**: Steam Controller / Steam Deck pad setup (a bundled SC Controller fork).

Your media, ROMs and WADs are only ever read, never changed. Nothing is included: bring your own files (and BIOS files where a system needs one).

## Build a portable AppImage
Needs [distrobox](https://distrobox.it) with podman or docker, and internet **for the build only**.

    git clone https://github.com/catastrophic-impact/slmec.git
    cd slmec
    ./install.sh

`install.sh` creates an Ubuntu 22.04 distrobox called `slmec-box` (its home is `~/boxes/slmec-box`, so your own home stays clean), installs the build tools there, downloads the bundled tools
(ffmpeg, mpv, libretro cores, controls) with checksums where upstream allows, builds GZDoom from source (this takes a while) and builds the AppImage into `portable/`.
Re-running skips finished steps.

## Run
Start the AppImage from `portable/`. Everything it writes (settings, library, preview images, logs, emulator and DOOM data) goes into a `config/` folder next to the AppImage, never into `~/.config`.
Copy the AppImage plus its `config/` folder to move your setup.

Keys: arrows / Enter / Esc, `V` list or tiles, `A` or right-click for the item menu, `F11` window or fullscreen, `Ctrl+Q` quit. Gamepad: d-pad, A / B, Y item menu, Select list or tiles, LB / RB switch views.

## Third-party software and licenses
SLMEC is GPL-3.0-or-later (see `LICENSE`). It bundles or downloads other projects under their own licenses: see `THIRD-PARTY.md`.
