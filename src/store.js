// Small JSON stores in config/ (atomic writes): locations + custom views (library.json) and the ffprobe cache (probe-cache.json).
// Pure Node. Media files themselves are never touched: everything here is paths.
const fs = require('node:fs');
const path = require('node:path');

const KINDS = ['movies', 'emulation'];
const norm = (p) => { const r = path.resolve(String(p)); return r.length > 1 && r.endsWith(path.sep) ? r.slice(0, -1) : r; };

function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
function writeJson(file, data) { const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data, null, 1)); fs.renameSync(tmp, file); }

class Store {
  constructor(dir) {
    this.file = path.join(dir, 'library.json');
    this.probeFile = path.join(dir, 'probe-cache.json');
    const d = readJson(this.file, {});
    this.data = { nextViewId: d.nextViewId || 1, locations: {}, views: {} };
    for (const k of KINDS) { this.data.locations[k] = (d.locations && d.locations[k]) || []; this.data.views[k] = (d.views && d.views[k]) || []; }
    this.probes = readJson(this.probeFile, {});
    this.probeTimer = null;
  }
  save() { writeJson(this.file, this.data); }
  kind(k) { if (!KINDS.includes(k)) throw new Error('Bad kind'); return k; }

  // ---- locations ----
  locations(kind) { return this.data.locations[this.kind(kind)].map((p) => ({ path: p, missing: !fs.existsSync(p) })); }
  addLocation(kind, p) {
    const dir = norm(p);
    if (!fs.statSync(dir).isDirectory()) throw new Error('Not a folder');
    const list = this.data.locations[this.kind(kind)];
    if (!list.includes(dir)) { list.push(dir); this.save(); }
    return dir;
  }
  removeLocation(kind, p) {
    const list = this.data.locations[this.kind(kind)]; const i = list.indexOf(norm(p));
    if (i >= 0) { list.splice(i, 1); this.save(); }
  }

  // ---- custom views (name + list of paths) ----
  views(kind) { return this.data.views[this.kind(kind)].map((v) => ({ id: v.id, name: v.name, count: v.items.length })); }
  createView(kind, name) {
    name = String(name).trim().slice(0, 60);
    if (!name) throw new Error('Name is empty');
    const list = this.data.views[this.kind(kind)];
    if (list.some((v) => v.name.toLowerCase() === name.toLowerCase())) throw new Error('A view with that name already exists');
    const v = { id: this.data.nextViewId++, name, items: [] };
    list.push(v); list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })); this.save();
    return { id: v.id, name: v.name };
  }
  view(kind, id) { const v = this.data.views[this.kind(kind)].find((x) => x.id === Number(id)); if (!v) throw new Error('Unknown view'); return v; }
  deleteView(kind, id) { const list = this.data.views[this.kind(kind)]; const i = list.findIndex((v) => v.id === Number(id)); if (i >= 0) { list.splice(i, 1); this.save(); } }
  viewPaths(kind, id) { return [...this.view(kind, id).items]; }
  addToView(kind, id, p) { const v = this.view(kind, id); const q = norm(p); if (!v.items.includes(q)) { v.items.push(q); this.save(); } }
  removeFromView(kind, id, p) { const v = this.view(kind, id); const i = v.items.indexOf(norm(p)); if (i >= 0) { v.items.splice(i, 1); this.save(); } }

  // ---- ffprobe cache (keyed by path; valid while size + mtime match) ----
  getProbe(p, size, mtime) { const e = this.probes[p]; return e && e.size === size && e.mtime === mtime ? e.info : null; }
  setProbe(p, size, mtime, info) {
    this.probes[p] = { size, mtime, info };
    clearTimeout(this.probeTimer);
    this.probeTimer = setTimeout(() => this.flush(), 2000);
  }
  flush() { clearTimeout(this.probeTimer); this.probeTimer = null; try { writeJson(this.probeFile, this.probes); } catch { /* cache only */ } }
}

module.exports = { Store, norm, KINDS };
