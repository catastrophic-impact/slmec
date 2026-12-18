// Background scan of the Movies locations: makes missing preview images, removes the ones whose video is gone. Pure Node.
// Safety (a media drive may be unmounted): a location whose mount point became shallower than at the last good scan (e.g. "/"), that
// can't be read, or that is suddenly empty is SKIPPED (no deletes, no new scans). Only files that stat as gone (ENOENT/ENOTDIR) are
// deleted, never ones merely not seen; not if their folder is an empty mount point; not if >50% of >=10 images would vanish at once.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { norm } = require('./store');

const readMounts = () => {
  try { return fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n').map((l) => l.split(' ')[4]).filter(Boolean).map((m) => m.replace(/\\([0-7]{3})/g, (_x, o) => String.fromCharCode(parseInt(o, 8)))); } catch { return ['/']; }
};
const inside = (p, root) => p === root || root === '/' || p.startsWith(root + '/');
const mountOf = (p, mounts) => mounts.filter((m) => inside(p, m)).sort((a, b) => b.length - a.length)[0] || '/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Scanner {
  // deps: thumbs, store, explorer, tools, onStatus(obj), isPaused() -> bool, mounts() -> [mount points] (tests), kind
  constructor(d) { Object.assign(this, { kind: 'movies', isPaused: () => false, onStatus: () => {}, mounts: readMounts, jobs: 2 }, d); this.running = false; this.stopped = false; this.confirm = new Set(); this.last = null; }
  stop() { this.stopped = true; }
  emit(o) { this.last = o; try { this.onStatus(o); } catch { /* UI gone */ } }

  async walk(root, cb) {
    const stack = [root]; let errors = 0;
    while (stack.length && !this.stopped) {
      const dir = stack.pop(); let items;
      try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch { errors++; continue; }
      for (const it of items) {
        if (it.name.startsWith('.')) continue;
        const full = path.join(dir, it.name);
        if (it.isDirectory()) stack.push(full);
        else if (it.isFile() && this.explorer.extOk(this.kind, it.name)) await cb(full);
      }
    }
    return errors;
  }

  // manual = Rescan button: also retries videos that failed before and removes images of locations no longer in the library.
  async run({ manual = false } = {}) {
    if (this.running) return false;
    this.running = true; this.stopped = false;
    const th = this.thumbs, notes = [];
    let added = 0, removed = 0, bad = 0;
    try {
      const locs = this.store.locations(this.kind).map((l) => l.path);
      const mounts = this.mounts(); const todo = []; let seen = 0; const okLocs = [];
      this.emit({ state: 'busy', text: 'Looking for new videos…' });
      for (const loc of locs) {
        if (this.stopped) break;
        const saved = th.location(loc); let real, mp;
        try { real = await fsp.realpath(loc); await fsp.readdir(real); mp = mountOf(real, mounts); } catch { notes.push(`${path.basename(loc)}: not available`); continue; }
        if (saved && saved.mount && mp !== saved.mount && mp.length < saved.mount.length) { notes.push(`${path.basename(loc)}: drive not mounted?`); continue; }
        const found = [];
        await this.walk(real, async (f) => {
          let st; try { st = await fsp.stat(f); } catch { return; }
          found.push(f); seen++;
          const key = norm(path.join(loc, path.relative(real, f)));
          const mt = Math.floor(st.mtimeMs);
          if (!th.cached(key, st.size, mt) && (manual || !th.failed(key, st.size, mt))) todo.push({ key, size: st.size, mtime: mt });
          if (seen % 200 === 0) this.emit({ state: 'busy', text: `Looking for new videos… ${seen}` });
        });
        if (this.stopped) break;
        if (saved && saved.videos > 0 && found.length === 0) { notes.push(`${path.basename(loc)}: looks empty, skipped`); continue; }
        okLocs.push({ loc, real, mp, count: found.length });
      }
      if (this.stopped) return false;

      // Removal: only for locations that passed the checks, and only for files that are really gone.
      const mounts2 = this.mounts();
      const isMountPoint = (d) => mounts2.includes(d);
      for (const o of okLocs) {
        try { if (mountOf(await fsp.realpath(o.loc), mounts2) !== o.mp) { notes.push(`${path.basename(o.loc)}: drive changed during the scan, skipped`); o.skip = true; continue; } } catch { notes.push(`${path.basename(o.loc)}: not available`); o.skip = true; continue; }
        const known = th.paths().filter((p) => inside(p, o.loc));
        const gone = [];
        for (const p of known) {
          try { await fsp.stat(p); continue; } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') continue; }
          try { const d = path.dirname(p); const st = await fsp.stat(d); if (st.isDirectory() && isMountPoint(await fsp.realpath(d)) && !(await fsp.readdir(d)).length) continue; } catch { /* parent gone too: fine */ }
          gone.push(p);
        }
        if (!gone.length) continue;
        if (known.length >= 10 && gone.length > known.length / 2 && !(manual && this.confirm.has(o.loc))) {
          this.confirm.add(o.loc); notes.push(`${path.basename(o.loc)}: check the drive (${gone.length} previews would be removed; Rescan again to confirm)`); continue;
        }
        this.confirm.delete(o.loc);
        for (const p of gone) { th.remove(p); removed++; }
      }
      if (manual) for (const p of th.paths()) if (!this.explorer.rootOf(this.kind, p)) { th.remove(p); removed++; }
      // Re-check the drives right before we trust the result, then record them as good.
      for (const o of okLocs) if (!o.skip) th.setLocation(o.loc, { mount: o.mp, videos: o.count });
      if (manual) for (const l of Object.keys(th.data.locations || {})) if (!locs.includes(l)) th.forgetLocation(l);

      // Generation: 2 ffmpeg jobs at a time, paused while a video plays.
      let done = 0; const total = todo.length; let next = 0;
      const worker = async () => {
        while (next < todo.length && !this.stopped) {
          while (this.isPaused() && !this.stopped) { this.emit({ state: 'busy', text: `Previews paused while playing (${done} / ${total})`, done, total }); await sleep(2000); }
          if (this.stopped) return;
          const t = todo[next++];
          try {
            let info = this.store.getProbe(t.key, t.size, t.mtime);
            if (!info) { try { info = await this.tools.probe(t.key); this.store.setProbe(t.key, t.size, t.mtime, info); } catch { info = { duration: 0 }; } }
            const f = await th.get(t.key, info.duration, { retry: manual }); if (f) added++; else bad++;
          } catch { bad++; }
          done++; this.emit({ state: 'busy', text: `Making previews ${done} / ${total}`, done, total });
        }
      };
      if (total) await Promise.all(Array.from({ length: this.jobs }, worker));
      if (this.stopped) return false;
      th.save();
      const parts = [];
      if (added) parts.push(`${added} new`); if (removed) parts.push(`${removed} removed`); if (bad) parts.push(`${bad} could not be read`);
      const text = (parts.length ? 'Previews: ' + parts.join(', ') : 'Previews are up to date') + (notes.length ? '. ' + notes.join('. ') : '');
      this.emit({ state: 'done', text, warn: notes.length > 0, added, removed, bad });
      return true;
    } catch (e) {
      this.emit({ state: 'done', text: 'Preview scan stopped: ' + (e && e.message || 'error'), warn: true });
      return false;
    } finally { this.running = false; }
  }
}

module.exports = { Scanner, mountOf, readMounts };
