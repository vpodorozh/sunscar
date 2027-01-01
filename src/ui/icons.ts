// Inline SVG glyphs (no asset files). Sharp geometric silhouettes matching the 3D shapes.
import type { EnemyType, TurretType } from '../sim/types';
import { ENEMY_ICONS_P3, TURRET_ICONS_P3 } from './icons/index';

const svg = (body: string, vb = '0 0 32 32') => `<svg viewBox="${vb}" aria-hidden="true" fill="currentColor">${body}</svg>`;

export const TURRET_ICON: Record<TurretType, string> = {
  pulse: svg('<rect x="7" y="13" width="12" height="10"/><rect x="18" y="14" width="11" height="2.6"/><rect x="18" y="19" width="11" height="2.6"/><rect x="4" y="23" width="18" height="4"/>'),
  mortar: svg('<rect x="5" y="20" width="20" height="7"/><polygon points="10,21 17,21 25,7 19,4"/><rect x="18" y="3" width="7" height="3" transform="rotate(30 21 4)"/>'),
  arc: svg('<rect x="14" y="8" width="4" height="19"/><rect x="8" y="12" width="16" height="2.4"/><rect x="9.5" y="17" width="13" height="2.4"/><rect x="11" y="22" width="10" height="2.4"/><circle cx="16" cy="6" r="3.4"/><rect x="6" y="27" width="20" height="2.5"/>'),
  lance: svg('<polygon points="4,15 11,12 11,24 4,22"/><rect x="11" y="14" width="18" height="2.2"/><rect x="11" y="19" width="18" height="2.2"/><rect x="26" y="13" width="3" height="9"/><rect x="4" y="25" width="16" height="3"/>'),
  flak: svg('<rect x="5" y="15" width="14" height="11"/><rect x="15" y="9" width="12" height="2.4" transform="rotate(-25 15 10)"/><rect x="15" y="13" width="12" height="2.4" transform="rotate(-25 15 14)"/><rect x="15" y="17" width="12" height="2.4" transform="rotate(-25 15 18)"/><rect x="3" y="26" width="18" height="3"/>'),
  stasis: svg('<polygon points="16,6 21,12 16,18 11,12"/><ellipse cx="16" cy="12" rx="12" ry="4" fill="none" stroke="currentColor" stroke-width="2.2"/><rect x="9" y="24" width="14" height="3"/><rect x="15" y="18" width="2" height="6"/>'),
  ...TURRET_ICONS_P3,
};

export const ENEMY_ICON: Record<EnemyType, string> = {
  scuttler: svg('<polygon points="6,20 12,14 22,14 27,20"/><rect x="3" y="21" width="26" height="2"/><rect x="13" y="12" width="8" height="2" fill="#ff2e4d"/>'),
  raider: svg('<rect x="11" y="6" width="9" height="6"/><polygon points="8,13 24,13 22,22 10,22"/><rect x="11" y="22" width="3" height="6"/><rect x="18" y="22" width="3" height="6"/><rect x="12" y="8" width="7" height="1.6" fill="#ff2e4d"/>'),
  shieldbearer: svg('<circle cx="16" cy="16" r="13" fill="none" stroke="#6ae0ff" stroke-width="2"/><rect x="11" y="9" width="10" height="12"/><rect x="11" y="21" width="3" height="5"/><rect x="18" y="21" width="3" height="5"/>'),
  crawler: svg('<polygon points="3,22 6,14 26,14 29,22"/><rect x="9" y="14" width="1.6" height="8" fill="#ff2e4d"/><rect x="15" y="14" width="1.6" height="8" fill="#ff2e4d"/><rect x="21" y="14" width="1.6" height="8" fill="#ff2e4d"/>'),
  flitwing: svg('<polygon points="16,6 19,18 16,26 13,18"/><polygon points="3,14 14,16 14,19 3,17"/><polygon points="29,14 18,16 18,19 29,17"/>'),
  gunship: svg('<polygon points="12,5 20,5 22,27 10,27"/><rect x="2" y="13" width="28" height="4"/><rect x="3" y="17" width="4" height="6"/><rect x="25" y="17" width="4" height="6"/>'),
  walker: svg('<rect x="7" y="4" width="18" height="10"/><rect x="9" y="14" width="4" height="13"/><rect x="19" y="14" width="4" height="13"/><rect x="11" y="7" width="10" height="2" fill="#ff2e4d"/>'),
  leviathan: svg('<circle cx="9" cy="16" r="7"/><circle cx="18" cy="17" r="5.5"/><circle cx="25" cy="18" r="4"/><polygon points="2,16 8,9 8,23" fill="#ff2e4d"/>'),
  ...ENEMY_ICONS_P3,
};

export const GLYPH = {
  recenter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg>',
  storm: svg('<rect x="3" y="8" width="20" height="2.4"/><rect x="8" y="14" width="21" height="2.4"/><rect x="2" y="20" width="16" height="2.4"/><rect x="12" y="26" width="14" height="2.4"/>'),
  orbital: svg('<circle cx="16" cy="20" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><rect x="14.6" y="1" width="2.8" height="19"/><circle cx="16" cy="20" r="2.6"/>'),
  overcharge: svg('<polygon points="18,2 6,18 14,18 12,30 26,12 17,12"/>'),
  cannon: svg('<rect x="3" y="18" width="14" height="9"/><rect x="12" y="14" width="18" height="4.2" transform="rotate(-18 12 16)"/><rect x="2" y="27" width="18" height="3"/>'),
  pause: svg('<rect x="8" y="6" width="5" height="20"/><rect x="19" y="6" width="5" height="20"/>'),
  play: svg('<polygon points="9,5 26,16 9,27"/>'),
  sound: svg('<polygon points="4,12 10,12 17,6 17,26 10,20 4,20"/><rect x="21" y="11" width="2.4" height="10"/><rect x="26" y="8" width="2.4" height="16"/>'),
  muted: svg('<polygon points="4,12 10,12 17,6 17,26 10,20 4,20"/><rect x="20" y="15" width="10" height="2.4" transform="rotate(45 25 16)"/><rect x="20" y="15" width="10" height="2.4" transform="rotate(-45 25 16)"/>'),
  solite: svg('<polygon points="16,2 27,16 16,30 5,16"/><polygon points="16,8 22,16 16,24 10,16" fill="#3ad1ff"/>'),
};
