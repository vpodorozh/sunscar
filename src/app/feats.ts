// Feats evaluator (roadmap 2.4, PHASE2 §C.3). Pure helpers over the FEATS table (src/sim/data/feats.ts) plus a small
// per-run tracker the feature drives: sim events are folded into a RunTally; at run end the lifetime progress is
// updated and every locked feat is tested. Unlocks are returned in FEATS order; the feature persists them, emits
// `feat_unlocked`, pays Cores and shows the toast.
import { emptyTally, FEATS, MISSION_FEAT_GROUPS, tallyEvents, type FeatContext, type FeatDef, type RunTally } from '../sim/data/feats';
import type { GameEvent, GameState } from '../sim/types';
import { EARN } from './arsenal';

export const FEAT_BY_ID: Readonly<Record<string, FeatDef>> = Object.fromEntries(FEATS.map((f) => [f.id, f]));

export const featCores = (id: string): number => {
  const f = FEAT_BY_ID[id];
  return f ? EARN.feat[f.tier] : 0;
};

/**
 * Lifetime numbers kept in `featsSlice.progress`: 'kills', 'type:<turret>', 'branch:<turret>:<A|B>', and the CAMPAIGN
 * keys 'campStars', 'campDone', 'campSide', 'campLast3', 'campMaps' (copied from the campaign / medals slices).
 */
export interface Lifetime {
  kills: number; typesEver: number; branchesEver: number;
  campStars: number; campDone: number; campSide: number; campLast3: number; campMaps: number;
}

const CAMP_KEYS = ['campStars', 'campDone', 'campSide', 'campLast3', 'campMaps'] as const;
const nonNeg = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);

export function lifetimeOf(progress: Readonly<Record<string, number>>): Lifetime {
  let typesEver = 0;
  let branchesEver = 0;
  for (const k of Object.keys(progress)) {
    if (k.startsWith('type:')) typesEver++;
    else if (k.startsWith('branch:')) branchesEver++;
  }
  return {
    kills: nonNeg(progress.kills), typesEver, branchesEver,
    campStars: nonNeg(progress.campStars), campDone: nonNeg(progress.campDone), campSide: nonNeg(progress.campSide),
    campLast3: nonNeg(progress.campLast3), campMaps: nonNeg(progress.campMaps),
  };
}

/** Copy the campaign numbers into a progress record (new record; a number never goes down, so a reset cannot revoke progress). */
export function withCampaignProgress(progress: Readonly<Record<string, number>>, camp: Readonly<Record<(typeof CAMP_KEYS)[number], number>>): Record<string, number> {
  const out = { ...progress };
  for (const k of CAMP_KEYS) {
    const v = Math.max(nonNeg(out[k]), nonNeg(camp[k]));
    if (v > 0) out[k] = v;
  }
  return out;
}

/**
 * Add this run to the lifetime progress (returns a new record). `killsCredited` = kills of this run already added by
 * an earlier call (endless: run_end at the victory, again when the endless run falls).
 */
export function addRunProgress(progress: Readonly<Record<string, number>>, s: Readonly<GameState>, tally: Readonly<RunTally>, killsCredited: number): Record<string, number> {
  const out = { ...progress };
  out.kills = Math.max(0, (out.kills ?? 0) + Math.max(0, s.stats.kills - killsCredited));
  for (const t of tally.types) out[`type:${t}`] = 1;
  for (const b of tally.branches) out[`branch:${b}`] = 1;
  for (const t of s.turrets) {
    out[`type:${t.type}`] = 1;
    if (t.branch) out[`branch:${t.type}:${t.branch}`] = 1;
  }
  return out;
}

export interface EvalInput {
  won: boolean;
  s: Readonly<GameState>;
  tally: Readonly<RunTally>;
  counters: { runs: number; wins: number; daysPlayed: number };
  /** Progress after addRunProgress. */
  progress: Readonly<Record<string, number>>;
  streak: number;
  unlocked: Readonly<Record<string, number>>;
}

export function featContext(i: EvalInput): FeatContext {
  const life = lifetimeOf(i.progress);
  return {
    won: i.won, s: i.s, tally: i.tally,
    runs: i.counters.runs, wins: i.counters.wins, days: i.counters.daysPlayed,
    kills: life.kills, typesEver: life.typesEver, branchesEver: life.branchesEver, streak: i.streak,
    campStars: life.campStars, campDone: life.campDone, campSide: life.campSide, campLast3: life.campLast3, campMaps: life.campMaps,
  };
}

/**
 * Newly unlocked feat ids (not yet in `unlocked`), in FEATS order. A throwing predicate counts as not met. After a
 * campaign mission only volume and discovery feats are judged (CAMPAIGN §1.5: a one-turret mission must not hand out
 * MONOCULTURE).
 */
export function evaluateFeats(i: EvalInput): string[] {
  const c = featContext(i);
  const mission = i.s.config.mission !== undefined;
  const out: string[] = [];
  for (const f of FEATS) {
    if (f.id in i.unlocked) continue;
    if (mission && !MISSION_FEAT_GROUPS.includes(f.group)) continue;
    let ok = false;
    try { ok = f.test(c); } catch { ok = false; }
    if (ok) out.push(f.id);
  }
  return out;
}

/** Per-run accumulator: reset at run start, fed every frame's sim events. */
export class FeatTracker {
  tally: RunTally = emptyTally();
  killsCredited = 0;
  reset(): void { this.tally = emptyTally(); this.killsCredited = 0; }
  feed(events: readonly GameEvent[]): void { if (events.length) tallyEvents(this.tally, events); }
}
