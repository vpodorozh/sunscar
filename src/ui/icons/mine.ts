// Mine Layer glyph (PHASE3 §P3-B): a spiked disc mine sitting on the ground line with a blast burst above it.
// 32×32 viewBox, currentColor.
const svg = (body: string) => `<svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">${body}</svg>`;

export const MINE_ICON = svg(
  '<ellipse cx="16" cy="23" rx="10" ry="4"/>' +
  '<rect x="9" y="18" width="14" height="5" rx="2"/>' +
  '<rect x="14.5" y="15" width="3" height="3.5" rx="0.8"/>' +
  '<rect x="3" y="27" width="26" height="1.6" opacity="0.6"/>' +
  '<path d="M16 2l1.6 5 4.4-2.6-2 4.6 5 .6-4.4 2.6H11.4L7 9.6l5-.6-2-4.6 4.4 2.6z" opacity="0.85"/>',
);
