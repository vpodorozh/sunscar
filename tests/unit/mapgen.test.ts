// P4-F Shifting Sands: generator properties over 500 seeds, map registry / cache integration, and the generated map
// travelling through every run carrier (createGame, resume, replay link, run code, weekly operation).
import { describe, expect, it } from 'vitest';
import { decodeReplay, encodeReplayRaw, packReplay, unpackReplay } from '../../src/app/replayCode';
import { OPERATION_EPOCHS, weekOfIndex, weeklyOperation } from '../../src/app/rotation';
import { decode, encode } from '../../src/app/runCode';
import { botTick, createBot } from '../../src/sim/bot';
import { DEFAULT_GEN_SEED, GEN_SEEDS } from '../../src/sim/data/maps';
import { waveTable } from '../../src/sim/data/waves';
import { GEN_LABEL, GEN_RULES, fallbackMap, genAttempt, genCode, generateMap, validateMap } from '../../src/sim/mapgen';
import { getMap, isMapRegistered, mapKey, mapOf, mapOfConfig, registeredMaps } from '../../src/sim/map';
import { buildPath } from '../../src/sim/path';
import { Recorder, SIM_VERSION, claimOf, replayConfigOf, validateConfig, verifyReplay, type Replay } from '../../src/sim/replay';
import { deserialize, serialize } from '../../src/sim/serialize';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import type { GameConfig, GameState } from '../../src/sim/types';
import { runBot } from './helpers';

const SEEDS = Array.from({ length: 500 }, (_, i) => (i * 2_654_435_761) >>> 0);

describe('generator properties (500 seeds)', () => {
  const maps = SEEDS.map((s) => generateMap(s));

  it('every map satisfies every constraint, without the fallback layout', () => {
    const bad = maps.map((m, i) => ({ seed: SEEDS[i], why: validateMap(m) })).filter((r) => r.why.length > 0);
    expect(bad).toEqual([]);
    expect(SEEDS.filter((s) => genAttempt(s) < 0)).toEqual([]);
  });

  it('is deterministic and pure: same seed, same map; different seeds differ', () => {
    for (const i of [0, 1, 77, 499]) expect(generateMap(SEEDS[i]!)).toEqual(maps[i]);
    expect(new Set(maps.map((m) => JSON.stringify(m.lanes))).size).toBeGreaterThan(490);
  });

  it('has the fixed fortress frame and a wave table that fits its lanes', () => {
    for (const m of maps) {
      expect(m.id).toBe('gen');
      expect(m.name.startsWith(`${GEN_LABEL} `)).toBe(true);
      expect(m.gates).toEqual([{ x: 46, z: 0 }]);
      expect(m.airLanes).toEqual(['N', 'S']);
      expect(m.look).toBe('gen');
      expect(m.waves).toBe(m.groundLanes.length === 1 ? 'uncharted' : 'scar');
      const lanes = new Set(waveTable(m.waves).flatMap((w) => w.groups.flatMap((g) => g.lanes)));
      for (const l of lanes) expect(m.lanes[l], `${m.name} lane ${l}`).toBeDefined();
    }
  });

  it('varies the layout: both lane counts, several spawn kinds, lengths across the allowed range', () => {
    const single = maps.filter((m) => m.groundLanes.length === 1).length;
    expect(single).toBeGreaterThan(100);
    expect(maps.length - single).toBeGreaterThan(100);
    const edgeSpawns = maps.filter((m) => m.groundLanes.some((id) => Math.abs(m.lanes[id]![0]!.z) === GEN_RULES.edgeZ)).length;
    expect(edgeSpawns).toBeGreaterThan(50);
    const lens = maps.filter((m) => m.groundLanes.length === 1).map((m) => buildPath(m.lanes.A!).length);
    expect(Math.max(...lens) - Math.min(...lens)).toBeGreaterThan(50);
  });

  it('the fallback layout is valid too', () => {
    for (const s of [0, 1, 123456]) expect(validateMap(fallbackMap(s))).toEqual([]);
  });

  it('validateMap rejects broken maps', () => {
    const m = structuredClone(maps[0]!);
    m.pads.push({ ...m.pads[0]! });
    expect(validateMap(m).some((v) => v.includes('overlap'))).toBe(true);
    const n = structuredClone(maps[0]!);
    n.lanes.A = [{ x: -62, z: 0 }, { x: 46, z: 0 }];
    expect(validateMap(n).length).toBeGreaterThan(0);
  });

  it('codes are four base-36 characters', () => {
    expect(genCode(0)).toBe('0000');
    expect(genCode(0xffffffff)).toMatch(/^[0-9A-Z]{4}$/);
  });
});

describe('published seeds (genSeeds.ts)', () => {
  it('are unique, valid and enough for the first Uncharted epoch', () => {
    expect(new Set(GEN_SEEDS).size).toBe(GEN_SEEDS.length);
    const pool = OPERATION_EPOCHS.find((e) => e.genPool)?.genPool ?? 0;
    expect(GEN_SEEDS.length).toBeGreaterThanOrEqual(pool);
    for (const s of GEN_SEEDS) {
      expect(Number.isInteger(s) && s >= 0 && s <= 0xffffffff).toBe(true);
      expect(validateMap(generateMap(s))).toEqual([]);
    }
    expect(DEFAULT_GEN_SEED).toBe(GEN_SEEDS[0]);
  });

  it('the default seed holds up for the greedy bot (Siege Veteran, 2 of 3 fast seeds; full check: npm run balance)', () => {
    const won = [1, 2, 3].filter((seed) => runBot({ seed, map: 'gen', mapSeed: DEFAULT_GEN_SEED, length: 'siege', difficulty: 'veteran' }).phase === 'won');
    expect(won.length).toBeGreaterThanOrEqual(2);
  });
});

describe('map registry', () => {
  it("'gen' is playable but not a handcrafted registry entry", () => {
    expect(isMapRegistered('gen')).toBe(true);
    expect(registeredMaps()).not.toContain('gen');
  });

  it('compiles once per seed, keyed by id and seed', () => {
    const a = getMap('gen', 42);
    expect(getMap('gen', 42)).toBe(a);
    expect(a.key).toBe('gen:42');
    expect(mapKey(a)).toBe('gen:42');
    expect(getMap('gen', 43)).not.toBe(a);
    expect(getMap('gen')).toBe(getMap('gen', DEFAULT_GEN_SEED));
    expect(getMap('scar', 42)).toBe(getMap('scar'));
    expect(getMap('scar').key).toBe('scar');
    expect(mapOfConfig({ map: 'gen', mapSeed: 42 })).toBe(a);
  });
});

function playBot(cfg: GameConfig, ticks: number): { s: GameState; rec: Recorder } {
  const s = createGame(cfg);
  const bot = createBot();
  const rec = new Recorder();
  bot.rec = rec;
  for (let i = 0; i < ticks && s.phase !== 'won' && s.phase !== 'lost'; i++) { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
  return { s, rec };
}

describe('a generated run', () => {
  const mapSeed = GEN_SEEDS[1] ?? 7;
  const cfg: GameConfig = { seed: 9, map: 'gen', mapSeed, length: 'skirmish', difficulty: 'veteran' };

  it('builds its pads from the generated map and plays', () => {
    const { s } = playBot(cfg, 60 * 90);
    expect(s.pads.length).toBe(generateMap(mapSeed).pads.length);
    expect(mapOf(s).key).toBe(`gen:${mapSeed}`);
    expect(s.turrets.length).toBeGreaterThan(0);
  });

  it('resumes (serialize round trip keeps the map seed)', () => {
    const { s } = playBot(cfg, 60 * 20);
    const back = deserialize(serialize(s));
    expect(back?.config.mapSeed).toBe(mapSeed);
    expect(back && mapOf(back)).toBe(mapOf(s));
  });

  it('replays: the link carries the map seed and the run verifies', async () => {
    const { s, rec } = playBot(cfg, 60 * 60 * 30);
    const r: Replay = { simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: rec.log, claim: claimOf(s) };
    expect(r.config.mapSeed).toBe(mapSeed);
    expect(unpackReplay(packReplay(r))).toEqual(r);
    expect(await decodeReplay(encodeReplayRaw(r))).toEqual(r);
    expect(verifyReplay(r).status).toBe('verified');
    // another seed is another map: the claim no longer holds
    expect(verifyReplay({ ...r, config: { ...r.config, mapSeed: mapSeed + 1 } }).status).not.toBe('verified');
  });

  it('replay config: mapSeed only on gen, in uint32 range', () => {
    expect(validateConfig({ seed: 1, map: 'gen', mapSeed: 5 })).toEqual({ seed: 1, map: 'gen', mapSeed: 5 });
    expect(validateConfig({ seed: 1, map: 'scar', mapSeed: 5 })).toEqual({ seed: 1, map: 'scar' });
    expect(validateConfig({ seed: 1, map: 'gen', mapSeed: -1 })).toBeNull();
    expect(validateConfig({ seed: 1, map: 'gen', mapSeed: 2 ** 32 })).toBeNull();
    expect(replayConfigOf({ seed: 1, map: 'scar', mapSeed: 5 })).toEqual({ seed: 1, map: 'scar' });
  });
});

describe('run code v2', () => {
  it('round-trips a generated map with and without a target; other maps stay v1', () => {
    const spec = { map: 'gen' as const, mapSeed: 0xfedcba98, length: 'siege' as const, difficulty: 'scorched' as const, mutators: ['swarm' as const], seed: -5 };
    expect(decode(encode(spec))).toEqual(spec);
    expect(decode(encode({ ...spec, target: 12345 }))).toEqual({ ...spec, target: 12345 });
    const v1 = encode({ map: 'scar', length: 'siege', difficulty: 'veteran', mutators: [], seed: 1 });
    expect(v1).toHaveLength(12);
    expect(decode(v1)?.mapSeed).toBeUndefined();
  });

  it('rejects a v1 code naming gen (no seed) and a v2 code naming a handcrafted map', () => {
    const bytes = Uint8Array.from([1, 3, 4, 0, 0, 1, 0, 0, 0]);
    const code = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(decode(code)).toBeNull();
    const v2 = Uint8Array.from([2, 0, 4, 0, 0, 1, 0, 0, 0, 5, 0, 0, 0]);
    expect(decode(btoa(String.fromCharCode(...v2)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''))).toBeNull();
  });
});

describe('weekly Uncharted operation', () => {
  it('earlier weeks are untouched; Uncharted weeks carry a published map seed', () => {
    let uncharted = 0;
    for (let i = 0; i < 80; i++) {
      const op = weeklyOperation(weekOfIndex(i));
      if (i < 2) expect(op.map).not.toBe('gen');
      if (op.map !== 'gen') { expect(op.mapSeed).toBeUndefined(); continue; }
      uncharted++;
      expect(GEN_SEEDS).toContain(op.mapSeed);
    }
    expect(uncharted).toBeGreaterThan(20);
  });
});
