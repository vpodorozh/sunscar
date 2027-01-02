// Veinfall wave table 1–20 (docs/tech/CAMPAIGN.md §3.3). OWNER: package D. Twin Maw's group shapes (groups on A, B,
// AB; air on N / S), re-scaled for a map whose lanes merge before the gate and whose veins pay up to 3,000 bonus Solite
// a run: the HP scale assumes the veins are mined. Storms 7, 13, 18 (Twin Maw's), the Leviathan on 10, and on 20 the
// Sand Colossus walks lane B (Twin Maw sends it down A) with Twin Maw's finale escort.
import type { WaveDef, WaveGroup } from '../../types';
import { TWINMAW_BOSS_HP, TWINMAW_HP, TWINMAW_WAVES } from './twinmaw';

/**
 * Tuning knobs (data only; docs/BALANCE.md §12). hp: map-wide HP scale over Twin Maw's raw shapes (Twin Maw itself
 * plays them at TWINMAW_HP; CAMPAIGN §3.3 start value 1.25); late: extra scale on waves 15–19; l10: the wave-10
 * Leviathan (a Skirmish ends on it at twice its HP, where it must not fall unhurt); boss: the wave-20 Sand Colossus
 * (replaces Twin Maw's TWINMAW_BOSS_HP).
 */
export const VEINFALL_KNOBS = { hp: 1.25, late: 1.04, l10: 1.4, boss: 2.4 };

/** The table for a set of knobs (tuning harness; VEINFALL_WAVES uses VEINFALL_KNOBS). */
export function buildVeinfallWaves(k: typeof VEINFALL_KNOBS = VEINFALL_KNOBS): WaveDef[] {
  return TWINMAW_WAVES.map((d, i): WaveDef => ({
    ...d,
    groups: d.groups.map((gr): WaveGroup => {
      const raw = (gr.hpScale ?? 1) / TWINMAW_HP; // Twin Maw's own shape scale
      let m = k.hp;
      if (i >= 14 && i < 19) m *= k.late;
      if (i === 9 && gr.type === 'leviathan') m *= k.l10;
      if (i === 19 && gr.type === 'colossus') return { ...gr, lanes: ['B'], hpScale: (raw / TWINMAW_BOSS_HP) * k.boss * m };
      return { ...gr, hpScale: raw * m };
    }),
  }));
}

/** VEINFALL_WAVES[i] is wave i+1. */
export const VEINFALL_WAVES: WaveDef[] = buildVeinfallWaves();
