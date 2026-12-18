// Generated line icons (24x24, stroke = currentColor) and per-tab accent colors. No external assets.
const ICONS = {
  movies: '<rect x="2.5" y="4" width="19" height="16" rx="2.5"/><path d="M10 9l5 3-5 3z"/><path d="M2.5 8.5h19" opacity=".5"/>',
  music: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  emulation: '<rect x="2" y="7" width="20" height="11" rx="5.5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="15.5" cy="11.5" r=".9"/><circle cx="18" cy="13.5" r=".9"/>',
  doom: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/><path d="M12 1.5v5M12 17.5v5M1.5 12h5M17.5 12h5"/>',
  controls: '<circle cx="8" cy="12" r="5"/><circle cx="8" cy="12" r="1.6"/><circle cx="17.5" cy="8" r="1.4"/><circle cx="20" cy="12.5" r="1.4"/><circle cx="15" cy="12.5" r="1.4"/><circle cx="17.5" cy="17" r="1.4"/>',
};
const ACCENTS = { movies: '#ff7a59', music: '#4da3ff', emulation: '#a875ff', doom: '#ff4d5e', controls: '#f5c542' };
const svg = (id, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[id]}</svg>`;
