// P2-A RunMods contract: identity values, determinism, serialisation (incl. phase-1 saves) and the wave log.
import { describe, expect, it } from 'vitest';
import { FINAL_WAVE, SELL_REFUND, START_CORE } from '../../src/sim/constants';
import { DIFFICULTY_IDS, LENGTH_IDS, MAP_IDS, MISSION_IDS, MUTATOR_IDS, PERK_IDS, isMutatorId } from '../../src/sim/ids';
import { buildMods, identityMods } from '../../src/sim/mods';
import { deserialize, serialize } from '../../src/sim/serialize';
import { createGame } from '../../src/sim/state';
import { processDeaths, step } from '../../src/sim/step';
import { WAVE_BOSS, WAVE_CLEAN, WAVE_FELL, WAVE_LEAKED } from '../../src/sim/waveLog';
import { FIXED_DT } from '../../src/sim/constants';
import { moveEnemies } from '../../src/sim/enemies';
import { arena, LANES, runBot, spawnEnemy } from './helpers';

describe('RunMods identity', () => {
  it('identity values are the phase-1 rules', () => {
    const m = identityMods();
    expect(m).toMatchObject({ finalWave: FINAL_WAVE, startCore: START_CORE, sellRefund: SELL_REFUND, padLimit: null, cannonEnabled: true });
    for (const [k, v] of Object.entries(m)) {
      if (typeof v === 'number' && /Mult$/.test(k)) expect(v, k).toBe(1);
      if (typeof v === 'boolean' && k !== 'cannonEnabled') expect(v, k).toBe(false);
    }
    expect(m.enemyArmorAdd).toBe(0);
  });
  it('buildMods: absent fields, explicit defaults (veteran + siege + none) → identity (P2-B keeps this)', () => {
    expect(buildMods({ seed: 1 })).toEqual(identityMods());
    expect(buildMods({ seed: 1, map: 'scar', length: 'siege', difficulty: 'veteran', mutators: [], perks: [] })).toEqual(identityMods());
  });
  it('buildMods is pure: fresh object, same result', () => {
    const c = { seed: 3, difficulty: 'recruit' as const, mutators: ['swarm' as const] };
    const a = buildMods(c);
    expect(a).not.toBe(buildMods(c));
    expect(a).toEqual(buildMods(c));
    expect(c).toEqual({ seed: 3, difficulty: 'recruit', mutators: ['swarm'] });
  });
  it('createGame stores mods; config fields survive verbatim', () => {
    const s = createGame({ seed: 4, length: 'skirmish', difficulty: 'scorched', mutators: ['glass'], perks: ['veins'], daily: 12 });
    expect(s.mods).toEqual(buildMods(s.config));
    expect(s.config).toMatchObject({ length: 'skirmish', difficulty: 'scorched', mutators: ['glass'], perks: ['veins'], daily: 12 });
  });
});

describe('id lists (append-only run-code order)', () => {
  it('pinned order', () => {
    expect(MAP_IDS).toEqual(['scar', 'glasspan', 'twinmaw', 'gen', 'mirage', 'wadi', 'nightbloom', 'mirror', 'terraces', 'veinfall']);
    expect(MISSION_IDS).toEqual(['m01', 'm02', 'm03', 'm04', 'm05', 's01', 'm06', 'm07', 'm08', 'm09']); // CAMPAIGN: replay-link index
    expect(LENGTH_IDS).toEqual(['skirmish', 'siege']);
    expect(DIFFICULTY_IDS).toEqual(['recruit', 'veteran', 'scorched']);
    expect(MUTATOR_IDS).toEqual(['swarm', 'glass', 'blackout', 'ironclad', 'nobastion', 'richveins', 'fastforward', 'airraid', 'twinworms', 'budget', 'overclock']);
    expect(PERK_IDS).toEqual(['veins', 'breech', 'salvage', 'widelance', 'capacitor', 'longburn', 'bounty', 'walls', 'signal', 'tooling', 'optics', 'prefab']);
    expect(MUTATOR_IDS.length).toBeLessThanOrEqual(16); // u16 mask in run code v1
    expect(isMutatorId('swarm')).toBe(true);
    expect(isMutatorId('nope')).toBe(false);
  });
});

describe('serialisation', () => {
  it('mods and waveLog round-trip', () => {
    const s = runBot({ seed: 2 }, 200);
    s.mods.padLimit = 10;
    const back = deserialize(serialize(s))!;
    expect(back.mods).toEqual(s.mods);
    expect(back.stats.waveLog).toEqual(s.stats.waveLog);
  });
  it('a phase-1 save (no mods, no waveLog) loads with mods rebuilt from config', () => {
    const s = runBot({ seed: 2 }, 200);
    const doc = JSON.parse(serialize(s)) as { state: Record<string, unknown> & { stats: Record<string, unknown> } };
    delete doc.state.mods;
    delete doc.state.stats.waveLog;
    const back = deserialize(JSON.stringify(doc))!;
    expect(back).not.toBeNull();
    expect(back.mods).toEqual(identityMods());
    expect(back.stats.waveLog).toEqual(new Array(back.wave).fill(0));
  });
  it('rejects an unknown map id and a pad count that does not match the map', () => {
    const s = createGame({ seed: 1 });
    const bad = JSON.parse(serialize(s));
    bad.state.config.map = 'atlantis';
    expect(deserialize(JSON.stringify(bad))).toBeNull();
    const short = JSON.parse(serialize(s));
    short.state.pads.pop();
    expect(deserialize(JSON.stringify(short))).toBeNull();
  });
});

describe('waveLog', () => {
  it('one entry per started wave, clean or leaked, in a bot run', () => {
    const s = runBot({ seed: 1 }, 600);
    expect(s.stats.waveLog).toHaveLength(s.wave);
    for (const v of s.stats.waveLog) expect([WAVE_CLEAN, WAVE_LEAKED, WAVE_BOSS]).toContain(v);
  });
  it('startWave > 1 pre-fills earlier waves as clean', () => {
    expect(createGame({ seed: 1, startWave: 4 }).stats.waveLog).toEqual([0, 0, 0]);
  });
  it('leak → 1, boss kill → 2, defeat → 3; the highest code wins', () => {
    const s = arena();
    s.wave = 3;
    s.stats.waveLog = [0, 0, 0];
    spawnEnemy(s, 'raider', 'A', LANES.A.length - 0.01, { wave: 2 });
    moveEnemies(s, FIXED_DT);
    expect(s.stats.waveLog).toEqual([0, WAVE_LEAKED, 0]);
    const boss = spawnEnemy(s, 'leviathan', 'A', 10, { wave: 2, burrowed: false });
    boss.hp = 0;
    processDeaths(s);
    expect(s.stats.waveLog[1]).toBe(WAVE_BOSS);
    s.coreHp = 0;
    step(s, FIXED_DT);
    expect(s.phase).toBe('lost');
    expect(s.stats.waveLog).toEqual([0, WAVE_BOSS, WAVE_FELL]);
  });
});
