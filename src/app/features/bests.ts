// Score, grade and personal bests (roadmap 1.2, PHASE1 §A.3–A.4). On run_end: compute the score, compare with the
// stored best for this run key, store it if higher, and fill the over screen `score` slot with the score card.
// Endless after a victory: the grade shown at the victory is frozen; when the endless run finally falls the card
// and the best are refreshed with the larger score (that gameOver does not emit a second run_end).
import { computeScore, hasWon, type Grade, type ScoreResult } from '../../sim/score';
import type { GameConfig, GameState } from '../../sim/types';
import { ScoreCard } from '../../ui/scoreCard';
import type { AppContext, Feature } from '../features';
import type { Profile, Slice } from '../profile';
import { int, isGrade } from '../slices/sanitize';

export interface BestEntry { score: number; grade: string; wave: number; at: number }
/**
 * 'bests' slice, keyed by run key. v2 (P3-D) adds one Gauntlet row per map under `gauntlet:<map>` (gauntletKey):
 * best endless wave and best score, each kept at its own maximum. v1 data is valid v2 data (migrate = sanitize).
 */
export type Bests = Record<string, BestEntry>;

export const BESTS_VERSION = 2;

/** Gauntlet (endless boon draft) leaderboard row key for a map. */
export function gauntletKey(config: GameConfig): string {
  return `gauntlet:${config.map ?? 'scar'}`;
}

/** Gauntlet row after a run: best wave and best score tracked independently. null = nothing improved. */
export function judgeGauntlet(prev: BestEntry | undefined, score: number, grade: Grade, wave: number, at: number): BestEntry | null {
  if (prev && score <= prev.score && wave <= prev.wave) return null;
  const better = !prev || score > prev.score;
  return { score: better ? score : prev.score, grade: better ? grade : prev.grade, wave: Math.max(wave, prev?.wave ?? 0), at };
}

/** Store the Gauntlet row for a finished endless run (ranked runs only; the caller checks). Returns the stored row. */
export function recordGauntlet(ctx: Pick<AppContext, 'profile'>, s: Readonly<GameState>, at: number): BestEntry | null {
  const slice = defineBests(ctx);
  const key = gauntletKey(s.config);
  const r = computeScore(s);
  const row = judgeGauntlet(slice.get()[key], r.score, r.grade, s.wave, at);
  if (row) slice.update((d) => { d[key] = row; });
  return row;
}

/**
 * Run key: map, length, difficulty. Phase 1 has one of each, so every run is 'scar:siege:veteran'; phase 2 adds
 * the GameConfig fields (read loosely here so this file needs no edit when they land). A campaign mission has its own
 * key `mission:<id>` (CAMPAIGN §1.5: never a map cell).
 */
export function runKey(config: GameConfig): string {
  if (config.mission !== undefined) return `mission:${config.mission}`;
  const c = config as GameConfig & { map?: string; length?: string; difficulty?: string };
  return `${c.map ?? 'scar'}:${c.length ?? 'siege'}:${c.difficulty ?? 'veteran'}`;
}

/** Debug runs (?god, ?wave, ?money) never set a best. */
export function isRankedConfig(config: GameConfig): boolean {
  return !config.god && config.startWave === undefined && config.startMoney === undefined;
}

export function sanitizeBests(v: unknown): Bests {
  const out: Bests = {};
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return out;
  for (const [k, e] of Object.entries(v as Record<string, unknown>)) {
    if (typeof e !== 'object' || e === null) continue;
    const r = e as Record<string, unknown>;
    if (typeof r.score !== 'number' || !Number.isFinite(r.score)) continue;
    out[k] = {
      score: int(r.score, 0),
      grade: isGrade(r.grade) ? r.grade : 'D',
      wave: int(r.wave, 0, 0, 999),
      at: int(r.at, 0, 0, Number.MAX_SAFE_INTEGER),
    };
  }
  return out;
}

const bestsSlices = new WeakMap<Profile, Slice<Bests>>();

/**
 * The `bests` slice of this profile, defined on first use (safe from any feature, in any order); a malformed stored
 * value (same version, bad data) is sanitized in place.
 */
export function defineBests(ctx: Pick<AppContext, 'profile'>): Slice<Bests> {
  const known = bestsSlices.get(ctx.profile);
  if (known) return known;
  const slice = ctx.profile.defineSlice<Bests>({ key: 'bests', version: BESTS_VERSION, defaults: () => ({}), migrate: (old) => sanitizeBests(old) /* v1 → v2: same record shape */, sanitize: sanitizeBests });
  bestsSlices.set(ctx.profile, slice);
  const cur = slice.get();
  const clean = sanitizeBests(cur);
  if (JSON.stringify(clean) !== JSON.stringify(cur)) slice.replace(clean);
  return slice;
}

/** Read accessor for other features (P1-B onboarding): has this profile ever finished a ranked run? */
export function hasAnyBest(ctx: Pick<AppContext, 'profile'>): boolean {
  return Object.keys(defineBests(ctx).get()).length > 0;
}

export interface BestOutcome { previousBest: number | null; isNewBest: boolean }

/** Pure comparison + the entry to store (null = keep the stored one). */
export function judgeBest(prev: BestEntry | undefined, score: number, grade: Grade, wave: number, at: number): BestOutcome & { store: BestEntry | null } {
  const previousBest = prev ? prev.score : null;
  const isNewBest = previousBest === null || score > previousBest;
  return { previousBest, isNewBest, store: isNewBest ? { score, grade, wave, at } : null };
}

function init(ctx: AppContext): void {
  const bests = defineBests(ctx);
  const card = new ScoreCard();
  const slot = ctx.screens.over.slot('score');
  const reduced = () => (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) || ctx.settings.get().flash === 'reduced';

  /** Grade at the moment of victory; frozen for the rest of an endless continuation. */
  let frozenGrade: Grade | null = null;
  /** Best before this run started (so an endless refresh compares against the same baseline). */
  let baseline: BestEntry | undefined;
  let key = '';

  const settle = (s: Readonly<GameState>, r: ScoreResult) => {
    const grade = frozenGrade ?? r.grade;
    const ranked = isRankedConfig(s.config) && !ctx.params.autoplay;
    const j = judgeBest(baseline, r.score, grade, s.wave, Date.now());
    const stored = bests.get()[key];
    if (ranked && j.store && (!stored || j.store.score > stored.score)) {
      const entry = j.store;
      bests.update((d) => { d[key] = entry; });
    }
    if (!slot.contains(card.root)) slot.append(card.root);
    card.show({ score: r.score, grade, parts: r.parts, previousBest: j.previousBest, isNewBest: ranked && j.isNewBest }, !reduced(), (d) => {
      if (d.isNewBest) ctx.audio.ui('upgrade');
    });
  };

  ctx.bus.on('run_start', (e) => {
    frozenGrade = null;
    key = runKey(e.config);
    baseline = bests.get()[key];
    card.clear();
    card.root.remove();
  });

  ctx.bus.on('run_end', (e) => {
    const s = e.state;
    if (!key) { key = runKey(s.config); baseline = bests.get()[key]; }
    const r = computeScore(s);
    if (e.won) frozenGrade = r.grade;
    settle(s, r);
  });

  // endless after a victory: the final fall carries no run_end
  ctx.onSimEvents((events, s) => {
    if (ctx.game.replaying) return; // P4-C: playback never touches the profile
    if (!frozenGrade || s.phase !== 'lost' || !hasWon(s)) return;
    if (events.some((ev) => ev.t === 'gameOver' && !ev.won)) settle(s, computeScore(s));
  });
}

export default { id: 'bests', order: 100, init } satisfies Feature;
