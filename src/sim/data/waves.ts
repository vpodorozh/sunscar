// Wave table 1–20 and endless-generator parameters (DESIGN §6).
import type { EnemyType, LaneId, WaveDef, WaveGroup } from '../types';

type LaneSpec = 'A' | 'B' | 'AB' | 'N' | 'S' | 'NS';

function g(type: EnemyType, count: number, interval: number, lanes: LaneSpec, delay = 0, hpScale?: number): WaveGroup {
  const group: WaveGroup = { type, count, interval, delay, lanes: lanes.split('') as LaneId[] };
  if (hpScale !== undefined) group.hpScale = hpScale;
  return group;
}

const w = (groups: WaveGroup[], storm = false): WaveDef => ({ groups, storm });

/** HP scale of the wave-20 Elder (lane A) and of the young Leviathan that follows it on lane B. */
export const ELDER_HP_SCALE = 3.4;
export const YOUNG_HP_SCALE = 0.6;
/** Veteran HP scale for every group of waves 15-19 (the late-game climb). */
export const VETERAN_HP_SCALE = 1.25;
const V = VETERAN_HP_SCALE;

/** WAVES[i] is wave i+1. */
export const WAVES: WaveDef[] = [
  /* 1 */ w([g('raider', 10, 1.2, 'A')]),
  /* 2 */ w([g('raider', 8, 1.2, 'A'), g('raider', 8, 1.2, 'B')]),
  /* 3 */ w([g('scuttler', 24, 0.35, 'AB'), g('raider', 6, 1.0, 'A', 6)]),
  /* 4 */ w([g('shieldbearer', 6, 1.5, 'A'), g('raider', 10, 1.0, 'B')]),
  /* 5 */ w([g('flitwing', 8, 0.8, 'N'), g('raider', 12, 0.9, 'AB'), g('scuttler', 20, 0.3, 'AB', 5)]),
  /* 6 */ w([g('crawler', 4, 3.0, 'A'), g('shieldbearer', 10, 1.2, 'B')]),
  /* 7 */ w([g('scuttler', 40, 0.25, 'AB'), g('flitwing', 10, 0.7, 'S', 4), g('crawler', 4, 3.0, 'B', 6)], true),
  /* 8 */ w([g('shieldbearer', 12, 1.0, 'AB'), g('crawler', 6, 2.5, 'AB'), g('flitwing', 12, 0.6, 'NS', 5)]),
  /* 9 */ w([g('walker', 1, 0, 'A'), g('raider', 16, 0.8, 'AB'), g('scuttler', 30, 0.25, 'AB', 8)]),
  /* 10 */ w([g('leviathan', 1, 0, 'A'), g('scuttler', 30, 0.3, 'B', 5), g('shieldbearer', 8, 1.2, 'B', 10)]),
  /* 11 */ w([g('gunship', 3, 3.0, 'N'), g('flitwing', 14, 0.6, 'S'), g('crawler', 8, 2.0, 'AB')]),
  /* 12 */ w([g('walker', 2, 0, 'AB'), g('shieldbearer', 16, 0.9, 'AB'), g('scuttler', 40, 0.2, 'AB', 8)]),
  /* 13 */ w([g('scuttler', 60, 0.18, 'AB'), g('flitwing', 20, 0.5, 'NS'), g('raider', 20, 0.6, 'AB', 6)], true),
  /* 14 */ w([g('crawler', 12, 1.8, 'AB'), g('gunship', 14, 0.9, 'NS'), g('shieldbearer', 12, 0.9, 'AB', 6)]),
  /* 15 */ w([g('walker', 4, 5.0, 'AB', 0, V), g('shieldbearer', 24, 0.7, 'AB', 0, V), g('gunship', 6, 2.5, 'NS', 8, V)]),
  /* 16 */ w([g('scuttler', 80, 0.15, 'AB', 0, V), g('crawler', 16, 1.5, 'AB', 0, V), g('flitwing', 16, 0.5, 'NS', 6, V)]),
  /* 17 */ w([g('walker', 6, 4.0, 'AB', 0, V), g('gunship', 8, 2.0, 'NS', 0, V), g('raider', 30, 0.4, 'AB', 5, V)]),
  /* 18 */ w([g('shieldbearer', 30, 0.6, 'AB', 0, V), g('crawler', 20, 1.3, 'AB', 0, V), g('flitwing', 24, 0.4, 'NS', 6, V)], true),
  /* 19 */ w([g('walker', 8, 3.5, 'AB', 0, V), g('gunship', 10, 1.8, 'NS', 0, V), g('scuttler', 100, 0.12, 'AB', 4, V)]),
  /* 20 */ w([
    g('leviathan', 1, 0, 'A', 0, ELDER_HP_SCALE),
    g('leviathan', 1, 0, 'B', 20, YOUNG_HP_SCALE),
    g('walker', 6, 4.0, 'AB', 5),
    g('shieldbearer', 40, 0.6, 'AB', 10),
    g('gunship', 12, 1.5, 'NS', 15),
    g('scuttler', 80, 0.2, 'AB', 30),
  ]),
];

export const ENDLESS = {
  baseBudget: 1340,
  growth: 1.15,
  weights: { scuttler: 3, raider: 2, shieldbearer: 3, crawler: 3, flitwing: 2, gunship: 2, walker: 2 } as Partial<Record<EnemyType, number>>,
  shareMin: 0.2,
  shareMax: 0.35,
  stopFraction: 0.05,
  maxCount: 120,
  intervalBase: 12,
  intervalMin: 0.1,
  intervalMax: 3,
  bossEvery: 5,
  stormEvery: 6,
  groupDelayMin: 2,
  groupDelayMax: 6,
};

/** Clear bonus for wave w (DESIGN §7). */
export function clearBonus(wave: number): number {
  return 40 + 6 * wave;
}
