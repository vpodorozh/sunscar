// Fortress Works glyphs (FORTRESS §4.6): the Oasite crystal, the fortress chip and the five card icons. Inline SVG in
// the style of ui/icons.ts (sharp geometric silhouettes, currentColor). Static markup, safe for innerHTML.
import type { FortTrack } from '../sim/data/fortress';

const svg = (body: string) => `<svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">${body}</svg>`;

export const FORT_GLYPH = {
  /** Oasite: a cut emerald (hexagonal crystal), never the Solite diamond. */
  oasite: svg('<polygon points="16,2 26,9 26,23 16,30 6,23 6,9"/><polygon points="16,7 21,11 21,21 16,25 11,21 11,11" fill="#0d3a28" opacity="0.55"/><polygon points="16,2 26,9 16,12 6,9" fill="#d8ffe9" opacity="0.55"/>'),
  /** The fortress (chip): battered block, twin gate towers, core crystal. */
  fortress: svg('<polygon points="4,28 7,14 25,14 28,28"/><rect x="5" y="8" width="5" height="9"/><rect x="22" y="8" width="5" height="9"/><rect x="13" y="20" width="6" height="8" fill="#0d0a08"/><polygon points="16,3 19,7 16,11 13,7"/>'),
};

export const FORT_ICON: Record<FortTrack, string> = {
  // dish on a mast + turret damage chevrons
  array: svg('<path d="M6 10a10 10 0 0 1 14-6l-8 8z"/><rect x="11" y="11" width="2.4" height="15" transform="rotate(-35 12 18)"/><rect x="4" y="26" width="14" height="3"/><polygon points="22,22 27,16 30,22 27,19"/><polygon points="22,28 27,22 30,28 27,25"/>'),
  // twin-barrel wall gun
  battery: svg('<rect x="9" y="12" width="12" height="9"/><rect x="2" y="13" width="9" height="2.4"/><rect x="2" y="17.6" width="9" height="2.4"/><rect x="11" y="21" width="8" height="3"/><rect x="6" y="24" width="20" height="4"/><rect x="18" y="9" width="3" height="3" fill="#35f0a0"/>'),
  // cannon barrel with sleeve rings
  bastion: svg('<rect x="3" y="19" width="12" height="8"/><g transform="rotate(-22 12 16)"><rect x="10" y="13" width="20" height="4.6"/><rect x="15" y="11.6" width="2.4" height="7.4"/><rect x="20" y="11.6" width="2.4" height="7.4"/><rect x="26" y="11" width="3" height="8.6"/></g><rect x="2" y="27" width="16" height="3"/>'),
  // armour slab with green edges
  plating: svg('<polygon points="6,4 26,4 28,16 16,29 4,16"/><polygon points="9,7 23,7 24.5,15.5 16,25 7.5,15.5" fill="#0d0a08" opacity="0.5"/><rect x="6" y="4" width="20" height="2.4" fill="#35f0a0"/>'),
  // shockwave burst
  flash: svg('<polygon points="16,2 19,12 29,8 21,16 29,24 19,20 16,30 13,20 3,24 11,16 3,8 13,12"/><circle cx="16" cy="16" r="4" fill="#eafff4"/>'),
};
