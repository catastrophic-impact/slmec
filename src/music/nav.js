// SLMEC addition to the SLMP page: list cursor + keyboard + gamepad navigation (Chromium only gives the Gamepad API to the focused page,
// so this page polls its own pad). Classic script loaded after renderer.js: it shares that script's globals (fileList, btnUp, handleCommand...).
// SPDX-License-Identifier: GPL-3.0-or-later
(() => {
  let cursor = 0;
  let cameFrom = null; // name of the folder we just left, so "up" puts the cursor back on it
  const rows = () => [...fileList.querySelectorAll('li')];
  const settingsOpen = () => !document.getElementById('settings-panel').hidden;
  const menuOpen = () => !screensaverMenu.hidden;

  function paint(scroll = true) {
    const r = rows();
    cursor = Math.max(0, Math.min(cursor, r.length - 1));
    r.forEach((li, i) => li.classList.toggle('cursor', i === cursor));
    if (scroll && r[cursor]) r[cursor].scrollIntoView({ block: 'nearest' });
  }
  // The list is rebuilt on every folder change: reset (or restore) the cursor.
  new MutationObserver(() => {
    const r = rows();
    const i = cameFrom ? r.findIndex((li) => li.title === cameFrom) : 0;
    cursor = Math.max(0, i); cameFrom = null; paint();
  }).observe(fileList, { childList: true });

  const move = (d) => { cursor += d; paint(); };
  const activate = () => { const li = rows()[cursor]; if (li) li.click(); };
  function back() {
    if (settingsOpen()) { document.getElementById('btn-settings-close').click(); return; }
    if (menuOpen()) { screensaverMenu.hidden = true; return; }
    if (!btnUp.disabled) { cameFrom = currentDirectory.split('/').filter(Boolean).pop() || null; btnUp.click(); }
    else window.api.toSidebar();
  }
  const openSaver = (fullscreen) => window.api.openScreensaver(currentSaverType(), { fullscreen });

  // ---- keyboard (typing in inputs is left alone; settings panel keeps its own keys) ----
  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.ctrlKey || e.altKey || settingsOpen()) return;
    const k = e.key;
    if (k === 'ArrowDown') move(1);
    else if (k === 'ArrowUp') move(-1);
    else if (k === 'PageDown') move(10);
    else if (k === 'PageUp') move(-10);
    else if (k === 'Home') { cursor = 0; paint(); }
    else if (k === 'End') { cursor = rows().length - 1; paint(); }
    else if (k === 'Enter') activate();
    else if (k === 'Backspace' || k === 'ArrowLeft') back();
    else return;
    e.preventDefault();
  });

  // ---- gamepad: D-pad/stick move, A open/play, B back (top folder: sidebar), Y play/pause, LB/RB prev/next, X visualizer (hold = fullscreen), Start settings ----
  const prev = {}, repeatAt = {};
  let xDown = 0;
  function poll() {
    const pad = [...(navigator.getGamepads() || [])].find(Boolean);
    if (pad) {
      const x = pad.axes[0] || 0, y = pad.axes[1] || 0, now = performance.now(), b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
      const s = { up: b(12) || y < -0.6, down: b(13) || y > 0.6, left: b(14) || x < -0.6, a: b(0), b: b(1), x: b(2), y: b(3), lb: b(4), rb: b(5), start: b(9) };
      const edge = (k) => s[k] && !prev[k];
      const rep = (k) => { // press, then repeat after 350ms every 110ms
        if (!s[k]) return false;
        if (!prev[k]) { repeatAt[k] = now + 350; return true; }
        if (now >= repeatAt[k]) { repeatAt[k] = now + 110; return true; }
        return false;
      };
      if (!settingsOpen() && !menuOpen()) {
        if (rep('up')) move(-1);
        if (rep('down')) move(1);
        if (edge('a')) activate();
        if (edge('y')) handleCommand('pause');
        if (edge('lb')) handleCommand('prev');
        if (edge('rb')) handleCommand('next');
        if (edge('x')) xDown = now;
        if (!s.x && prev.x) openSaver(now - xDown > 600);
      }
      if (edge('b') || edge('left')) back();
      if (edge('start')) document.getElementById('btn-settings').click();
      Object.assign(prev, s);
    }
    requestAnimationFrame(poll);
  }
  poll();
})();
