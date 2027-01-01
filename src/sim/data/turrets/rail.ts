// Rail Driver definition — RESERVED STUB (P3-0). P3-B owns this file: fill the numbers, then flip `available`.
// Spec (PHASE3 §P3-B): slow hitscan line through the lane segment it faces; Skewer (+pierce, +armor pierce),
// Shockline (burning strip, projectile kind 'rail'). Placeholder numbers below are not balanced.
import type { TurretDef } from '../../types';

export const RAIL: TurretDef = {
  type: 'rail', available: false, botRole: 'line', name: 'Rail Driver', hotkey: 7, canHitAir: false, canHitGround: true, airFirst: false,
  defaultMode: 'first', delivery: 'line',
  levels: [
    { cost: 220, damage: 90, rate: 0.35, range: 30, armorPierce: 0.5 },
    { cost: 180, damage: 150, rate: 0.38, range: 32, armorPierce: 0.5 },
    { cost: 280, damage: 240, rate: 0.4, range: 34, armorPierce: 0.5 },
  ],
  branches: {
    A: { cost: 460, damage: 320, rate: 0.4, range: 36, armorPierce: 1 },
    B: { cost: 460, damage: 200, rate: 0.4, range: 34, armorPierce: 0.5, strip: { dps: 40, duration: 3, width: 1.5 } },
  },
  branchNames: { A: 'Skewer', B: 'Shockline' },
};
