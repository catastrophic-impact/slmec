// Generated system art for the Emulation tab: one gradient tile + vector glyph per console family. Folder-name variants
// ("(Private)", Jaguar formats, ...) share their family's tile. No downloaded art. Data lives in systems-data.js.
// Glyphs are drawn in a 64x40 box with currentColor (white at low opacity) plus accent dots.
const GLYPHS = {
  pad: '<rect x="8" y="11" width="48" height="20" rx="6"/><path d="M17 16v10M12 21h10"/><circle cx="43" cy="24" r="2.4"/><circle cx="50" cy="19" r="2.4"/>',
  pad4: '<rect x="8" y="11" width="48" height="20" rx="9"/><path d="M17 16v10M12 21h10"/><circle cx="42" cy="21" r="2"/><circle cx="50" cy="21" r="2"/><circle cx="46" cy="17" r="2"/><circle cx="46" cy="25" r="2"/>',
  pad3: '<rect x="8" y="12" width="48" height="18" rx="8"/><path d="M17 16v10M12 21h10"/><circle cx="38" cy="23" r="2.3"/><circle cx="45" cy="23" r="2.3"/><circle cx="52" cy="23" r="2.3"/>',
  n64: '<path d="M10 30c-2-8 0-15 6-17l4 4v9zM54 30c2-8 0-15-6-17l-4 4v9zM24 13h16l-3 12h-10z"/><circle cx="46" cy="20" r="2"/><path d="M18 21h5"/>',
  handheld: '<rect x="20" y="3" width="24" height="34" rx="4"/><rect x="24" y="7" width="16" height="12" rx="1.5"/><path d="M27 26v6M24 29h6"/><circle cx="38" cy="28" r="1.8"/><circle cx="34" cy="31" r="1.8"/>',
  wide: '<rect x="6" y="9" width="52" height="22" rx="7"/><rect x="21" y="12" width="22" height="16" rx="1.5"/><path d="M13 17v8M9 21h8"/><circle cx="50" cy="22" r="1.9"/><circle cx="46" cy="25" r="1.9"/>',
  visor: '<path d="M8 12h48v10c0 4-4 6-8 6H40l-4-5h-8l-4 5h-8c-4 0-8-2-8-6z"/><circle cx="21" cy="19" r="4"/><circle cx="43" cy="19" r="4"/>',
  card: '<rect x="16" y="7" width="32" height="26" rx="3"/><path d="M22 7v-3h20v3M22 21h20M22 26h12"/>',
  console: '<rect x="6" y="14" width="52" height="14" rx="3"/><path d="M12 20h22M44 21h8"/><rect x="16" y="9" width="20" height="5" rx="1"/>',
  computer: '<rect x="14" y="4" width="36" height="22" rx="3"/><rect x="18" y="8" width="28" height="14" rx="1"/><rect x="8" y="28" width="48" height="8" rx="2"/><path d="M13 32h38"/>',
};

function systemTile(name, fam) {
  const f = fam || familyOf(name) || FALLBACK;
  const code = f.code || (name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 4).toUpperCase());
  return `<div class="tile fam-${f.id}"><svg viewBox="0 0 64 40" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[f.glyph]}</svg><span class="tcode">${code}</span></div>`;
}

// CSS classes for the tiles (CSSOM rules, so the CSP needs no inline styles)
(function installTileStyles() {
  const sheet = [...document.styleSheets].find((s) => s.href && s.href.endsWith('styles.css')) || document.styleSheets[0];
  [...FAMILIES, FALLBACK].forEach((f) => sheet.insertRule(
    `.tile.fam-${f.id} { background: radial-gradient(120% 140% at 15% 0%, ${f.a} 0%, ${f.b} 70%); }`, sheet.cssRules.length));
})();

// Details-page backdrop per console family: night sky with a nebula in the family colour, stars, a moon, and the family's generic
// console/pad outline glowing on the right. Generated, cached, no downloaded art. Unknown systems (no family) get '' = plain page.
const backdropCache = {};
function systemBackdrop(f) {
  if (!f || !f.id || f.id === 'other' || !GLYPHS[f.glyph]) return '';
  if (backdropCache[f.id]) return backdropCache[f.id];
  let seed = 0; for (const ch of f.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  let stars = '';
  for (let i = 0; i < 150; i++) {
    const x = (rnd() * 1600).toFixed(0), y = (rnd() * 900).toFixed(0), r = (0.5 + rnd() * rnd() * 2.2).toFixed(1), o = (0.25 + rnd() * 0.7).toFixed(2);
    stars += `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${o}"/>`;
  }
  let bright = '';
  for (let i = 0; i < 6; i++) { const x = 80 + rnd() * 1440, y = 40 + rnd() * 560; bright += `<path d="M${x - 9} ${y}h18M${x} ${y - 9}v18" stroke="#fff" stroke-width="1.2" opacity=".6"/><circle cx="${x}" cy="${y}" r="2.4" fill="#fff"/>`; }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#04050d"/><stop offset=".6" stop-color="${f.b}"/><stop offset="1" stop-color="#05060c"/></linearGradient>
<radialGradient id="neb" cx="72%" cy="38%" r="55%"><stop offset="0" stop-color="${f.a}" stop-opacity=".55"/><stop offset=".55" stop-color="${f.a}" stop-opacity=".12"/><stop offset="1" stop-color="${f.a}" stop-opacity="0"/></radialGradient>
<radialGradient id="neb2" cx="12%" cy="85%" r="40%"><stop offset="0" stop-color="${f.a}" stop-opacity=".28"/><stop offset="1" stop-color="${f.a}" stop-opacity="0"/></radialGradient>
<radialGradient id="moon" cx="38%" cy="35%" r="70%"><stop offset="0" stop-color="#f4f6ff"/><stop offset="1" stop-color="#8d96b8"/></radialGradient>
<filter id="glow" x="-40%" y="-60%" width="180%" height="220%"><feGaussianBlur stdDeviation="1"/></filter>
</defs>
<rect width="1600" height="900" fill="url(#sky)"/><rect width="1600" height="900" fill="url(#neb)"/><rect width="1600" height="900" fill="url(#neb2)"/>
${stars}${bright}
<circle cx="190" cy="150" r="58" fill="url(#moon)" opacity=".85"/><circle cx="214" cy="136" r="52" fill="${f.b}" opacity=".55"/>
<g transform="translate(610 150) scale(15)" fill="none" stroke-linecap="round" stroke-linejoin="round">
<g stroke="${f.a}" stroke-width="2.6" opacity=".7" filter="url(#glow)">${GLYPHS[f.glyph]}</g>
<g stroke="#ffffff" stroke-width=".8" opacity=".55">${GLYPHS[f.glyph]}</g></g>
</svg>`;
  return (backdropCache[f.id] = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg));
}
