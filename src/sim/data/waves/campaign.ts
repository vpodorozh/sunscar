// Campaign mission wave tables (docs/tech/CAMPAIGN.md §1.3, §4.1). OWNER: package D (tuning, data only).
// Built from the map tables with pick() and the DSL. PUBLISHED DATA once 1.3.0 ships: a change to a mission's waves
// breaks stored replays of it, so a later retune adds a new mission id instead. P0 holds the start values of §1.3.
import type { MissionId, WaveDef, WaveGroup } from '../../types';
import { ENEMIES } from '../enemies';
import { g, w } from './dsl';
import { GLASSPAN_WAVES } from './glasspan';
import { MIRAGE_WAVES } from './mirage';
import { NIGHTBLOOM_WAVES } from './nightbloom';
import { SCAR_WAVES } from './scar';
import { TWINMAW_WAVES } from './twinmaw';
import { WADI_WAVES } from './wadi';

/** Waves `ns` (1-based) of a map table, copied in that order. */
export function pick(table: readonly WaveDef[], ns: readonly number[]): WaveDef[] {
  return ns.map((n) => {
    const d = table[n - 1];
    if (!d) throw new Error(`campaign: wave ${n} missing`);
    return d;
  });
}

/** `from`..`to` inclusive. */
export const span = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** HP scale `k` on every group of every wave (the `×` of §1.3). Identity returns the same objects. */
export function scaleHp(table: readonly WaveDef[], k: number): WaveDef[] {
  if (k === 1) return [...table];
  const sc = (gr: WaveGroup): WaveGroup => ({ ...gr, hpScale: (gr.hpScale ?? 1) * k });
  return table.map((d) => ({ ...d, groups: d.groups.map(sc) }));
}

/**
 * Per-mission HP knobs (package D, tuned with the bot inside the CAMPAIGN §7.1 bands; docs/BALANCE.md §11). `hp` scales
 * every group; `boss` scales the boss groups once more (on top of `hp` and of a mission's bossHpMult op).
 */
export const MISSION_HP: Record<MissionId, { hp: number; boss?: number }> = {
  m01: { hp: 1 }, m02: { hp: 1 },
  m03: { hp: 1.1 }, m04: { hp: 1.8 }, m05: { hp: 2.4, boss: 0.5 },
  s01: { hp: 3 }, m06: { hp: 1.7 }, m07: { hp: 1.1 }, m08: { hp: 1.36 },
  m09: { hp: 4.78 },
};

/** scaleHp by `hp`, then the boss groups by `boss` once more. */
export function tune(table: readonly WaveDef[], k: { hp: number; boss?: number }): WaveDef[] {
  const t = scaleHp(table, k.hp);
  const b = k.boss ?? 1;
  if (b === 1) return t;
  return t.map((d) => ({ ...d, groups: d.groups.map((gr) => (ENEMIES[gr.type].boss ? { ...gr, hpScale: (gr.hpScale ?? 1) * b } : gr)) }));
}

/** Mission 8 finale (Glasspan has one ground lane): a Sand Colossus × 1.2 with 24 Shieldbearers and 6 Gunships. */
const GIANT = w([g('colossus', 1, 0, 'A', 0, 1.2), g('shieldbearer', 24, 0.7, 'A', 6), g('gunship', 6, 2.2, 'NS', 10)]);

/** Mission 9 (The Scar, fortress only): swarms, then a young Leviathan × 0.8. */
export const LAST_WALL: WaveDef[] = [
  /* 1 */ w([g('raider', 14, 0.9, 'AB'), g('scuttler', 20, 0.3, 'AB', 6)]),
  /* 2 */ w([g('scuttler', 40, 0.22, 'AB'), g('flitwing', 8, 0.7, 'NS', 5)]),
  /* 3 */ w([g('shieldbearer', 10, 1.0, 'AB'), g('raider', 16, 0.6, 'AB', 4)]),
  /* 4 */ w([g('scuttler', 60, 0.18, 'AB'), g('crawler', 4, 2.5, 'AB', 6)]),
  /* 5 */ w([g('raider', 24, 0.5, 'AB'), g('flitwing', 14, 0.5, 'NS', 3), g('splitter', 4, 1.6, 'AB', 8)], true),
  /* 6 */ w([g('shieldbearer', 18, 0.7, 'AB'), g('scuttler', 50, 0.2, 'AB', 5), g('gunship', 3, 2.5, 'NS', 8)]),
  /* 7 */ w([g('scuttler', 90, 0.14, 'AB'), g('crawler', 8, 1.8, 'AB', 4), g('flitwing', 16, 0.45, 'NS', 6)]),
  /* 8 */ w([g('leviathan', 1, 0, 'A', 0, 0.8), g('scuttler', 60, 0.2, 'AB', 6), g('shieldbearer', 14, 0.8, 'AB', 12)]),
];

/** The §1.3 picks before the HP knobs. Wave i + 1 of the mission is entry i. */
const RAW: Record<MissionId, WaveDef[]> = {
  m01: pick(SCAR_WAVES, span(1, 5)),
  m02: pick(MIRAGE_WAVES, [2, 3, 4, 5, 7, 8]),
  m03: pick(GLASSPAN_WAVES, [3, 5, 6, 7, 8, 9]),
  m04: pick(WADI_WAVES, [2, 3, 4, 5, 6, 8, 9]),
  m05: pick(SCAR_WAVES, span(4, 10)),
  s01: pick(TWINMAW_WAVES, [...span(3, 9), 11]),
  m06: pick(NIGHTBLOOM_WAVES, span(3, 10)),
  m07: pick(TWINMAW_WAVES, [6, 8, 9, 11, 12, 14, 15, 16]),
  m08: [...pick(GLASSPAN_WAVES, span(11, 16)), GIANT],
  m09: LAST_WALL,
};

/** Wave tables by mission id (MissionDef.waves): the picks of §1.3 under MISSION_HP. */
export const CAMPAIGN_WAVES = Object.fromEntries(
  (Object.keys(RAW) as MissionId[]).map((id) => [id, tune(RAW[id], MISSION_HP[id])]),
) as Record<MissionId, WaveDef[]>;
