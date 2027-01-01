// Arc Coil definition (DESIGN §4.1). Pure data; behaviour lives in sim/kinds/turrets/arc.ts.
import type { TurretDef } from '../../types';

export const ARC_JUMP_RANGE = 6;

export const ARC: TurretDef = {
  type: 'arc', available: true, botRole: 'control', name: 'Arc Coil', hotkey: 3, canHitAir: true, canHitGround: true, airFirst: false,
  defaultMode: 'first', delivery: 'chain',
  levels: [
    { cost: 180, damage: 14, rate: 1.6, range: 11, chains: 3, chainFalloff: 0.8, shieldMult: 3 },
    { cost: 150, damage: 20, rate: 1.8, range: 12, chains: 4, chainFalloff: 0.8, shieldMult: 3 },
    { cost: 240, damage: 28, rate: 2.0, range: 13, chains: 5, chainFalloff: 0.8, shieldMult: 3 },
  ],
  branches: {
    A: { cost: 400, damage: 28, rate: 2.2, range: 13, chains: 9, chainFalloff: 1, shieldMult: 3 },
    B: { cost: 400, damage: 34, rate: 2.0, range: 13, chains: 5, chainFalloff: 0.8, shieldMult: 3, overload: { pct: 0.3, cap: 400, radius: 4 } },
  },
  branchNames: { A: 'Storm', B: 'Overload' },
};
