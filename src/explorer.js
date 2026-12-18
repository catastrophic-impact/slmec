// Live file explorer over the user's locations. No index: folders are read when opened. Read-only (never writes to media folders).
// Pure Node. Every path from the UI is checked to sit inside a configured location of the same kind.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { norm } = require('./store');

const VIDEO_EXTS = ['.mkv', '.mp4', '.avi', '.mov', '.wmv', '.m4v', '.webm', '.mpg', '.mpeg', '.ts', '.m2ts', '.mts', '.flv', '.ogv', '.vob', '.3gp', '.divx'];
const ROM_EXTS = ['.zip', '.7z', '.nes', '.fds', '.sfc', '.smc', '.fig', '.swc', '.gb', '.gbc', '.gba', '.md', '.gen', '.smd', '.bin', '.32x', '.sms', '.gg', '.sg', '.pce', '.sgx',
  '.lnx', '.lyx', '.j64', '.jag', '.abs', '.cof', '.rom', '.ws', '.wsc', '.ngp', '.ngc', '.vb', '.vboy', '.min', '.sv', '.z64', '.n64', '.v64', '.ndd', '.st', '.stx', '.msa', '.cue', '.chd', '.iso'];
const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

class Explorer {
  // getExts(kind) -> array of lowercase extensions (with dot)
  constructor(store, getExts) { this.store = store; this.getExts = getExts; }

  // The configured location that contains p, or null.
  rootOf(kind, p) {
    const q = norm(p);
    return this.store.locations(kind).map((l) => l.path).find((r) => q === r || q.startsWith(r.endsWith(path.sep) ? r : r + path.sep)) || null;
  }
  extOk(kind, name) { return this.getExts(kind).includes(path.extname(name).toLowerCase()); }

  // Entries of one folder: folders first, then files with an allowed extension; natural A-Z.
  list(kind, dir) {
    if (!this.rootOf(kind, dir)) throw new Error('Outside the library');
    const d = norm(dir);
    const out = [];
    for (const it of fs.readdirSync(d, { withFileTypes: true })) {
      if (it.name.startsWith('.')) continue;
      const full = path.join(d, it.name);
      let isDir = it.isDirectory(), isFile = it.isFile();
      if (it.isSymbolicLink()) { try { const st = fs.statSync(full); isDir = st.isDirectory(); isFile = st.isFile(); } catch { continue; } }
      if (isDir) out.push({ name: it.name, path: full, parent: d, isDir: 1, size: 0 });
      else if (isFile && this.extOk(kind, it.name)) {
        let size = 0; try { size = fs.statSync(full).size; } catch { /* unreadable */ }
        out.push({ name: it.name, path: full, parent: d, isDir: 0, size });
      }
    }
    return out.sort((a, b) => b.isDir - a.isDir || collator.compare(a.name, b.name));
  }

  // Same rows as list(), but async and with NO per-file stat (size stays 0): a folder view only needs names. Slow or sleeping drives
  // (HDD, USB, FUSE/NTFS, network) can make every stat slow, and a blocked main process freezes the whole window. Size is asked
  // only for one file on its details page (fileSize / ffprobe).
  async listAsync(kind, dir) {
    if (!this.rootOf(kind, dir)) throw new Error('Outside the library');
    const d = norm(dir), out = [];
    for (const it of await fsp.readdir(d, { withFileTypes: true })) {
      if (it.name.startsWith('.')) continue;
      const full = path.join(d, it.name);
      let isDir = it.isDirectory(), isFile = it.isFile();
      if (it.isSymbolicLink()) { try { const st = await fsp.stat(full); isDir = st.isDirectory(); isFile = st.isFile(); } catch { continue; } }
      if (isDir) out.push({ name: it.name, path: full, parent: d, isDir: 1, size: 0 });
      else if (isFile && this.extOk(kind, it.name)) out.push({ name: it.name, path: full, parent: d, isDir: 0, size: 0 });
    }
    return out.sort((a, b) => b.isDir - a.isDir || collator.compare(a.name, b.name));
  }
  // Size of one allowed file (details page).
  async fileSize(kind, p) {
    if (!this.rootOf(kind, p) || !this.extOk(kind, p)) throw new Error('Outside the library');
    const st = await fsp.stat(p); if (!st.isFile()) throw new Error('Not a file'); return st.size;
  }

  // A regular file with an allowed extension inside a location (for details, probing, playing, adding to views).
  isAllowedFile(kind, p) {
    try { return !!this.rootOf(kind, p) && this.extOk(kind, p) && fs.statSync(p).isFile(); } catch { return false; }
  }
  // A file or folder inside a location (for adding to views).
  isAllowedItem(kind, p) {
    try { const st = fs.statSync(p); return !!this.rootOf(kind, p) && (st.isDirectory() || (st.isFile() && this.extOk(kind, p))); } catch { return false; }
  }

  // Rows for a view; items that vanished stay listed as missing so they can be removed.
  viewRows(kind, id) {
    return this.store.viewPaths(kind, id).map((p) => {
      try {
        const st = fs.statSync(p); const isDir = st.isDirectory();
        return { name: path.basename(p), path: p, parent: path.dirname(p), isDir: isDir ? 1 : 0, size: isDir ? 0 : st.size, missing: false };
      } catch { return { name: path.basename(p), path: p, parent: path.dirname(p), isDir: 0, size: 0, missing: true }; }
    }).sort((a, b) => b.isDir - a.isDir || collator.compare(a.name, b.name));
  }
}

module.exports = { Explorer, VIDEO_EXTS, ROM_EXTS };
