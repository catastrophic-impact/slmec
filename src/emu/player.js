// SLMEC game player page: hosts a libretro core through the native addon (this page has Node access; it only ever loads local files and is
// offline). Frame pacing follows the display, audio follows the core. Menu: Esc / hold Start+Select. F3 = timing readout.
const { ipcRenderer } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const AdmZip = require('adm-zip');

const S = ipcRenderer.sendSync('emu:session'); // { title, romPath, familyId, familyName, coreName, corePath, addonPath, saveDir, stateDir, systemDir, cacheDir }
const { Core } = require(S.addonPath);

// libretro RetroPad ids
const B = 0, Y = 1, SELECT = 2, START = 3, UP = 4, DOWN = 5, LEFT = 6, RIGHT = 7, A = 8, X = 9, L = 10, R = 11, L2 = 12, R2 = 13, L3 = 14, R3 = 15;
// Keyboard defaults match RetroArch (X = A, Z = B, S = X, A = Y, Q/W = L/R, Enter = Start, Shift = Select)
const KEY_MAP = { ArrowUp: UP, ArrowDown: DOWN, ArrowLeft: LEFT, ArrowRight: RIGHT, KeyX: A, KeyZ: B, KeyS: X, KeyA: Y, KeyQ: L, KeyW: R, KeyE: L2, KeyR: R2,
  Enter: START, NumpadEnter: START, ShiftLeft: SELECT, ShiftRight: SELECT };
// Standard-mapping gamepad button index -> libretro id (by physical position)
const PAD_MAP = { 0: B, 1: A, 2: Y, 3: X, 4: L, 5: R, 6: L2, 7: R2, 8: SELECT, 9: START, 10: L3, 11: R3, 12: UP, 13: DOWN, 14: LEFT, 15: RIGHT };

const $ = (id) => document.getElementById(id);
const screen = $('screen'), ctx2d = screen.getContext('2d'), fpsEl = $('fps'), toastEl = $('toast'), menuEl = $('menu');
const base = path.basename(S.romPath).replace(/\.[^.]+$/, '');
const sramPath = path.join(S.saveDir, base + '.srm');
const statePath = (slot) => path.join(S.stateDir, `${base}.${slot}.state`);
const SCALES = ['fit', 'integer', 'stretch'];
const SCALE_LABEL = { fit: 'Fit (keep shape)', integer: 'Integer (sharp)', stretch: 'Stretch to window' };
const store = { get: (k, d) => localStorage.getItem('slmec.emu.' + k) ?? d, set: (k, v) => localStorage.setItem('slmec.emu.' + k, v) };

let core = null, coreFps = 60, coreAspect = 4 / 3, stepAcc = 0, lastTs = 0;
let scaleMode = SCALES.includes(store.get('scale')) ? store.get('scale') : 'fit';
let slot = Math.min(4, Math.max(1, Number(store.get('slot', 1)) || 1));
let actx = null, node = null, audioBuffered = 0;
let inMenu = false, menuSel = 0, comboSince = 0, needRelease = false, showFps = false, quitting = false;
const keys = new Set();
const stats = { frames: 0, steps: 0, runMs: 0, since: performance.now(), text: '' };

// ---------- helpers ----------
function toast(msg, ms = 1800) { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (toastEl.hidden = true), ms); }

function resolveRom() {
  if (!/\.zip$/i.test(S.romPath)) return S.romPath;
  const zip = new AdmZip(S.romPath);
  const entries = zip.getEntries().filter((e) => !e.isDirectory && !/\.(txt|nfo|png|jpe?g|diz|pdf|xml)$/i.test(e.entryName));
  if (!entries.length) throw new Error('The zip file contains no game');
  entries.sort((a, b) => b.header.size - a.header.size);
  const e = entries[0];
  if (e.header.size > 512 * 1024 * 1024) throw new Error('The game file is unreasonably large');
  fs.mkdirSync(S.cacheDir, { recursive: true });
  const out = path.join(S.cacheDir, path.basename(e.entryName));
  fs.writeFileSync(out, e.getData());
  return out;
}

async function startAudio(rate) {
  actx = new AudioContext({ sampleRate: Math.round(rate), latencyHint: 'interactive' });
  await actx.audioWorklet.addModule(pathToFileURL(path.join(__dirname, 'audio-worklet.js')).href);
  node = new AudioWorkletNode(actx, 'core-audio', { outputChannelCount: [2] });
  node.port.onmessage = (e) => { audioBuffered = e.data; };
  node.connect(actx.destination);
}

function layoutScreen() {
  const w = innerWidth, h = innerHeight, fw = screen.width || 1, fh = screen.height || 1;
  let bw = w, bh = h;
  if (scaleMode === 'fit') { if (w / h > coreAspect) bw = h * coreAspect; else bh = w / coreAspect; }
  else if (scaleMode === 'integer') {
    const k = Math.max(1, Math.floor(Math.min(w / (fh * coreAspect), h / fh)));
    bh = fh * k; bw = Math.round(bh * coreAspect);
    if (bw > w || bh > h) { bw = Math.min(w, bw); bh = Math.min(h, bh); }
  }
  screen.classList.toggle('pixel', scaleMode === 'integer');
  Object.assign(screen.style, { width: bw + 'px', height: bh + 'px', left: (w - bw) / 2 + 'px', top: (h - bh) / 2 + 'px' });
}
addEventListener('resize', layoutScreen);

// ---------- saving ----------
function saveSram() { try { if (core) core.saveSram(sramPath); } catch { /* best effort */ } }
function saveState() {
  const buf = core.saveState();
  if (!buf) { toast('This system cannot save states'); return; }
  fs.writeFileSync(statePath(slot), Buffer.from(buf));
  toast(`State saved to slot ${slot}`);
}
function loadState() {
  if (!fs.existsSync(statePath(slot))) { toast(`Slot ${slot} is empty`); return false; }
  const b = fs.readFileSync(statePath(slot));
  const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  if (core.loadState(ab)) { toast(`State loaded from slot ${slot}`); return true; }
  toast('Could not load that state'); return false;
}

// ---------- menu ----------
const MENU = [
  { label: 'Resume', act: () => closeMenu() },
  { label: 'Reset game', act: () => { core.reset(); closeMenu(); toast('Game reset'); } },
  { label: 'Save state', val: () => `slot ${slot}`, act: () => { saveState(); closeMenu(); }, slotAdjust: true },
  { label: 'Load state', val: () => `slot ${slot}${fs.existsSync(statePath(slot)) ? '' : ' (empty)'}`, act: () => { if (loadState()) closeMenu(); }, slotAdjust: true },
  { label: 'Screen', val: () => SCALE_LABEL[scaleMode], adjust: (d) => { scaleMode = SCALES[(SCALES.indexOf(scaleMode) + d + SCALES.length) % SCALES.length]; store.set('scale', scaleMode); layoutScreen(); } },
  { label: 'Quit game', act: () => quit() },
];
function drawMenu() {
  $('mtitle').textContent = S.title;
  const box = $('mitems'); box.innerHTML = '';
  MENU.forEach((m, i) => {
    const d = document.createElement('div'); d.className = 'mi' + (i === menuSel ? ' sel' : '');
    const l = document.createElement('span'); l.textContent = m.label; d.append(l);
    if (m.val) { const v = document.createElement('span'); v.className = 'val'; v.textContent = m.val(); d.append(v); }
    d.addEventListener('click', () => { menuSel = i; menuKey('Enter'); });
    box.append(d);
  });
}
function openMenu() { inMenu = true; menuSel = 0; needRelease = true; menuEl.hidden = false; drawMenu(); if (actx) actx.suspend(); saveSram(); }
function closeMenu() { inMenu = false; menuEl.hidden = true; keys.clear(); needRelease = true; if (actx) actx.resume(); lastTs = performance.now(); }
function menuKey(k) {
  const m = MENU[menuSel];
  if (k === 'ArrowDown') menuSel = (menuSel + 1) % MENU.length;
  else if (k === 'ArrowUp') menuSel = (menuSel - 1 + MENU.length) % MENU.length;
  else if (k === 'ArrowLeft' || k === 'ArrowRight') {
    const d = k === 'ArrowRight' ? 1 : -1;
    if (m.slotAdjust) { slot = ((slot - 1 + d + 4) % 4) + 1; store.set('slot', slot); }
    else if (m.adjust) m.adjust(d);
  } else if (k === 'Enter') { if (m.act) m.act(); else if (m.adjust) m.adjust(1); }
  else if (k === 'Escape') closeMenu();
  if (inMenu) drawMenu();
}

// ---------- input ----------
addEventListener('keydown', (e) => {
  if (e.code === 'F3') { showFps = !showFps; fpsEl.hidden = !showFps; return; }
  if (quitting) return;
  if (inMenu) { menuKey(e.code === 'NumpadEnter' ? 'Enter' : e.key === 'Enter' ? 'Enter' : e.key); e.preventDefault(); return; }
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Escape') openMenu();
  e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const padPrev = {};
const ANALOG = S.familyId === 'n64', ax = [0, 0, 0, 0];
function pollInput(now) {
  const held = new Array(16).fill(false);
  ax.fill(0);
  for (const code of keys) if (code in KEY_MAP) held[KEY_MAP[code]] = true;
  let any = false, combo = false;
  const edges = {};
  for (const gp of navigator.getGamepads()) {
    if (!gp) continue;
    const b = (i) => !!gp.buttons[i] && gp.buttons[i].pressed;
    for (const i in PAD_MAP) if (b(+i)) { held[PAD_MAP[i]] = true; any = true; }
    const [lx, ly, rx = 0, ry = 0] = gp.axes;
    if (ANALOG) { // N64: the sticks are real analog sticks (right stick = C buttons)
      const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
      ax[0] = dz(lx); ax[1] = dz(ly); ax[2] = dz(rx); ax[3] = dz(ry);
      if (ax.some((v) => v)) any = true;
    } else {
      if (lx < -0.5) { held[LEFT] = true; any = true; } if (lx > 0.5) { held[RIGHT] = true; any = true; }
      if (ly < -0.5) { held[UP] = true; any = true; } if (ly > 0.5) { held[DOWN] = true; any = true; }
    }
    if (b(8) && b(9)) combo = true;
    const cur = { up: b(12) || ly < -0.6, down: b(13) || ly > 0.6, left: b(14) || lx < -0.6, right: b(15) || lx > 0.6, a: b(0), b: b(1) };
    for (const k in cur) edges[k] = edges[k] || (cur[k] && !padPrev[k]);
    Object.assign(padPrev, cur);
  }
  if (needRelease && !any && !combo) needRelease = false;
  if (inMenu) {
    if (!needRelease) {
      if (edges.up) menuKey('ArrowUp'); if (edges.down) menuKey('ArrowDown');
      if (edges.left) menuKey('ArrowLeft'); if (edges.right) menuKey('ArrowRight');
      if (edges.a) menuKey('Enter'); if (edges.b) menuKey('Escape');
    }
    return;
  }
  // hold Start+Select for one second to open the menu
  if (combo && !needRelease) { if (!comboSince) comboSince = now; else if (now - comboSince > 1000) { comboSince = 0; openMenu(); return; } } else comboSince = 0;
  if (ANALOG) { // keyboard: arrows = left stick, I/J/K/L = right stick
    const k = (a, b) => (keys.has(a) ? -1 : 0) + (keys.has(b) ? 1 : 0);
    const kx = k('ArrowLeft', 'ArrowRight'), ky = k('ArrowUp', 'ArrowDown'), cx = k('KeyJ', 'KeyL'), cy = k('KeyI', 'KeyK');
    core.setAxis(0, 0, Math.round((kx || ax[0]) * 32767)); core.setAxis(0, 1, Math.round((ky || ax[1]) * 32767));
    core.setAxis(1, 0, Math.round((cx || ax[2]) * 32767)); core.setAxis(1, 1, Math.round((cy || ax[3]) * 32767));
    ax.fill(0);
  }
  for (let i = 0; i < 16; i++) core.setButton(i, held[i]);
}

// ---------- main loop ----------
function tick(ts) {
  if (quitting) return;
  requestAnimationFrame(tick);
  stats.frames++;
  pollInput(ts);
  if (inMenu) { lastTs = ts; return; }
  const delta = Math.min((ts - lastTs) / 1000, 0.1);
  lastTs = ts;
  stepAcc += delta * coreFps;
  { const r = Math.round(stepAcc); if (r > 0 && Math.abs(stepAcc - r) < 0.02) stepAcc = r; } // snap to a whole frame so 60.10 fps cores on a 60 Hz display don't drop or double frames
  let steps = 0;
  const rate = actx.sampleRate;
  while (stepAcc >= 1 && steps < 3) {
    const t0 = performance.now();
    core.runFrame();
    stats.runMs += performance.now() - t0; stats.steps++;
    const samples = core.takeAudio();
    if (samples.length && audioBuffered < rate * 0.25) { node.port.postMessage(samples, [samples.buffer]); audioBuffered += samples.length / 2; }
    stepAcc -= 1; steps++;
  }
  if (stepAcc < 0.02) stepAcc = 0;
  if (steps) {
    const fr = core.getFrame();
    if (fr) {
      if (screen.width !== fr.width || screen.height !== fr.height) { screen.width = fr.width; screen.height = fr.height; layoutScreen(); }
      ctx2d.putImageData(new ImageData(new Uint8ClampedArray(fr.data), fr.width, fr.height), 0, 0);
    }
  }
  if (showFps && ts - stats.since >= 500) {
    const s = (ts - stats.since) / 1000;
    fpsEl.textContent = `${S.coreName}  ${screen.width}x${screen.height}  core ${coreFps.toFixed(2)} fps\n` +
      `display ${(stats.frames / s).toFixed(1)} fps   core ${(stats.steps / s).toFixed(1)} fps\n` +
      `emu ${(stats.runMs / Math.max(1, stats.steps)).toFixed(2)} ms/frame   audio ${(audioBuffered / rate * 1000).toFixed(0)} ms`;
    stats.frames = stats.steps = 0; stats.runMs = 0; stats.since = ts;
  }
}

function quit(err) {
  if (quitting) return;
  quitting = true;
  saveSram();
  try { if (core) core.unload(); } catch { /* ignore */ }
  try { if (node) node.disconnect(); if (actx) actx.close(); } catch { /* ignore */ }
  ipcRenderer.send('emu:quit', err || '');
}
function fatal(msg) { toast(msg, 60000); setTimeout(() => quit(msg), 2500); }

(async function start() {
  try {
    const rom = resolveRom();
    core = new Core();
    core.setSystemDir(S.systemDir);
    for (const k in S.coreOptions) core.setOption(k, S.coreOptions[k]); core.setSaveDir(S.saveDir);
    if (!core.loadCore(S.corePath)) throw new Error('Could not load the emulator core: ' + core.getError());
    if (!core.loadGame(rom)) throw new Error('The emulator could not start this game: ' + core.getError());
    core.loadSram(sramPath);
    coreFps = core.getFps(); coreAspect = core.getAspectRatio();
    await startAudio(core.getSampleRate());
    layoutScreen();
    setInterval(saveSram, 15000);
    lastTs = performance.now();
    requestAnimationFrame(tick);
    toast(`${S.title}  ·  Esc or hold Start+Select for the menu`, 3500);
  } catch (e) { fatal(String((e && e.message) || e)); }
})();
