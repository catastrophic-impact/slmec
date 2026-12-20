// SLMEC - Simple Local Media Entertainment Center
// SPDX-License-Identifier: GPL-3.0-or-later
const { app, BrowserWindow, WebContentsView, ipcMain, Menu, session, dialog, nativeImage } = require('electron');
const { Store } = require('./store');
const { Explorer, VIDEO_EXTS, ROM_EXTS } = require('./explorer');
const { makeTools } = require('./tools');
const { Thumbs } = require('./thumbs');
const { FolderArt } = require('./folderart');
const { Scanner } = require('./scan');
const music = require('./music/music-main');
const emu = require('./emu/emu-main');
const doom = require('./doom/doom-main');
const controls = require('./controls/controls-main');
const { coreFor, familyById } = require('./systems-data');
const path = require('node:path');
const fs = require('node:fs');

// All data lives in config/ next to the AppImage (dev: project folder). Never ~/.config.
const baseDir = !app.isPackaged ? process.cwd()
  : process.env.APPIMAGE ? path.dirname(process.env.APPIMAGE) : path.dirname(process.execPath);
const configDir = (!app.isPackaged && process.env.SLMEC_CONFIG_DIR) || path.join(baseDir, 'config'); // env override: dev tests only
fs.mkdirSync(configDir, { recursive: true });
const configFile = path.join(configDir, 'slmec.json');

// An AppImage cannot ship a setuid chrome-sandbox. The app only loads its own local pages and is offline.
app.commandLine.appendSwitch('no-sandbox');
// Some PCs have a broken /dev/shm (renderer FATAL "Creating shared memory ... failed" when a page paints file rows): use /tmp instead.
app.commandLine.appendSwitch('disable-dev-shm-usage');
// Chromium's own log (FATAL lines etc.) goes to a file next to the app, so a crash can be diagnosed without a terminal.
try { fs.rmSync(path.join(configDir, 'chromium.log'), { force: true }); fs.rmSync(path.join(configDir, 'slmec.log.old'), { force: true }); if (fs.existsSync(path.join(configDir, 'slmec.log'))) fs.renameSync(path.join(configDir, 'slmec.log'), path.join(configDir, 'slmec.log.old')); } catch {}
app.commandLine.appendSwitch('enable-logging', 'file');
app.commandLine.appendSwitch('log-file', path.join(configDir, 'chromium.log'));

// Offline: black-hole proxy so Chromium cannot reach any network (localhost bypasses proxies). Same as SLMP.
app.commandLine.appendSwitch('proxy-server', 'socks5://127.0.0.1:1');
app.setPath('userData', path.join(configDir, 'electron'));
Menu.setApplicationMenu(null);

// Diagnostics: config/slmec.log (local only, trimmed at 256 KB) records crashes, hangs and the folders opened, to find "black screen" reports.
const logFile = path.join(configDir, 'slmec.log');
function log(...a) {
  try {
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 262144) fs.renameSync(logFile, logFile + '.old');
    fs.appendFileSync(logFile, `${new Date().toISOString()} ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`);
  } catch {}
}
process.on('uncaughtException', (e) => log('uncaughtException', String(e && e.stack || e)));
app.on('child-process-gone', (_e, d) => log('child-process-gone', d));
function sysState() {
  const o = {};
  try { const m = process.getSystemMemoryInfo(); o.memKB = { total: m.total, free: m.free, available: m.available }; } catch {}
  for (const d of ['/dev/shm', '/tmp']) { try { const s = fs.statfsSync(d); o[d] = { freeMB: Math.round(s.bavail * s.bsize / 1048576), totalMB: Math.round(s.blocks * s.bsize / 1048576) }; const st = fs.statSync(d); o[d].mode = (st.mode & 0o7777).toString(8); o[d].uid = st.uid; } catch (e) { o[d] = String(e.code || e); } }
  try { o.shmFiles = fs.readdirSync('/dev/shm').length; } catch {}
  try { o.openFds = fs.readdirSync('/proc/self/fd').length; } catch {}
  return o;
}
let lastList = '';
app.on('render-process-gone', (_e, _wc, d) => log('render-process-gone', d, { lastList }, sysState()));
log('start', sysState(), { version: app.getVersion(), electron: process.versions.electron, argv: process.argv.slice(1) });
const TABS = ['movies', 'music', 'emulation', 'doom', 'controls'];
let controlsApi = null;
const defaults = { lastTab: 'movies', tabOrder: TABS, videoExtensions: VIDEO_EXTS, romExtensions: ROM_EXTS };
let settings = { ...defaults };
try { settings = { ...defaults, ...JSON.parse(fs.readFileSync(configFile, 'utf8')) }; } catch {}
const saveSettings = () => {
  const tmp = configFile + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2));
  fs.renameSync(tmp, configFile);
};

let win;
// F11 fullscreen and Ctrl+Q quit work from the shell page and from any tab view
function globalKeys(e, input) {
  if (input.type !== 'keyDown') return;
  if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  if (input.control && input.key.toLowerCase() === 'q') app.quit();
}

// ---- Music tab: SLMP page in its own WebContentsView over the content area (sidebar stays the shell's) ----
const SIDEBAR_W = 260; // keep in sync with #sidebar width in styles.css
let musicView = null;
function musicBounds() { const [w, h] = win.getContentSize(); return { x: SIDEBAR_W, y: 0, width: Math.max(0, w - SIDEBAR_W), height: h }; }
function ensureMusicView() {
  if (musicView) return musicView;
  musicView = new WebContentsView({ webPreferences: { preload: music.preloadPath, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false } });
  win.contentView.addChildView(musicView);
  musicView.webContents.on('before-input-event', (e, input) => {
    globalKeys(e, input);
    if (input.type === 'keyDown' && input.control && input.key === 'ArrowLeft') { toSidebar(); e.preventDefault(); }
  });
  musicView.webContents.on('will-navigate', (e) => e.preventDefault());
  musicView.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  musicView.webContents.loadFile(path.join(__dirname, 'music', 'index.html'));
  return musicView;
}
function toSidebar() { if (!win || win.isDestroyed()) return; win.webContents.focus(); win.webContents.send('zone:sidebar'); }
ipcMain.handle('tab:show', (_e, id) => {
  if (id === 'music') { ensureMusicView().setBounds(musicBounds()); musicView.setVisible(true); }
  else if (musicView) { musicView.setVisible(false); win.webContents.focus(); }
});
ipcMain.handle('tab:focus-content', (_e, id) => { if (id === 'music' && musicView) musicView.webContents.focus(); });

function createWindow() {
  const windowed = process.argv.includes('--windowed') || settings.fullscreen === false;
  win = new BrowserWindow({
    width: 1280, height: 720, backgroundColor: '#0d0f14', autoHideMenuBar: true,
    fullscreen: !windowed, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  win.once('ready-to-show', () => { if (windowed) win.maximize(); win.show(); });
  const fsChanged = (v) => { if (!win || win.isDestroyed()) return; win.webContents.send('window:fullscreen', v); if (settings.fullscreen !== v && !process.argv.includes('--windowed')) { settings.fullscreen = v; saveSettings(); } };
  // The window manager resizes the window (taskbar hidden/shown) after the event; repaint + relayout so no black strip stays
  const refresh = (tag) => {
    for (const ms of [0, 150, 500, 1200]) setTimeout(() => {
      if (!win || win.isDestroyed()) return;
      if (ms === 0 || ms === 1200) log('fs-refresh', tag, ms, win.getBounds(), win.getContentSize());
      win.webContents.invalidate();
      if (musicView) { if (musicView.getVisible()) musicView.setBounds(musicBounds()); musicView.webContents.invalidate(); }
    }, ms);
  };
  win.on('enter-full-screen', () => { fsChanged(true); refresh('enter'); });
  win.on('leave-full-screen', () => { fsChanged(false); refresh('leave'); });
  win.webContents.on('did-finish-load', () => { try { log('gpu', app.getGPUFeatureStatus()); } catch {} app.getGPUInfo('basic').then((i) => log('gpuinfo', i && i.gpuDevice ? i.gpuDevice.map((g) => ({ v: g.vendorId, d: g.deviceId, drv: g.driverVendor })) : i)).catch(() => {}); });
  win.on('unresponsive', () => log('window unresponsive'));
  win.on('responsive', () => log('window responsive again'));
  win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) log('shell console error', String(e.message).slice(0, 300)); });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('before-input-event', globalKeys);
  win.on('resize', () => { if (musicView && musicView.getVisible()) musicView.setBounds(musicBounds()); });
  win.loadFile(path.join(__dirname, 'index.html'));
  // Dev-only UI test hook: SLMEC_TEST=<module exporting async (win) => ...>. Ignored in packaged builds.
  if (!app.isPackaged && process.env.SLMEC_TEST) {
    win.webContents.once('did-finish-load', async () => {
      try { await require(path.resolve(process.env.SLMEC_TEST))(win); } catch (e) { console.log('TEST ERROR', e && e.stack || e); }
      app.exit(0);
    });
  }
}

ipcMain.handle('window:toggle', () => { if (!win) return false; win.setFullScreen(!win.isFullScreen()); return !win.isFullScreen(); });
ipcMain.handle('window:state', () => !!win && win.isFullScreen());
ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:set', (_e, patch) => {
  if (patch && TABS.includes(patch.lastTab)) settings.lastTab = patch.lastTab;
  const o = patch && patch.tabOrder;
  if (Array.isArray(o) && o.length === TABS.length && TABS.every((t) => o.includes(t))) settings.tabOrder = o;
  const ec = patch && patch.emuCore; // { path, fid, core }: remember the emulator chosen for a game (and as that system's default)
  if (ec && typeof ec.path === 'string' && explorer.isAllowedFile('emulation', ec.path) && coreFor(ec.fid, ec.core) && coreFor(ec.fid, ec.core).id === ec.core) {
    settings.emuCores = settings.emuCores || { byPath: {}, bySystem: {} };
    settings.emuCores.byPath[ec.path] = ec.core; settings.emuCores.bySystem[ec.fid] = ec.core;
  }
  const es = patch && patch.emuSystem; // { path, fid }: the user's system pick for a folder; fid = family id | 'none' | null (back to automatic)
  if (es && typeof es.path === 'string' && explorer.isAllowedItem('emulation', es.path) && fs.statSync(es.path).isDirectory()
      && (es.fid == null || es.fid === 'none' || familyById(es.fid))) {
    settings.emuSystems = settings.emuSystems || {};
    if (es.fid == null) delete settings.emuSystems[es.path]; else settings.emuSystems[es.path] = es.fid;
  }
  saveSettings();
  return settings;
});
// ---- Libraries: live file explorer per kind ('movies' | 'emulation'); only locations and custom views are stored (config/library.json) ----
let store, explorer;
const send = (ch, p) => { if (win && !win.isDestroyed()) win.webContents.send(ch, p); };
const extsFor = (kind) => (kind === 'movies' ? settings.videoExtensions : settings.romExtensions).map((e) => String(e).toLowerCase());
ipcMain.handle('lib:locations', (_e, kind) => store.locations(kind));
ipcMain.handle('lib:list', async (_e, kind, dir) => {
  const t0 = Date.now(); log('lib:list begin', kind, String(dir));
  try { const r = await explorer.listAsync(kind, String(dir)); lastList = String(dir); log('lib:list ok', r.length, 'rows', Date.now() - t0, 'ms', { names: r.slice(0, 300).map((x) => x.name) }); return r; }
  catch (e) { log('lib:list error', String(e && e.message)); throw e; }
});
ipcMain.handle('lib:size', (_e, kind, p) => explorer.fileSize(kind, String(p)).catch(() => 0));
ipcMain.handle('lib:add', (_e, kind, p) => { store.addLocation(kind, String(p)); return store.locations(kind); });
ipcMain.handle('lib:pick', async (_e, kind) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  store.addLocation(kind, r.filePaths[0]); return store.locations(kind);
});
ipcMain.handle('lib:remove', (_e, kind, p) => { store.removeLocation(kind, String(p)); return store.locations(kind); });
ipcMain.handle('views:list', (_e, kind) => store.views(kind));
ipcMain.handle('views:create', (_e, kind, name) => store.createView(kind, name));
ipcMain.handle('views:delete', (_e, kind, id) => { store.deleteView(kind, id); return store.views(kind); });
ipcMain.handle('views:items', (_e, kind, id) => explorer.viewRows(kind, id));
ipcMain.handle('views:add', (_e, kind, id, p) => {
  if (!explorer.isAllowedItem(kind, String(p))) throw new Error('Not in the library');
  store.addToView(kind, id, String(p));
});
ipcMain.handle('views:remove', (_e, kind, id, p) => store.removeFromView(kind, id, String(p)));

// ---- Video details and playback (bundled ffprobe/ffmpeg/mpv in vendor/) ----
const vendorDir = app.isPackaged ? path.join(process.resourcesPath, 'vendor') : path.join(baseDir, 'vendor');
const tools = makeTools(vendorDir, path.join(configDir, 'mpv'));
const thumbs = new Thumbs(configDir, tools);
let player = null, scanner = null;
// Only video files inside a configured Movies location may be probed or played.
const known = (p) => explorer.isAllowedFile('movies', String(p));
// Folder images (tile view): bundled pixel art + the user's own pictures in config/folder-art/; one pick per folder inside a Movies location.
const folderArt = new FolderArt(configDir, path.join(__dirname, 'art', 'folders'));
const isMovieFolder = (p) => { try { return !!explorer.rootOf('movies', String(p)) && fs.statSync(String(p)).isDirectory(); } catch { return false; } };
ipcMain.handle('art:themes', () => folderArt.themes());
ipcMain.handle('art:map', () => folderArt.get());
ipcMain.handle('art:image', (_e, id) => {
  const f = folderArt.file_(id); if (!f) return null;
  if (folderArt.isUser(id)) { try { const im = nativeImage.createFromPath(f); if (!im.isEmpty()) return 'data:image/jpeg;base64,' + im.resize({ width: 480 }).toJPEG(85).toString('base64'); } catch { /* fall through */ } return null; }
  return 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
});
ipcMain.handle('art:set', (_e, p, id, text) => { if (!isMovieFolder(p)) throw new Error('Unknown folder'); folderArt.set(String(p), id == null ? null : String(id), text); return true; });
ipcMain.handle('video:info', async (_e, p) => {
  if (!known(p)) throw new Error('Unknown file');
  const st = fs.statSync(p); const mt = Math.floor(st.mtimeMs);
  let info = store.getProbe(p, st.size, mt);
  if (!info) { info = await tools.probe(p); store.setProbe(p, st.size, mt, info); }
  return { ...info, size: st.size };
});
async function durationOf(p, hint) {
  if (hint > 0) return hint;
  const st = fs.statSync(p), mt = Math.floor(st.mtimeMs);
  let info = store.getProbe(p, st.size, mt);
  if (!info) { try { info = await tools.probe(p); store.setProbe(p, st.size, mt, info); } catch { return 0; } }
  return info.duration || 0;
}
const asUrl = (f) => (f ? 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64') : null);
// Details page and right-click refresh: the saved image (made now if missing); force = new random frame.
ipcMain.handle('video:frame', async (_e, p, duration, force) => {
  if (!known(p)) throw new Error('Unknown file');
  try { return asUrl(await thumbs.get(p, await durationOf(p, Number(duration) || 0), { force: force === true })); } catch { return null; }
});
// New preview image picker: 10 random frames (kept here until one is chosen), then the chosen one is saved.
let cands = null;
ipcMain.handle('video:candidates', async (_e, p) => {
  if (!known(p)) throw new Error('Unknown file');
  cands = null;
  try {
    const bufs = await thumbs.candidates(p, await durationOf(p, 0), 10); cands = { p, bufs };
    return bufs.map((b) => 'data:image/jpeg;base64,' + b.toString('base64'));
  } catch { return []; }
});
ipcMain.handle('video:choose', (_e, p, i) => {
  if (!known(p) || !cands || cands.p !== p || !cands.bufs[i]) return null;
  try { const b = cands.bufs[i]; thumbs.choose(p, b); cands = null; return 'data:image/jpeg;base64,' + b.toString('base64'); } catch { return null; }
});
// Tile view: the same image (made now if the scan has not reached it yet).
ipcMain.handle('video:thumb', async (_e, p) => {
  if (!known(p)) throw new Error('Unknown file');
  try {
    const st = fs.statSync(p); const c = thumbs.cached(p, st.size, Math.floor(st.mtimeMs));
    return asUrl(c || await thumbs.get(p, await durationOf(p, 0)));
  } catch { return null; }
});
ipcMain.handle('thumbs:rescan', () => { if (!scanner || scanner.running) return false; scanner.run({ manual: true }).catch(() => {}); return true; });
ipcMain.handle('thumbs:state', () => (scanner && scanner.last) || null);
ipcMain.handle('video:play', (_e, p) => {
  if (!known(p)) throw new Error('Unknown file');
  if (player && player.exitCode === null) return false; // one player at a time
  fs.mkdirSync(path.join(configDir, 'mpv'), { recursive: true });
  player = tools.play(p);
  player.on('exit', () => { send('video:ended'); if (win && !win.isDestroyed()) win.focus(); });
  player.on('error', () => send('video:ended'));
  return true;
});
ipcMain.handle('app:quit', () => app.quit());

app.whenReady().then(async () => {
  await music.start({ configDir, getView: () => musicView, getShellWin: () => win, toSidebar });
  music.registerIpc();
  store = new Store(configDir);
  explorer = new Explorer(store, extsFor);
  scanner = new Scanner({ thumbs, store, explorer, tools, onStatus: (o) => send('thumbs:status', o), isPaused: () => !!(player && player.exitCode === null) });
  if (!process.env.SLMEC_TEST) setTimeout(() => scanner.run().catch(() => {}), 4000); // startup scan, in the background
  session.defaultSession.setSpellCheckerEnabled(false);
  createWindow();
  doom.register({ getWin: () => win, configDir, vendorDir });
  controlsApi = controls.register({ configDir, vendorDir });
  emu.register({ getWin: () => win, explorer, configDir, vendorDir, globalKeys, getAssigned: () => settings.emuSystems || {} });
});
app.on('window-all-closed', () => { music.stop(); if (controlsApi) controlsApi.stop(); if (store) store.flush(); if (scanner) scanner.stop(); thumbs.save(); app.quit(); });
