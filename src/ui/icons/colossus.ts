// Sand Colossus enemy glyph (PHASE3 §P3-E): a keep on four spider legs whose knees rise above the hull, three armour
// plates (brass) around a molten core, pod mortars on top. 32×32, currentColor.
const svg = (body: string) => `<svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">${body}</svg>`;

export const COLOSSUS_ICON = svg(
  '<rect x="12" y="3" width="8" height="4"/><rect x="11" y="2" width="2" height="3" transform="rotate(-20 12 3)"/>'
  + '<rect x="19" y="2" width="2" height="3" transform="rotate(20 20 3)"/>'
  + '<rect x="8" y="7" width="16" height="9"/>'
  + '<path d="M9 12 L3 8 L1 27 L3 27 L5 11Z M23 12 L29 8 L31 27 L29 27 L27 11Z"/>'
  + '<path d="M11 15 L7 11 L6 28 L8 28 L9 15Z M21 15 L25 11 L26 28 L24 28 L23 15Z"/>'
  + '<rect x="6.5" y="8" width="2.5" height="7" fill="#c79a4a"/><rect x="23" y="8" width="2.5" height="7" fill="#c79a4a"/>'
  + '<rect x="12" y="8.5" width="8" height="6" fill="#c79a4a"/><circle cx="16" cy="11.5" r="2" fill="#ff5a1f"/>',
);
