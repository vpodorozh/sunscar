// Campaign icons (CAMPAIGN §1.2, §2). One hidden SVG sprite in the document: the entry modules and the lazy campaign
// screen both draw them with `<use href="#gi-…">`, so the screen chunk needs no value import from the entry graph.
const S = 'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"';

export const ICONS = {
  // goals
  leaks: `<path ${S} d="M5 28V9l6-4v7l-3 5 4 4-2 7M27 28V9l-6-4v5l3 5-4 5 2 8"/>`,
  core: `<path ${S} d="M16 3l11.3 6.5v13L16 29 4.700 22.5v-13z"/><path fill="currentColor" d="M16 11l4.300 2.500v5L16 21l-4.300-2.500v-5z"/>`,
  turrets: `<circle ${S} cx="16" cy="16" r="11"/><circle fill="currentColor" cx="16" cy="16" r="4"/>`,
  boss: `<path fill="currentColor" fill-rule="evenodd" d="M16 3C9 3 4 8 4 14.500c0 4 2 6.500 4.500 8V28h4v-3h2v3h3v-3h2v3h4v-5.500c2.500-1.500 4.500-4 4.500-8C28 8 23 3 16 3zm-5.500 10a3 3 0 110 6 3 3 0 010-6zm11 0a3 3 0 110 6 3 3 0 010-6z"/>`,
  time: `<circle ${S} cx="16" cy="16" r="11.5"/><path ${S} d="M16 9v7l5 3.500"/>`,
  combo: `<g ${S}><rect x="3" y="12" width="15" height="8" rx="4"/><rect x="14" y="12" width="15" height="8" rx="4"/></g>`,
  // rules and marks
  fort: `<path fill="currentColor" d="M4 28V8h4v4h4V8h3v4h2V8h3v4h4V8h4v20h-9v-7a3 3 0 00-6 0v7z"/>`,
  lock: `<path ${S} d="M10 14v-3a6 6 0 0112 0v3"/><rect fill="currentColor" x="7" y="14" width="18" height="14" rx="2"/>`,
  star: `<path fill="currentColor" d="M16 2.500l4 8.600 9.400 1.100-7 6.400 1.900 9.300L16 23.200l-8.300 4.700 1.900-9.300-7-6.400 9.400-1.100z"/>`,
  // map mechanics
  flood: `<path ${S} d="M3 12q3.300-4 6.500 0t6.500 0 6.500 0 6.500 0M3 22q3.300-4 6.500 0t6.500 0 6.500 0 6.500 0"/>`,
  grove: `<path ${S} d="M16 29V15M16 15C9 16 5 12 5 6c7-1 11 3 11 9zm0 3c7 1 11-3 11-9-7-1-11 3-11 9z"/>`,
  gates: `<path ${S} d="M5 28V5h22v23M16 5v23M11 16h1M20 16h1"/>`,
  beam: `<circle ${S} cx="16" cy="9" r="5"/><path ${S} d="M12 15L7 28M16 17v11M20 15l5 13"/>`,
  vents: `<path ${S} d="M8 28h16M12 22c-4-5 4-7 0-14M20 22c-4-5 4-7 0-14"/>`,
  veins: `<path ${S} d="M16 3l7 10-7 16-7-16zM9 13h14"/>`,
} as const;

export type CampaignIcon = keyof typeof ICONS;

/** `<svg><use>` markup (static constants only, safe for innerHTML). */
export const icon = (k: CampaignIcon): string => `<svg class="gi gi-${k}" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><use href="#gi-${k}"/></svg>`;

/** Add the sprite to the document once. */
export function installGoalSprite(): void {
  if (document.getElementById('gi-sprite')) return;
  const host = document.createElement('div');
  host.innerHTML = `<svg id="gi-sprite" width="0" height="0" style="position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none;visibility:hidden" aria-hidden="true">${
    Object.entries(ICONS).map(([k, body]) => `<symbol id="gi-${k}" viewBox="0 0 32 32">${body}</symbol>`).join('')}</svg>`;
  document.body.append(host.firstElementChild!);
}
