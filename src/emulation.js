// Emulation tab: the shared library browser over the user's game folders (read-only live explorer), systems shown with generated art.
// Playing is not wired yet (libretro player port comes next).
let chosenCore = null; // emulator picked on the open details page
let assigned = {};     // the user's system picks { folderPath: familyId | 'none' } (settings.emuSystems); refreshed before every folder load
const own = (p) => Object.prototype.hasOwnProperty.call(assigned, p);
// Family of a folder row: its own pick, else the pick of a folder above it, else its name
const folderFamily = (r) => {
  if (own(r.path)) return assigned[r.path] === 'none' ? null : familyById(assigned[r.path]);
  const p = systemOfPath(r.path, assigned);
  return p && p.picked ? p.family : familyOf(r.name);
};
const Emulation = createBrowser({
  kind: 'emulation', title: 'Emulation', rowHeight: 64, fileIcon: GAME,
  emptyLocations: 'No locations yet. Add the folder that holds your game folders (one folder per system).',
  async prepare() { assigned = (await window.slmec.getSettings()).emuSystems || {}; },
  // First level inside a location (one folder per system), and any folder you picked a system for: show its generated tile.
  icon(r, ctx) {
    if (!r.isDir || r.loc || ctx.inView || !(ctx.depth === 1 || own(r.path))) return null;
    const f = folderFamily(r);
    return f ? systemTile(r.name, f) : null;
  },
  // Right-click / A / Y on a folder: choose its system. The pick covers every folder below it (the closest pick wins).
  rowMenu(r) {
    if (!r.isDir) return [];
    return [{ label: 'Set system…', async run({ ask }) {
      const cur = own(r.path) ? assigned[r.path] : null;
      const opts = [{ id: null, label: 'Automatic (use the folder name)' }, { id: 'none', label: 'No system' },
        ...FAMILIES.map((f) => ({ id: f.id, label: f.name })).sort((a, b) => a.label.localeCompare(b.label))];
      const mark = (o) => (o.id === cur ? '✓  ' : '') + o.label;
      const pick = await ask('System for “' + r.name + '” and the folders below it', opts.map(mark), false, 'Set');
      if (!pick) return '';
      const o = opts[pick.index];
      await window.slmec.setSettings({ emuSystem: { path: r.path, fid: o.id } });
      return o.id == null ? 'System back to automatic.' : o.id === 'none' ? 'No system for this folder.' : 'System set: ' + o.label + '.';
    } }];
  },
  async detail(r, ui) {
    const s = systemOfPath(r.path, assigned);
    const rel = s ? r.path.slice(s.dir.length + 1).split('/').slice(0, -1).join(' › ') : '';
    const head = s ? s.family.name + ' · ' + s.folder + (s.picked ? ' (set by you)' : '') : 'No system (right-click the folder to set one)';
    ui.meta.textContent = head;
    window.slmec.library.size('emulation', r.path).then((n) => { if (n && ui.current()) ui.meta.textContent = [head, fmtSize(n)].filter(Boolean).join('  ·  '); });
    if (s) { const bg = systemBackdrop(s.family); if (bg) { ui.back.style.backgroundImage = `url("${bg}")`; ui.back.classList.add('on'); } } // no art for a system = plain page
    const folder = rel ? 'Folder: ' + rel : '';
    ui.tracks.textContent = folder;
    chosenCore = null;
    const list = s && CORES_BY_FAMILY[s.family.id];
    if (!list) return;
    // Emulator picker: remembered per game, then per system, else the system's default (first in the list)
    const ec = (await window.slmec.getSettings()).emuCores || { byPath: {}, bySystem: {} };
    let cur = coreFor(s.family.id, ec.byPath[r.path] || ec.bySystem[s.family.id]);
    chosenCore = cur.id;
    const btn = document.createElement('button');
    const show = () => {
      btn.textContent = 'Emulator: ' + cur.label;
      ui.tracks.textContent = [folder, cur.note + (list.length > 1 ? '  (↑ ↓ or click to change emulator)' : '')].filter(Boolean).join('\n');
    };
    const cycle = (d) => {
      if (list.length < 2) return;
      cur = list[(list.findIndex((c) => c.id === cur.id) + d + list.length) % list.length];
      chosenCore = cur.id; show();
      window.slmec.setSettings({ emuCore: { path: r.path, fid: s.family.id, core: cur.id } });
    };
    btn.addEventListener('click', () => cycle(1));
    ui.btns.insertBefore(btn, ui.bk);
    ui.onKey((k) => { if (k === 'ArrowDown') { cycle(1); return true; } if (k === 'ArrowUp') { cycle(-1); return true; } return false; });
    show();
  },
  async play(r) { const res = await window.slmec.emu.play(r.path, chosenCore); return res && res.error ? res.error : ''; },
});
// A game that ends with an error (crash, bad file) leaves its message on the details page
window.slmec.emu.onEnded(({ error }) => {
  const t = document.querySelector('.detail .dtracks'); if (error && t) t.textContent = error; });
