// Pulse Cannon definition (DESIGN §4.1). Pure data; behaviour lives in sim/kinds/turrets/pulse.ts.
import type { TurretDef } from '../../types';

export const PULSE: TurretDef = {
  type: 'pulse', available: true, botRole: 'dps', name: 'Pulse Cannon', hotkey: 1, canHitAir: true, canHitGround: true, airFirst: false,
  defaultMode: 'first', delivery: 'hitscan',
  levels: [
    { cost: 100, damage: 8, rate: 4.0, range: 14 },
    { cost: 80, damage: 12, rate: 5.0, range: 15 },
    { cost: 140, damage: 18, rate: 6.0, range: 16 },
  ],
  branches: {
    A: { cost: 260, damage: 14, rate: 12.0, range: 16, spinUp: 1.5 },
    B: { cost: 260, damage: 60, rate: 2.5, range: 19, armorPierce: 0.6 },
  },
  branchNames: { A: 'Gatling', B: 'Sabot' },
};
