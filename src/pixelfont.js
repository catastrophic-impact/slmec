'use strict';
// 5x7 pixel font + drawing of folder-name text onto a 160x90 canvas (same look as the bundled art: dark band, white text, dark outline).
// Used by the renderer (window.PixelFont) and by scripts/gen-art.js (require). Glyphs: A-Z 0-9 - ? space; everything else is dropped or becomes a space.
(function (root) {
  const FONT = { A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110', C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110', E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000', G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001', I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100', K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111', M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001', O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000', Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001', S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100', U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100', W: '10001 10001 10001 10101 10101 11011 10001', X: '10001 10001 01010 00100 01010 10001 10001', Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111', 0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110', 2: '01110 10001 00001 00010 00100 01000 11111', 3: '11110 00001 00001 01110 00001 00001 11110', 4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110', 6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000', 8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100', '-': '00000 00000 00000 11111 00000 00000 00000', '?': '01110 10001 00001 00110 00100 00000 00100', ' ': '00000 00000 00000 00000 00000 00000 00000' };
  const W = 160, H = 90, OUTLINE = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1], [0, 2], [1, 2]];
  function clean(str) {
    return String(str == null ? '' : str).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/['.,!"]/g, '').replace(/[^A-Z0-9?\- ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50);
  }
  // -> {s, lines}: one line at scale 2 when it fits (150 px), else scale 1 wrapped on words into at most 2 lines of 25 characters
  function layout(str) {
    const t = clean(str); if (!t) return { s: 2, lines: [] };
    if (t.length * 12 - 2 <= 150) return { s: 2, lines: [t] };
    const lines = []; let cur = '';
    for (let w of t.split(' ')) {
      while (w.length > 25) { if (cur) { lines.push(cur); cur = ''; } lines.push(w.slice(0, 25)); w = w.slice(25); }
      if (cur && (cur + ' ' + w).length > 25) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
    }
    if (cur) lines.push(cur);
    return { s: 1, lines: lines.slice(0, 2) };
  }
  function glyphs(ctx, str, x, y, s) {
    for (const ch of str) { const rows = (FONT[ch] || FONT[' ']).split(' '); for (let r = 0; r < 7; r++) for (let q = 0; q < 5; q++) if (rows[r][q] === '1') ctx.fillRect(x + q * s, y + r * s, s, s); x += 6 * s; }
  }
  // A transparent 160x90 canvas with the band + text. Size it with CSS (image-rendering: pixelated). Empty text -> null.
  function canvas(str) {
    const L = layout(str); if (!L.lines.length) return null;
    const c = document.createElement('canvas'); c.width = W; c.height = H; c.className = 'ptext';
    const ctx = c.getContext('2d');
    for (let y = 58; y < H; y++) { ctx.fillStyle = `rgba(0,0,0,${Math.min(0.62, (y - 58) / 16 * 0.62)})`; ctx.fillRect(0, y, W, 1); }
    const top = L.s === 2 ? 68 : L.lines.length === 1 ? 72 : 66, step = L.s === 2 ? 0 : 10;
    L.lines.forEach((ln, i) => {
      const x = Math.round(80 - (ln.length * 6 * L.s - L.s) / 2), y = top + i * step;
      ctx.fillStyle = '#0a0a14'; for (const [dx, dy] of OUTLINE) glyphs(ctx, ln, x + dx, y + dy, L.s);
      ctx.fillStyle = '#fff'; glyphs(ctx, ln, x, y, L.s);
    });
    return c;
  }
  root.PixelFont = { FONT, clean, layout, canvas };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.PixelFont;
})(typeof window !== 'undefined' ? window : globalThis);
