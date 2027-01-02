// Emerald Terraces wave table 1–20 (docs/tech/CAMPAIGN.md §3.2): The Scar's groups under a map-wide HP scale, with the
// swarms of waves 3, 7, 13, 16 and 19 enlarged (food for the vents) and the storms moved to 6, 12 and 18. Wave 10
// Leviathan; wave 20 an elder Leviathan on lane A and a young one on lane B.
import type { WaveDef, WaveGroup } from '../../types';
import { g, w } from './dsl';
import { SCAR_WAVES, YOUNG_HP_SCALE } from './scar';

/**
 * Tuning knobs (data only). hp: map-wide HP scale; swarm: scuttler count multiplier on the swarm waves; elder / young:
 * wave-20 Leviathans (before hp); l10: wave-10 Leviathan; late: extra scale on waves 15–19;
 * escort: scale on the wave-20 escort (everything but the two Leviathans).
 */
export const TERRACES_KNOBS = { hp: 1.2, swarm: 1.25, elder: 2.4, young: YOUNG_HP_SCALE, l10: 1, late: 0.7, escort: 0.5 };
export const TERRACES_HP = TERRACES_KNOBS.hp;
/** Waves (1-based) whose scuttler groups grow by `swarm`. */
export const TERRACES_SWARMS = [3, 7, 13, 16, 19];
export const TERRACES_STORMS = [6, 12, 18];

export function buildTerracesWaves(k: typeof TERRACES_KNOBS = TERRACES_KNOBS): WaveDef[] {
  const finale = w([
    g('leviathan', 1, 0, 'A', 0, k.elder),
    g('leviathan', 1, 0, 'B', 20, k.young),
    g('walker', 6, 4.0, 'AB', 5, k.escort),
    g('shieldbearer', 40, 0.6, 'AB', 10, k.escort),
    g('gunship', 12, 1.5, 'NS', 15, k.escort),
    g('scuttler', 80, 0.2, 'AB', 30, k.escort),
  ]);
  return [...SCAR_WAVES.slice(0, 19), finale].map((d, i): WaveDef => {
    const wave = i + 1;
    const swarm = TERRACES_SWARMS.includes(wave);
    const groups = d.groups.map((gr): WaveGroup => {
      let scale = (gr.hpScale ?? 1) * k.hp * (wave >= 15 && wave <= 19 ? k.late : 1);
      if (wave === 10 && gr.type === 'leviathan') scale *= k.l10;
      const out: WaveGroup = { ...gr, hpScale: scale };
      if (swarm && gr.type === 'scuttler') out.count = Math.round(gr.count * k.swarm);
      return out;
    });
    return { ...d, groups, storm: wave === 20 ? false : TERRACES_STORMS.includes(wave) };
  });
}

/** TERRACES_WAVES[i] is wave i+1. */
export const TERRACES_WAVES: WaveDef[] = buildTerracesWaves();
