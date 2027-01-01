// Burrower enemy glyph (PHASE3 §P3-C): a segmented grub with a drill nose breaking out of the ground line. 32×32.
const svg = (body: string) => `<svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">${body}</svg>`;

export const BURROWER_ICON = svg(
  '<rect x="3" y="14" width="6" height="8"/><rect x="10" y="12" width="7" height="10"/><rect x="18" y="13" width="5" height="9"/>'
  + '<polygon points="23,12 31,17.5 23,23" fill="#ff2e4d"/>'
  + '<rect x="2" y="24" width="28" height="2.4"/><polygon points="6,24 9,20.5 12,24"/><polygon points="19,24 22,21 25,24"/>',
);
