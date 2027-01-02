// P2-C feats: the event tally, every predicate against synthetic event streams / states, lifetime progress and the
// evaluator (new unlocks only, FEATS order, throwing predicate = not met).
import { describe, expect, it } from 'vitest';
import { addRunProgress, evaluateFeats, FEAT_BY_ID, featCores, FeatTracker, lifetimeOf, type EvalInput } from '../../src/app/feats';
import { EARN } from '../../src/app/arsenal';
import { ALL_BRANCHES, emptyTally, FEAT_GROUPS, FEATS, tallyEvents, type FeatDef, type RunTally } from '../../src/sim/data/feats';
import { TURRET_TYPES } from '../../src/sim/data/turrets';
import { createGame } from '../../src/sim/state';
import type { GameConfig, GameEvent, GameState, Turret, TurretType } from '../../src/sim/types';

const build = (type: TurretType, id = 1): GameEvent => ({ t: 'build', turretId: id, padId: id, type, level: 1, branch: null, amount: 100 });
const sell = (type: TurretType, id = 1): GameEvent => ({ t: 'sell', turretId: id, padId: id, type, level: 1, branch: null, amount: 70 });

/** A finished run: won (phase won) or lost, with overrides. */
function finished(won: boolean, patch: Partial<GameState> = {}, config: Partial<GameConfig> = {}): GameState {
  const s = createGame({ seed: 1, ...config });
  s.phase = won ? 'won' : 'lost';
  s.wave = s.mods.finalWave;
  Object.assign(s, patch);
  return s;
}

const turret = (type: TurretType, branch: 'A' | 'B' | null = null): Turret =>
  ({ id: 1, padId: 0, type, level: branch ? 4 : 1, branch } as unknown as Turret);

function input(won: boolean, s: GameState, tally: RunTally = emptyTally(), over: Partial<EvalInput> = {}): EvalInput {
  return { won, s, tally, counters: { runs: 1, wins: won ? 1 : 0, daysPlayed: 1 }, progress: {}, streak: 0, unlocked: {}, ...over };
}

const fires = (id: string, i: EvalInput) => evaluateFeats(i).includes(id);

describe('FEATS table', () => {
  it('~30 feats, unique ids, four groups, tiers 1–3, every group used', () => {
    expect(FEATS.length).toBeGreaterThanOrEqual(28);
    expect(new Set(FEATS.map((f) => f.id)).size).toBe(FEATS.length);
    for (const g of FEAT_GROUPS) expect(FEATS.some((f) => f.group === g), g).toBe(true);
    for (const f of FEATS) expect([1, 2, 3]).toContain(f.tier);
  });
  it('Cores per feat follow the tier table', () => {
    for (const f of FEATS) expect(featCores(f.id)).toBe(EARN.feat[f.tier]);
    expect(featCores('nope')).toBe(0);
  });
  it('a fresh loss on an empty profile unlocks only FIRST STAND-like volume feats', () => {
    const got = evaluateFeats(input(false, finished(false, { coreHp: 0 })));
    expect(got).toEqual(['firstrun']);
  });
});

describe('tallyEvents', () => {
  it('counts shots, casts, sells, early calls, live turrets and types', () => {
    const t = emptyTally();
    tallyEvents(t, [
      { t: 'cannonFire', tx: 0, tz: 0 }, { t: 'cannonFire', tx: 0, tz: 0 }, { t: 'orbitalCast', x: 0, z: 0, delay: 1 },
      { t: 'overcharge', on: true }, { t: 'overcharge', on: false }, { t: 'earlyCall', bonus: 10 },
      build('pulse', 1), build('pulse', 2), build('arc', 3), sell('pulse', 1), build('flak', 4),
      { t: 'upgrade', turretId: 3, padId: 3, type: 'arc', level: 4, branch: 'B', amount: 1 },
    ]);
    expect(t).toMatchObject({ cannonShots: 2, orbitals: 1, overcharges: 1, earlyCalls: 1, sells: 1, maxLive: 3, live: 3, types: ['pulse', 'arc', 'flak'], branches: ['arc:B'] });
  });
  it('explosion bests and Leviathan surfacing rules', () => {
    const t = emptyTally();
    tallyEvents(t, [
      { t: 'explode', x: 0, z: 0, r: 3, kind: 'cannon', kills: 4 }, { t: 'explode', x: 0, z: 0, r: 3, kind: 'cannon', kills: 6 },
      { t: 'explode', x: 0, z: 0, r: 9, kind: 'orbital', kills: 13 },
      { t: 'spawn', id: 9, type: 'leviathan', lane: 'A' },
      { t: 'hit', id: 9, x: 0, z: 0, dmg: 10, shield: false, armored: false, src: 'pulse' },
      { t: 'bossBurrow', id: 9, x: 0, z: 0 }, { t: 'bossSurface', id: 9, x: 0, z: 0 },
      { t: 'death', id: 9, type: 'leviathan', x: 0, z: 0, flying: false, overkill: false, bounty: 1, combo: 1, src: 'pulse' },
    ]);
    expect(t.cannonBest).toBe(6);
    expect(t.orbitalBest).toBe(13);
    expect(t.oneSurfaceKill).toBe(false); // first hit in surfacing 0, died in surfacing 1
    tallyEvents(t, [
      { t: 'spawn', id: 11, type: 'leviathan', lane: 'B' }, { t: 'bossBurrow', id: 11, x: 0, z: 0 }, { t: 'bossSurface', id: 11, x: 0, z: 0 },
      { t: 'hit', id: 11, x: 0, z: 0, dmg: 10, shield: false, armored: false, src: 'cannon' },
      { t: 'death', id: 11, type: 'leviathan', x: 0, z: 0, flying: false, overkill: false, bounty: 1, combo: 1, src: 'cannon' },
    ]);
    expect(t.oneSurfaceKill).toBe(true);
    expect(t.cannonBossKill).toBe(true);
  });
});

describe('predicates', () => {
  const won = (patch: Partial<GameState> = {}, config: Partial<GameConfig> = {}) => finished(true, patch, config);
  const T = (f: (t: RunTally) => void) => { const t = emptyTally(); f(t); return t; };

  it('skill', () => {
    const s = won();
    expect(fires('untouched', input(true, s))).toBe(true);
    expect(fires('untouched', input(true, won({ coreHp: s.mods.startCore - 1 })))).toBe(false);
    expect(fires('lastcore', input(true, won({ coreHp: 1 })))).toBe(true);
    expect(fires('combo40', input(false, finished(false, { combo: { count: 0, timer: 0, best: 40 } })))).toBe(true);
    expect(fires('combo40', input(false, finished(false, { combo: { count: 0, timer: 0, best: 39 } })))).toBe(false);
    expect(fires('combo80', input(false, finished(false, { combo: { count: 0, timer: 0, best: 80 } })))).toBe(true);
    expect(fires('onesurface', input(false, finished(false), T((t) => { t.oneSurfaceKill = true; })))).toBe(true);
    expect(fires('bosscannon', input(false, finished(false), T((t) => { t.cannonBossKill = true; })))).toBe(true);
    expect(fires('cannon5', input(false, finished(false), T((t) => { t.cannonBest = 5; })))).toBe(true);
    expect(fires('orbital12', input(false, finished(false), T((t) => { t.orbitalBest = 12; })))).toBe(true);
    expect(fires('orbital12', input(false, finished(false), T((t) => { t.orbitalBest = 11; })))).toBe(false);
    expect(fires('siegewin', input(true, won()))).toBe(true);
    expect(fires('siegewin', input(true, won({}, { length: 'skirmish' })))).toBe(false);
    expect(fires('flawless', input(true, won()))).toBe(true);
    const leaky = won(); leaky.stats.leaks = 1;
    expect(fires('flawless', input(true, leaky))).toBe(false);
    expect(fires('scorched', input(true, won({}, { difficulty: 'scorched' })))).toBe(true);
    expect(fires('scorched', input(false, finished(false, {}, { difficulty: 'scorched' })))).toBe(false);
    expect(fires('endless25', input(true, finished(false, { endless: true, wave: 25 })))).toBe(true);
    expect(fires('endless25', input(true, finished(false, { endless: false, wave: 25 })))).toBe(false);
  });

  it('style', () => {
    expect(fires('mono', input(true, won({ turrets: [turret('pulse')] }), T((t) => { t.types = ['pulse']; })))).toBe(true);
    expect(fires('mono', input(true, won({ turrets: [turret('arc')] }), T((t) => { t.types = ['pulse']; })))).toBe(false);
    expect(fires('nocannon', input(true, won()))).toBe(true);
    expect(fires('nocannon', input(true, won(), T((t) => { t.cannonShots = 1; })))).toBe(false);
    expect(fires('noorbital', input(true, won(), T((t) => { t.orbitals = 1; })))).toBe(false);
    expect(fires('nosell', input(true, won(), T((t) => { t.sells = 1; })))).toBe(false);
    const s = won();
    expect(fires('allearly', input(true, s, T((t) => { t.earlyCalls = s.mods.finalWave - 1; })))).toBe(true);
    expect(fires('allearly', input(true, s, T((t) => { t.earlyCalls = s.mods.finalWave - 2; })))).toBe(false);
    expect(fires('minimal', input(true, won(), T((t) => { t.maxLive = 6; })))).toBe(true);
    expect(fires('minimal', input(true, won(), T((t) => { t.maxLive = 7; })))).toBe(false);
    expect(fires('hoard', input(true, won({ money: 2000 })))).toBe(true);
    expect(fires('mutated', input(true, won({}, { mutators: ['swarm'] })))).toBe(true);
    expect(fires('mutated', input(false, finished(false, {}, { mutators: ['swarm'] })))).toBe(false);
    expect(fires('mutated3', input(true, won({}, { mutators: ['swarm', 'blackout', 'glass'] })))).toBe(true);
    expect(fires('glass', input(true, won({}, { mutators: ['glass'] })))).toBe(true);
    expect(fires('loadout', input(true, won({}, { perks: ['veins', 'walls', 'optics'] })))).toBe(true);
    expect(fires('loadout', input(true, won({}, { perks: ['veins', 'walls', 'optics'], difficulty: 'scorched' })))).toBe(false);
  });

  it('volume (lifetime counters and progress)', () => {
    const s = finished(false);
    const at = (over: Partial<EvalInput>) => input(false, s, emptyTally(), over);
    expect(fires('runs10', at({ counters: { runs: 10, wins: 0, daysPlayed: 1 } }))).toBe(true);
    expect(fires('runs10', at({ counters: { runs: 9, wins: 0, daysPlayed: 1 } }))).toBe(false);
    expect(fires('runs50', at({ counters: { runs: 50, wins: 0, daysPlayed: 1 } }))).toBe(true);
    expect(fires('wins10', at({ counters: { runs: 10, wins: 10, daysPlayed: 1 } }))).toBe(true);
    expect(fires('days7', at({ counters: { runs: 1, wins: 0, daysPlayed: 7 } }))).toBe(true);
    expect(fires('kills1k', at({ progress: { kills: 1000 } }))).toBe(true);
    expect(fires('kills10k', at({ progress: { kills: 9999 } }))).toBe(false);
    expect(fires('kills10k', at({ progress: { kills: 10000 } }))).toBe(true);
    expect(fires('streak3', at({ streak: 3 }))).toBe(true);
  });

  it('discovery', () => {
    const s = finished(false);
    const types = Object.fromEntries(TURRET_TYPES.map((t) => [`type:${t}`, 1]));
    expect(fires('alltypes', input(false, s, emptyTally(), { progress: types }))).toBe(true);
    const branches = Object.fromEntries(TURRET_TYPES.flatMap((t) => [[`branch:${t}:A`, 1], [`branch:${t}:B`, 1]]));
    expect(Object.keys(branches)).toHaveLength(ALL_BRANCHES);
    expect(fires('allbranches', input(false, s, emptyTally(), { progress: branches }))).toBe(true);
    const { ['branch:pulse:A']: _drop, ...almost } = branches;
    expect(fires('allbranches', input(false, s, emptyTally(), { progress: almost }))).toBe(false);
    const big = finished(false); big.abilities.cannon.level = 3;
    expect(fires('cannon3', input(false, big))).toBe(true);
    expect(fires('daily', input(false, finished(false, {}, { daily: 3 })))).toBe(true);
  });

  it('progress() reports capped [have, need] for counted feats', () => {
    const f = FEAT_BY_ID.kills1k as FeatDef;
    const life = { runs: 0, wins: 0, days: 0, kills: 1500, typesEver: 0, branchesEver: 0, streak: 0, campStars: 0, campDone: 0, campSide: 0, campLast3: 0, campMaps: 0 };
    expect(f.progress!(life)).toEqual([1000, 1000]);
    expect(FEAT_BY_ID.runs10!.progress!({ ...life, runs: 4 })).toEqual([4, 10]);
  });
});

describe('evaluator + progress', () => {
  it('skips already unlocked feats, keeps FEATS order', () => {
    const s = finished(true);
    const all = evaluateFeats(input(true, s));
    expect(all).toEqual(FEATS.map((f) => f.id).filter((id) => all.includes(id)));
    const again = evaluateFeats(input(true, s, emptyTally(), { unlocked: Object.fromEntries(all.map((id) => [id, 1])) }));
    expect(again).toEqual([]);
  });

  it('addRunProgress: kills accumulate once per run, types and branches from events and the final state', () => {
    const s = finished(false, { turrets: [turret('mortar', 'A')] });
    s.stats.kills = 120;
    const t = emptyTally();
    tallyEvents(t, [build('pulse'), { t: 'upgrade', turretId: 1, padId: 1, type: 'pulse', level: 4, branch: 'B', amount: 1 }]);
    const p1 = addRunProgress({ kills: 5 }, s, t, 0);
    expect(p1).toMatchObject({ kills: 125, 'type:pulse': 1, 'type:mortar': 1, 'branch:pulse:B': 1, 'branch:mortar:A': 1 });
    expect(lifetimeOf(p1)).toMatchObject({ kills: 125, typesEver: 2, branchesEver: 2 });
    s.stats.kills = 150; // endless continued: only the delta is added
    expect(addRunProgress(p1, s, t, 120).kills).toBe(155);
  });

  it('FeatTracker resets per run', () => {
    const tr = new FeatTracker();
    tr.feed([{ t: 'cannonFire', tx: 0, tz: 0 }]);
    tr.killsCredited = 9;
    expect(tr.tally.cannonShots).toBe(1);
    tr.reset();
    expect(tr.tally).toEqual(emptyTally());
    expect(tr.killsCredited).toBe(0);
  });

  it('a throwing predicate counts as not met', () => {
    const broken = finished(false) as GameState;
    (broken as { combo: unknown }).combo = null;
    expect(() => evaluateFeats(input(false, broken))).not.toThrow();
  });
});
