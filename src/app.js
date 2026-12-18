// Sidebar shell: mouse, keyboard and gamepad (browser Gamepad API) navigation.
const TABS = [
  { id: 'movies', name: 'Movies & Shows', desc: 'Your video locations, listed like a file explorer.' },
  { id: 'music', name: 'Music', desc: 'SLMP player, full screen inside this app.' },
  { id: 'emulation', name: 'Emulation', desc: 'Retro game library.' },
  { id: 'doom', name: 'DOOM', desc: 'GZDoom launcher.' },
  { id: 'controls', name: 'Controls', desc: 'Steam Controller / Steam Deck pad setup.' },
];
const list = document.getElementById('tabs');
const content = document.getElementById('content');
let active = 0; // open tab (index into TABS)
let dragFrom = -1;
let zone = 'sidebar'; // 'sidebar' | 'content': which pane receives keys and gamepad
// native: true = the tab's page is a separate view drawn over the content area (main.js); the shell only moves focus there
const VIEWS = { movies: Movies, emulation: Emulation, doom: Doom, controls: Controls, music: { native: true, mount() {}, key() { return false; } } };
const Shell = { toSidebar() { zone = 'sidebar'; document.body.classList.remove('in-content'); if (document.activeElement) document.activeElement.blur(); },
                toContent() {
    const v = VIEWS[TABS[active].id];
    if (!v) return;
    zone = 'content'; document.body.classList.add('in-content');
    if (v.native) window.slmec.focusContent(TABS[active].id);
  } };
window.slmec.onZoneSidebar(() => Shell.toSidebar());
let focus = 0;  // highlighted sidebar row

const winBtn = document.getElementById('winbtn');
let isFull = true;
function setFull(v) { isFull = v; winBtn.textContent = v ? 'Switch to window' : 'Switch to fullscreen'; }
setFull(true);
window.slmec.isFullscreen().then(setFull);
window.slmec.onFullscreen(setFull);
winBtn.addEventListener('click', () => window.slmec.toggleFullscreen());

function render() {
  winBtn.classList.toggle('focus', focus === TABS.length);
  [...list.children].forEach((li, i) => {
    li.classList.toggle('active', i === active);
    li.classList.toggle('focus', i === focus);
  });
  const t = TABS[active];
  content.style.setProperty('--tab', ACCENTS[t.id]);
  window.slmec.tabShow(t.id);
  content.innerHTML = svg(t.id, 'bgicon');
  const body = document.createElement('div'); body.className = 'body';
  content.append(body);
  if (VIEWS[t.id]) VIEWS[t.id].mount(body);
  else {
    const h = document.createElement('h1'); h.textContent = t.name;
    const p = document.createElement('p'); p.textContent = t.desc + ' (not built yet)';
    body.append(h, p);
  }
}
function buildList() {
  list.innerHTML = '';
  TABS.forEach((t, i) => {
    const li = document.createElement('li');
    li.draggable = true;
    li.style.setProperty('--tab', ACCENTS[t.id]);
    li.innerHTML = svg(t.id, 'ico');
    li.append(document.createTextNode(t.name));
    li.addEventListener('click', () => open(i));
    li.addEventListener('dragstart', (e) => { dragFrom = i; e.dataTransfer.effectAllowed = 'move'; li.classList.add('dragging'); });
    li.addEventListener('dragend', () => { dragFrom = -1; li.classList.remove('dragging'); [...list.children].forEach((x) => x.classList.remove('over')); });
    li.addEventListener('dragover', (e) => { if (dragFrom < 0) return; e.preventDefault(); [...list.children].forEach((x, j) => x.classList.toggle('over', j === i && j !== dragFrom)); });
    li.addEventListener('drop', (e) => { e.preventDefault(); if (dragFrom >= 0) reorder(dragFrom, i); });
    list.append(li);
  });
}
// Move tab `from` to position `to`, keep the same tab open/highlighted, save the order.
function reorder(from, to) {
  if (from === to) return;
  const openId = TABS[active].id, focusId = TABS[focus].id;
  const [t] = TABS.splice(from, 1);
  TABS.splice(to, 0, t);
  active = TABS.findIndex((x) => x.id === openId);
  focus = TABS.findIndex((x) => x.id === focusId);
  window.slmec.setSettings({ tabOrder: TABS.map((x) => x.id) });
  buildList();
  render();
}
function open(i) {
  const same = i === active;
  active = focus = i;
  window.slmec.setSettings({ lastTab: TABS[i].id });
  Shell.toSidebar();
  if (!same || !content.querySelector('.body')) render(); else render();
  Shell.toContent();
}
function move(d) { focus = (focus + d + TABS.length + 1) % (TABS.length + 1); render(); }

// One key path for keyboard and gamepad. Sidebar: up/down choose, Enter/Right open. Content: handled by the tab view.
function handleKey(k, e) {
  if (zone === 'content') {
    if (VIEWS[TABS[active].id].key(k)) return true;
    return false;
  }
  if (e && e.ctrlKey && k === 'ArrowDown' && focus < TABS.length - 1) reorder(focus, focus + 1);
  else if (e && e.ctrlKey && k === 'ArrowUp' && focus > 0 && focus < TABS.length) reorder(focus, focus - 1);
  else if (e && e.ctrlKey) return false;
  else if (k === 'ArrowDown') move(1);
  else if (k === 'ArrowUp') move(-1);
  else if ((k === 'Enter' || k === 'ArrowRight') && focus === TABS.length) { if (k === 'Enter') window.slmec.toggleFullscreen(); }
  else if (k === 'Enter' || k === 'ArrowRight') open(focus);
  else if (k === 'Escape') { focus = active; render(); }
  else return false;
  return true;
}
document.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return; // typing in a text box
  let k = e.key;
  if (zone === 'content') {
    if (e.ctrlKey && k === 'ArrowLeft') k = 'PrevView';
    else if (e.ctrlKey && k === 'ArrowRight') k = 'NextView';
    else if (!e.ctrlKey && !e.altKey && (k === 'a' || k === 'A')) k = 'Add';
    else if (!e.ctrlKey && !e.altKey && (k === 'v' || k === 'V')) k = 'Layout';
  }
  if (handleKey(k, e)) e.preventDefault();
});

// Gamepad: d-pad / left stick up-down, A (0) open. Edge-triggered with a repeat delay for the stick.
const PAD = { up: [12, 'ArrowUp'], down: [13, 'ArrowDown'], left: [14, 'ArrowLeft'], right: [15, 'ArrowRight'], a: [0, 'Enter'], b: [1, 'Escape'], x: [2, 'Remove'], y: [3, 'Add'], lb: [4, 'PrevView'], rb: [5, 'NextView'], start: [9, 'Play'], select: [8, 'Layout'] };
const prev = {};
const lastRepeat = {};
function poll() {
  const pad = [...(navigator.getGamepads() || [])].find(Boolean);
  if (pad) {
    const x = pad.axes[0] || 0, y = pad.axes[1] || 0, now = performance.now();
    const state = {
      up: !!pad.buttons[12]?.pressed || y < -0.6, down: !!pad.buttons[13]?.pressed || y > 0.6,
      left: !!pad.buttons[14]?.pressed || x < -0.6, right: !!pad.buttons[15]?.pressed || x > 0.6,
      a: !!pad.buttons[0]?.pressed, b: !!pad.buttons[1]?.pressed, x: !!pad.buttons[2]?.pressed, y: !!pad.buttons[3]?.pressed,
      lb: !!pad.buttons[4]?.pressed, rb: !!pad.buttons[5]?.pressed, start: !!pad.buttons[9]?.pressed, select: !!pad.buttons[8]?.pressed,
    };
    for (const k of Object.keys(PAD)) {
      const fire = state[k] && (!prev[k] || ((k === 'up' || k === 'down') && now - (lastRepeat[k] || 0) > 120 && now - (lastRepeat[k + 's'] || 0) > 350));
      if (state[k] && !prev[k]) lastRepeat[k + 's'] = now; // press start, for the initial repeat delay
      if (fire) { lastRepeat[k] = now; handleKey(PAD[k][1]); }
      prev[k] = state[k];
    }
  }
  requestAnimationFrame(poll);
}
window.slmec.getSettings().then((s) => {
  if (Array.isArray(s.tabOrder)) { const at = (t) => { const i = s.tabOrder.indexOf(t.id); return i < 0 ? 999 : i; }; TABS.sort((x, y) => at(x) - at(y)); } // tabs added after the order was saved go last
  const i = TABS.findIndex((t) => t.id === s.lastTab);
  active = focus = i >= 0 ? i : 0;
  buildList();
  render();
  poll();
});

// Preview scan progress (bottom right): shown while the background scan runs, then a short result line.
(() => {
  const bar = document.getElementById('scanbar'), txt = document.getElementById('scantext'), fill = document.getElementById('scanfill'); let hideT = null;
  function show(o) {
    if (!o) return; clearTimeout(hideT);
    txt.textContent = o.text; bar.classList.toggle('warn', !!o.warn); bar.classList.toggle('indef', !o.total || o.state === 'done');
    fill.style.setProperty('width', o.total ? Math.round(100 * o.done / o.total) + '%' : '0'); bar.hidden = false;
    if (o.state === 'done') hideT = setTimeout(() => { bar.hidden = true; }, o.warn ? 15000 : 5000);
  }
  window.slmec.video.onScan(show);
})();
