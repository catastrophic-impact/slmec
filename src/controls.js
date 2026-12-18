// Controls tab: starts/stops the bundled SC Controller program (Steam Controller / Steam Deck pad support without Steam). One status card, big buttons.
const Controls = (() => {
  const api = window.slmec.controls;
  let el = null, timer = null, last = '';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function refresh() {
    if (!el || !el.isConnected) { clearInterval(timer); timer = null; return; }
    const s = await api.status();
    const sig = JSON.stringify(s);
    if (sig === last) return;
    last = sig;
    const state = !s.available ? ['Not installed', 'The controller program is missing from this app.'] : s.running ? ['Running', 'Its window is open. Keep it open while you play: closing it turns the controller mapping off again.'] : ['Not running', 'Open it to set up a Steam Controller or Steam Deck pad. Works without Steam.'];
    const hadFocus = el.contains(document.activeElement);
    el.querySelector('.cbody').innerHTML = `<h1>Controls</h1>
      <div class="ccard"><div class="cstate ${s.running ? 'on' : ''}"><span class="cdot"></span>${state[0]}</div><p>${esc(state[1])}</p>${s.error ? `<p class="cerr">${esc(s.error)}</p>` : ''}
        <div class="cbtns">${s.available ? `<button class="primary" data-nav data-id="${s.running ? 'stop' : 'start'}">${s.running ? 'Close controller program' : 'Open controller program'}</button>` : ''}</div></div>
      <p class="chint">On a new computer, open the program and use its menu item <b>Set up controller access…</b> once: it shows the one command that lets your user read the controller.<br>Program: SC Controller (updated fork, GPLv2).</p>`;
    if (hadFocus || !document.activeElement || document.activeElement === document.body) { const b = el.querySelector('button'); if (b) b.focus(); }
  }
  async function act(id) {
    if (id === 'start') await api.launch(); else if (id === 'stop') await api.stop();
    last = ''; setTimeout(refresh, 400); setTimeout(refresh, 2500);
  }
  function key(k) {
    if (k === 'Enter') { const b = document.activeElement; if (b && b.dataset && b.dataset.id) { act(b.dataset.id); return true; } return true; }
    if (k === 'ArrowLeft' || k === 'Escape' || k === 'Backspace') return false;
    return true;
  }
  function mount(root) {
    el = root; last = '';
    el.innerHTML = '<div class="controls"><div class="cbody"></div></div>';
    el.addEventListener('click', (e) => { const t = e.target.closest('[data-id]'); if (t) act(t.dataset.id); });
    refresh(); clearInterval(timer); timer = setInterval(refresh, 2000);
  }
  return { mount, key };
})();
