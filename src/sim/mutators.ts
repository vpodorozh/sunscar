// Mutators → RunMods and wave transforms (PHASE2 §B.2). Data: sim/data/mutators.ts; signatures fixed by P2-A.
import { ENEMIES } from './data/enemies';
import {
  AIR_RAID_EVERY, AIR_RAID_GUNSHIP_FROM, AIR_RAID_SHARE, MUTATORS, TWIN_WORMS_DELAY, applyOp,
} from './data/mutators';
import { MUTATOR_IDS } from './ids';
import { mapOf } from './map';
import { clamp } from './math';
import { mixSeed, mulberry32 } from './rng';
import type { EnemyType, GameState, LaneId, MutatorId, RunMods, WaveDef, WaveGroup } from './types';

/**
 * Apply each known mutator once, in MUTATOR_IDS order (not input order), so equal sets give equal mods. Unknown ids
 * and duplicates are ignored. Score multipliers multiply into m.scoreMult.
 */
export function applyMutators(m: RunMods, mutators: readonly MutatorId[]): void {
  if (!mutators.length) return;
  const set = new Set<string>(mutators);
  for (const id of MUTATOR_IDS) {
    if (!set.has(id)) continue;
    const def = MUTATORS[id];
    for (const o of def.ops) applyOp(m, o);
    m.scoreMult *= def.scoreMult;
  }
}

/** Sum of bounties of the wave's non-boss groups (table counts, before enemyCountMult). */
export function waveBounty(def: WaveDef): number {
  let b = 0;
  for (const g of def.groups) if (!ENEMIES[g.type].boss) b += g.count * ENEMIES[g.type].bounty;
  return b;
}

/** The Air Raid group of wave w (null when the wave has no bounty to match). Deterministic per (seed, w). */
export function airRaidGroup(def: WaveDef, s: GameState, w: number): WaveGroup | null {
  const worth = waveBounty(def) * AIR_RAID_SHARE;
  const type: EnemyType = w >= AIR_RAID_GUNSHIP_FROM ? 'gunship' : 'flitwing';
  const count = Math.max(1, Math.round(worth / ENEMIES[type].bounty));
  if (worth <= 0) return null;
  const air = mapOf(s).airLanes;
  if (!air.length) return null;
  const r = mulberry32(mixSeed(mixSeed(s.seed, w), 0x41a7));
  const options: LaneId[][] = air.length > 1 ? [...air.map((l) => [l]), [...air]] : [[...air]];
  const lanes = options[Math.floor(r() * options.length)]!;
  const delay = 3 + Math.floor(r() * 6);
  return { type, count, interval: clamp(8 / count, 0.35, 1.5), delay, lanes };
}

/** Twin Worms: a copy of every boss group on another ground lane, TWIN_WORMS_DELAY later. */
export function twinGroups(def: WaveDef, s: GameState): WaveGroup[] {
  const ground = mapOf(s).groundLanes;
  const out: WaveGroup[] = [];
  for (const g of def.groups) {
    if (!ENEMIES[g.type].boss) continue;
    const other = ground.filter((l) => !g.lanes.includes(l));
    const lanes = other.length ? [other[0]!] : [...g.lanes];
    const copy: WaveGroup = { ...g, lanes, delay: g.delay + TWIN_WORMS_DELAY };
    delete copy.startDist;
    out.push(copy);
  }
  return out;
}

const cache = new WeakMap<WaveDef, Map<string, WaveDef>>();

/**
 * Per-wave transform (airRaid, extraBoss). Called by waveDefFor(s, w) in waves.ts for every wave the sim starts and
 * every wave the UI previews. Pure: never mutates `def` (it may be a shared table entry), never consumes s.rngState
 * (randomness from mixSeed(s.seed, w)); memoised per (def, seed, w, flags, map). Returns `def` itself when nothing
 * changes.
 */
export function transformWave(def: WaveDef, s: GameState, w: number): WaveDef {
  const air = s.mods.airRaid && w > 0 && w % AIR_RAID_EVERY === 0;
  const boss = s.mods.extraBoss && def.groups.some((g) => ENEMIES[g.type].boss);
  if (!air && !boss) return def;
  const key = `${s.seed}:${w}:${air ? 1 : 0}${boss ? 1 : 0}:${mapOf(s).id}`;
  let per = cache.get(def);
  const hit = per?.get(key);
  if (hit) return hit;
  const groups = def.groups.slice();
  if (boss) groups.push(...twinGroups(def, s));
  if (air) {
    const g = airRaidGroup(def, s, w);
    if (g) groups.push(g);
  }
  const out: WaveDef = groups.length === def.groups.length ? def : { groups, storm: def.storm };
  if (!per) cache.set(def, (per = new Map()));
  if (per.size > 64) per.clear();
  per.set(key, out);
  return out;
}
