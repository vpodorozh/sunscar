// P2-B: mutators → RunMods and transformWave (expectations computed from sim/data/mutators.ts).
import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../../src/sim/data/enemies';
import { AIR_RAID_EVERY, AIR_RAID_SHARE, MUTATORS, TWIN_WORMS_DELAY, applyOp } from '../../src/sim/data/mutators';
import { WAVES } from '../../src/sim/data/waves';
import { MUTATOR_IDS, type MutatorId } from '../../src/sim/ids';
import { getMap } from '../../src/sim/map';
import { buildMods, identityMods } from '../../src/sim/mods';
import { applyMutators, transformWave, waveBounty } from '../../src/sim/mutators';
import { createGame } from '../../src/sim/state';
import { waveDefFor } from '../../src/sim/waves';
import { runBot } from './helpers';

const SCAR = getMap('scar');

describe('applyMutators', () => {
  it('every mutator id has a table entry with a positive score multiplier', () => {
    for (const id of MUTATOR_IDS) {
      expect(MUTATORS[id].id).toBe(id);
      expect(MUTATORS[id].scoreMult).toBeGreaterThan(0);
      expect(MUTATORS[id].ops.length).toBeGreaterThan(0);
    }
  });
  it.each([...MUTATOR_IDS])('%s changes only its fields (and scoreMult)', (id) => {
    const m = identityMods();
    applyMutators(m, [id]);
    const want = identityMods();
    for (const o of MUTATORS[id].ops) applyOp(want, o);
    want.scoreMult *= MUTATORS[id].scoreMult;
    expect(m).toEqual(want);
    const touched = new Set<string>([...MUTATORS[id].ops.map((o) => o.k), 'scoreMult']);
    const id0 = identityMods() as unknown as Record<string, unknown>;
    for (const [k, v] of Object.entries(m)) if (!touched.has(k)) expect(v, k).toEqual(id0[k]);
  });
  it('spec effects', () => {
    const m = (ids: MutatorId[]) => { const x = identityMods(); applyMutators(x, ids); return x; };
    expect(m(['swarm'])).toMatchObject({ enemyCountMult: 2, enemyHpMult: 0.5 });
    expect(m(['glass']).startCore).toBe(5);
    expect(m(['blackout']).stormAlways).toBe(true);
    expect(m(['ironclad']).enemyArmorAdd).toBe(6);
    expect(m(['nobastion']).cannonEnabled).toBe(false);
    expect(m(['richveins'])).toMatchObject({ startMoneyMult: 2, bountyMult: 0.8 });
    expect(m(['fastforward']).nextWaveTimerMult).toBe(0.5);
    expect(m(['airraid']).airRaid).toBe(true);
    expect(m(['twinworms']).extraBoss).toBe(true);
    expect(m(['budget']).padLimit).toBe(10);
    expect(m(['overclock'])).toMatchObject({ overchargePermanent: true, abilityCdMult: 2 });
  });
  it('order-independent, duplicates once, unknown ignored; score multipliers multiply', () => {
    const a = identityMods(); applyMutators(a, ['swarm', 'glass', 'budget']);
    const b = identityMods(); applyMutators(b, ['budget', 'glass', 'swarm', 'swarm', 'nope' as MutatorId]);
    expect(a).toEqual(b);
    expect(a.scoreMult).toBeCloseTo(MUTATORS.swarm.scoreMult * MUTATORS.glass.scoreMult * MUTATORS.budget.scoreMult, 12);
  });
  it('glass overrides the difficulty core; score multiplies with difficulty', () => {
    const m = buildMods({ seed: 1, difficulty: 'recruit', mutators: ['glass'] });
    expect(m.startCore).toBe(5);
    expect(m.scoreMult).toBeCloseTo(0.75 * MUTATORS.glass.scoreMult, 12);
  });
});

describe('transformWave', () => {
  const snapshotWaves = () => JSON.stringify(WAVES);

  it('returns def itself when inactive', () => {
    const s = createGame({ seed: 5 });
    for (let w = 1; w <= 25; w++) {
      const def = w <= WAVES.length ? WAVES[w - 1]! : waveDefFor(s, w);
      expect(transformWave(def, s, w)).toBe(def);
    }
    const air = createGame({ seed: 5, mutators: ['airraid'] });
    expect(transformWave(WAVES[0]!, air, 1)).toBe(WAVES[0]); // not an air-raid wave
    const twin = createGame({ seed: 5, mutators: ['twinworms'] });
    expect(transformWave(WAVES[0]!, twin, 1)).toBe(WAVES[0]); // no boss
  });

  it('air raid: every Nth wave adds one flyer group worth the share of the wave bounty', () => {
    const s = createGame({ seed: 7, mutators: ['airraid'] });
    for (let w = AIR_RAID_EVERY; w <= 20; w += AIR_RAID_EVERY) {
      const def = WAVES[w - 1]!;
      const out = transformWave(def, s, w);
      expect(out).not.toBe(def);
      expect(out.groups.length).toBe(def.groups.length + 1);
      expect(out.groups.slice(0, def.groups.length)).toEqual(def.groups);
      const g = out.groups.at(-1)!;
      expect(ENEMIES[g.type].flying).toBe(true);
      for (const l of g.lanes) expect(SCAR.airLanes).toContain(l);
      const worth = waveBounty(def) * AIR_RAID_SHARE;
      expect(Math.abs(g.count * ENEMIES[g.type].bounty - worth)).toBeLessThanOrEqual(ENEMIES[g.type].bounty / 2 + 1e-9);
      expect(out.storm).toBe(def.storm);
    }
  });

  it('twin worms: each boss group duplicated on the other ground lane, delayed', () => {
    const s = createGame({ seed: 3, mutators: ['twinworms'] });
    for (const w of [10, 20]) {
      const def = WAVES[w - 1]!;
      const bosses = def.groups.filter((g) => ENEMIES[g.type].boss);
      const out = transformWave(def, s, w);
      expect(out.groups.length).toBe(def.groups.length + bosses.length);
      const extra = out.groups.slice(def.groups.length);
      extra.forEach((g, i) => {
        const src = bosses[i]!;
        expect(g.type).toBe(src.type);
        expect(g.delay).toBe(src.delay + TWIN_WORMS_DELAY);
        expect(g.lanes.length).toBe(1);
        expect(SCAR.groundLanes).toContain(g.lanes[0]);
        expect(src.lanes).not.toContain(g.lanes[0]);
      });
    }
  });

  it('deterministic, memoised, pure: no WAVES mutation, no rngState use', () => {
    const before = snapshotWaves();
    const s = createGame({ seed: 11, mutators: ['airraid', 'twinworms'] });
    const rng = s.rngState;
    const a = transformWave(WAVES[9]!, s, 30 / 3); // wave 10 is not a multiple of 3: boss only
    const b = transformWave(WAVES[9]!, s, 10);
    expect(a).toBe(b);
    const c = transformWave(WAVES[5]!, s, 6);
    const s2 = createGame({ seed: 11, mutators: ['airraid', 'twinworms'] });
    expect(transformWave(WAVES[5]!, s2, 6)).toEqual(c);
    expect(s.rngState).toBe(rng);
    expect(snapshotWaves()).toBe(before);
    // endless boss wave
    const e = waveDefFor(s, 30);
    expect(e.groups.filter((g) => ENEMIES[g.type].boss).length).toBe(4);
    expect(snapshotWaves()).toBe(before);
  });

  it('different seeds may pick different air-raid lanes but the same worth', () => {
    const outs = [1, 2, 3, 4, 5, 6].map((seed) => transformWave(WAVES[2]!, createGame({ seed, mutators: ['airraid'] }), 3).groups.at(-1)!);
    for (const g of outs) expect(g.count).toBe(outs[0]!.count);
  });
});

describe('mutator runs (bot copes)', () => {
  it.each(['nobastion', 'budget', 'airraid', 'twinworms', 'overclock'] as MutatorId[])('%s skirmish completes without errors', (id) => {
    const s = runBot({ seed: 1, length: 'skirmish', mutators: [id] });
    expect(['won', 'lost']).toContain(s.phase);
    if (id === 'nobastion') expect(s.abilities.cannon.level).toBe(createGame({ seed: 1 }).abilities.cannon.level);
    if (id === 'budget') expect(s.turrets.length).toBeLessThanOrEqual(10);
  });
});
