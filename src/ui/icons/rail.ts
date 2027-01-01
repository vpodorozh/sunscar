// Rail Driver glyph (PHASE3 §P3-B): coilgun barrel with capacitor rings on a breech, firing a thin line to the edge.
// 32×32 viewBox, currentColor.
const svg = (body: string) => `<svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">${body}</svg>`;

export const RAIL_ICON = svg(
  '<path d="M3 17l3-5h6v10H6z"/>' +
  '<rect x="11" y="14" width="13" height="4" rx="0.6"/>' +
  '<rect x="13" y="11.5" width="2" height="9" rx="1"/><rect x="17" y="11.5" width="2" height="9" rx="1"/><rect x="21" y="11.5" width="2" height="9" rx="1"/>' +
  '<rect x="24" y="15.2" width="7" height="1.6" opacity="0.75"/>' +
  '<rect x="4" y="23" width="9" height="3" rx="0.8"/>',
);
