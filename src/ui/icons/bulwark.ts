// Bulwark enemy glyph (PHASE3 §P3-C): a broad crawler behind a curved cyan energy wall. 32×32, currentColor.
const svg = (body: string) => `<svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">${body}</svg>`;

export const BULWARK_ICON = svg(
  '<rect x="3" y="12" width="16" height="10"/><rect x="5" y="9" width="11" height="3"/>'
  + '<rect x="4" y="22" width="4" height="5"/><rect x="14" y="22" width="4" height="5"/>'
  + '<rect x="19" y="10" width="2" height="14"/>'
  + '<path d="M23 4q7 12 0 24" fill="none" stroke="#6ae0ff" stroke-width="3"/>',
);
