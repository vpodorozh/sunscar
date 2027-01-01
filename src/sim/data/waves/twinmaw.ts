// Twin Maw wave table 1–20 (PHASE3 §P3-A). The two ground lanes never merge, so groups lean on one flank and then
// the other (A = west gate, B = east gate; N feeds the west gate, S the east). Boss (Leviathan) on 10 and 20, one
// per flank on 20 (P3-E swaps wave 20 to the Sand Colossus). Storms on 7, 13, 18 sweep alternate flanks
// (MapDef.storm 'alternate', GameState.stormSide).
import type { WaveDef, WaveGroup } from '../../types';
import { g, w } from './dsl';

/** Late-game HP scale (waves 15–19). */
export const TWINMAW_LATE_HP = 1.4;
/** Wave-20 Leviathans: the west one is the elder. */
export const TWINMAW_ELDER_HP = 2.0;
export const TWINMAW_YOUNG_HP = 1.2;
const L = TWINMAW_LATE_HP;

/** Map-wide HP scale on top of every group's own (the map's overall pressure knob). */
export const TWINMAW_HP = 0.76;
const scaled = (gr: WaveGroup): WaveGroup => ({ ...gr, hpScale: (gr.hpScale ?? 1) * TWINMAW_HP });

/** TWINMAW_WAVES[i] is wave i+1. */
export const TWINMAW_WAVES: WaveDef[] = [
  /* 1 */ w([g('raider', 10, 1.0, 'AB')]),
  /* 2 */ w([g('raider', 12, 0.9, 'A'), g('raider', 6, 1.4, 'B', 4)]),
  /* 3 */ w([g('scuttler', 26, 0.35, 'B'), g('raider', 8, 1.0, 'A', 4)]),
  /* 4 */ w([g('shieldbearer', 8, 1.3, 'A'), g('raider', 12, 0.9, 'B')]),
  /* 5 */ w([g('flitwing', 10, 0.7, 'NS'), g('raider', 14, 0.8, 'AB'), g('scuttler', 24, 0.3, 'B', 5)]),
  /* 6 */ w([g('crawler', 5, 2.6, 'B'), g('shieldbearer', 12, 1.1, 'A')]),
  /* 7 */ w([g('scuttler', 44, 0.22, 'AB'), g('flitwing', 12, 0.6, 'N', 4), g('crawler', 5, 2.6, 'A', 6)], true),
  /* 8 */ w([g('shieldbearer', 14, 0.9, 'B'), g('crawler', 7, 2.2, 'A'), g('flitwing', 14, 0.55, 'NS', 5)]),
  /* 9 */ w([g('walker', 1, 0, 'B'), g('raider', 18, 0.7, 'A'), g('scuttler', 34, 0.22, 'AB', 8)]),
  /* 10 */ w([g('leviathan', 1, 0, 'A'), g('scuttler', 34, 0.28, 'B', 5), g('shieldbearer', 10, 1.1, 'B', 10)]),
  /* 11 */ w([g('gunship', 4, 2.6, 'S'), g('flitwing', 16, 0.55, 'N'), g('crawler', 9, 1.8, 'AB')]),
  /* 12 */ w([g('walker', 2, 0, 'AB'), g('shieldbearer', 18, 0.8, 'A'), g('scuttler', 44, 0.2, 'B', 8)]),
  /* 13 */ w([g('scuttler', 66, 0.16, 'AB'), g('flitwing', 22, 0.45, 'NS'), g('raider', 22, 0.55, 'B', 6)], true),
  /* 14 */ w([g('crawler', 13, 1.6, 'A'), g('gunship', 14, 0.9, 'NS'), g('shieldbearer', 14, 0.8, 'B', 6)]),
  /* 15 */ w([g('walker', 4, 5.0, 'AB', 0, L), g('shieldbearer', 26, 0.65, 'AB', 0, L), g('gunship', 6, 2.5, 'NS', 8, L)]),
  /* 16 */ w([g('scuttler', 88, 0.14, 'AB', 0, L), g('crawler', 18, 1.4, 'B', 0, L), g('flitwing', 18, 0.45, 'NS', 6, L)]),
  /* 17 */ w([g('walker', 6, 4.0, 'AB', 0, L), g('gunship', 9, 1.8, 'NS', 0, L), g('raider', 32, 0.4, 'A', 5, L)]),
  /* 18 */ w([g('shieldbearer', 32, 0.55, 'AB', 0, L), g('crawler', 22, 1.2, 'A', 0, L), g('flitwing', 26, 0.4, 'NS', 6, L)], true),
  /* 19 */ w([g('walker', 6, 3.6, 'AB', 0, L), g('gunship', 8, 2.0, 'NS', 0, L), g('scuttler', 90, 0.12, 'AB', 4, L)]),
  /* 20 */ w([
    g('leviathan', 1, 0, 'A', 0, TWINMAW_ELDER_HP),
    g('leviathan', 1, 0, 'B', 15, TWINMAW_YOUNG_HP),
    g('walker', 6, 4.0, 'AB', 5),
    g('shieldbearer', 40, 0.6, 'AB', 10),
    g('gunship', 12, 1.5, 'NS', 15),
    g('scuttler', 80, 0.2, 'AB', 30),
  ]),
].map((d) => ({ ...d, groups: d.groups.map(scaled) }));
