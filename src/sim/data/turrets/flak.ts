// Flak Battery definition (DESIGN §4.1). Pure data; behaviour lives in sim/kinds/turrets/flak.ts.
import type { TurretDef } from '../../types';

export const FLAK_SHELL_SPEED = 60;
export const MISSILE_SPEED = 42;

export const FLAK: TurretDef = {
  type: 'flak', available: true, botRole: 'air', name: 'Flak Battery', hotkey: 5, canHitAir: true, canHitGround: true, airFirst: true,
  defaultMode: 'first', delivery: 'homing',
  levels: [
    { cost: 140, damage: 10, rate: 3.0, range: 18, splash: 2.5, airMult: 2.5 },
    { cost: 110, damage: 15, rate: 3.5, range: 20, splash: 2.8, airMult: 2.5 },
    { cost: 190, damage: 22, rate: 4.0, range: 22, splash: 3.2, airMult: 2.5 },
  ],
  branches: {
    A: { cost: 340, damage: 22, rate: 7.0, range: 26, splash: 3.2, airMult: 3.0 },
    B: { cost: 340, damage: 55, rate: 0.8, range: 24, splash: 3.0, airMult: 2.5, salvo: 4 },
  },
  branchNames: { A: 'Skyshredder', B: 'Seeker Pods' },
};
