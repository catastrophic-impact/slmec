// Preview images for videos, stored as JPEGs in <config>/thumbs/ (next to the app) + index.json. Pure Node.
// One image per video, used by the details page and the tile view. Valid while the file's size+mtime match.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const START_MIN = 5 * 60, END_MIN = 10 * 60; // never the intro or the credits
const TRIES = 3, DARK = 16;

// Second to grab: 5 min in .. 10 min before the end; videos under 15 min use the middle (30%-70%). Unknown length = start.
function frameTime(duration, rnd = Math.random()) {
  if (!(duration > 0)) return 0;
  if (duration >= START_MIN + END_MIN) return START_MIN + rnd * (duration - END_MIN - START_MIN);
  return duration * (0.3 + rnd * 0.4);
}

function writeFileAtomic(file, data) { const tmp = file + '.tmp'; fs.writeFileSync(tmp, data); fs.renameSync(tmp, file); }

class Thumbs {
  constructor(configDir, tools) {
    this.dir = path.join(configDir, 'thumbs'); this.file = path.join(this.dir, 'index.json'); this.tools = tools;
    this.busy = new Map(); // path -> promise (one grab per file at a time)
    fs.mkdirSync(this.dir, { recursive: true });
    this.data = { files: {} };
    try { const d = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (d && d.files) this.data = d; } catch { /* first run */ }
  }
  save() { clearTimeout(this.timer); this.timer = null; try { writeFileAtomic(this.file, JSON.stringify(this.data, null, 1)); } catch { /* retried on next change */ } }
  later() { if (!this.timer) { this.timer = setTimeout(() => this.save(), 2000); if (this.timer.unref) this.timer.unref(); } }
  imagePath(p) { const e = this.data.files[p]; return e && e.img ? path.join(this.dir, e.img) : null; }
  // Cached image path if it matches the file on disk, else null.
  cached(p, size, mtime) {
    const e = this.data.files[p]; if (!e || e.size !== size || e.mtime !== mtime || !e.img) return null;
    const f = path.join(this.dir, e.img); return fs.existsSync(f) ? f : null;
  }
  paths() { return Object.keys(this.data.files); }
  // Forget one video: its image and index entry.
  remove(p) { const e = this.data.files[p]; if (!e) return; if (e.img) { try { fs.rmSync(path.join(this.dir, e.img), { force: true }); } catch { /* ignore */ } } delete this.data.files[p]; this.later(); }
  // Per-location facts from the last good scan: {mount, videos} (used to tell an unmounted drive from deleted files).
  location(l) { return (this.data.locations && this.data.locations[l]) || null; }
  setLocation(l, v) { (this.data.locations = this.data.locations || {})[l] = v; this.later(); }
  forgetLocation(l) { if (this.data.locations) { delete this.data.locations[l]; this.later(); } }
  failed(p, size, mtime) { const e = this.data.files[p]; return !!(e && e.failed && e.size === size && e.mtime === mtime); }

  // Image file for a video: cached, or grabbed now. force = new random frame (right-click). null = no image possible.
  get(p, duration, { force = false, retry = false } = {}) {
    let job = this.busy.get(p);
    if (!job) { job = this.make(p, duration, force, retry).finally(() => this.busy.delete(p)); this.busy.set(p, job); }
    return job;
  }
  async make(p, duration, force, retry) {
    const st = fs.statSync(p); const mtime = Math.floor(st.mtimeMs);
    if (!force) { const c = this.cached(p, st.size, mtime); if (c) return c; if (!retry && this.failed(p, st.size, mtime)) return null; }
    let best = null;
    for (let i = 0; i < TRIES; i++) {
      let jpeg; try { jpeg = await this.tools.frameAt(p, frameTime(duration)); } catch { continue; }
      if (!jpeg || !jpeg.length) continue;
      if (!best) best = jpeg;
      let luma = 255; try { luma = await this.tools.lumaOf(jpeg); } catch { /* keep it */ }
      if (luma >= DARK) { best = jpeg; break; }
    }
    const old = this.data.files[p];
    if (!best) {
      // Do not remember a failure if the file itself can't be read now (drive dropped out): that is not a bad video.
      try { const fd = fs.openSync(p, 'r'); try { fs.readSync(fd, Buffer.alloc(1), 0, 1, 0); } finally { fs.closeSync(fd); } } catch { return null; }
      this.data.files[p] = { size: st.size, mtime, failed: true, img: old && old.img && !force ? old.img : undefined }; this.later(); return null;
    }
    const img = crypto.createHash('sha1').update(p).digest('hex').slice(0, 20) + '.jpg';
    writeFileAtomic(path.join(this.dir, img), best);
    this.data.files[p] = { size: st.size, mtime, img }; this.later();
    return path.join(this.dir, img);
  }
}

module.exports = { Thumbs, frameTime, START_MIN, END_MIN };
