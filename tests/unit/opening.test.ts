import { describe, expect, it } from 'vitest';
import * as cmd from '../../src/sim/commands';
import { PREGAME_COUNTDOWN, START_MONEY } from '../../src/sim/constants';
import { OPENING } from '../../src/sim/data/opening';
import { WAVES } from '../../src/sim/data/waves';
import { sellValue } from '../../src/sim/economy';
import { drainEvents } from '../../src/sim/events';
import { createGame, openingActive } from '../../src/sim/state';
import { getWaveDef } from '../../src/sim/waves';
import { SCAR, run, runBot } from './helpers';

describe('first-run opening (P1-B)', () => {
  it('default config: wave 1 is the table wave and the game is unchanged', () => {
    expect(getWaveDef(7, 1)).toBe(WAVES[0]);
    expect(getWaveDef(7, 1, { seed: 7 })).toBe(WAVES[0]);
    const s = createGame({ seed: 7 });
    expect(s.countdown).toBe(PREGAME_COUNTDOWN);
    expect(s.turrets).toHaveLength(0);
    cmd.startGame(s);
    expect(s.countdown).toBe(PREGAME_COUNTDOWN);
  });

  it('opening config: countdown, two free turrets on the data pads, wave 1 from data, money unchanged', () => {
    const s = createGame({ seed: 3, opening: 'firstRun' });
    expect(s.money).toBe(START_MONEY);
    expect(s.turrets.map((t) => [t.padId, t.type])).toEqual(SCAR.opening);
    for (const [padId] of SCAR.opening) expect(s.pads[padId]!.turretId).not.toBeNull();
    for (const t of s.turrets) { expect(t.level).toBe(1); expect(sellValue(s, t)).toBe(0); }
    expect(s.events).toEqual([]); // no build events, no money events
    expect(s.countdown).toBe(OPENING.countdown);
    cmd.startGame(s);
    expect(s.countdown).toBe(OPENING.countdown);
    expect(getWaveDef(3, 1, s.config)).toBe(OPENING.wave1);
    expect(getWaveDef(3, 2, s.config)).toBe(WAVES[1]);
    // wave 1 starts after the short countdown and spawns the opening swarm
    run(s, OPENING.countdown + 0.05);
    expect(s.wave).toBe(1);
    const total = OPENING.wave1.groups.reduce((a, g) => a + g.count, 0);
    run(s, 8);
    expect(s.stats.spawned).toBe(total);
  });

  it('pre-built turrets fire at the swarm and sell for nothing', () => {
    const s = createGame({ seed: 5, opening: 'firstRun' });
    cmd.startGame(s);
    run(s, OPENING.countdown + 5); // the swarm surfaces mid-lane: the free turrets are killing within seconds
    expect(s.stats.kills).toBeGreaterThan(0);
    const before = s.money;
    expect(cmd.sellTurret(s, s.turrets[0]!.id)).toEqual({ ok: true });
    expect(s.money).toBe(before);
    drainEvents(s);
  });

  it('the opening swarm surfaces part-way down its lanes; the table waves still spawn at the lane start', () => {
    const s = createGame({ seed: 4, opening: 'firstRun' });
    cmd.startGame(s);
    run(s, OPENING.countdown + 0.3);
    expect(s.enemies.length).toBeGreaterThan(0);
    for (const e of s.enemies) expect(e.dist).toBeGreaterThanOrEqual(OPENING.wave1.groups[0]!.startDist![e.lane]!);
    const d = createGame({ seed: 4 });
    cmd.startGame(d);
    run(d, PREGAME_COUNTDOWN + 0.3);
    for (const e of d.enemies) expect(e.dist).toBeLessThan(5);
  });

  it('startWave > 1 ignores the opening', () => {
    const c = { seed: 2, opening: 'firstRun' as const, startWave: 5 };
    expect(openingActive(c)).toBe(false);
    const s = createGame(c);
    expect(s.turrets).toHaveLength(0);
    expect(s.countdown).toBe(PREGAME_COUNTDOWN);
  });

  it('an opening run is deterministic', () => {
    const a = runBot({ seed: 11, opening: 'firstRun' }, 300);
    const b = runBot({ seed: 11, opening: 'firstRun' }, 300);
    expect(a).toEqual(b);
    expect(a.wave).toBeGreaterThan(1);
  });
});
