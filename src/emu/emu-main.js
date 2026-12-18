// Game player host (main process): opens the player page as a full-window WebContentsView on top of the shell, and cleans up when it ends.
// The player page has Node access (it hosts the native libretro addon) but only ever loads local files; the app is offline.
const { WebContentsView, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { systemOfPath, coreFor } = require('../systems-data');

function register({ getWin, explorer, configDir, vendorDir, globalKeys, getAssigned }) {
  let view = null, session = null;
  const fullBounds = () => { const [w, h] = getWin().getContentSize(); return { x: 0, y: 0, width: w, height: h }; };

  function end(error) {
    if (!view) return;
    if (error) console.error('player ended with an error:', error);
    const win = getWin(), v = view, cache = session && session.cacheDir;
    view = null; session = null;
    try { win.contentView.removeChildView(v); v.webContents.close(); } catch { /* already gone */ }
    if (cache) fs.rm(cache, { recursive: true, force: true }, () => {});
    if (!win.isDestroyed()) { win.webContents.focus(); win.webContents.send('emu:ended', { error: error || '' }); }
  }

  ipcMain.handle('emu:play', (_e, romPath, coreId) => {
    if (view) return { error: 'A game is already running.' };
    romPath = String(romPath);
    if (!explorer.isAllowedFile('emulation', romPath)) return { error: 'That file is not in the library.' };
    const sys = systemOfPath(romPath, getAssigned()); // the user's folder picks first, then folder names
    if (!sys) return { error: 'Could not tell which system this game belongs to.' };
    const fid = sys.family.id, chosen = coreFor(fid, String(coreId || ''));
    if (!chosen) return { error: 'There is no emulator for this system yet.' };
    const core = chosen.id;
    const corePath = path.join(vendorDir, 'cores', `${core}_libretro.so`);
    const addonPath = path.join(vendorDir, 'emu', 'libretro.node');
    if (!fs.existsSync(corePath) || !fs.existsSync(addonPath)) return { error: 'The emulator files are missing from the app.' };
    const dirs = { saveDir: path.join(configDir, 'saves', fid), stateDir: path.join(configDir, 'states', fid), systemDir: path.join(configDir, 'system'),
      cacheDir: path.join(configDir, 'cache', 'roms', String(Date.now())) };
    for (const d of [dirs.saveDir, dirs.stateDir, dirs.systemDir]) fs.mkdirSync(d, { recursive: true });
    session = { title: path.basename(romPath).replace(/\.[^.]+$/, ''), romPath, familyId: fid, familyName: sys.family.code, coreName: core, coreOptions: chosen.options, corePath, addonPath, ...dirs };
    view = new WebContentsView({ webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false, spellcheck: false } });
    const win = getWin();
    win.contentView.addChildView(view);
    view.setBounds(fullBounds());
    const wc = view.webContents;
    wc.on('before-input-event', globalKeys);
    wc.on('will-navigate', (e) => e.preventDefault());
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('render-process-gone', () => end('The player crashed. This game or emulator core is not working.'));
    wc.loadFile(path.join(__dirname, 'index.html'));
    wc.focus();
    return { ok: true };
  });
  ipcMain.on('emu:session', (e) => { e.returnValue = view && e.sender === view.webContents ? session : null; });
  ipcMain.on('emu:quit', (e, err) => { if (view && e.sender === view.webContents) end(String(err || '')); });
  getWin().on('resize', () => { if (view) view.setBounds(fullBounds()); });
}

module.exports = { register };
