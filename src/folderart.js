// Folder images for the Movies tile view (pure Node). Bundled pixel art lives in src/art/folders (index.json from scripts/gen-art.js);
// the user's own pictures live in config/folder-art/. The pick per folder is saved in config/folder-art.json {folderPath: {i: imageId, t: text}}.
// Image ids: 'b:<group>/<file>.png' (bundled) | 'u:<file name>' (user folder). Anything else is rejected.
const fs = require('node:fs');
const path = require('node:path');

const USER_EXT = /\.(png|jpe?g|webp)$/i, MAX_USER = 20 * 1024 * 1024;
const BUNDLED = /^b:(genre|misc)\/[a-z0-9-]+\.png$/;
function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
function writeJson(file, data) { const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data, null, 1)); fs.renameSync(tmp, file); }

class FolderArt {
  constructor(configDir, bundledDir) {
    this.bundledDir = bundledDir; this.userDir = path.join(configDir, 'folder-art'); this.file = path.join(configDir, 'folder-art.json');
    try { fs.mkdirSync(this.userDir, { recursive: true }); } catch { /* read-only: no user images */ }
    const m = readJson(this.file, {}); this.map = m && typeof m === 'object' && !Array.isArray(m) ? m : {};
  }
  // [{id, name, group, images:[imageId]}]: the user's own pictures first (if any), then genres, then misc
  themes() {
    const out = [];
    try {
      const mine = fs.readdirSync(this.userDir).filter((f) => USER_EXT.test(f) && this.file_('u:' + f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (mine.length) out.push({ id: 'mine', name: 'My images', group: 'mine', images: mine.map((f) => 'u:' + f) });
    } catch { /* no user folder */ }
    for (const t of readJson(path.join(this.bundledDir, 'index.json'), [])) out.push({ id: t.id, name: t.name, group: t.group, images: t.files.map((f) => 'b:' + f) });
    return out;
  }
  // Absolute path of an image id, or null (bad id, missing, too big, or outside its folder)
  file_(id) {
    id = String(id);
    try {
      if (BUNDLED.test(id)) { const f = path.join(this.bundledDir, id.slice(2)); return fs.statSync(f).isFile() ? f : null; }
      if (id.startsWith('u:')) {
        const n = id.slice(2); if (!n || n !== path.basename(n) || !USER_EXT.test(n)) return null;
        const f = path.join(this.userDir, n), st = fs.statSync(f); return st.isFile() && st.size <= MAX_USER ? f : null;
      }
    } catch { /* missing */ }
    return null;
  }
  isUser(id) { return String(id).startsWith('u:'); }
  // saved value: 'id' (older versions) | {i: id, t: text}
  entry_(v) {
    if (typeof v === 'string') return { id: v, text: '' };
    if (v && typeof v === 'object' && typeof v.i === 'string') return { id: v.i, text: typeof v.t === 'string' ? v.t.slice(0, 80) : '' };
    return null;
  }
  get() { const out = {}; for (const [p, v] of Object.entries(this.map)) { const e = this.entry_(v); if (e && this.file_(e.id)) out[p] = e; } return out; }
  set(folder, id, text) {
    if (id == null) delete this.map[folder];
    else { if (!this.file_(id)) throw new Error('Unknown image'); this.map[folder] = { i: id, t: String(text == null ? '' : text).slice(0, 80) }; }
    writeJson(this.file, this.map);
  }
}
module.exports = { FolderArt };
