import { describe, expect, it } from 'vitest';
import { START_CORE, START_MONEY } from '../../src/sim/constants';
import { TURRETS } from '../../src/sim/data/turrets';
import { clearBonus } from '../../src/sim/data/waves';
import {
  callNextWave, chooseBranch, placeTurret, sellTurret, startGame, upgradeTurret,
} from '../../src/sim/commands';
import { createGame } from '../../src/sim/state';
import { mulberry32 } from '../../src/sim/rng';
import { step } from '../../src/sim/step';
import type { GameState } from '../../src/sim/types';
import { run } from './helpers';

const started = (seed = 1): GameState => {
  const s = createGame({ seed });
  startGame(s);
  return s;
};

describe('economy / commands', () => {
  it('start values', () => {
    const s = createGame({ seed: 1 });
    expect(s.money).toBe(START_MONEY);
    expect(s.coreHp).toBe(START_CORE);
  });

  it('placeTurret deducts cost and validates', () => {
    const s = createGame({ seed: 1 });
    expect(placeTurret(s, 17, 'pulse')).toEqual({ ok: false, reason: 'phase' });
    startGame(s);
    expect(placeTurret(s, 17, 'pulse')).toEqual({ ok: true });
    expect(s.money).toBe(START_MONEY - TURRETS.pulse.levels[0].cost);
    expect(placeTurret(s, 17, 'pulse')).toEqual({ ok: false, reason: 'occupied' });
    expect(placeTurret(s, 99, 'pulse')).toEqual({ ok: false, reason: 'invalid' });
    const before = JSON.stringify(s.turrets);
    expect(placeTurret(s, 1, 'lance')).toEqual({ ok: false, reason: 'money' });
    expect(JSON.stringify(s.turrets)).toBe(before);
  });

  it('upgrade path, branch and sell refund', () => {
    const s = createGame({ seed: 1, startMoney: 10000 });
    startGame(s);
    placeTurret(s, 17, 'mortar');
    const t = s.turrets[0]!;
    const def = TURRETS.mortar;
    expect(upgradeTurret(s, t.id).ok).toBe(true);
    expect(upgradeTurret(s, t.id).ok).toBe(true);
    expect(upgradeTurret(s, t.id)).toEqual({ ok: false, reason: 'needBranch' });
    expect(chooseBranch(s, t.id, 'B').ok).toBe(true);
    expect(t.level).toBe(4);
    expect(upgradeTurret(s, t.id)).toEqual({ ok: false, reason: 'maxLevel' });
    const spent = def.levels[0].cost + def.levels[1].cost + def.levels[2].cost + def.branches.B.cost;
    expect(t.spent).toBe(spent);
    const m = s.money;
    expect(sellTurret(s, t.id).ok).toBe(true);
    expect(s.money).toBe(m + Math.floor(0.7 * spent));
    expect(s.pads[17]!.turretId).toBeNull();
    expect(sellTurret(s, t.id)).toEqual({ ok: false, reason: 'empty' });
  });

  it('wave clear bonus is paid once, after the last enemy of the wave is gone', () => {
    const s = createGame({ seed: 1, god: true });
    startGame(s);
    const clears: { wave: number; bonus: number; alive: number }[] = [];
    for (let i = 0; i < 60 * 80; i++) {
      step(s, 1 / 60);
      for (const e of s.events) {
        if (e.t === 'waveClear') clears.push({ wave: e.wave, bonus: e.bonus, alive: s.enemies.filter((x) => x.wave === e.wave).length });
      }
      s.events.length = 0;
    }
    const w1 = clears.filter((c) => c.wave === 1);
    expect(w1).toHaveLength(1);
    expect(w1[0]!.bonus).toBe(clearBonus(1));
    expect(w1[0]!.alive).toBe(0);
  });

  it('early call pays 3 × floor(remaining) and starts the next wave', () => {
    const s = started();
    run(s, 10.1); // countdown over → wave 1
    expect(s.wave).toBe(1);
    expect(callNextWave(s)).toEqual({ ok: false, reason: 'phase' });
    while (s.countdown <= 0) run(s, 1 / 60);
    run(s, 2);
    const rem = s.countdown;
    const m = s.money;
    const res = callNextWave(s);
    expect(res.ok).toBe(true);
    expect(s.wave).toBe(2);
    expect(s.money).toBe(m + 3 * Math.floor(rem));
  });

  it('money never negative and money events track total (random commands)', () => {
    const s = createGame({ seed: 3, startMoney: 800 });
    startGame(s);
    const r = mulberry32(99);
    const types = Object.keys(TURRETS) as (keyof typeof TURRETS)[];
    for (let i = 0; i < 500; i++) {
      const k = Math.floor(r() * 5);
      const tid = s.turrets.length ? s.turrets[Math.floor(r() * s.turrets.length)]!.id : 0;
      if (k === 0) placeTurret(s, Math.floor(r() * 22), types[Math.floor(r() * 6)]!);
      else if (k === 1) upgradeTurret(s, tid);
      else if (k === 2) chooseBranch(s, tid, r() < 0.5 ? 'A' : 'B');
      else if (k === 3) sellTurret(s, tid);
      else callNextWave(s);
      for (const e of s.events) if (e.t === 'money') expect(e.total).toBe(s.money);
      s.events.length = 0;
      run(s, 0.25);
      expect(s.money).toBeGreaterThanOrEqual(0);
    }
  });

  it('clearBonus formula', () => {
    expect(clearBonus(1)).toBe(46);
    expect(clearBonus(10)).toBe(100);
  });
});
