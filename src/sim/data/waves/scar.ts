// The Scar wave table 1–20 (DESIGN §6). Registered in ./index.ts as table 'scar'.
import type { WaveDef } from '../../types';
import { g, w } from './dsl';

/** HP scale of the wave-20 Elder (lane A) and of the young Leviathan that follows it on lane B. */
export const ELDER_HP_SCALE = 3.4;
export const YOUNG_HP_SCALE = 0.6;
/** Veteran HP scale for every group of waves 15-19 (the late-game climb). */
export const VETERAN_HP_SCALE = 1.25;
const V = VETERAN_HP_SCALE;

/** WAVES[i] is wave i+1. */
export const SCAR_WAVES: WaveDef[] = [
  /* 1 */ w([g('raider', 10, 1.2, 'A')]),
  /* 2 */ w([g('raider', 8, 1.2, 'A'), g('raider', 8, 1.2, 'B')]),
  /* 3 */ w([g('scuttler', 24, 0.35, 'AB'), g('raider', 6, 1.0, 'A', 6)]),
  /* 4 */ w([g('shieldbearer', 6, 1.5, 'A'), g('raider', 10, 1.0, 'B')]),
  /* 5 */ w([g('flitwing', 8, 0.8, 'N'), g('raider', 12, 0.9, 'AB'), g('scuttler', 20, 0.3, 'AB', 5)]),
  /* 6 */ w([g('crawler', 4, 3.0, 'A'), g('shieldbearer', 10, 1.2, 'B'), g('splitter', 4, 1.6, 'A', 8)]),
  /* 7 */ w([g('scuttler', 40, 0.25, 'AB'), g('flitwing', 10, 0.7, 'S', 4), g('crawler', 4, 3.0, 'B', 6)], true),
  /* 8 */ w([g('shieldbearer', 12, 1.0, 'AB'), g('crawler', 6, 2.5, 'AB'), g('flitwing', 12, 0.6, 'NS', 5), g('burrower', 3, 2.0, 'B', 4)]),
  /* 9 */ w([g('walker', 1, 0, 'A'), g('raider', 16, 0.8, 'AB'), g('scuttler', 30, 0.25, 'AB', 8)]),
  /* 10 */ w([g('leviathan', 1, 0, 'A'), g('scuttler', 30, 0.3, 'B', 5), g('shieldbearer', 8, 1.2, 'B', 10), g('jammer', 2, 4.0, 'AB', 13)]),
  /* 11 */ w([g('gunship', 3, 3.0, 'N'), g('flitwing', 14, 0.6, 'S'), g('crawler', 8, 2.0, 'AB')]),
  /* 12 */ w([g('walker', 2, 0, 'AB'), g('shieldbearer', 16, 0.9, 'AB'), g('scuttler', 40, 0.2, 'AB', 8), g('bulwark', 1, 0, 'A', 14)]),
  /* 13 */ w([g('scuttler', 60, 0.18, 'AB'), g('flitwing', 20, 0.5, 'NS'), g('raider', 20, 0.6, 'AB', 6)], true),
  /* 14 */ w([g('crawler', 12, 1.8, 'AB'), g('gunship', 14, 0.9, 'NS'), g('shieldbearer', 12, 0.9, 'AB', 6), g('splitter', 8, 1.2, 'AB', 10)]),
  /* 15 */ w([g('walker', 4, 5.0, 'AB', 0, V), g('shieldbearer', 24, 0.7, 'AB', 0, V), g('gunship', 6, 2.5, 'NS', 8, V)]),
  /* 16 */ w([g('scuttler', 80, 0.15, 'AB', 0, V), g('crawler', 16, 1.5, 'AB', 0, V), g('flitwing', 16, 0.5, 'NS', 6, V), g('burrower', 6, 1.6, 'AB', 8, V), g('jammer', 3, 3.0, 'AB', 12, V)]),
  /* 17 */ w([g('walker', 6, 4.0, 'AB', 0, V), g('gunship', 8, 2.0, 'NS', 0, V), g('raider', 30, 0.4, 'AB', 5, V)]),
  /* 18 */ w([g('bulwark', 2, 0, 'AB', 0, V), g('jammer', 4, 0.8, 'AB', 2, V), g('shieldbearer', 30, 0.6, 'AB', 4, V), g('crawler', 20, 1.3, 'AB', 0, V), g('flitwing', 24, 0.4, 'NS', 6, V)], true),
  /* 19 */ w([g('walker', 8, 3.5, 'AB', 0, V), g('gunship', 10, 1.8, 'NS', 0, V), g('scuttler', 100, 0.12, 'AB', 4, V), g('splitter', 10, 1.0, 'AB', 6, V), g('burrower', 6, 1.5, 'AB', 10, V)]),
  /* 20 */ w([
    g('leviathan', 1, 0, 'A', 0, ELDER_HP_SCALE),
    g('leviathan', 1, 0, 'B', 20, YOUNG_HP_SCALE),
    g('walker', 6, 4.0, 'AB', 5),
    g('shieldbearer', 40, 0.6, 'AB', 10),
    g('gunship', 12, 1.5, 'NS', 15),
    g('scuttler', 80, 0.2, 'AB', 30),
  ]),
];

