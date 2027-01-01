// Glasspan wave table 1–20 (PHASE3 §P3-A). One ground lane (A) carries every ground group, so counts run high and
// spacing tight; the short straight air lanes (N, S) carry a larger share than on The Scar. Bosses: the Leviathan on
// 10, the Sand Colossus on 20 (P3-E). Storms on 6, 12, 17.
import type { WaveDef, WaveGroup } from '../../types';
import { g, w } from './dsl';

/** Late-game HP scale (waves 15–19), like The Scar's VETERAN_HP_SCALE. */
export const GLASSPAN_LATE_HP = 1.9;
/** Wave-20 Sand Colossus HP scale. */
export const GLASSPAN_BOSS_HP = 1.6;
const L = GLASSPAN_LATE_HP;

/** Map-wide HP scale on top of every group's own (the map's overall pressure knob). */
export const GLASSPAN_HP = 1.5;
const scaled = (gr: WaveGroup): WaveGroup => ({ ...gr, hpScale: (gr.hpScale ?? 1) * GLASSPAN_HP });

/** GLASSPAN_WAVES[i] is wave i+1. */
export const GLASSPAN_WAVES: WaveDef[] = [
  /* 1 */ w([g('raider', 12, 1.0, 'A')]),
  /* 2 */ w([g('raider', 18, 0.8, 'A'), g('scuttler', 12, 0.4, 'A', 8)]),
  /* 3 */ w([g('scuttler', 30, 0.3, 'A'), g('flitwing', 6, 0.9, 'N', 4)]),
  /* 4 */ w([g('shieldbearer', 10, 1.1, 'A'), g('raider', 14, 0.7, 'A', 5)]),
  /* 5 */ w([g('flitwing', 12, 0.7, 'NS'), g('raider', 16, 0.6, 'A'), g('scuttler', 30, 0.25, 'A', 6)]),
  /* 6 */ w([g('crawler', 6, 2.2, 'A'), g('shieldbearer', 12, 1.0, 'A', 4), g('flitwing', 10, 0.6, 'S', 6)], true),
  /* 7 */ w([g('scuttler', 50, 0.2, 'A'), g('flitwing', 16, 0.5, 'NS', 3), g('crawler', 5, 2.5, 'A', 8)]),
  /* 8 */ w([g('shieldbearer', 18, 0.8, 'A'), g('crawler', 8, 2.0, 'A', 3), g('gunship', 3, 2.6, 'N', 6)]),
  /* 9 */ w([g('walker', 2, 6.0, 'A'), g('raider', 24, 0.5, 'A'), g('flitwing', 18, 0.45, 'NS', 6)]),
  /* 10 */ w([g('leviathan', 1, 0, 'A'), g('scuttler', 40, 0.25, 'A', 6), g('flitwing', 14, 0.5, 'NS', 12)]),
  /* 11 */ w([g('gunship', 6, 2.0, 'NS'), g('flitwing', 24, 0.4, 'NS', 3), g('crawler', 10, 1.6, 'A'), g('jammer', 2, 3.0, 'A', 6)]),
  /* 12 */ w([g('walker', 3, 5.0, 'A'), g('shieldbearer', 22, 0.6, 'A'), g('gunship', 5, 2.0, 'S', 8), g('burrower', 3, 2.0, 'A', 5)], true),
  /* 13 */ w([g('scuttler', 80, 0.14, 'A'), g('flitwing', 26, 0.4, 'NS'), g('raider', 26, 0.45, 'A', 6), g('splitter', 6, 1.2, 'A', 10)]),
  /* 14 */ w([g('crawler', 14, 1.4, 'A'), g('gunship', 16, 0.8, 'NS'), g('shieldbearer', 16, 0.7, 'A', 6), g('bulwark', 1, 0, 'A', 2)]),
  /* 15 */ w([g('shieldbearer', 34, 0.5, 'A', 0, L), g('shieldbearer', 28, 0.55, 'A', 0, L), g('gunship', 8, 2.0, 'NS', 6, L)]),
  /* 16 */ w([g('scuttler', 100, 0.12, 'A', 0, L), g('crawler', 18, 1.2, 'A', 0, L), g('flitwing', 24, 0.4, 'NS', 5, L), g('burrower', 5, 1.6, 'A', 8, L), g('jammer', 2, 3.0, 'A', 12, L)]),
  /* 17 */ w([g('walker', 5, 4.0, 'A', 0, L), g('gunship', 12, 1.5, 'NS', 0, L), g('raider', 36, 0.35, 'A', 5, L)], true),
  /* 18 */ w([g('shieldbearer', 36, 0.5, 'A', 0, L), g('crawler', 22, 1.1, 'A', 0, L), g('flitwing', 32, 0.35, 'NS', 5, L), g('bulwark', 2, 3.0, 'A', 0, L), g('jammer', 3, 1.0, 'A', 3, L)]),
  /* 19 */ w([g('shieldbearer', 34, 0.5, 'A', 0, L), g('gunship', 11, 1.6, 'NS', 0, L), g('scuttler', 120, 0.1, 'A', 4, L), g('splitter', 8, 1.0, 'A', 6, L), g('burrower', 5, 1.5, 'A', 10, L)]),
  /* 20 */ w([
    g('colossus', 1, 0, 'A', 0, GLASSPAN_BOSS_HP),
    g('shieldbearer', 40, 0.5, 'A', 10),
    g('gunship', 8, 2.0, 'NS', 12),
    g('scuttler', 90, 0.15, 'A', 25),
  ]),
].map((d) => ({ ...d, groups: d.groups.map(scaled) }));
