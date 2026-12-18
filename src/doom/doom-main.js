// DOOM tab (main process): scans the user's DOOM folder (read-only) and runs the bundled portable GZDoom in its own window.
// Everything GZDoom writes (config, saves, screenshots, log) goes to <config>/doom, never to the user's home.
const { ipcMain, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { Library } = require('./doom-lib');

function register({ getWin, configDir, vendorDir }) {
  const dir = path.join(configDir, 'doom');
  const settingsFile = path.join(dir, 'doom.json');
  const logFile = path.join(dir, 'last-run.log');
  const engineDir = path.join(vendorDir, 'gzdoom');
  let lib = null, running = false;

  const load = () => { try { const j = JSON.parse(fs.readFileSync(settingsFile, 'utf8')); return j && typeof j === 'object' ? j : {}; } catch { return {}; } };
  const save = (s) => { fs.mkdirSync(dir, { recursive: true }); const t = settingsFile + '.tmp'; fs.writeFileSync(t, JSON.stringify(s)); fs.renameSync(t, settingsFile); };
  const fail = (title, body) => ({ error: { title, body } });

  function state() {
    const settings = load();
    let version = '';
    try { version = fs.readFileSync(path.join(engineDir, 'VERSION'), 'utf8').trim(); } catch { /* none */ }
    if (!settings.root) return { root: '', iwads: [], addons: [], warnings: [], settings, version };
    lib = new Library(settings.root);
    lib.scan();
    return { root: settings.root, iwads: lib.iwads, addons: lib.addons, warnings: lib.warnings, settings, version };
  }

  function launch(sel) {
    if (running) return Promise.resolve({ busy: true });
    if (!lib) { const s = load(); if (!s.root) return Promise.resolve(fail('No DOOM folder', 'Choose your DOOM folder first.')); lib = new Library(s.root); lib.scan(); }
    const iw = lib.iwads.find((w) => w.file === sel.iwad);
    if (!iw) return Promise.resolve(fail('No game selected', 'Pick a game first.'));
    const exe = path.join(engineDir, 'gzdoom');
    if (!fs.existsSync(exe)) return Promise.resolve(fail('GZDoom engine missing', 'The GZDoom files are missing from this app.'));
    if (!fs.existsSync(iw.path)) return Promise.resolve(fail('Game file vanished', `${iw.path} no longer exists. Rescan.`));

    let args = ['-iwad', iw.path];
    const wads = [], dehs = [];
    if (iw.requires) { // e.g. Deathkings: hexen.wad is the IWAD, hexdd.wad loads on top of it
      const req = lib.iwads.find((w) => w.file.toLowerCase() === iw.requires);
      if (!req) return Promise.resolve(fail('Base game missing', `${iw.name} needs ${iw.requires} next to it.`));
      args = ['-iwad', req.path];
      wads.push(iw.path);
    }
    const keys = [sel.pack, ...(sel.mods || [])].filter(Boolean);
    const adds = keys.map((k) => lib.addons.find((a) => `${a.kind}/${a.rel}` === k)).filter(Boolean);
    const missing = [];
    for (const a of adds) {
      if (!fs.existsSync(a.path)) missing.push(a.path);
      else if (['deh', 'bex'].includes(path.extname(a.path).slice(1).toLowerCase())) dehs.push(a.path);
      else wads.push(a.path);
      dehs.push(...a.deh);
    }
    if (missing.length) return Promise.resolve(fail('Add-on file missing', `These files no longer exist (Rescan):\n${missing.join('\n')}`));
    if (wads.length) args.push('-file', ...wads);
    if (dehs.length) args.push('-deh', ...dehs);
    // -skill alone makes GZDoom skip the title screen, so only send it together with a map
    if (sel.map) args.push('-skill', String((sel.skill | 0) + 1), '+map', sel.map);
    const extra = String(sel.args || '').trim();
    if (extra) args.push(...extra.split(/\s+/));

    const home = path.join(dir, 'home');
    for (const d of [home, path.join(dir, 'xdg', 'config'), path.join(dir, 'xdg', 'data'), path.join(dir, 'xdg', 'cache'), path.join(dir, 'saves'), path.join(dir, 'screenshots')]) fs.mkdirSync(d, { recursive: true });
    const iwadDir = lib.iwadDir();
    const full = ['-config', path.join(dir, 'gzdoom.ini'), '-savedir', path.join(dir, 'saves'), '-shotdir', path.join(dir, 'screenshots'), ...(iwadDir ? ['-iwad-dir', iwadDir] : []), ...args];
    const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(dir, 'xdg', 'config'), XDG_DATA_HOME: path.join(dir, 'xdg', 'data'), XDG_CACHE_HOME: path.join(dir, 'xdg', 'cache') };
    for (const k of ['APPIMAGE', 'APPDIR', 'ARGV0', 'OWD']) delete env[k];

    const fd = fs.openSync(logFile, 'w');
    running = true;
    return new Promise((resolve) => {
      let done = false;
      const finish = (r) => { if (done) return; done = true; running = false; try { fs.closeSync(fd); } catch { /* closed */ } resolve(r); };
      let child;
      try { child = spawn(exe, full, { cwd: engineDir, env, stdio: ['ignore', fd, fd] }); } catch (e) { return finish(fail('Could not start GZDoom', String(e))); }
      child.on('error', (e) => finish(fail('Could not start GZDoom', String(e))));
      child.on('exit', (code, sig) => finish(result(code, sig)));
    });
  }

  function result(code, sig) {
    if (code === 0) return { ok: true };
    let log = ''; try { log = fs.readFileSync(logFile, 'utf8'); } catch { /* none */ }
    const tail = log.split('\n').slice(-25).join('\n');
    let hint = '';
    if (/Unknown IWAD|Cannot find|Could not open/.test(log)) hint = 'GZDoom could not find or open a file. Rescan and check the selected files exist.';
    else if (/Script error|Fatal|FATAL/.test(log)) hint = 'GZDoom hit a fatal error, usually a mod that does not fit this game or the other mods. Try fewer add-ons.';
    else if (sig) hint = `GZDoom crashed (${sig}).`;
    return fail(sig ? `GZDoom stopped (${sig})` : `GZDoom exited with code ${code}`, `${hint ? hint + '\n\n' : ''}Last output:\n\n${tail}`);
  }

  ipcMain.handle('doom:state', () => state());
  ipcMain.handle('doom:save', (_e, s) => { const cur = load(); save({ ...cur, iwad: String(s.iwad || ''), addons: (s.addons || []).map(String), skill: s.skill | 0, args: String(s.args || ''), map: String(s.map || '') }); });
  ipcMain.handle('doom:set-root', (_e, p) => {
    p = String(p || '').trim();
    let ok = false; try { ok = fs.statSync(p).isDirectory(); } catch { /* not there */ }
    if (!ok) return { error: 'That folder does not exist.' };
    save({ ...load(), root: path.resolve(p) });
    return { ok: true };
  });
  ipcMain.handle('doom:pick-root', async () => {
    const r = await dialog.showOpenDialog(getWin(), { title: 'Choose your DOOM folder', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    save({ ...load(), root: path.resolve(r.filePaths[0]) });
    return { ok: true };
  });
  ipcMain.handle('doom:launch', async (_e, sel) => { const r = await launch(sel); const w = getWin(); if (w && !w.isDestroyed()) w.webContents.focus(); return r; });
}

module.exports = { register };
