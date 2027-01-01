// Nightbloom wave table 1–20 (MAPS2 §4.4): The Scar's groups, re-timed into clumps so a branch can empty and charge
// between them: within a wave the ground groups start 0 / 12 / 24 s apart instead of overlapping (air groups keep
// their timing). Wave 10 Leviathan; wave 20 the Sand Colossus on lane A with Twin Maw's finale escort. Storms 7, 13, 18.
import { ENEMIES } from '../enemies';
import type { WaveDef, WaveGroup } from '../../types';
import { g, w } from './dsl';
import { SCAR_WAVES } from './scar';

/**
 * Tuning knobs (data only). hp: map-wide HP scale; late: extra scale on waves 15–19; l10: wave-10 Leviathan; boss:
 * wave-20 Sand Colossus; young: the wave-20 young Leviathan that follows it (all before `hp`).
 */
export const NIGHTBLOOM_KNOBS = { hp: 1.7, late: 0.95, l10: 0.6, boss: 2.2, young: 1.5 };
/** Gap between ground clumps within a wave (s). */
export const CLUMP_GAP = 12;

/** The table for a set of knobs (tuning harness; NIGHTBLOOM_WAVES uses NIGHTBLOOM_KNOBS). */
export function buildNightbloomWaves(k: typeof NIGHTBLOOM_KNOBS = NIGHTBLOOM_KNOBS): WaveDef[] {
  const finale = w([
    g('colossus', 1, 0, 'A', 0, k.boss),
    g('leviathan', 1, 0, 'B', 20, k.young),
    g('walker', 6, 4.0, 'AB', 5),
    g('shieldbearer', 40, 0.6, 'AB', 10),
    g('gunship', 12, 1.5, 'NS', 15),
    g('scuttler', 80, 0.2, 'AB', 30),
  ]);
  /** Ground groups of a table wave start at k × CLUMP_GAP (order among ground groups); bosses keep delay 0. */
  const clump = (d: WaveDef, i: number): WaveDef => {
    let n = 0;
    const late = i >= 14 ? k.late : 1;
    const groups = d.groups.map((gr): WaveGroup => {
      const flying = ENEMIES[gr.type].flying;
      const out: WaveGroup = { ...gr, hpScale: (gr.hpScale ?? 1) * k.hp * late * (gr.type === 'leviathan' ? k.l10 : 1) };
      if (!flying && !ENEMIES[gr.type].boss) out.delay = Math.min(n, 2) * CLUMP_GAP + (n > 2 ? gr.delay : 0);
      if (!flying) n++;
      return out;
    });
    return { ...d, groups };
  };
  return [
    ...SCAR_WAVES.slice(0, 19).map(clump),
    { ...finale, groups: finale.groups.map((gr) => ({ ...gr, hpScale: (gr.hpScale ?? 1) * k.hp })) },
  ];
}

/** NIGHTBLOOM_WAVES[i] is wave i+1. */
export const NIGHTBLOOM_WAVES: WaveDef[] = buildNightbloomWaves();
