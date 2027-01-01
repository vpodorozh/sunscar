// Fortress Works (docs/tech/FORTRESS.md §4.1): the in-run Solite sink. Solite is forged into Oasite (◆) at a price
// that rises per crystal; Oasite buys tiers of the five fortress cards. Tune here only (FORTRESS §8 tuning order:
// forge.base, then forge.growth, then the track ceilings). Never touch wave or turret tables for this.

/** Card ids. APPEND-ONLY: the index is the replay code of `fortify` (sim/replay FORT_TRACK_CODES). */
export const FORT_TRACKS = ['array', 'battery', 'bastion', 'plating', 'flash'] as const;
export type FortTrack = (typeof FORT_TRACKS)[number];
/** Tracks with permanent tiers (their sum is the fortress rank). */
export const FORT_PERMANENT: readonly FortTrack[] = ['array', 'battery', 'bastion'];

export const FORT = {
  /** Price of the next crystal: round(base × growth^forged). */
  forge: { base: 360, growth: 1.045 },
  /** Permanent tier cost = tierBase + floor(tier / tierStep) (tier = tiers already owned). */
  tierBase: 1, tierStep: 3,
  /** ARRAY: all turret damage × curve(array, n). */
  array: { cap: 0.45, r: 0.91 },
  /** BASTION: Bastion Cannon damage × curve(bastion, n); needs cannon level `cannonLevel`. */
  bastion: { cap: 1.0, r: 0.88, cannonLevel: 3 },
  /** BATTERY: tiers 1..guns add one wall gun each; later tiers scale gun damage by curve({cap, r}, n − guns). */
  battery: { guns: 4, dmg: 7, rate: 4, range: 16, cap: 4, r: 0.9 },
  /** PLATING: +plates per purchase, held up to ceil(startCore × capFrac); boss leaks ignore plating. */
  plating: { cost: 2, plates: 2, capFrac: 0.5 },
  /** GREEN FLASH: whole-map shockwave after `delay` s; frac / bossFrac of max HP + shield; survivors stunned. */
  flash: { cost: 4, rank: 6, delay: 0.5, frac: 0.4, bossFrac: 0.1, stun: 1, cooldown: 30 },
} as const;
