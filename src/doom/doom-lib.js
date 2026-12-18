'use strict';
// Scans content/ folders, inspects WAD/PK3 files, works out what is compatible with what.
const fs = require('fs');
const path = require('path');

const EXTS = new Set(['wad', 'pk3', 'pk7', 'zip', 'ipk3', 'deh', 'bex']);
const FAMILIES = ['doom', 'heretic', 'hexen', 'strife'];
const MAP_RE = /^(MAP\d\d|E\dM\d)$/;
const IWAD_NAMES = {
  'doom.wad': ['The Ultimate Doom', 'doom'], 'doom1.wad': ['Doom (Shareware)', 'doom'],
  'doom2.wad': ['Doom II', 'doom'], 'plutonia.wad': ['Final Doom: Plutonia', 'doom'],
  'tnt.wad': ['Final Doom: TNT Evilution', 'doom'], 'freedoom1.wad': ['Freedoom: Phase 1', 'doom'],
  'freedoom2.wad': ['Freedoom: Phase 2', 'doom'], 'heretic.wad': ['Heretic', 'heretic'],
  'hexen.wad': ['Hexen', 'hexen'], 'strife1.wad': ['Strife', 'strife'],
  'chex.wad': ['Chex Quest', 'doom'], 'hacx.wad': ['HacX', 'doom'],
  'heretic_basic.wad': ['Heretic (Shareware)', 'heretic'], 'heretic_ext.wad': ['Heretic: Extended', 'heretic'], 'doom_se.wad': ['Doom (Special Edition)', 'doom'],
  'doom2f.wad': ['Doom II (French)', 'doom'],
  'hexdd.wad': ['Hexen: Deathkings of the Dark Citadel', 'hexen', 'hexen.wad'], 'freedm.wad': ['FreeDM', 'doom'],
};

const ext = (p) => path.extname(p).slice(1).toLowerCase();
const nat = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
const fmt = (maps) => (maps.some((m) => m.startsWith('MAP')) ? 'map' : maps.length ? 'episode' : '');
const sortMaps = (maps) => [...maps].sort();

function inspectWad(p) {
  let fd;
  try {
    fd = fs.openSync(p, 'r');
    const len = fs.fstatSync(fd).size;
    if (len < 12) return { ok: false, error: 'File too small to be a WAD' };
    const h = Buffer.alloc(12);
    fs.readSync(fd, h, 0, 12, 0);
    const ident = h.toString('latin1', 0, 4);
    if (ident !== 'IWAD' && ident !== 'PWAD') return { ok: false, error: `Not a WAD file (bad header '${ident}')` };
    const n = h.readInt32LE(4), dir = h.readInt32LE(8);
    if (n < 0 || n > 500000 || dir < 12 || dir + n * 16 > len) return { ok: false, error: 'Corrupt or truncated WAD directory' };
    const b = Buffer.alloc(n * 16);
    fs.readSync(fd, b, 0, n * 16, dir);
    const maps = [];
    for (let i = 0; i < n; i++) {
      const nm = b.toString('latin1', i * 16 + 8, i * 16 + 16).split('\0')[0].toUpperCase();
      if (MAP_RE.test(nm)) maps.push(nm);
    }
    return { ok: true, ident, maps, format: fmt(maps) };
  } catch (e) {
    return { ok: false, error: `Cannot open file (${e.code || e.message})` };
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

// PK3 = zip: read the central directory only, list maps/*.wad
function inspectZip(p) {
  const soft = { ok: true, ident: 'PK3', maps: [], format: '' };
  let fd;
  try {
    fd = fs.openSync(p, 'r');
    const size = fs.fstatSync(fd).size;
    const tailLen = Math.min(size, 65557);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(fd, tail, 0, tailLen, size - tailLen);
    let e = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { e = i; break; }
    if (e < 0) return soft;
    const cdSize = tail.readUInt32LE(e + 12), cdOff = tail.readUInt32LE(e + 16);
    if (cdOff === 0xffffffff || cdSize > 64 * 1024 * 1024) return soft; // zip64 / absurd: skip map list
    const cd = Buffer.alloc(cdSize);
    fs.readSync(fd, cd, 0, cdSize, cdOff);
    const maps = [];
    for (let o = 0; o + 46 <= cdSize && cd.readUInt32LE(o) === 0x02014b50;) {
      const nl = cd.readUInt16LE(o + 28), xl = cd.readUInt16LE(o + 30), cl = cd.readUInt16LE(o + 32);
      const name = cd.toString('utf8', o + 46, o + 46 + nl).toLowerCase();
      if (name.startsWith('maps/') && name.endsWith('.wad')) {
        const nm = path.basename(name, '.wad').toUpperCase();
        if (!maps.includes(nm)) maps.push(nm);
      }
      o += 46 + nl + xl + cl;
    }
    return { ok: true, ident: 'PK3', maps, format: fmt(maps) };
  } catch {
    return soft;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

const inspect = (p) => (['pk3', 'pk7', 'zip', 'ipk3'].includes(ext(p)) ? inspectZip(p) : inspectWad(p));

// Folder names inside the DOOM root (case-insensitive). The user's layout is DoomWads / Map Packs / Mods.
const DIRS = { iwads: ['iwads', 'doomwads'], mappacks: ['mappacks', 'map packs'], mods: ['mods'], wads: ['wads'] };
const norm = (s) => s.toLowerCase().replace(/[\s_-]+/g, '');

class Library {
  constructor(root) {
    this.root = root;
    this.iwads = []; this.addons = []; this.warnings = [];
  }

  dirFor(kind) {
    let ents;
    try { ents = fs.readdirSync(this.root, { withFileTypes: true }); } catch { return null; }
    const e = ents.find((x) => x.isDirectory() && DIRS[kind].includes(norm(x.name)));
    return e ? path.join(this.root, e.name) : null;
  }

  scan() {
    this.iwads = []; this.addons = []; this.warnings = [];
    try { fs.readdirSync(this.root); } catch { this.warnings.push('The DOOM folder cannot be opened.'); return; }
    const iw = this.dirFor('iwads');
    if (iw) this.scanIwads(iw); else this.warnings.push('No DoomWads (or iwads) folder inside the DOOM folder.');
    for (const d of ['mappacks', 'mods', 'wads']) { const p = this.dirFor(d); if (p) this.scanAddons(p, d); }
    this.attachPatches();
    this.iwads.sort((a, b) => nat(a.name, b.name));
    this.addons.sort((a, b) => nat(a.name, b.name));
  }

  iwadDir() { return this.dirFor('iwads'); }

  files(dir) {
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
    const out = [];
    for (const e of ents) {
      if (e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) out.push(...this.files(p));
      else if (EXTS.has(ext(p))) out.push(p);
    }
    return out;
  }

  scanIwads(dir) {
    for (const p of this.files(dir)) {
      if (!['wad', 'pk3', 'ipk3'].includes(ext(p))) continue;
      const info = inspect(p);
      const file = path.basename(p);
      if (!info.ok) { this.warnings.push(`${file}: ${info.error}`); continue; }
      const known = IWAD_NAMES[file.toLowerCase()];
      if (!known && info.ident === 'PWAD') { this.warnings.push(`${file} is a PWAD (add-on), not an IWAD - move it to wads/ or mods/`); continue; }
      this.iwads.push({
        path: p, name: known ? known[0] : file.replace(/\.[^.]+$/, ''), file, family: known ? known[1] : 'doom',
        format: info.format, maps: sortMaps(info.maps), requires: known && known[2] ? known[2] : '',
      });
    }
  }

  scanAddons(dir, kind) {
    for (const p of this.files(dir)) {
      const rel = path.relative(dir, p).split(path.sep).join('/');
      const item = { path: p, file: path.basename(p), rel, kind, maps: [], format: '', family: '', deh: [] };
      for (const part of path.dirname(rel).toLowerCase().split('/')) if (FAMILIES.includes(part)) item.family = part;
      if (['deh', 'bex'].includes(ext(p))) {
        item.mod = true;
      } else {
        const info = inspect(p);
        if (!info.ok) { this.warnings.push(`${rel}: ${info.error}`); continue; }
        if (info.ident === 'IWAD') { this.warnings.push(`${rel} is an IWAD - move it to iwads/`); continue; }
        item.maps = sortMaps(info.maps); item.format = info.format;
      }
      item.name = rel.includes('/') ? rel.replace(/\.[^./]+$/, '') : item.file;
      item.is_pack = kind === 'mappacks' || (kind === 'wads' && item.maps.length > 0);
      this.addons.push(item);
    }
  }

  // A .deh/.bex beside a WAD sharing the start of its name is that WAD's companion: auto-load, hide from lists.
  attachPatches() {
    const keep = [];
    for (const a of this.addons) {
      if (!a.mod) { keep.push(a); continue; }
      const stem = path.basename(a.path, path.extname(a.path)).toLowerCase();
      const owner = this.addons.find((w) => !w.mod && path.dirname(w.path) === path.dirname(a.path)
        && path.basename(w.path, path.extname(w.path)).toLowerCase().startsWith(stem));
      if (owner) owner.deh.push(a.path); else keep.push(a);
    }
    this.addons = keep;
  }
}

module.exports = { Library };
