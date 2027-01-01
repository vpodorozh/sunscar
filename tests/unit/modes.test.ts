// P2-B: lengths and difficulties → RunMods (expectations computed from sim/data/modes.ts).
import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, LENGTHS } from '../../src/sim/data/modes';
import { applyDifficulty, applyLength } from '../../src/sim/difficulty';
import { DIFFICULTY_IDS, LENGTH_IDS, type DifficultyId, type LengthId } from '../../src/sim/ids';
import { buildMods, identityMods } from '../../src/sim/mods';
import { createGame } from '../../src/sim/state';

describe('lengths', () => {
  it('every length id has a table entry', () => {
    for (const id of LENGTH_IDS) expect(LENGTHS[id].id).toBe(id);
  });
  it('siege and undefined are identity', () => {
    for (const l of [undefined, 'siege'] as const) {
      const m = identityMods();
      applyLength(m, l);
      expect(m).toEqual(identityMods());
    }
  });
  it('skirmish sets only finalWave and its boss HP (P3-F), shorter than siege', () => {
    const m = identityMods();
    applyLength(m, 'skirmish');
    expect(m).toEqual({ ...identityMods(), finalWave: LENGTHS.skirmish.finalWave, bossHpMult: LENGTHS.skirmish.bossHpMult });
    expect(LENGTHS.skirmish.finalWave).toBeLessThan(LENGTHS.siege.finalWave);
    expect(LENGTHS.skirmish.bossHpMult).toBeGreaterThan(1);
  });
  it('unknown ids are ignored', () => {
    const m = identityMods();
    applyLength(m, 'marathon' as LengthId);
    expect(m).toEqual(identityMods());
  });
});

describe('difficulties', () => {
  it('every difficulty id has a table entry', () => {
    for (const id of DIFFICULTY_IDS) expect(DIFFICULTIES[id].id).toBe(id);
  });
  it('veteran and undefined are identity', () => {
    for (const d of [undefined, 'veteran'] as const) {
      const m = identityMods();
      applyDifficulty(m, d);
      expect(m).toEqual(identityMods());
    }
    // the veteran row is the identity row, so the early return changes nothing
    const v = DIFFICULTIES.veteran;
    const id = identityMods();
    expect([v.enemyHpMult, v.bountyMult, v.earlyCallMult, v.scoreMult, v.startCore]).toEqual([1, 1, 1, 1, id.startCore]);
  });
  it.each(['recruit', 'scorched'] as DifficultyId[])('%s maps onto its RunMods fields', (id) => {
    const d = DIFFICULTIES[id];
    const m = identityMods();
    applyDifficulty(m, id);
    expect(m).toEqual({
      ...identityMods(), enemyHpMult: d.enemyHpMult, bountyMult: d.bountyMult, startCore: d.startCore,
      earlyCallMult: d.earlyCallMult, scoreMult: d.scoreMult,
    });
  });
  it('ordering: recruit is easier than veteran, scorched harder', () => {
    const { recruit: r, veteran: v, scorched: s } = DIFFICULTIES;
    expect(r.enemyHpMult).toBeLessThan(v.enemyHpMult);
    expect(s.enemyHpMult).toBeGreaterThan(v.enemyHpMult);
    expect(r.startCore).toBeGreaterThan(v.startCore);
    expect(s.startCore).toBeLessThan(v.startCore);
    expect(r.scoreMult).toBeLessThan(v.scoreMult);
    expect(s.scoreMult).toBeGreaterThan(v.scoreMult);
    expect(s.perks).toBe(false);
  });
  it('unknown ids are ignored', () => {
    const m = identityMods();
    applyDifficulty(m, 'nightmare' as DifficultyId);
    expect(m).toEqual(identityMods());
  });
});

describe('buildMods with modes', () => {
  it('length and difficulty combine; createGame starts with the difficulty core', () => {
    const m = buildMods({ seed: 1, length: 'skirmish', difficulty: 'scorched' });
    expect(m.finalWave).toBe(LENGTHS.skirmish.finalWave);
    expect(m.startCore).toBe(DIFFICULTIES.scorched.startCore);
    const s = createGame({ seed: 1, length: 'siege', difficulty: 'recruit' });
    expect(s.coreHp).toBe(DIFFICULTIES.recruit.startCore);
    expect(s.mods.finalWave).toBe(LENGTHS.siege.finalWave);
  });
  it('scorched ignores perks (buildMods)', () => {
    expect(buildMods({ seed: 1, difficulty: 'scorched', perks: ['veins', 'walls'] }))
      .toEqual(buildMods({ seed: 1, difficulty: 'scorched' }));
  });
});
