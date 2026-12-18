// DOOM tab: games (IWADs) as generated-art tiles, then per-game map pack / mods / start map / skill, then Play (GZDoom opens in its own window).
// Port of the DoomDad launcher screens. Keys come from the shell (handleKey names); focus follows the DOM focus like a TV launcher.
const Doom = (() => {
  const SKILLS = ["I'm Too Young to Die", 'Hey, Not Too Rough', 'Hurt Me Plenty', 'Ultra-Violence', 'Nightmare!'];
  const ART = { // [glyph, colour 1, colour 2, emblem]
    'doom.wad': ['I', '#d23a22', '#3e0c07', 'pent'], 'doom1.wad': ['I', '#d23a22', '#3e0c07', 'pent'], 'doom_se.wad': ['I', '#d23a22', '#3e0c07', 'pent'],
    'doom2.wad': ['II', '#ee7a1c', '#4a1c05', 'pent'], 'plutonia.wad': ['P', '#b58a3f', '#33250c', 'skull'], 'tnt.wad': ['T', '#5e86b3', '#122033', 'skull'],
    'heretic.wad': ['H', '#c9a22c', '#352607', 'wing'], 'heretic_basic.wad': ['H', '#c9a22c', '#352607', 'wing'], 'heretic_ext.wad': ['H', '#c9a22c', '#352607', 'wing'],
    'hexen.wad': ['X', '#7a67bf', '#1b1536', 'rune'], 'hexdd.wad': ['DD', '#7a67bf', '#1b1536', 'rune'],
    'freedoom1.wad': ['F1', '#44a56e', '#0c2e1d', 'pent'], 'freedoom2.wad': ['F2', '#44a56e', '#0c2e1d', 'pent'],
    'chex.wad': ['C', '#59b6c4', '#0e2e33', 'ring'], 'hacx.wad': ['HX', '#c24c8e', '#34102a', 'ring'], 'strife1.wad': ['S', '#8c8c8c', '#222222', 'rune'],
  };
  // Emblems drawn on a 240x150 tile around (120,70): generated vector art, no downloaded images.
  const EMBLEM = {
    pent: '<circle cx="120" cy="70" r="46"/><circle cx="120" cy="70" r="38"/><path d="M120 32l22 67-57-41h70l-57 41z"/>',
    skull: '<circle cx="120" cy="70" r="46"/><path d="M92 76c0-18 12-30 28-30s28 12 28 30c0 8-4 12-8 14v10H100V90c-4-2-8-6-8-14z"/><circle cx="110" cy="72" r="6"/><circle cx="130" cy="72" r="6"/>',
    wing: '<circle cx="120" cy="70" r="46"/><path d="M120 40c-10 12-30 18-52 16 12 6 20 16 24 28-6-2-12-2-18 0 14 4 26 4 46 0 20 4 32 4 46 0-6-2-12-2-18 0 4-12 12-22 24-28-22 2-42-4-52-16z"/>',
    rune: '<circle cx="120" cy="70" r="46"/><path d="M120 30v80M96 50l24 20 24-20M96 90l24-20 24 20"/>',
    ring: '<circle cx="120" cy="70" r="46"/><circle cx="120" cy="70" r="30"/><circle cx="120" cy="70" r="14"/>',
  };
  const CHEV = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const PLAY = '<svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const keyOf = (a) => `${a.kind}/${a.rel}`;
  const api = window.slmec.doom;

  const S = { loaded: false, root: '', iwads: [], addons: [], warnings: [], version: '', iwad: null, pack: '', mods: new Set(), map: '', skill: 2, args: '',
              screen: 'home', pick: null, stack: [], memo: {}, playing: false, msg: '' };
  let el = null;

  const curIwad = () => S.iwads.find((w) => w.file === S.iwad) || null;
  const packs = () => S.addons.filter((a) => a.is_pack);
  const mods = () => S.addons.filter((a) => !a.is_pack);
  const byKey = (k) => S.addons.find((a) => keyOf(a) === k);
  function incompat(iwad, a) {
    if (!iwad || !a.is_pack) return '';
    if (a.family && a.family !== iwad.family) return `needs ${a.family[0].toUpperCase()}${a.family.slice(1)}`;
    if (a.format && iwad.format && a.format !== iwad.format) return `needs ${a.format === 'map' ? 'MAPxx' : 'ExMy'}-style maps`;
    return '';
  }
  function mapsList() { const p = S.pack && byKey(S.pack); if (p && p.maps.length) return p.maps; const w = curIwad(); return w ? w.maps : []; }
  function normalize() {
    const w = curIwad();
    if (S.pack) { const p = byKey(S.pack); if (!p || incompat(w, p)) S.pack = ''; }
    for (const k of [...S.mods]) if (!byKey(k)) S.mods.delete(k);
    if (S.map && !mapsList().includes(S.map)) S.map = '';
  }
  const save = () => api.save({ iwad: S.iwad || '', addons: [S.pack, ...S.mods].filter(Boolean), skill: S.skill, args: S.args, map: S.map });
  async function load() {
    const d = await api.state();
    Object.assign(S, { root: d.root, iwads: d.iwads, addons: d.addons, warnings: d.warnings, version: d.version, loaded: true });
    const st = d.settings || {};
    if (st.iwad && S.iwads.some((w) => w.file === st.iwad)) S.iwad = st.iwad; else if (!curIwad()) S.iwad = (S.iwads.find((w) => /^doom2\.wad$/i.test(w.file)) || S.iwads[0] || {}).file || null;
    S.skill = Number.isInteger(st.skill) ? st.skill : S.skill;
    S.args = typeof st.args === 'string' ? st.args : S.args;
    S.map = st.map || S.map;
    S.pack = ''; S.mods = new Set();
    for (const k of Array.isArray(st.addons) ? st.addons : []) { const a = byKey(k); if (!a) continue; if (a.is_pack) S.pack = keyOf(a); else S.mods.add(keyOf(a)); }
    normalize();
  }

  // ---- art: one generated SVG per game (gradient, emblem, big glyph); colours come from the table, unknown games get a hue from their file name ----
  function artOf(w) {
    const a = ART[w.file.toLowerCase()];
    if (a) return a;
    let h = 0; for (const c of w.file) h = (h * 31 + c.charCodeAt(0)) % 360;
    return [w.name.trim().charAt(0).toUpperCase(), `hsl(${h} 55% 48%)`, `hsl(${h} 60% 12%)`, 'ring'];
  }
  let artId = 0;
  function artSvg(w) {
    const [glyph, c1, c2, emb] = artOf(w), id = 'dg' + artId++;
    return `<svg class="dart" viewBox="0 0 240 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>
      <radialGradient id="${id}" cx="50%" cy="40%" r="80%"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient>
      <linearGradient id="${id}v" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".78"/></linearGradient></defs>
      <rect width="240" height="150" fill="url(#${id})"/>
      <g fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="2.5" stroke-linejoin="round">${EMBLEM[emb]}</g>
      <text x="120" y="92" text-anchor="middle" font-size="${glyph.length > 1 ? 66 : 84}" font-weight="900" fill="#fff" fill-opacity=".92" stroke="#000" stroke-opacity=".35" stroke-width="2" font-family="Inter, sans-serif">${esc(glyph)}</text>
      <rect width="240" height="150" fill="url(#${id}v)"/></svg>`;
  }
  const sub = (w) => (w.maps.length ? `${w.maps.length} maps` : 'Game');
  const skillName = () => SKILLS[S.skill];
  const packName = () => (S.pack ? byKey(S.pack).name : 'None');

  // ---- views ----
  function setupView() {
    return `<div class="dsetup"><h1>DOOM</h1><p>Choose the folder that holds your DOOM files. It needs a <b>DoomWads</b> folder (your DOOM, DOOM II, Heretic… files), and can have <b>Map Packs</b> and <b>Mods</b> folders. Nothing in it is ever changed.</p>
      <div class="dline"><input class="dfield" id="d-root" placeholder="/path/to/Doom" spellcheck="false" autocomplete="off"><button data-nav data-id="setroot">Use this folder</button></div>
      <div class="dline"><button class="primary" data-nav data-id="pickroot">Choose folder…</button></div>
      ${S.msg ? `<p class="dwarn">${esc(S.msg)}</p>` : ''}</div>`;
  }
  function homeView() {
    if (!S.root) return setupView();
    const w = curIwad();
    if (!w) return `<div class="dsetup"><h1>No games found</h1><p>Put DOOM.WAD, DOOM2.WAD, Heretic.WAD… in a <b>DoomWads</b> folder inside your DOOM folder, then rescan.</p>
      ${S.warnings.length ? `<p class="dwarn">${esc(S.warnings.join('\n'))}</p>` : ''}<div class="dline"><button data-nav data-id="rescan">Rescan</button><button data-nav data-id="options">Options</button></div></div>`;
    const nm = S.mods.size;
    const chips = [S.pack ? packName() : 'No map pack', `${nm} mod${nm === 1 ? '' : 's'}`, S.map || 'Title screen', skillName()];
    const tiles = S.iwads.map((x) => `<button class="dtile${x.file === S.iwad ? ' sel' : ''}" data-nav data-id="tile:${esc(x.file)}" aria-label="${esc(x.name)}">${artSvg(x)}<span class="dcap"><b>${esc(x.name)}</b><i>${esc(sub(x))}</i></span></button>`).join('');
    return `<div class="dhome"><div class="dhero"><div class="dinfo"><div class="dlabel">CONTINUE WHERE YOU LEFT OFF</div><div class="dtitle">${esc(w.name)}</div>
      <div class="dchips">${chips.map((c) => `<span class="dchip">${esc(c)}</span>`).join('')}</div></div>
      <button class="primary dplay" data-nav data-id="play">${PLAY}PLAY</button></div>
      <div><div class="dlabel">YOUR GAMES</div><div class="dtiles">${tiles}</div></div></div>`;
  }
  function gameView() {
    const w = curIwad();
    const rows = [['row:pack', 'Map pack', packName()], ['row:mods', 'Mods', `${S.mods.size} on`], ['row:map', 'Start map', S.map || 'Title screen'], ['row:skill', 'Skill', skillName()]];
    return `<div class="dgame"><div class="dbig">${artSvg(w)}<span class="dcap"><b>${esc(w.name)}</b><i>${esc(sub(w))}</i></span></div>
      <div class="dmenu"><button class="primary dplay" data-nav data-id="play">${PLAY}PLAY</button>
      ${rows.map((r) => `<button class="drow" data-nav data-id="${r[0]}"><span class="k">${r[1]}</span><span class="v">${esc(r[2])}</span>${CHEV}</button>`).join('')}</div></div>`;
  }
  function card(id, name, subtxt, on, kind, disabled) {
    return `<button class="dcard${on ? ' on' : ''}" ${disabled ? 'disabled' : 'data-nav'} data-id="${esc(id)}"><span class="t"><b>${esc(name)}</b>${subtxt ? `<i>${esc(subtxt)}</i>` : ''}</span><span class="${kind === 'multi' ? 'dtrack' : 'ddot'}"></span></button>`;
  }
  function pickView() {
    const w = curIwad(), k = S.pick;
    let title, note, grid;
    if (k === 'pack') {
      title = 'Map pack'; note = 'Choose one';
      grid = `<div class="dgrid c2">${card('pick:pack:', 'None', 'Play the base game', !S.pack, 'single')}${packs().map((a) => { const why = incompat(w, a); return card(`pick:pack:${encodeURIComponent(keyOf(a))}`, a.name, why || (a.maps.length ? `${a.maps.length} maps` : ''), S.pack === keyOf(a), 'single', !!why); }).join('')}</div>`;
    } else if (k === 'mods') {
      title = 'Mods'; note = `${S.mods.size} of ${mods().length} active`;
      grid = mods().length ? `<div class="dgrid c2">${mods().map((a) => card(`pick:mods:${encodeURIComponent(keyOf(a))}`, a.name, '', S.mods.has(keyOf(a)), 'multi')).join('')}</div>` : '<p class="dsub">No mods found. Put them in a Mods folder inside your DOOM folder.</p>';
    } else {
      title = 'Start map'; note = 'Choose one';
      grid = `<div class="dgrid c4">${card('pick:map:', 'Title screen', '', !S.map, 'single')}${mapsList().map((m) => card(`pick:map:${m}`, m, '', S.map === m, 'single')).join('')}</div>`;
    }
    return `<div class="dpick"><div class="dhead"><h1>${title}</h1><div class="dsub">${note}</div></div>${grid}</div>`;
  }
  function optionsView() {
    return `<div class="dopts"><h1>Options</h1>
      <div class="dbox"><div class="k">Skill</div><div class="dseg">${SKILLS.map((n, i) => `<button class="${i === S.skill ? 'on' : ''}" data-nav data-id="skill:${i}" aria-label="${esc(n)}">${i + 1}</button>`).join('')}</div>
        <div class="dsub">${esc(skillName())} (used when a start map is chosen)</div></div>
      <div class="dbox"><div class="k">Extra GZDoom arguments</div><input class="dfield" id="d-args" value="${esc(S.args)}" placeholder="+fullscreen 1 -nomonsters" spellcheck="false" autocomplete="off"></div>
      <div class="dbox"><div class="k">DOOM folder</div><div class="dsub">${esc(S.root)}</div><div class="dline"><button data-nav data-id="pickroot">Change folder…</button><button data-nav data-id="rescan">Rescan</button></div></div>
      ${S.warnings.length ? `<p class="dwarn">${esc(S.warnings.join('\n'))}</p>` : ''}${S.version ? `<div class="dsub">GZDoom ${esc(S.version.replace(/^g/, ''))}</div>` : ''}</div>`;
  }
  const PICK_TITLES = { pack: 'Map pack', mods: 'Mods', map: 'Start map' };
  function crumbView() {
    if (S.screen === 'home') return '';
    const w = curIwad(), parts = ['DOOM'];
    if (S.screen === 'options') parts.push('Options');
    else { if (w) parts.push(w.name); if (S.screen === 'pick') parts.push(PICK_TITLES[S.pick] || ''); }
    return `<div class="dcrumbrow"><button class="upbtn" data-nav data-id="back" title="Back (Esc / Backspace / B)">← Back</button><div class="dcrumb">${parts.map(esc).join('  ›  ')}</div></div>`;
  }
  const VIEWS = { home: homeView, game: gameView, pick: pickView, options: optionsView };
  const LEGEND = { home: 'Enter select · Y options · Start play', game: 'Enter change · Start play · Esc back', pick: 'Enter choose · Esc back', options: 'Enter select · Esc back' };

  // ---- painting (CSP blocks inline styles, so nothing dynamic is styled; the SVGs carry their own colours) ----
  const activeId = () => { const e = document.activeElement; return e && el && el.contains(e) && e.dataset ? e.dataset.id || '' : ''; };
  const findId = (id) => [...el.querySelectorAll('[data-id]')].find((e) => e.dataset.id === id && !e.disabled);
  function defaultFocus() {
    if (S.screen === 'home' || S.screen === 'game') return 'play';
    if (S.screen === 'pick') { const on = el.querySelector('.dcard.on:not([disabled])'); return on ? on.dataset.id : ''; }
    return '';
  }
  function render(focusId) {
    if (!el) return;
    const want = focusId || activeId();
    const main = el.querySelector('.dmain'), top = main.scrollTop;
    if (!S.iwads.length && S.screen !== 'options') S.screen = 'home';
    main.innerHTML = S.loaded ? crumbView() + VIEWS[S.screen]() : '<p class="dsub">Reading your DOOM folder…</p>';
    main.scrollTop = top;
    el.querySelector('.dlegend').textContent = S.root ? LEGEND[S.screen] : '';
    const target = (want && findId(want)) || findId(defaultFocus()) || el.querySelector('.dmain [data-nav]');
    if (target) { target.focus({ preventScroll: true }); target.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  }

  // ---- navigation ----
  function go(screen, pick) { S.memo[S.screen] = activeId(); S.stack.push({ screen: S.screen, pick: S.pick }); S.screen = screen; S.pick = pick || null; render(S.memo[`${screen}:${pick || ''}`] || '__none__'); }
  function back() {
    const prev = S.stack.pop();
    if (!prev) return false;
    S.memo[`${S.screen}:${S.pick || ''}`] = activeId();
    S.screen = prev.screen; S.pick = prev.pick; render(S.memo[prev.screen] || '__none__');
    return true;
  }
  const candidates = () => [...el.querySelectorAll('.dmain [data-nav]')].filter((e) => !e.disabled && e.offsetParent !== null);
  function move(dir) {
    const cands = candidates(), cur = document.activeElement;
    if (!cur || !cands.includes(cur)) { if (cands[0]) cands[0].focus(); return; }
    const r = cur.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bs = Infinity;
    for (const e of cands) {
      if (e === cur) continue;
      const q = e.getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy;
      let p, s;
      if (dir === 'right') { if (dx <= 2) continue; p = dx; s = Math.abs(dy); }
      else if (dir === 'left') { if (dx >= -2) continue; p = -dx; s = Math.abs(dy); }
      else if (dir === 'down') { if (dy <= 2) continue; p = dy; s = Math.abs(dx); }
      else { if (dy >= -2) continue; p = -dy; s = Math.abs(dx); }
      const score = p + s * 3;
      if (score < bs) { bs = score; best = e; }
    }
    if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', inline: 'center' }); return true; }
    return false;
  }

  // ---- actions ----
  async function rescan() { await load(); S.screen = 'home'; S.stack = []; S.pick = null; render('__none__'); }
  function showMsg(title, body) { S.msg = ''; const m = el.querySelector('.dmodal'); m.querySelector('h2').textContent = title; m.querySelector('pre').textContent = body; m.hidden = false; m.querySelector('button').focus(); }
  function closeMsg() { el.querySelector('.dmodal').hidden = true; render(); }
  async function play() {
    if (S.playing || !curIwad()) return;
    const a = el.querySelector('#d-args'); if (a) S.args = a.value;
    save();
    S.playing = true; el.querySelector('.dplaying').hidden = false;
    const r = await api.launch({ iwad: S.iwad, pack: S.pack, mods: [...S.mods], map: S.map, skill: S.skill, args: S.args });
    S.playing = false; el.querySelector('.dplaying').hidden = true;
    if (r && r.error) showMsg(r.error.title, r.error.body); else render();
  }
  async function setRoot(res) {
    if (res && res.error) { S.msg = res.error; render(); return; }
    if (res && res.canceled) return;
    S.msg = ''; S.iwad = null; await rescan();
  }
  function act(id) {
    if (id === 'mok') return closeMsg();
    if (id === 'back') return void back();
    if (id === 'play') return play();
    if (id === 'options') return go('options');
    if (id === 'rescan') return rescan();
    if (id === 'pickroot') return api.pickRoot().then(setRoot);
    if (id === 'setroot') return api.setRoot(el.querySelector('#d-root').value).then(setRoot);
    if (id.startsWith('tile:')) { S.iwad = id.slice(5); normalize(); save(); return go('game'); }
    if (id === 'row:pack') return go('pick', 'pack');
    if (id === 'row:mods') return go('pick', 'mods');
    if (id === 'row:map') return go('pick', 'map');
    if (id === 'row:skill') { S.skill = (S.skill + 1) % 5; save(); return render(); }
    if (id.startsWith('skill:')) { S.skill = +id.slice(6); save(); return render(); }
    if (id.startsWith('pick:')) {
      const [, kind, enc = ''] = id.split(':'), val = decodeURIComponent(enc);
      if (kind === 'mods') { if (S.mods.has(val)) S.mods.delete(val); else S.mods.add(val); save(); return render(); }
      if (kind === 'pack') { S.pack = val; normalize(); } else S.map = val;
      save(); back();
    }
  }

  // Returns true if the key was used; false hands focus back to the sidebar.
  function key(k) {
    if (S.playing) return true;
    const modal = !el.querySelector('.dmodal').hidden;
    if (modal) { if (k === 'Enter' || k === 'Escape') closeMsg(); return true; }
    const typing = document.activeElement && document.activeElement.tagName === 'INPUT';
    if (typing) { if (k === 'Escape') document.activeElement.blur(); return false; }
    const dirs = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    if (dirs[k]) {
      const moved = move(dirs[k]);
      if (!moved && k === 'ArrowLeft' && S.screen === 'home') return false; // leftmost on the home screen: back to the sidebar
      return true;
    }
    if (k === 'Enter') { const e = document.activeElement; if (e && e.dataset && e.dataset.id) act(e.dataset.id); return true; }
    if (k === 'Play') { play(); return true; }
    if (k === 'Add') { if (S.screen === 'home' && S.root) act('options'); return true; }
    if (k === 'Escape' || k === 'Backspace') return back();
    return false;
  }

  function mount(root) {
    el = root;
    el.innerHTML = `<div class="doom"><div class="dmain"></div><div class="dlegend"></div>
      <div class="dplaying" hidden><div>GZDoom is running…</div></div>
      <div class="dmodal" hidden><div class="ddialog"><h2></h2><pre></pre><button data-nav data-id="mok">OK</button></div></div></div>`;
    el.addEventListener('click', (e) => { const t = e.target.closest('[data-id]'); if (t && !t.disabled && t.tagName !== 'INPUT') act(t.dataset.id); });
    el.addEventListener('mouseover', (e) => { const t = e.target.closest('[data-nav]'); if (t && t !== document.activeElement && !S.playing && t.tagName !== 'INPUT') t.focus({ preventScroll: true }); });
    el.addEventListener('input', (e) => { if (e.target.id === 'd-args') { S.args = e.target.value; save(); } });
    el.addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT' && e.key === 'Enter') { if (e.target.id === 'd-root') act('setroot'); else e.target.blur(); e.stopPropagation(); } });
    S.stack = []; S.screen = 'home'; S.pick = null;
    render();
    load().then(() => render('__none__'));
  }
  return { mount, key };
})();
