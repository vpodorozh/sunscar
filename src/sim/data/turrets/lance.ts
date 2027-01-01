// Sun Lance definition (DESIGN §4.1). Pure data; behaviour lives in sim/kinds/turrets/lance.ts.
import type { TurretDef } from '../../types';

export const LANCE_BEAM_WIDTH = 1.5;

export const LANCE: TurretDef = {
  type: 'lance', available: true, botRole: 'line', name: 'Sun Lance', hotkey: 4, canHitAir: true, canHitGround: true, airFirst: false,
  defaultMode: 'strongest', delivery: 'beam',
  levels: [
    { cost: 240, damage: 140, rate: 0.4, range: 26, armorPierce: 1, pierceLine: true },
    { cost: 200, damage: 240, rate: 0.45, range: 29, armorPierce: 1, pierceLine: true },
    { cost: 320, damage: 400, rate: 0.5, range: 32, armorPierce: 1, pierceLine: true },
  ],
  branches: {
    A: { cost: 520, damage: 1100, rate: 0.3, range: 34, armorPierce: 1, pierceLine: true },
    B: { cost: 520, damage: 70, rate: 5.0, range: 30, armorPierce: 1, ramp: { perHit: 0.08, max: 1.2 } },
  },
  branchNames: { A: 'Annihilator', B: 'Prism' },
};
