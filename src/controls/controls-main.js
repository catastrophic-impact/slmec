// Controls tab (main process): starts/stops the bundled "SC Controller (updated)" fork (GPLv2, its own GTK window) so Steam Controller / Steam Deck
// pads work without Steam. It is a separate program: we only launch it, with its config kept next to our own (config/controls).
// Closing its window stops its daemon (the fork's rule), so keep the window open while playing.
const { ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

function register({ configDir, vendorDir }) {
  const exe = path.join(vendorDir, 'controls', 'controls.AppImage');
  const cfg = path.join(configDir, 'controls');
  let child = null, lastError = '';
  const alive = () => !!child && child.exitCode === null && child.signalCode === null;

  ipcMain.handle('controls:status', () => ({ available: fs.existsSync(exe), running: alive(), error: lastError }));
  ipcMain.handle('controls:launch', () => {
    if (alive()) return { ok: true };
    if (!fs.existsSync(exe)) return { error: 'The controller program is missing from this app.' };
    lastError = '';
    fs.mkdirSync(cfg, { recursive: true });
    const env = { ...process.env, SCC_CONFIG_DIR: cfg, APPIMAGE_EXTRACT_AND_RUN: '1' }; // extract-and-run: no FUSE needed on the user's system
    for (const k of ['APPIMAGE', 'APPDIR', 'ARGV0', 'OWD']) delete env[k];
    try { fs.chmodSync(exe, 0o755); } catch { /* read-only install: it is already executable */ }
    const log = fs.openSync(path.join(cfg, 'last-run.log'), 'w');
    child = spawn(exe, [], { env, stdio: ['ignore', log, log], detached: true }); // own process group so Stop can end the window AND its daemon
    const me = child;
    me.on('error', (e) => { lastError = String(e.message || e); });
    me.on('exit', (code, sig) => { if (code && !sig) lastError = `The controller program stopped (exit code ${code}).`; try { fs.closeSync(log); } catch { /* closed */ } });
    return { ok: true };
  });
  const stop = () => { if (alive()) { try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child.kill('SIGTERM'); } catch { /* gone */ } } } };
  ipcMain.handle('controls:stop', () => { stop(); return { ok: true }; });
  return { stop };
}

module.exports = { register };
