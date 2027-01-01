// Jammer enemy glyph (PHASE3 §P3-C): a stilt-walker with a dish on its mast, violet signal arcs. 32×32, currentColor.
const svg = (body: string) => `<svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">${body}</svg>`;

export const JAMMER_ICON = svg(
  '<polygon points="11,6 21,6 19,10 13,10"/><rect x="15" y="10" width="2" height="6"/>'
  + '<polygon points="12,16 20,16 19,21 13,21"/><rect x="12.5" y="21" width="1.8" height="8"/><rect x="17.7" y="21" width="1.8" height="8"/>'
  + '<path d="M6 4a12 12 0 0 0 0 12M26 4a12 12 0 0 1 0 12" fill="none" stroke="#c07bff" stroke-width="2"/>'
  + '<path d="M9.5 6.5a7 7 0 0 0 0 7M22.5 6.5a7 7 0 0 1 0 7" fill="none" stroke="#c07bff" stroke-width="1.8"/>',
);
