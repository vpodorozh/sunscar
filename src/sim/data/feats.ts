// Feats (roadmap 2.4, PHASE2 §C.2, DESIGN §18): pure predicates over one finished run plus lifetime numbers.
// The app evaluator (src/app/feats.ts) streams sim events into a RunTally, then tests every locked feat at run end.
// Ids are persisted in the `feats` slice: never rename or remove one (append only).
import { TURRET_TYPES } from './turrets';
import type { Branch, GameEvent, GameState, TurretType } from '../types';

export type FeatGroup = 'skill' | 'style' | 'volume' | 'discovery';
export type FeatTier = 1 | 2 | 3;

/** Per-run accumulators built from the sim event stream (reset at run start). */
export interface RunTally {
  cannonShots: number;
  orbitals: number;
  overcharges: number;
  sells: number;
  earlyCalls: number;
  /** Turret types built this run. */
  types: TurretType[];
  /** Most turrets alive at once. */
  maxLive: number;
  /** Most kills from one cannon shell / one Orbital strike. */
  cannonBest: number;
  orbitalBest: number;
  /** A Leviathan died in the same surfacing in which it first took damage. */
  oneSurfaceKill: boolean;
  /** A Leviathan died to the Bastion Cannon. */
  cannonBossKill: boolean;
  /** Branches built this run, as `${type}:${branch}`. */
  branches: string[];
  // internal bookkeeping (boss id → surfacings seen / surfacing of the first hit)
  bossSurf: Record<number, number>;
  bossFirstHit: Record<number, number>;
  live: number;
}

export function emptyTally(): RunTally {
  return {
    cannonShots: 0, orbitals: 0, overcharges: 0, sells: 0, earlyCalls: 0, types: [], maxLive: 0,
    cannonBest: 0, orbitalBest: 0, oneSurfaceKill: false, cannonBossKill: false, branches: [],
    bossSurf: {}, bossFirstHit: {}, live: 0,
  };
}

/** Fold one frame of sim events into the tally (pure apart from mutating `t`). */
export function tallyEvents(t: RunTally, events: readonly GameEvent[]): void {
  for (const e of events) {
    switch (e.t) {
      case 'cannonFire': t.cannonShots++; break;
      case 'orbitalCast': t.orbitals++; break;
      case 'overcharge': if (e.on) t.overcharges++; break;
      case 'earlyCall': t.earlyCalls++; break;
      case 'build':
        if (!t.types.includes(e.type)) t.types.push(e.type);
        t.live++;
        t.maxLive = Math.max(t.maxLive, t.live);
        break;
      case 'sell': t.sells++; t.live = Math.max(0, t.live - 1); break;
      case 'upgrade':
        if (e.branch) {
          const k = `${e.type}:${e.branch}`;
          if (!t.branches.includes(k)) t.branches.push(k);
        }
        break;
      case 'explode':
        if (e.kind === 'cannon') t.cannonBest = Math.max(t.cannonBest, e.kills);
        else if (e.kind === 'orbital') t.orbitalBest = Math.max(t.orbitalBest, e.kills);
        break;
      case 'spawn': if (e.type === 'leviathan') t.bossSurf[e.id] = 0; break;
      case 'bossSurface': if (e.id in t.bossSurf) t.bossSurf[e.id]!++; break;
      case 'hit':
        if (e.id in t.bossSurf && !(e.id in t.bossFirstHit)) t.bossFirstHit[e.id] = t.bossSurf[e.id]!;
        break;
      case 'death':
        if (e.type === 'leviathan') {
          if (e.id in t.bossFirstHit && t.bossFirstHit[e.id] === t.bossSurf[e.id]) t.oneSurfaceKill = true;
          if (e.src === 'cannon') t.cannonBossKill = true;
          delete t.bossSurf[e.id];
          delete t.bossFirstHit[e.id];
        }
        break;
    }
  }
}

/** Everything a predicate may read. Lifetime numbers already include the run being judged. */
export interface FeatContext {
  won: boolean;
  /** Final state of the run (read only). */
  s: Readonly<GameState>;
  tally: Readonly<RunTally>;
  /** Lifetime: runs started, wins, days played (telemetry counters). */
  runs: number; wins: number; days: number;
  /** Lifetime kills (feats progress). */
  kills: number;
  /** Lifetime turret types built / branches built (feats progress). */
  typesEver: number; branchesEver: number;
  /** Daily Strike streak (daily slice). */
  streak: number;
  /**
   * CAMPAIGN §1.4 progress (feats progress keys, filled by the app from the `campaign` and `medals` slices): campaign
   * stars, mission 9 won (0/1), side mission won (0/1), three stars on mission 9 (0/1), reward maps with a medal (0–3).
   */
  campStars: number; campDone: number; campSide: number; campLast3: number; campMaps: number;
}

/** Lifetime numbers a progress bar may read. */
export type ProgressKey = 'runs' | 'wins' | 'days' | 'kills' | 'typesEver' | 'branchesEver' | 'streak'
  | 'campStars' | 'campDone' | 'campSide' | 'campLast3' | 'campMaps';

export interface FeatDef {
  id: string;
  tier: FeatTier;
  group: FeatGroup;
  /** Caps title. */
  name: string;
  /** What to do (instruction, no lore). */
  desc: string;
  test(c: FeatContext): boolean;
  /** Lifetime progress [have, need] for the Arsenal grid (volume / discovery feats). */
  progress?(c: Pick<FeatContext, ProgressKey>): [number, number];
}

/** Every branch of every turret type (discovery). */
export const ALL_BRANCHES = TURRET_TYPES.length * 2;

const mods = (c: FeatContext) => c.s.mods;
const muts = (c: FeatContext) => c.s.config.mutators?.length ?? 0;
const diff = (c: FeatContext) => c.s.config.difficulty ?? 'veteran';
const len = (c: FeatContext) => c.s.config.length ?? 'siege';
/** Turret types used this run: built (events) ∪ standing at the end (state). */
const typesUsed = (c: FeatContext) => new Set<TurretType>([...c.tally.types, ...c.s.turrets.map((t) => t.type)]);
const count = (key: ProgressKey, need: number) =>
  ({ test: (c: FeatContext) => c[key] >= need, progress: (c: Record<typeof key, number>) => [Math.min(c[key], need), need] as [number, number] });

export const FEATS: readonly FeatDef[] = [
  // ── skill ──
  { id: 'untouched', tier: 2, group: 'skill', name: 'UNTOUCHED', desc: 'Win without losing a single Core', test: (c) => c.won && c.s.coreHp >= mods(c).startCore },
  { id: 'lastcore', tier: 2, group: 'skill', name: 'LAST CORE', desc: 'Win with exactly 1 Core left', test: (c) => c.won && c.s.coreHp === 1 },
  { id: 'combo40', tier: 2, group: 'skill', name: 'CHAIN ×40', desc: 'Reach a ×40 combo', test: (c) => c.s.combo.best >= 40 },
  { id: 'combo80', tier: 3, group: 'skill', name: 'CHAIN ×80', desc: 'Reach a ×80 combo', test: (c) => c.s.combo.best >= 80 },
  { id: 'onesurface', tier: 3, group: 'skill', name: 'ONE BREATH', desc: 'Kill a Leviathan within one surfacing', test: (c) => c.tally.oneSurfaceKill },
  { id: 'bosscannon', tier: 2, group: 'skill', name: 'BASTION BLOW', desc: 'Finish a Leviathan with the Bastion Cannon', test: (c) => c.tally.cannonBossKill },
  { id: 'cannon5', tier: 1, group: 'skill', name: 'FIVE IN ONE', desc: '5 kills with one cannon shell', test: (c) => c.tally.cannonBest >= 5 },
  { id: 'orbital12', tier: 2, group: 'skill', name: 'SKYFALL', desc: '12 kills with one Orbital', test: (c) => c.tally.orbitalBest >= 12 },
  { id: 'siegewin', tier: 2, group: 'skill', name: 'FULL SIEGE', desc: 'Win a 20-wave Siege', test: (c) => c.won && len(c) === 'siege' },
  { id: 'flawless', tier: 3, group: 'skill', name: 'NO LEAKS', desc: 'Win a Siege with zero leaks', test: (c) => c.won && len(c) === 'siege' && c.s.stats.leaks === 0 },
  { id: 'scorched', tier: 3, group: 'skill', name: 'SCORCHED', desc: 'Win on Scorched', test: (c) => c.won && diff(c) === 'scorched' },
  { id: 'endless25', tier: 2, group: 'skill', name: 'PAST THE END', desc: 'Reach wave 25 in endless', test: (c) => c.s.endless && c.s.wave >= 25 },
  // ── style ──
  { id: 'mono', tier: 2, group: 'style', name: 'MONOCULTURE', desc: 'Win using one turret type', test: (c) => c.won && typesUsed(c).size === 1 },
  { id: 'nocannon', tier: 2, group: 'style', name: 'HANDS OFF', desc: 'Win without firing the cannon', test: (c) => c.won && c.tally.cannonShots === 0 },
  { id: 'noorbital', tier: 1, group: 'style', name: 'GROUNDED', desc: 'Win without an Orbital', test: (c) => c.won && c.tally.orbitals === 0 },
  { id: 'nosell', tier: 1, group: 'style', name: 'NO REGRETS', desc: 'Win without selling', test: (c) => c.won && c.tally.sells === 0 },
  { id: 'allearly', tier: 3, group: 'style', name: 'IMPATIENT', desc: 'Win calling every wave early', test: (c) => c.won && c.tally.earlyCalls >= mods(c).finalWave - 1 },
  { id: 'minimal', tier: 3, group: 'style', name: 'MINIMALIST', desc: 'Win with never more than 6 turrets', test: (c) => c.won && Math.max(c.tally.maxLive, c.s.turrets.length) <= 6 },
  { id: 'hoard', tier: 2, group: 'style', name: 'HOARDER', desc: 'Win holding 2000 Solite', test: (c) => c.won && c.s.money >= 2000 },
  { id: 'mutated', tier: 1, group: 'style', name: 'MUTANT', desc: 'Win with a mutator', test: (c) => c.won && muts(c) >= 1 },
  { id: 'mutated3', tier: 3, group: 'style', name: 'ABOMINATION', desc: 'Win with 3 mutators', test: (c) => c.won && muts(c) >= 3 },
  { id: 'glass', tier: 3, group: 'style', name: 'GLASS JAW', desc: 'Win with the Glass mutator', test: (c) => c.won && (c.s.config.mutators ?? []).includes('glass') },
  { id: 'loadout', tier: 1, group: 'style', name: 'LOADED', desc: 'Win with 3 perks equipped', test: (c) => c.won && (c.s.config.perks?.length ?? 0) >= 3 && diff(c) !== 'scorched' },
  // ── volume ──
  { id: 'firstrun', tier: 1, group: 'volume', name: 'FIRST STAND', desc: 'Finish a run', ...count('runs', 1) },
  { id: 'runs10', tier: 1, group: 'volume', name: 'REGULAR', desc: 'Play 10 runs', ...count('runs', 10) },
  { id: 'runs50', tier: 2, group: 'volume', name: 'GARRISON', desc: 'Play 50 runs', ...count('runs', 50) },
  { id: 'wins10', tier: 2, group: 'volume', name: 'TEN HELD', desc: 'Win 10 runs', ...count('wins', 10) },
  { id: 'kills1k', tier: 1, group: 'volume', name: 'THOUSAND', desc: 'Kill 1 000 enemies', ...count('kills', 1000) },
  { id: 'kills10k', tier: 2, group: 'volume', name: 'TEN THOUSAND', desc: 'Kill 10 000 enemies', ...count('kills', 10000) },
  { id: 'days7', tier: 2, group: 'volume', name: 'SEVEN SUNS', desc: 'Play on 7 different days', ...count('days', 7) },
  { id: 'streak3', tier: 2, group: 'volume', name: 'ON SCHEDULE', desc: 'Daily Strike streak of 3', ...count('streak', 3) },
  // ── discovery ──
  { id: 'alltypes', tier: 1, group: 'discovery', name: 'FULL KIT', desc: 'Build every turret type', ...count('typesEver', TURRET_TYPES.length) },
  { id: 'allbranches', tier: 3, group: 'discovery', name: 'EVERY PATH', desc: 'Build every branch', ...count('branchesEver', ALL_BRANCHES) },
  { id: 'cannon3', tier: 1, group: 'discovery', name: 'BIG GUN', desc: 'Upgrade the cannon to level 3', test: (c) => c.s.abilities.cannon.level >= 3 },
  { id: 'daily', tier: 1, group: 'discovery', name: 'STRIKE', desc: 'Finish a Daily Strike', test: (c) => c.s.config.daily !== undefined },
  // ── CAMPAIGN §1.4 (discovery: also evaluated after a mission run) ──
  { id: 'campaign', tier: 2, group: 'discovery', name: 'CAMPAIGN', desc: 'Win the last campaign mission', ...count('campDone', 1) },
  { id: 'campside', tier: 1, group: 'discovery', name: 'DETOUR', desc: 'Win the side mission', ...count('campSide', 1) },
  { id: 'campstars15', tier: 2, group: 'discovery', name: 'FIFTEEN STARS', desc: 'Earn 15 campaign stars', ...count('campStars', 15) },
  { id: 'campstars30', tier: 3, group: 'discovery', name: 'THIRTY STARS', desc: 'Earn all 30 campaign stars', ...count('campStars', 30) },
  { id: 'lastwall3', tier: 3, group: 'discovery', name: 'UNBROKEN WALL', desc: 'Three stars on LAST WALL', ...count('campLast3', 1) },
  { id: 'newground', tier: 2, group: 'discovery', name: 'NEW GROUND', desc: 'A medal on each of the three reward maps', ...count('campMaps', 3) },
];

/** Groups judged on a campaign mission run (CAMPAIGN §1.5: skill and style feats are not evaluated there). */
export const MISSION_FEAT_GROUPS: readonly FeatGroup[] = ['volume', 'discovery'];

export const FEAT_GROUPS: readonly FeatGroup[] = ['skill', 'style', 'volume', 'discovery'];

/** Branch key used by lifetime progress. */
export const branchKey = (type: TurretType, b: Branch) => `${type}:${b}`;
