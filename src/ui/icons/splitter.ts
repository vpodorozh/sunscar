// Splitter enemy glyph (PHASE3 §P3-C): a round brood body carrying four pods, red tear seams. 32×32, currentColor.
const svg = (body: string) => `<svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">${body}</svg>`;

export const SPLITTER_ICON = svg(
  '<ellipse cx="16" cy="20" rx="10" ry="6.5"/>'
  + '<circle cx="10.5" cy="11.5" r="3.6"/><circle cx="21.5" cy="11.5" r="3.6"/><circle cx="13" cy="6.5" r="3"/><circle cx="19" cy="6.5" r="3"/>'
  + '<rect x="15.2" y="9" width="1.6" height="12" fill="#ff2e4d"/><rect x="8" y="15.2" width="16" height="1.6" fill="#ff2e4d"/>'
  + '<rect x="4" y="25" width="5" height="2"/><rect x="23" y="25" width="5" height="2"/><rect x="13.5" y="26" width="5" height="2"/>',
);
