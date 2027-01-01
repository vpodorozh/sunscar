// Turret tables (DESIGN §4.1).
import type { TurretDef, TurretType } from '../types';

export const MORTAR_FLIGHT_TIME = 0.9;
export const FLAK_SHELL_SPEED = 60;
export const MISSILE_SPEED = 42;
export const ARC_JUMP_RANGE = 6;
export const LANCE_BEAM_WIDTH = 1.5;

export const TURRETS: Record<TurretType, TurretDef> = {
  pulse: {
    type: 'pulse', name: 'Pulse Cannon', hotkey: 1, canHitAir: true, canHitGround: true, airFirst: false,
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
  },
  mortar: {
    type: 'mortar', name: 'Mortar', hotkey: 2, canHitAir: false, canHitGround: true, airFirst: false,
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
  },
  arc: {
    type: 'arc', name: 'Arc Coil', hotkey: 3, canHitAir: true, canHitGround: true, airFirst: false,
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
  },
  lance: {
    type: 'lance', name: 'Sun Lance', hotkey: 4, canHitAir: true, canHitGround: true, airFirst: false,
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
  },
  flak: {
    type: 'flak', name: 'Flak Battery', hotkey: 5, canHitAir: true, canHitGround: true, airFirst: true,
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
  },
  stasis: {
    type: 'stasis', name: 'Stasis Emitter', hotkey: 6, canHitAir: true, canHitGround: true, airFirst: false,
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
  },
};

export const TURRET_TYPES: TurretType[] = ['pulse', 'mortar', 'arc', 'lance', 'flak', 'stasis'];
