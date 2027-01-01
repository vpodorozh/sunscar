// Mortar definition (DESIGN §4.1). Pure data; behaviour lives in sim/kinds/turrets/mortar.ts.
import type { TurretDef } from '../../types';

/** Mortar shell flight time (s). */
export const MORTAR_FLIGHT_TIME = 0.9;

export const MORTAR: TurretDef = {
  type: 'mortar', available: true, botRole: 'splash', name: 'Mortar', hotkey: 2, canHitAir: false, canHitGround: true, airFirst: false,
  defaultMode: 'first', delivery: 'lob',
  levels: [
    { cost: 160, damage: 40, rate: 0.5, range: 24, minRange: 6, splash: 4.0, knockback: 1.5 },
    { cost: 130, damage: 65, rate: 0.55, range: 26, minRange: 6, splash: 4.5, knockback: 1.5 },
    { cost: 220, damage: 100, rate: 0.6, range: 28, minRange: 6, splash: 5.0, knockback: 2.0 },
  ],
  branches: {
    A: { cost: 380, damage: 45, rate: 0.6, range: 28, minRange: 6, splash: 3.0, knockback: 1.0, bomblets: { count: 5, scatter: 5 } },
    B: { cost: 380, damage: 260, rate: 0.35, range: 30, minRange: 6, splash: 6.5, knockback: 3.0, stun: 0.8 },
  },
  branchNames: { A: 'Cluster', B: 'Quake' },
};
