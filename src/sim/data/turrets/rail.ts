// Rail Driver definition (PHASE3 §P3-B). Slow hitscan line from the turret through its target out to full range,
// piercing up to `pierce` ground enemies on the line (nearest first). Skewer: more pierce + full armour pierce.
// Shockline: the shot leaves a burning strip (projectile kind 'rail') that ticks DoT for `strip.duration` seconds.
// Behaviour: sim/kinds/turrets/rail.ts, sim/kinds/projectiles/rail.ts.
import type { TurretDef } from '../../types';

/** Half-width of the rail line: an enemy whose centre is within this of the shot segment is pierced. */
export const RAIL_LINE_WIDTH = 1.3;
/** Shockline strip damage tick (s): DoT is applied in chunks of dps × tick so hit events stay readable. */
export const RAIL_STRIP_TICK = 0.25;

export const RAIL: TurretDef = {
  type: 'rail', available: true, botRole: 'line', name: 'Rail Driver', hotkey: 7, canHitAir: false, canHitGround: true, airFirst: false,
  defaultMode: 'first', delivery: 'line',
  levels: [
    { cost: 220, damage: 85, rate: 0.35, range: 30, armorPierce: 0.5, pierce: 4 },
    { cost: 180, damage: 140, rate: 0.38, range: 32, armorPierce: 0.5, pierce: 5 },
    { cost: 280, damage: 220, rate: 0.4, range: 34, armorPierce: 0.6, pierce: 6 },
  ],
  branches: {
    A: { cost: 460, damage: 340, rate: 0.42, range: 38, armorPierce: 1, pierce: 14 },
    B: { cost: 460, damage: 210, rate: 0.4, range: 34, armorPierce: 0.6, pierce: 7, strip: { dps: 48, duration: 3, width: 1.6 } },
  },
  branchNames: { A: 'Skewer', B: 'Shockline' },
  branchBlurb: { A: 'ignores armour', B: 'line burns 3 s' },
};
