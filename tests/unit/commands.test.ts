import { describe, expect, it } from 'vitest';
import {
  EARLY_CALL_CD_FACTOR, EARLY_CALL_PER_SECOND, NEXT_WAVE_TIMER, PREGAME_COUNTDOWN, START_MONEY,
} from '../../src/sim/constants';
import { TURRETS, TURRET_TYPES } from '../../src/sim/data/turrets';
import { WAVES, clearBonus } from '../../src/sim/data/waves';
import * as cmd from '../../src/sim/commands';
import { earlyCallBonus, sellValue, startMoneyForWave, upgradeCost, waveBounty } from '../../src/sim/economy';
import { drainEvents } from '../../src/sim/events';
import { createGame } from '../../src/sim/state';
import { getWaveDef } from '../../src/sim/waves';
import type { Branch, GameState, TurretType } from '../../src/sim/types';
import { arena, ofType, run, stepN } from './helpers';

const frozen = (s: GameState) => JSON.stringify({ ...s, events: [] });

const mutations = (s: GameState) => [
  () => cmd.placeTurret(s, 0, 'pulse'),
  () => cmd.upgradeTurret(s, 1),
  () => cmd.chooseBranch(s, 1, 'A'),
  () => cmd.sellTurret(s, 1),
  () => cmd.upgradeCannon(s),
  () => cmd.fireCannon(s, 0, 0),
  () => cmd.castOrbital(s, 0, 0),
  () => cmd.castOvercharge(s),
];

describe('phase validation', () => {
  for (const phase of ['menu', 'lost', 'won'] as const) {
    it(`commands fail with 'phase' in ${phase} and change nothing`, () => {
      const s = arena();
      cmd.placeTurret(s, 5, 'pulse');
      s.phase = phase;
      const before = frozen(s);
      for (const m of mutations(s)) expect(m()).toEqual({ ok: false, reason: 'phase' });
      expect(frozen(s)).toBe(before);
    });
  }

  it('startGame only from the menu, with the pre-game countdown', () => {
    const s = createGame({ seed: 1 });
    expect(cmd.callNextWave(s)).toEqual({ ok: false, reason: 'phase' });
    expect(cmd.startGame(s)).toEqual({ ok: true });
    expect(s).toMatchObject({ phase: 'countdown', countdown: PREGAME_COUNTDOWN, wave: 0 });
    expect(cmd.startGame(s)).toEqual({ ok: false, reason: 'phase' });
    stepN(s, PREGAME_COUNTDOWN * 60 - 2);
    expect(s.wave).toBe(0);
    stepN(s, 3);
    expect(s).toMatchObject({ phase: 'playing', wave: 1 });
  });

  it('skipping the pre-game countdown pays no bonus', () => {
    const s = createGame({ seed: 1 });
    cmd.startGame(s);
    expect(cmd.callNextWave(s)).toEqual({ ok: true });
    expect(s).toMatchObject({ wave: 1, money: START_MONEY });
  });
});

describe('build / upgrade / sell', () => {
  it('rejects bad pads and types without changing state', () => {
    const s = arena();
    const before = frozen(s);
    for (const pad of [-1, 22, 1.5, NaN]) expect(cmd.placeTurret(s, pad, 'pulse')).toEqual({ ok: false, reason: 'invalid' });
    expect(cmd.placeTurret(s, 0, 'nope' as TurretType)).toEqual({ ok: false, reason: 'invalid' });
    expect(frozen(s)).toBe(before);
  });

  // BUG: commands.ts placeTurret validates with `type in TURRETS`, which accepts Object.prototype keys
  // ('toString', 'constructor', ...) and then throws a TypeError instead of returning 'invalid'.
  it('rejects prototype keys as turret types', () => {
    expect(cmd.placeTurret(arena(), 0, 'toString' as TurretType)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('every turret and branch: exact costs, refund of floor(70%) at every level, events', () => {
    for (const type of TURRET_TYPES) for (const branch of ['A', 'B'] as Branch[]) {
      const def = TURRETS[type];
      const costs = [...def.levels.map((l) => l.cost), def.branches[branch].cost];
      for (let stop = 1; stop <= 4; stop++) {
        const s = arena();
        const start = s.money;
        cmd.placeTurret(s, 3, type);
        const t = s.turrets[0]!;
        if (stop < 3) expect(cmd.chooseBranch(s, t.id, branch)).toEqual({ ok: false, reason: 'invalid' });
        if (stop >= 2) expect(cmd.upgradeTurret(s, t.id).ok).toBe(true);
        if (stop >= 3) expect(cmd.upgradeTurret(s, t.id).ok).toBe(true);
        if (stop === 3) expect(upgradeCost(s, t)).toBeNull();
        if (stop === 4) {
          expect(cmd.chooseBranch(s, t.id, branch).ok).toBe(true);
          expect(cmd.chooseBranch(s, t.id, branch)).toEqual({ ok: false, reason: 'maxLevel' });
        }
        const spent = costs.slice(0, stop).reduce((a, b) => a + b, 0);
        expect(t).toMatchObject({ level: stop, spent, branch: stop === 4 ? branch : null });
        expect(s.money).toBe(start - spent);
        const refund = Math.floor(0.7 * spent);
        expect(sellValue(s, t)).toBe(refund);
        drainEvents(s);
        expect(cmd.sellTurret(s, t.id)).toEqual({ ok: true });
        const ev = drainEvents(s);
        expect(ofType(ev, 'money')).toEqual([{ t: 'money', delta: refund, total: s.money }]);
        expect(ev.find((e) => e.t === 'sell')).toMatchObject({ padId: 3, amount: refund, level: stop });
        expect(s.money).toBe(start - spent + refund);
        expect(s.pads[3]!.turretId).toBeNull();
        expect(cmd.placeTurret(s, 3, type).ok).toBe(true);
      }
    }
  });

  it('insufficient money leaves state unchanged', () => {
    const s = arena();
    cmd.placeTurret(s, 0, 'pulse');
    const t = s.turrets[0]!;
    s.money = 0;
    let before = frozen(s);
    expect(cmd.upgradeTurret(s, t.id)).toEqual({ ok: false, reason: 'money' });
    expect(frozen(s)).toBe(before);
    t.level = 3;
    before = frozen(s);
    expect(cmd.chooseBranch(s, t.id, 'A')).toEqual({ ok: false, reason: 'money' });
    expect(frozen(s)).toBe(before);
  });

  it('exact money is enough', () => {
    const s = arena();
    s.money = TURRETS.pulse.levels[0].cost;
    expect(cmd.placeTurret(s, 0, 'pulse').ok).toBe(true);
    expect(s.money).toBe(0);
  });

  it('bad ids', () => {
    const s = arena();
    expect(cmd.sellTurret(s, -1)).toEqual({ ok: false, reason: 'invalid' });
    expect(cmd.sellTurret(s, 1.5)).toEqual({ ok: false, reason: 'invalid' });
    expect(cmd.sellTurret(s, 123)).toEqual({ ok: false, reason: 'empty' });
    expect(cmd.upgradeTurret(s, 123)).toEqual({ ok: false, reason: 'invalid' });
    expect(cmd.chooseBranch(s, 123, 'A')).toEqual({ ok: false, reason: 'invalid' });
    expect(cmd.setTargetMode(s, 123, 'last')).toEqual({ ok: false, reason: 'invalid' });
    expect(cmd.cycleTargetMode(s, 123)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('target mode set and cycle', () => {
    const s = arena();
    cmd.placeTurret(s, 0, 'pulse');
    const t = s.turrets[0]!;
    const seen = [t.mode];
    for (let i = 0; i < 5; i++) { cmd.cycleTargetMode(s, t.id); seen.push(t.mode); }
    expect(new Set(seen).size).toBe(5);
    expect(seen[5]).toBe(seen[0]);
    expect(cmd.setTargetMode(s, t.id, 'weakest').ok).toBe(true);
    expect(t.mode).toBe('weakest');
    expect(cmd.setTargetMode(s, t.id, 'random' as never)).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('early call', () => {
  it('pays per whole second remaining and reduces every ability cooldown by half the skipped time', () => {
    const s = arena();
    s.countdown = NEXT_WAVE_TIMER - 5.25;
    const rem = s.countdown;
    Object.assign(s.abilities.cannon, { cd: 1 });
    Object.assign(s.abilities.orbital, { cd: 30 });
    Object.assign(s.abilities.overcharge, { cd: 50 });
    const m = s.money;
    expect(cmd.callNextWave(s)).toEqual({ ok: true });
    const bonus = EARLY_CALL_PER_SECOND * Math.floor(rem);
    expect(earlyCallBonus(s, rem)).toBe(bonus);
    expect(s.money).toBe(m + bonus);
    expect(s.abilities.cannon.cd).toBe(0);
    expect(s.abilities.orbital.cd).toBeCloseTo(30 - EARLY_CALL_CD_FACTOR * rem);
    expect(s.abilities.overcharge.cd).toBeCloseTo(50 - EARLY_CALL_CD_FACTOR * rem);
    expect(ofType(drainEvents(s), 'earlyCall')).toEqual([{ t: 'earlyCall', bonus }]);
    expect(s.wave).toBe(2);
    expect(cmd.callNextWave(s)).toEqual({ ok: false, reason: 'phase' });
  });
});

describe('economy helpers', () => {
  it('startMoneyForWave sums earlier bounties and clear bonuses', () => {
    let m = START_MONEY;
    for (let w = 1; w < 6; w++) {
      expect(createGame({ seed: 1, startWave: w }).money).toBe(m);
      expect(startMoneyForWave(w, (x) => getWaveDef(1, x))).toBe(m);
      m += waveBounty(WAVES[w - 1]!) + clearBonus(w);
    }
    expect(createGame({ seed: 1, startWave: 5, startMoney: 7 }).money).toBe(7);
  });
});

describe('wave clear', () => {
  it('overlapping waves are each paid exactly once, only when their own enemies are gone', () => {
    const s = createGame({ seed: 1, god: true });
    cmd.startGame(s);
    cmd.callNextWave(s);
    const paid: number[] = [];
    let earned = 0;
    for (let i = 0; i < 60 * 200 && paid.length < 3; i++) {
      if (s.countdown > 0 && s.wave < 3) cmd.callNextWave(s);
      const ev = stepN(s, 1);
      for (const e of ofType(ev, 'waveClear')) {
        expect(s.enemies.some((x) => x.wave === e.wave)).toBe(false);
        expect(s.spawners.some((x) => x.wave === e.wave)).toBe(false);
        paid.push(e.wave);
        earned += e.bonus;
      }
    }
    expect([...paid].sort()).toEqual([1, 2, 3]);
    expect(earned).toBe(clearBonus(1) + clearBonus(2) + clearBonus(3));
    run(s, 5);
    expect(s.stats.leaks).toBeGreaterThan(0);
  });
});
