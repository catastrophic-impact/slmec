// Shared by the shell page (classic script) and the main process (require): system families and their libretro cores. No dependencies.
const FAMILIES = [
  // order matters: specific patterns first
  { id: 'gbc', name: 'Game Boy Color', re: /Game Boy Color/i, code: 'GBC', a: '#7a4bd0', b: '#25154f', glyph: 'handheld' },
  { id: 'gba', name: 'Game Boy Advance', re: /Game Boy Advance/i, code: 'GBA', a: '#5a5be0', b: '#16175e', glyph: 'wide' },
  { id: 'gb', name: 'Game Boy', re: /Nintendo - Game Boy/i, code: 'GB', a: '#9bbc0f', b: '#2c4710', glyph: 'handheld' },
  { id: 'snes', name: 'Super Nintendo', re: /Super Nintendo|Satellaview|Sufami/i, code: 'SNES', a: '#8d7bd6', b: '#2b2660', glyph: 'pad4' },
  { id: 'nes', name: 'Nintendo (NES)', re: /Nintendo Entertainment System/i, code: 'NES', a: '#d6403b', b: '#5e0e0c', glyph: 'pad' },
  { id: 'n64', name: 'Nintendo 64', re: /Nintendo 64/i, code: 'N64', a: '#2cb06a', b: '#0b4126', glyph: 'n64' },
  { id: 'vb', name: 'Virtual Boy', re: /Virtual Boy/i, code: 'VB', a: '#e02a2a', b: '#340606', glyph: 'visor' },
  { id: 'pokemini', name: 'Pokémon Mini', re: /Pokemon Mini/i, code: 'MINI', a: '#31bccf', b: '#0d4350', glyph: 'handheld' },
  { id: 'x32', name: 'Sega 32X', re: /32X/i, code: '32X', a: '#c03030', b: '#2b0c0c', glyph: 'console' },
  { id: 'genesis', name: 'Sega Mega Drive / Genesis', re: /Mega Drive|Genesis/i, code: 'MD', a: '#3a7bf0', b: '#0d1c42', glyph: 'pad3' },
  { id: 'sms', name: 'Sega Master System', re: /Master System/i, code: 'SMS', a: '#e0432f', b: '#3d0f09', glyph: 'pad' },
  { id: 'gg', name: 'Sega Game Gear', re: /Game Gear/i, code: 'GG', a: '#4a5a8a', b: '#12182b', glyph: 'wide' },
  { id: 'sg1000', name: 'Sega SG-1000', re: /SG-1000/i, code: 'SG', a: '#2f7bdc', b: '#0d2547', glyph: 'pad' },
  { id: 'pce', name: 'PC Engine / TurboGrafx', re: /PC Engine|TurboGrafx/i, code: 'PCE', a: '#f0a21a', b: '#5e3800', glyph: 'card' },
  { id: 'lynx', name: 'Atari Lynx', re: /Lynx/i, code: 'LYNX', a: '#e87d2d', b: '#4f2407', glyph: 'wide' },
  { id: 'jaguar', name: 'Atari Jaguar', re: /Jaguar/i, code: 'JAG', a: '#c23a3a', b: '#310d0d', glyph: 'pad4' },
  { id: 'st', name: 'Atari ST', re: /Atari - ST/i, code: 'ST', a: '#5a6275', b: '#161a24', glyph: 'computer' },
  { id: 'wsc', name: 'WonderSwan Color', re: /WonderSwan Color/i, code: 'WSC', a: '#e46ab4', b: '#4a1236', glyph: 'wide' },
  { id: 'ws', name: 'WonderSwan', re: /WonderSwan/i, code: 'WS', a: '#3fb4e6', b: '#10465f', glyph: 'wide' },
  { id: 'ngpc', name: 'Neo Geo Pocket Color', re: /Neo Geo Pocket Color/i, code: 'NGPC', a: '#d6b81f', b: '#463a05', glyph: 'wide' },
  { id: 'ngp', name: 'Neo Geo Pocket', re: /Neo Geo Pocket/i, code: 'NGP', a: '#9aa0aa', b: '#262a31', glyph: 'wide' },
  { id: 'supervision', name: 'Watara Supervision', re: /Supervision/i, code: 'SV', a: '#38a878', b: '#0e3a29', glyph: 'handheld' },
];
const FALLBACK = { id: 'other', code: '', a: '#4a5368', b: '#161a24', glyph: 'pad' };



// Emulators (libretro cores, file vendor/cores/<id>_libretro.so) per family. The first entry is the default; the user can pick another on the game's details page.
// `options` = core options set before the game loads (key = the core's own option key).
const mkCore = (id, label, note, options) => ({ id, label, note, options: options || {} });
// N64 cores normally need hardware GL, which this app does not provide: they run on their software renderers (angrylion RDP + cxd4 RSP).
const CORES_BY_FAMILY = {
  snes: [mkCore('snes9x', 'Snes9x', 'fast and accurate'), mkCore('snes9x2010', 'Snes9x 2010', 'lighter, for slow machines'), mkCore('bsnes', 'bsnes', 'most accurate, heavy')],
  nes: [mkCore('fceumm', 'FCEUmm', 'fast, wide mapper support'), mkCore('nestopia', 'Nestopia', 'accurate', { nestopia_blargg_ntsc_filter: 'disabled' }), mkCore('quicknes', 'QuickNES', 'very fast, fewer mappers')],
  gb: [mkCore('gambatte', 'Gambatte', 'accurate'), mkCore('gearboy', 'Gearboy', 'lightweight')],
  gbc: [mkCore('gambatte', 'Gambatte', 'accurate'), mkCore('gearboy', 'Gearboy', 'lightweight')],
  gba: [mkCore('mgba', 'mGBA', 'accurate'), mkCore('gpsp', 'gpSP', 'fast'), mkCore('vbam', 'VBA-M', 'classic')],
  genesis: [mkCore('genesis_plus_gx', 'Genesis Plus GX', 'accurate'), mkCore('picodrive', 'PicoDrive', 'fast'), mkCore('clownmdemu', 'ClownMDEmu', 'accurate, new')],
  sms: [mkCore('genesis_plus_gx', 'Genesis Plus GX', 'accurate'), mkCore('smsplus', 'SMS Plus GX', 'fast'), mkCore('gearsystem', 'Gearsystem', 'accurate')],
  gg: [mkCore('genesis_plus_gx', 'Genesis Plus GX', 'accurate'), mkCore('smsplus', 'SMS Plus GX', 'fast'), mkCore('gearsystem', 'Gearsystem', 'accurate')],
  sg1000: [mkCore('genesis_plus_gx', 'Genesis Plus GX', 'accurate'), mkCore('gearsystem', 'Gearsystem', 'accurate')],
  x32: [mkCore('picodrive', 'PicoDrive', 'the only 32X core')],
  pce: [mkCore('mednafen_pce_fast', 'Beetle PCE Fast', 'fast'), mkCore('mednafen_pce', 'Beetle PCE', 'accurate'), mkCore('mednafen_supergrafx', 'Beetle SuperGrafx', 'also runs SuperGrafx games')],
  lynx: [mkCore('handy', 'Handy', 'fast'), mkCore('mednafen_lynx', 'Beetle Lynx', 'alternative')],
  jaguar: [mkCore('virtualjaguar', 'Virtual Jaguar', 'the only Jaguar core')],
  st: [mkCore('hatari', 'Hatari', 'the only Atari ST core')],
  ws: [mkCore('mednafen_wswan', 'Beetle WonderSwan', 'the only WonderSwan core')],
  wsc: [mkCore('mednafen_wswan', 'Beetle WonderSwan', 'the only WonderSwan core')],
  ngp: [mkCore('race', 'RACE', 'fast'), mkCore('mednafen_ngp', 'Beetle NeoGeo Pocket', 'alternative')],
  ngpc: [mkCore('race', 'RACE', 'fast'), mkCore('mednafen_ngp', 'Beetle NeoGeo Pocket', 'alternative')],
  vb: [mkCore('mednafen_vb', 'Beetle VB', 'the only Virtual Boy core')],
  pokemini: [mkCore('pokemini', 'PokeMini', 'the only Pokemon Mini core')],
  supervision: [mkCore('potator', 'Potator', 'the only Supervision core')],
  n64: [mkCore('parallel_n64', 'ParaLLEl N64', 'software renderer, usually faster', { 'parallel-n64-gfxplugin': 'angrylion', 'parallel-n64-rspplugin': 'cxd4' }),
    mkCore('mupen64plus_next', 'Mupen64Plus-Next', 'software renderer, heavier on the CPU', { 'mupen64plus-rdp-plugin': 'angrylion', 'mupen64plus-rsp-plugin': 'cxd4' })],
};
// The emulator to use for a family: `want` (core id) if it is one of the family's, else the first.
const coreFor = (fid, want) => { const l = CORES_BY_FAMILY[fid]; return l ? l.find((c) => c.id === want) || l[0] : null; };

const familyOf = (name) => FAMILIES.find((f) => f.re.test(name)) || null;
// The system of a path. `assigned` = the user's picks { folderPath: familyId | 'none' }: the closest picked folder at or above the path wins
// ('none' = no system). Otherwise the first path segment whose name looks like a known system folder. -> { dir, folder, family, picked } | null
const familyById = (id) => FAMILIES.find((f) => f.id === id) || null;
const systemOfPath = (p, assigned) => {
  const parts = p.split('/');
  if (assigned) for (let n = parts.length; n > 0; n--) {
    const dir = parts.slice(0, n).join('/'), v = Object.prototype.hasOwnProperty.call(assigned, dir) ? assigned[dir] : null;
    if (v === 'none') return null;
    if (v && familyById(v)) return { dir, folder: parts[n - 1], family: familyById(v), picked: true };
  }
  for (let n = 0; n < parts.length; n++) { const f = familyOf(parts[n]); if (f) return { dir: parts.slice(0, n + 1).join('/'), folder: parts[n], family: f, picked: false }; }
  return null;
};
if (typeof module !== 'undefined') module.exports = { FAMILIES, FALLBACK, CORES_BY_FAMILY, coreFor, familyOf, familyById, systemOfPath };
