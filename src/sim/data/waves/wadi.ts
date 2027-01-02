// Drowned Wadi wave table 1–20 (MAPS2 §3.4), hand-written from Twin Maw's shapes. Heavy groups (walker, crawler,
// bulwark) walk the bed (A) so the floods matter; fast swarms alternate A and B; on flood waves (3, 6, 8, 10, 12, 14,
// 16, 18, 19, 20) an A group starts within 2 s so something is in the bed when the water arrives. Bosses: the
// Leviathan on 10 takes the long bank road (B, 35 s into the wave: it must arrive after the early-call period, or a
// Scorched core falls on wave 11 while a Skirmish one shrugs it off); on 20 an elder on A (it meets the flood in the
// bed) and a young one on B 20 s later. Storms 6, 12, 18 (they coincide with floods for the look).
import type { WaveDef, WaveGroup } from '../../types';
import { g, w } from './dsl';

/**
 * Tuning knobs (data only; tuned with the balance matrix, docs/BALANCE.md §9). hp: map-wide HP scale; late: waves
 * 15–19; l10 / l10d: wave-10 Leviathan HP scale and spawn delay; elder / young: the wave-20 pair (A, and B 20 s later).
 * young 2.0 → 2.5 in 1.1.0: with Fortress Works the surplus bot's last-wave ARRAY tiers (and the rush bot's early ones)
 * killed the young Leviathan before it leaked (Veteran wins at Core 20, above the band); fortress-off results unchanged.
 */
export const WADI_KNOBS = { hp: 1.16, late: 0.95, l10: 0.7, l10d: 35, elder: 1.0, young: 2.5 };

/** The table for a set of knobs (tuning harness; WADI_WAVES uses WADI_KNOBS). */
export function buildWadiWaves(k: typeof WADI_KNOBS = WADI_KNOBS): WaveDef[] {
  const L = k.late;
  const scaled = (gr: WaveGroup): WaveGroup => ({ ...gr, hpScale: (gr.hpScale ?? 1) * k.hp });
  return [
    /* 1 */ w([g('raider', 10, 1.1, 'A')]),
    /* 2 */ w([g('raider', 8, 1.1, 'A'), g('raider', 8, 1.2, 'B', 3)]),
    /* 3 F */ w([g('raider', 10, 0.9, 'A', 1), g('scuttler', 22, 0.35, 'B', 4), g('raider', 6, 1.0, 'A', 10)]),
    /* 4 */ w([g('shieldbearer', 6, 1.5, 'A'), g('raider', 12, 0.9, 'B')]),
    /* 5 */ w([g('flitwing', 8, 0.8, 'N'), g('raider', 12, 0.9, 'AB'), g('scuttler', 20, 0.3, 'A', 5)]),
    /* 6 F */ w([g('crawler', 4, 2.8, 'A', 1), g('shieldbearer', 10, 1.2, 'B'), g('splitter', 4, 1.6, 'A', 8)], true),
    /* 7 */ w([g('scuttler', 40, 0.25, 'B'), g('flitwing', 10, 0.7, 'S', 4), g('crawler', 4, 3.0, 'A', 6)]),
    /* 8 F */ w([g('crawler', 6, 2.8, 'A', 0), g('shieldbearer', 12, 1.0, 'AB', 2), g('flitwing', 12, 0.6, 'NS', 5), g('burrower', 3, 2.0, 'A', 4)]),
    /* 9 */ w([g('walker', 1, 0, 'A'), g('raider', 16, 0.8, 'B'), g('scuttler', 30, 0.25, 'AB', 8)]),
    /* 10 F */ w([g('leviathan', 1, 0, 'B', k.l10d, k.l10), g('scuttler', 30, 0.3, 'A', 2), g('shieldbearer', 8, 1.2, 'B', 10), g('jammer', 2, 4.0, 'AB', 13)]),
    /* 11 */ w([g('gunship', 3, 3.0, 'N'), g('flitwing', 14, 0.6, 'S'), g('crawler', 8, 2.0, 'A')]),
    /* 12 F */ w([g('walker', 2, 4.0, 'A', 0), g('shieldbearer', 16, 0.9, 'AB', 2), g('scuttler', 40, 0.2, 'B', 8), g('bulwark', 1, 0, 'A', 14)], true),
    /* 13 */ w([g('scuttler', 60, 0.18, 'A'), g('flitwing', 20, 0.5, 'NS'), g('raider', 20, 0.6, 'B', 6)]),
    /* 14 F */ w([g('crawler', 12, 1.8, 'A', 1), g('gunship', 12, 1.0, 'NS'), g('shieldbearer', 12, 0.9, 'B', 6), g('splitter', 8, 1.2, 'AB', 10)]),
    /* 15 */ w([g('walker', 4, 5.0, 'A', 0, L), g('shieldbearer', 24, 0.7, 'AB', 0, L), g('gunship', 6, 2.5, 'NS', 8, L)]),
    /* 16 F */ w([g('crawler', 16, 1.5, 'A', 0, L), g('scuttler', 80, 0.15, 'AB', 2, L), g('flitwing', 16, 0.5, 'NS', 6, L), g('burrower', 6, 1.6, 'A', 8, L), g('jammer', 3, 3.0, 'AB', 12, L)]),
    /* 17 */ w([g('walker', 6, 4.0, 'A', 0, L), g('gunship', 8, 2.0, 'NS', 0, L), g('raider', 30, 0.4, 'B', 5, L)]),
    /* 18 F */ w([g('bulwark', 2, 0, 'A', 0, L), g('crawler', 20, 1.3, 'A', 1, L), g('jammer', 4, 0.8, 'AB', 2, L), g('shieldbearer', 30, 0.6, 'B', 4, L), g('flitwing', 24, 0.4, 'NS', 6, L)], true),
    /* 19 F */ w([g('walker', 8, 3.5, 'A', 0, L), g('gunship', 10, 1.8, 'NS', 0, L), g('scuttler', 100, 0.12, 'AB', 2, L), g('splitter', 10, 1.0, 'AB', 6, L), g('burrower', 6, 1.5, 'B', 10, L)]),
    /* 20 F */ w([
      g('leviathan', 1, 0, 'A', 0, k.elder),
      g('leviathan', 1, 0, 'B', 20, k.young),
      g('walker', 6, 4.0, 'A', 1),
      g('shieldbearer', 40, 0.6, 'AB', 10),
      g('gunship', 12, 1.5, 'NS', 15),
      g('scuttler', 80, 0.2, 'AB', 30),
    ]),
].map((d) => ({ ...d, groups: d.groups.map(scaled) }));
}

/** WADI_WAVES[i] is wave i+1. */
export const WADI_WAVES: WaveDef[] = buildWadiWaves();
