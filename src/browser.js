// Generic library browser used by the Movies & Shows and Emulation tabs: a live file explorer over the user's locations plus
// custom views (named collections of paths). Virtualized list. All input arrives through key(name): keyboard and gamepad share it.
// createBrowser(cfg): { kind, title, rowHeight, icon(row, ctx) -> svg html, detail(row, ui) async, play(row) async | null, noun,
//   prepare() async (runs before each folder load), rowMenu(row) -> [{label, run({ask}) async -> status text}] extra entries for the row's A/Y/right-click menu }
const FOLDER = '<path d="M3 7.5A2.5 2.5 0 015.5 5H10l2 2.5h6.5A2.5 2.5 0 0121 10v7.5a2.5 2.5 0 01-2.5 2.5h-13A2.5 2.5 0 013 17.5z"/>';
const FILM = '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M10 9l5 3-5 3z"/>';
const GAME = '<rect x="2" y="7" width="20" height="11" rx="5.5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="15.5" cy="11.5" r=".9"/><circle cx="18" cy="13.5" r=".9"/>';
const svgIco = (d, c) => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const fmtSize = (n) => n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(0) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const fmtDur = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const chan = (c) => ({ 1: 'mono', 2: 'stereo', 6: '5.1', 8: '7.1' }[c] || (c ? c + ' ch' : ''));
const stripExt = (n) => n.replace(/\.[^.]+$/, '');
const baseName = (p) => p.split('/').filter(Boolean).pop() || p;
const text = (tag, cls, t) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = t; return e; };

function createBrowser(cfg) {
  const K = cfg.kind, ROW = cfg.rowHeight || 52;
  const api = window.slmec;
  let el, listEl, spacer, crumbEl, statusEl, input, tabsEl, delBtn, upBtn, layoutBtn;
  let rows = [], sel = 0;
  let views = [];          // custom views [{id,name,count}]
  let viewId = null;       // null = folder view
  const stack = [];        // folders opened below the current view's top level
  let detailEl = null, detailFile = null, token = 0;
  // Tile view (cfg.tiles): 'list' | 'tiles', remembered in localStorage (lives in config/electron, next to the app). Preview images are fetched lazily.
  const MODE_KEY = 'slmec.' + K + '.layout';
  let mode = cfg.tiles && localStorage.getItem(MODE_KEY) === 'tiles' ? 'tiles' : 'list';
  const imgCache = new Map(), imgNone = new Set(), imgBusy = new Set(); let drawn = new Map(); // path -> data URL | no image | in flight | tile element
  const GAP = 16, TARGET_W = 230;
  let modal = null;        // {el, ul, items, sel, resolve, input}

  const here = () => stack[stack.length - 1] || null;
  const say = (t) => { statusEl.textContent = t || ''; };
  const curView = () => views.find((v) => v.id === viewId);
  const tilesNow = () => mode === 'tiles' && !(viewId == null && !stack.length); // the Locations screen is always a list (long paths)
  function geo() {
    if (!tilesNow()) return { cols: 1, rh: ROW, y0: 0 };
    const W = Math.max(200, listEl.clientWidth - 2 * GAP), cols = Math.max(1, Math.floor((W + GAP) / (TARGET_W + GAP)));
    const tw = Math.floor((W - (cols - 1) * GAP) / cols), ih = Math.round(tw * 9 / 16), th = ih + 62;
    return { cols, tw, ih, th, rh: th + GAP, y0: GAP };
  }
  function layout() {
    const g = geo(), n = Math.ceil(rows.length / g.cols);
    spacer.style.height = (n ? g.y0 + n * g.rh : 0) + 'px';
    listEl.scrollTop = Math.min(listEl.scrollTop, Math.max(0, n * g.rh + g.y0 - listEl.clientHeight));
  }
  function setLayout(m) {
    if (!cfg.tiles) return; mode = m; localStorage.setItem(MODE_KEY, m);
    if (layoutBtn) layoutBtn.textContent = mode === 'tiles' ? 'Show list' : 'Show tiles';
    layout(); reveal();
  }

  async function refreshViews() { views = await api.views.list(K); if (viewId != null && !curView()) viewId = null; drawTabs(); }

  function drawTabs() {
    tabsEl.innerHTML = '';
    const add = (label, id, cls) => {
      const b = text('button', 'vtab' + (id === viewId && !cls ? ' on' : '') + (cls ? ' ' + cls : ''), label);
      b.addEventListener('click', () => (cls ? newView() : switchView(id)));
      tabsEl.append(b);
    };
    add('Folders', null);
    views.forEach((v) => add(`${v.name} (${v.count})`, v.id));
    add('+ New view', 0, 'plus');
    delBtn.hidden = viewId == null;
  }

  async function switchView(id) {
    if (detailEl) closeDetail();
    viewId = id; stack.length = 0; sel = 0; drawTabs(); await load();
  }
  async function cycleView(d) {
    const ids = [null, ...views.map((v) => v.id)];
    await switchView(ids[(ids.indexOf(viewId) + d + ids.length) % ids.length]);
  }

  async function load(keepSel) {
    const h = here();
    if (cfg.prepare) { try { await cfg.prepare(); } catch {} }
    try {
      if (h) rows = await api.library.list(K, h.path);
      else if (viewId == null) rows = (await api.library.locations(K)).map((l) => ({ name: l.path, path: l.path, isDir: 1, size: 0, loc: true, missing: l.missing }));
      else rows = (await api.views.items(K, viewId)).map((r) => ({ ...r, inView: true }));
    } catch { rows = []; say('Could not open this folder (moved or unreadable). Press Back.'); }
    if (!keepSel) sel = 0;
    sel = Math.max(0, Math.min(sel, rows.length - 1));
    const top = viewId == null ? 'Locations' : (curView() ? curView().name : '');
    crumbEl.textContent = [top, ...stack.map((s) => s.name)].join('  ›  ');
    upBtn.hidden = !stack.length;
    if (rows.length) { if (!statusEl.dataset.keep) say(''); }
    else say(h ? 'Nothing here.' : viewId == null ? cfg.emptyLocations : 'This view is empty. Select an item and press A (or Y on a gamepad) to add it.');
    layout(); draw();
  }

  // ---- tile view: a virtualized grid, same selection model as the list ----
  async function wantImages() { // pump: up to 3 requests at once, only for tiles that are on screen right now
    for (const [p, tile] of drawn) {
      if (imgBusy.size >= 3) return;
      if (tile.kind !== 'file' || imgCache.has(p) || imgNone.has(p) || imgBusy.has(p)) continue;
      imgBusy.add(p);
      api.video.thumb(p).then((u) => {
        imgBusy.delete(p);
        if (u) { imgCache.set(p, u); if (imgCache.size > 160) imgCache.delete(imgCache.keys().next().value); } else imgNone.add(p);
        const t = drawn.get(p); if (t) paintTile(t, p);
        wantImages();
      }, () => { imgBusy.delete(p); imgNone.add(p); wantImages(); });
    }
  }
  function paintTile(t, p) { const u = imgCache.get(p); if (u) { t.pic.style.setProperty('background-image', `url(${u})`); t.pic.classList.add('has'); t.pic.textContent = ''; } }
  function drawTiles() {
    const g = geo(), nrows = Math.ceil(rows.length / g.cols);
    const r0 = Math.max(0, Math.floor((listEl.scrollTop - g.y0) / g.rh) - 1), r1 = Math.min(nrows, Math.ceil((listEl.scrollTop + listEl.clientHeight - g.y0) / g.rh) + 1);
    [...spacer.children].forEach((c) => c.remove()); drawn = new Map();
    for (let i = r0 * g.cols; i < Math.min(rows.length, r1 * g.cols); i++) {
      const r = rows[i], row = Math.floor(i / g.cols), col = i % g.cols;
      const d = document.createElement('div'); d.className = 'tile' + (i === sel ? ' sel' : '') + (r.missing ? ' missing' : '');
      d.style.setProperty('left', g.y0 + col * (g.tw + GAP) + 'px'); d.style.setProperty('top', g.y0 + row * g.rh + 'px');
      d.style.setProperty('width', g.tw + 'px'); d.style.setProperty('height', g.th + 'px');
      const pic = document.createElement('div'); pic.className = 'tpic'; pic.style.setProperty('height', g.ih + 'px');
      pic.innerHTML = svgIco(r.isDir || r.loc ? FOLDER : cfg.fileIcon, 'tico');
      d.append(pic, text('div', 'tname', r.isDir || r.loc ? r.name : stripExt(r.name)));
      if (r.missing) d.append(text('div', 'tmeta', 'missing'));
      if (r.loc || r.inView) {
        const x = text('button', 'rx', 'Remove'); x.title = r.loc ? 'Remove location (files stay)' : 'Remove from this view (file stays)';
        x.addEventListener('click', (e) => { e.stopPropagation(); removeRow(r); }); d.append(x);
      }
      d.addEventListener('click', () => { sel = i; draw(); });
      d.addEventListener('dblclick', () => activate());
      d.addEventListener('contextmenu', (e) => { e.preventDefault(); sel = i; draw(); rowAction(r); });
      spacer.append(d);
      const t = { pic, kind: !r.isDir && !r.loc && !r.missing ? 'file' : 'other' }; drawn.set(r.path, t); paintTile(t, r.path);
    }
    wantImages();
  }
  // A new image for one video (right-click > New preview image): replaces it in the tiles and the details page.
  function setThumb(p, url) { imgNone.delete(p); if (url) imgCache.set(p, url); draw(); }

  function draw() {
    if (tilesNow()) return drawTiles();
    const first = Math.max(0, Math.floor(listEl.scrollTop / ROW) - 3);
    const last = Math.min(rows.length, first + Math.ceil(listEl.clientHeight / ROW) + 7);
    [...spacer.children].forEach((c) => c.remove());
    const ctx = { depth: stack.length, inView: viewId != null, top: stack.length === 0 };
    for (let i = first; i < last; i++) {
      const r = rows[i];
      const d = document.createElement('div');
      d.className = 'row' + (i === sel ? ' sel' : '') + (r.missing ? ' missing' : '');
      d.style.top = i * ROW + 'px'; d.style.height = ROW + 'px';
      d.innerHTML = (cfg.icon && cfg.icon(r, ctx)) || svgIco(r.isDir ? FOLDER : cfg.fileIcon, 'rico');
      const sub = r.missing ? 'missing' : r.isDir || !r.size ? '' : fmtSize(r.size);
      d.append(text('span', 'rname', r.isDir || r.loc ? r.name : stripExt(r.name)),
        text('span', 'rmeta', r.inView && !stack.length && !r.missing ? `${baseName(r.parent)}${sub ? '  ·  ' + sub : ''}` : sub));
      if (r.loc || r.inView) {
        const x = text('button', 'rx', 'Remove'); x.title = r.loc ? 'Remove location (files stay)' : 'Remove from this view (file stays)';
        x.addEventListener('click', (e) => { e.stopPropagation(); removeRow(r); });
        d.append(x);
      }
      d.addEventListener('click', () => { sel = i; draw(); });
      d.addEventListener('dblclick', () => activate());
      d.addEventListener('contextmenu', (e) => { e.preventDefault(); sel = i; draw(); rowAction(r); });
      spacer.append(d);
    }
  }
  function reveal() {
    const g = geo(), top = g.y0 + Math.floor(sel / g.cols) * g.rh, bottom = top + (g.th || ROW) + (g.th ? GAP : 0);
    if (top - (g.th ? GAP : 0) < listEl.scrollTop) listEl.scrollTop = Math.max(0, top - (g.th ? GAP : 0));
    else if (bottom > listEl.scrollTop + listEl.clientHeight) listEl.scrollTop = bottom - listEl.clientHeight;
    draw();
  }

  async function activate() {
    const r = rows[sel];
    if (!r || r.missing) return;
    if (r.isDir) { stack.push({ path: r.path, name: r.loc ? baseName(r.path) : r.name }); await load(); }
    else openDetail(r);
  }
  async function up() { if (!stack.length) return false; stack.pop(); await load(); return true; }

  // ---- add / remove ----
  async function removeRow(r) {
    if (r.loc) {
      if (!confirm(`Remove this location from the library?\n${r.path}\n\nYour files are not touched.`)) return;
      await api.library.remove(K, r.path);
    } else if (r.inView) await api.views.remove(K, viewId, r.path);
    else return;
    await refreshViews(); await load(true);
  }
  // A / Y / right-click on a row: straight to 'Add to view' unless the tab adds its own entries (Emulation: Set system)
  async function rowAction(r) {
    const extra = r && !r.missing && cfg.rowMenu ? cfg.rowMenu(r) : [];
    if (!extra.length) return addToView(r);
    const items = [...(r.loc ? [] : [{ label: 'Add to view…', run: () => addToView(r) }]), ...extra];
    const pick = await ask(stripExt(r.name), items.map((x) => x.label), false, 'Choose');
    if (!pick) return;
    const msg = await items[pick.index].run({ ask, say, setThumb });
    await load(true);
    if (typeof msg === 'string' && msg) say(msg);
  }
  async function addToView(r) {
    if (!r) return;
    if (r.loc) { say('Open the location first, then add items from inside it.'); return; }
    if (r.inView && viewId != null && !stack.length) { say('Already in this view.'); return; }
    const pick = await ask('Add to view', views.map((v) => v.name), true, 'Add');
    if (!pick) return;
    let id;
    if (pick.name !== undefined) { id = await createView(pick.name); if (id == null) return; }
    else id = views[pick.index].id;
    try { await api.views.add(K, id, r.path); } catch { say('Could not add that item.'); return; }
    await refreshViews(); say(`Added “${stripExt(r.name)}” to ${views.find((v) => v.id === id).name}.`);
    if (viewId === id) await load(true);
  }
  async function createView(name) {
    try { const v = await api.views.create(K, name); await refreshViews(); return v.id; }
    catch (e) { say(/already exists/.test(e.message) ? 'A view with that name already exists.' : 'Could not create the view.'); return null; }
  }
  async function newView() {
    const r = await ask('New view', [], true, 'Create');
    if (r && r.name !== undefined) { const id = await createView(r.name); if (id != null) await switchView(id); }
  }
  async function deleteView() {
    const v = curView(); if (!v) return;
    if (!confirm(`Delete the view “${v.name}”?\n\nOnly the view is deleted; your files are not touched.`)) return;
    await api.views.delete(K, v.id); viewId = null; await refreshViews(); await switchView(null);
  }

  // ---- small modal: choose a view or type a new name. Resolves {index} | {name} | null ----
  function ask(title, labels, allowNew, okLabel = 'OK') {
    return new Promise((resolve) => {
      const items = [...labels.map((l) => ({ label: l })), ...(allowNew ? [{ label: '+ New view…', isNew: true }] : [])];
      const box = document.createElement('div'); box.className = 'modal';
      const card = document.createElement('div'); card.className = 'mcard';
      card.append(text('h3', '', title));
      const ul = document.createElement('div'); ul.className = 'mitems';
      const cancel = text('button', 'mcancel', 'Cancel'); cancel.addEventListener('click', () => closeModal(null));
      const ok = text('button', 'primary mok', okLabel); ok.addEventListener('click', () => confirmModal());
      const brow = document.createElement('div'); brow.className = 'mbtns'; brow.append(cancel, ok);
      card.append(ul, brow, text('div', 'mhint', 'Enter = ' + okLabel + '   ·   Esc = Cancel')); box.append(card); el.append(box);
      box.addEventListener('click', (e) => { if (e.target === box) closeModal(null); });
      modal = { el: box, ul, items, sel: 0, resolve, input: null };
      drawModal();
      if (items.length === 1 && items[0].isNew) typeName(); // nothing to choose: go straight to typing
    });
  }
  function drawModal() {
    modal.ul.innerHTML = '';
    modal.items.forEach((it, i) => {
      const row = text('div', 'mitem' + (i === modal.sel ? ' sel' : ''), it.label);
      row.addEventListener('click', () => { modal.sel = i; if (it.isNew) typeName(); else drawModal(); });
      row.addEventListener('dblclick', () => { modal.sel = i; chooseModal(); });
      modal.ul.append(row);
      if (i === modal.sel) row.scrollIntoView({ block: 'nearest' }); // keyboard selection stays visible in long lists
    });
  }
  function typeName() {
    const i = modal.items.findIndex((x) => x.isNew); modal.sel = i; drawModal();
    const inp = document.createElement('input'); inp.type = 'text'; inp.placeholder = 'Name of the new view'; inp.maxLength = 60; inp.spellcheck = false;
    modal.ul.children[i].replaceWith(inp); modal.input = inp; inp.focus();
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') confirmModal();
      else if (e.key === 'Escape') { modal.input = null; drawModal(); inp.blur(); }
    });
  }
  // OK button / Enter: confirm the typed name or the highlighted item
  function confirmModal() {
    if (!modal) return;
    if (modal.input) { const n = modal.input.value.trim(); if (n) closeModal({ name: n }); else modal.input.focus(); }
    else chooseModal();
  }
  function chooseModal() {
    const it = modal.items[modal.sel];
    if (!it) return;
    if (it.isNew) typeName(); else closeModal({ index: modal.sel });
  }
  function closeModal(result) { const m = modal; modal = null; m.el.remove(); if (document.activeElement) document.activeElement.blur(); m.resolve(result); }

  // ---- details page: cfg.detail fills the page (info + optional backdrop); cfg.play starts the item ----
  let detailKeyFn = null;
  async function openDetail(r) {
    const my = ++token;
    detailFile = r;
    detailEl = document.createElement('div'); detailEl.className = 'detail';
    const back = document.createElement('div'); back.className = 'backdrop';
    const info = document.createElement('div'); info.className = 'dinfo';
    const meta = text('div', 'dmeta', 'Reading details…');
    const tracks = text('div', 'dtracks', '');
    const btns = document.createElement('div'); btns.className = 'dbtns';
    const play = text('button', 'primary', cfg.play ? '▶  Play' : '▶  Play (coming soon)');
    if (!cfg.play) play.disabled = true;
    const addb = text('button', '', 'Add to view…'); const bk = text('button', '', 'Back');
    play.addEventListener('click', playNow); addb.addEventListener('click', () => addToView(detailFile)); bk.addEventListener('click', closeDetail);
    btns.append(play, addb, bk);
    info.append(text('h2', '', stripExt(r.name)), meta, tracks, btns);
    detailEl.append(back, info);
    el.querySelector('.mlist').hidden = true; el.append(detailEl);
    (cfg.play ? play : addb).focus();
    detailKeyFn = null;
    try { await cfg.detail(r, { meta, tracks, back, btns, bk, onKey: (fn) => { detailKeyFn = fn; }, current: () => my === token }); }
    catch { if (my === token) meta.textContent = 'Could not read this file.'; }
  }
  function closeDetail() {
    token++; if (detailEl) detailEl.remove();
    detailEl = null; detailFile = null; el.querySelector('.mlist').hidden = false; draw();
    if (document.activeElement) document.activeElement.blur();
  }
  async function playNow() {
    if (!detailFile || !cfg.play) return;
    const err = await cfg.play(detailFile);
    if (typeof err === 'string' && err && detailEl) { const t = detailEl.querySelector('.dtracks'); if (t) t.textContent = err; }
  }

  // ---- library actions ----
  async function addPath() {
    const v = input.value.trim(); if (!v) return;
    try { await api.library.add(K, v); input.value = ''; } catch (e) { say('Could not add that folder.'); return; }
    await switchView(null);
  }
  async function pick() {
    try { await api.library.pick(K); } catch { say('Could not add that folder.'); return; }
    await switchView(null);
  }

  // Returns true if the key was used; false lets the shell move focus back to the sidebar.
  function key(k) {
    if (modal) {
      if (modal.input) return true; // typing: the text box handles its own keys
      if (k === 'ArrowDown') modal.sel = Math.min(modal.items.length - 1, modal.sel + 1);
      else if (k === 'ArrowUp') modal.sel = Math.max(0, modal.sel - 1);
      else if (k === 'Enter') chooseModal();
      else if (k === 'Escape' || k === 'Backspace' || k === 'ArrowLeft') closeModal(null);
      if (modal) drawModal();
      return true;
    }
    if (k === 'PrevView' || k === 'NextView') { cycleView(k === 'NextView' ? 1 : -1); return true; }
    if (detailEl) {
      if (detailKeyFn && detailKeyFn(k)) return true;
      if (k === 'Enter') { playNow(); return true; }
      if (k === 'Add') { addToView(detailFile); return true; }
      if (k === 'Escape' || k === 'Backspace' || k === 'ArrowLeft') { closeDetail(); return true; }
      return true;
    }
    const r = rows[sel];
    const g = geo(), tiles = g.cols > 1 || tilesNow(), lastRow = Math.floor((rows.length - 1) / g.cols), pg = tiles ? g.cols * Math.max(1, Math.floor(listEl.clientHeight / g.rh)) : 10;
    if (k === 'Layout') { if (cfg.tiles) setLayout(mode === 'tiles' ? 'list' : 'tiles'); return true; }
    if (k === 'ArrowDown') { if (Math.floor(sel / g.cols) < lastRow) sel = Math.min(rows.length - 1, sel + g.cols); reveal(); return true; }
    if (k === 'ArrowUp') { sel = Math.max(0, sel - g.cols); reveal(); return true; }
    if (k === 'PageDown') { sel = Math.min(rows.length - 1, sel + pg); reveal(); return true; }
    if (k === 'PageUp') { sel = Math.max(0, sel - pg); reveal(); return true; }
    if (k === 'Home') { sel = 0; reveal(); return true; }
    if (k === 'End') { sel = Math.max(0, rows.length - 1); reveal(); return true; }
    if (tilesNow() && k === 'ArrowRight') { sel = Math.min(rows.length - 1, sel + 1); reveal(); return true; }
    if (tilesNow() && k === 'ArrowLeft' && sel % g.cols > 0) { sel--; reveal(); return true; }
    if (k === 'Enter' || k === 'ArrowRight') { activate(); return true; }
    if (k === 'Add') { rowAction(r); return true; }
    if (k === 'Remove' || k === 'Delete') { if (r) removeRow(r); return true; }
    if (k === 'Backspace' || k === 'Escape' || k === 'ArrowLeft') { up().then((did) => { if (!did) Shell.toSidebar(); }); return true; }
    return false;
  }

  function mount(root) {
    el = root; detailEl = null; detailFile = null; modal = null; token++;
    el.innerHTML = `<h1>${cfg.title}</h1>
      <div class="mlist">
        <div class="bar">
          <button id="m-pick">Add folder…</button>
          <input id="m-path" type="text" placeholder="…or type a folder path and press Enter" spellcheck="false">
          ${cfg.rescan ? '<button id="m-rescan" title="Check all locations: make new preview images, remove old ones">Rescan previews</button>' : ''}
        </div>
        <div class="vtabs"><div id="m-tabs"></div><span class="vright">${cfg.tiles ? '<button id="m-layout" class="vdel" title="List or tiles (V / Select)"></button>' : ''}<button id="m-del" class="vdel" hidden>Delete view</button></span></div>
        <div class="crumbrow"><button id="m-up" class="upbtn" hidden title="Go up one level (Backspace / B)">← Up</button><div id="m-crumb" class="crumb"></div></div>
        <div id="m-list" class="vlist"><div id="m-spacer"></div></div>
        <div id="m-status" class="status"></div>
      </div>`;
    el.querySelector('h1').innerHTML = cfg.title.replace('&', '&amp;');
    listEl = el.querySelector('#m-list'); spacer = el.querySelector('#m-spacer');
    crumbEl = el.querySelector('#m-crumb'); statusEl = el.querySelector('#m-status'); input = el.querySelector('#m-path');
    tabsEl = el.querySelector('#m-tabs'); delBtn = el.querySelector('#m-del'); upBtn = el.querySelector('#m-up');
    layoutBtn = el.querySelector('#m-layout');
    if (layoutBtn) { layoutBtn.textContent = mode === 'tiles' ? 'Show list' : 'Show tiles'; layoutBtn.addEventListener('click', () => setLayout(mode === 'tiles' ? 'list' : 'tiles')); }
    new ResizeObserver(() => { if (listEl && listEl.isConnected && !detailEl) { layout(); draw(); } }).observe(listEl);
    upBtn.addEventListener('click', () => up());
    el.querySelector('#m-pick').addEventListener('click', pick);
    const rs = el.querySelector('#m-rescan'); if (rs) rs.addEventListener('click', async () => { if (!(await cfg.rescan())) say('A scan is already running.'); });
    delBtn.addEventListener('click', deleteView);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') addPath(); if (e.key === 'Escape') input.blur(); });
    listEl.addEventListener('scroll', draw);
    refreshViews().then(() => load(true));
  }
  return { mount, key };
}

// ---- Movies & Shows ----
const Movies = createBrowser({
  kind: 'movies', title: 'Movies & Shows', rowHeight: 52, fileIcon: FILM,
  emptyLocations: 'No locations yet. Add a folder that holds your movies and shows.',
  async detail(r, ui) {
    const i = await window.slmec.video.info(r.path);
    if (!ui.current()) return;
    const parts = [];
    if (i.duration) parts.push(fmtDur(i.duration));
    if (i.video) parts.push(`${i.video.width}×${i.video.height}`, i.video.codec.toUpperCase());
    parts.push(fmtSize(i.size));
    ui.meta.textContent = parts.join('  ·  ');
    const lines = [];
    if (i.audio.length) lines.push('Audio: ' + i.audio.map((a) => [a.lang, a.codec.toUpperCase(), chan(a.channels)].filter(Boolean).join(' ')).join(', '));
    if (i.subs.length) lines.push('Subtitles: ' + i.subs.map((a) => a.lang || a.codec).join(', '));
    ui.tracks.textContent = lines.join('\n');
    const img = await window.slmec.video.frame(r.path, i.duration);
    if (ui.current() && img) { ui.back.style.backgroundImage = `url(${img})`; ui.back.classList.add('on'); }
  },
  play: (r) => window.slmec.video.play(r.path),
  rescan: () => window.slmec.video.rescan(),
  tiles: true,
  rowMenu(r) {
    const out = [];
    if (!r.isDir && !r.loc) out.push({ label: 'New preview image', async run({ say, setThumb }) {
      say('Making a new preview image…');
      const u = await window.slmec.video.frame(r.path, 0, true);
      if (!u) return 'Could not make a preview image for this video.';
      setThumb(r.path, u); return 'New preview image saved.';
    } });
    out.push({ label: 'Rescan previews', async run() { return (await window.slmec.video.rescan()) ? 'Scanning previews, progress is shown at the bottom right.' : 'A scan is already running.'; } });
    return out;
  },
});
