// P2-C perks → RunMods: each perk changes only its own field (expectations from the data table), Scorched ignores
// perks, duplicates apply once, at most PERK_SLOT_CAP apply, order-independent.
import { describe, expect, it } from 'vitest';
import { PERK_SLOT_CAP, PERKS } from '../../src/sim/data/perks';
import { PERK_IDS } from '../../src/sim/ids';
import { buildMods, identityMods } from '../../src/sim/mods';
import { applyPerks } from '../../src/sim/perks';
import { createGame } from '../../src/sim/state';
import type { RunMods } from '../../src/sim/types';

const expected = (id: (typeof PERK_IDS)[number]) => {
  const p = PERKS[id];
  const base = identityMods()[p.field] as number;
  return p.op === 'mul' ? base * p.value : base + p.value;
};

describe('perks data', () => {
  it('every PERK_ID has a row; each effect is small (≤ 5 % or +1 Core) and priced', () => {
    for (const id of PERK_IDS) {
      const p = PERKS[id];
      expect(p.id).toBe(id);
      expect(p.price).toBeGreaterThan(0);
      if (p.op === 'mul') expect(Math.abs(p.value - 1)).toBeLessThanOrEqual(0.05 + 1e-9);
      else if (p.field === 'startCore') expect(p.value).toBe(1);
      else expect(p.value).toBeLessThanOrEqual(0.05 + 1e-9);
    }
  });
});

describe('applyPerks', () => {
  it('each perk changes only its own field', () => {
    for (const id of PERK_IDS) {
      const m = buildMods({ seed: 1, perks: [id] });
      const ref = identityMods();
      const f = PERKS[id].field;
      expect(m[f], id).toBeCloseTo(expected(id), 12);
      for (const k of Object.keys(ref) as (keyof RunMods)[]) if (k !== f) expect(m[k], `${id}:${k}`).toEqual(ref[k]);
    }
  });

  it('no perks / empty list → identity', () => {
    const m = identityMods();
    applyPerks(m, []);
    expect(m).toEqual(identityMods());
  });

  it('Scorched ignores perks (buildMods)', () => {
    const a = buildMods({ seed: 1, difficulty: 'scorched', perks: ['veins', 'walls', 'optics'] });
    expect(a).toEqual(buildMods({ seed: 1, difficulty: 'scorched' }));
  });

  it('duplicates apply once', () => {
    expect(buildMods({ seed: 1, perks: ['veins', 'veins', 'veins'] })).toEqual(buildMods({ seed: 1, perks: ['veins'] }));
  });

  it(`clamps to ${PERK_SLOT_CAP} perks (first in PERK_IDS order)`, () => {
    const four = [...PERK_IDS].slice(0, PERK_SLOT_CAP + 1);
    const m = buildMods({ seed: 1, perks: [...four].reverse() });
    expect(m).toEqual(buildMods({ seed: 1, perks: four.slice(0, PERK_SLOT_CAP) }));
    const last = PERKS[four[PERK_SLOT_CAP]!];
    expect(m[last.field]).toEqual(identityMods()[last.field]);
  });

  it('order-independent (PERK_IDS order) and unknown ids ignored', () => {
    expect(buildMods({ seed: 1, perks: ['optics', 'veins'] })).toEqual(buildMods({ seed: 1, perks: ['veins', 'optics'] }));
    expect(buildMods({ seed: 1, perks: ['nope' as never, 'walls'] })).toEqual(buildMods({ seed: 1, perks: ['walls'] }));
  });

  it('the power cap: three perks move no field by more than one perk step', () => {
    const m = buildMods({ seed: 1, perks: ['veins', 'bounty', 'optics'] });
    expect(m.startMoneyMult).toBeLessThanOrEqual(1.05 + 1e-9);
    expect(m.bountyMult).toBeLessThanOrEqual(1.05);
    expect(m.turretRangeMult).toBeLessThanOrEqual(1.05);
  });

  it('reaches the game: walls raises the starting Core, veins the starting Solite', () => {
    const base = createGame({ seed: 7 });
    expect(createGame({ seed: 7, perks: ['walls'] }).coreHp).toBe(base.coreHp + PERKS.walls.value);
    expect(createGame({ seed: 7, perks: ['veins'] }).money).toBeGreaterThan(base.money);
  });
});
