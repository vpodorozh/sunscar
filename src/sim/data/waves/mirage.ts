// Mirage Hollow wave table 1–20 (MAPS2 §2.4): The Scar's table (same lane ids, merged trunk) under a map-wide HP
// scale; wave 20 is the Sand Colossus on lane A (it meets ford A, where the grown turrets stand) with Twin Maw's
// finale escort. Leviathan on 10, storms on 7, 13, 18 as The Scar.
import type { WaveDef, WaveGroup } from '../../types';
import { g, w } from './dsl';
import { SCAR_WAVES } from './scar';

/** Map-wide HP scale (the map's pressure knob). */
export const MIRAGE_HP = 1.05;
/** Wave-20 Sand Colossus HP scale (before MIRAGE_HP). */
export const MIRAGE_BOSS_HP = 1.4;
/** Wave-10 Leviathan HP scale (before MIRAGE_HP): the grove is still young when it comes. */
export const MIRAGE_L10_HP = 1.7;

const scaled = (gr: WaveGroup): WaveGroup => ({ ...gr, hpScale: (gr.hpScale ?? 1) * MIRAGE_HP });

const FINALE: WaveDef = w([
  g('colossus', 1, 0, 'A', 0, MIRAGE_BOSS_HP),
  g('walker', 6, 4.0, 'AB', 5),
  g('shieldbearer', 40, 0.6, 'AB', 10),
  g('gunship', 12, 1.5, 'NS', 15),
  g('scuttler', 80, 0.2, 'AB', 30),
]);

/** MIRAGE_WAVES[i] is wave i+1. */
export const MIRAGE_WAVES: WaveDef[] = [...SCAR_WAVES.slice(0, 19), FINALE]
  .map((d, i) => (i === 9 ? { ...d, groups: d.groups.map((gr) => (gr.type === 'leviathan' ? { ...gr, hpScale: (gr.hpScale ?? 1) * MIRAGE_L10_HP } : gr)) } : d))
  .map((d) => ({ ...d, groups: d.groups.map(scaled) }));

