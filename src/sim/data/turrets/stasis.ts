// Stasis Emitter definition (DESIGN §4.1). Pure data; behaviour lives in sim/kinds/turrets/stasis.ts.
import type { TurretDef } from '../../types';

export const STASIS: TurretDef = {
  type: 'stasis', available: true, botRole: 'control', name: 'Stasis Emitter', hotkey: 6, canHitAir: true, canHitGround: true, airFirst: false,
  defaultMode: 'first', delivery: 'aura',
  levels: [
    { cost: 120, damage: 0, rate: 0, range: 9, slow: 0.3 },
    { cost: 100, damage: 0, rate: 0, range: 10, slow: 0.4 },
    { cost: 160, damage: 0, rate: 0, range: 11, slow: 0.5 },
  ],
  branches: {
    A: { cost: 300, damage: 0, rate: 0, range: 11, slow: 0.5, cryoPulse: { interval: 6, stun: 1.2, bossStun: 0.3 } },
    B: { cost: 300, damage: 0, rate: 0, range: 12, slow: 0.5, resonance: true },
  },
  branchNames: { A: 'Cryo Lock', B: 'Resonance' },
};
