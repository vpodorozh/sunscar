// Mirror Flats wave table 1–20 (docs/tech/CAMPAIGN.md §3.1): The Scar's table (same lane ids) under a map-wide HP
// scale. Storms 7, 13, 18 and the Leviathan on 10 as The Scar; wave 20 is the Sand Colossus on lane A (it walks beam
// zones 0 and 2) with Twin Maw's finale escort.
import type { WaveDef, WaveGroup } from '../../types';
import { g, w } from './dsl';
import { SCAR_WAVES } from './scar';

/** Tuning knobs (data only). hp: map-wide HP scale; boss: wave-20 Sand Colossus (before hp); l10: wave-10 Leviathan. */
export const MIRROR_KNOBS = { hp: 1.05, boss: 1.6, l10: 1.1 };
export const MIRROR_HP = MIRROR_KNOBS.hp;

export function buildMirrorWaves(k: typeof MIRROR_KNOBS = MIRROR_KNOBS): WaveDef[] {
  const scaled = (gr: WaveGroup): WaveGroup => ({ ...gr, hpScale: (gr.hpScale ?? 1) * k.hp });
  const finale = w([
    g('colossus', 1, 0, 'A', 0, k.boss),
    g('walker', 6, 4.0, 'AB', 5),
    g('shieldbearer', 40, 0.6, 'AB', 10),
    g('gunship', 12, 1.5, 'NS', 15),
    g('scuttler', 80, 0.2, 'AB', 30),
  ]);
  return [...SCAR_WAVES.slice(0, 19), finale]
    .map((d, i) => (i === 9 ? { ...d, groups: d.groups.map((gr) => (gr.type === 'leviathan' ? { ...gr, hpScale: (gr.hpScale ?? 1) * k.l10 } : gr)) } : d))
    .map((d) => ({ ...d, groups: d.groups.map(scaled) }));
}

/** MIRROR_WAVES[i] is wave i+1. */
export const MIRROR_WAVES: WaveDef[] = buildMirrorWaves();
