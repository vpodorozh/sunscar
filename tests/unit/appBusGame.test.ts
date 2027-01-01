// Game → app bus events (OVERVIEW C-4, PHASE1 P1-0 task 7).
import { describe, expect, it } from 'vitest';
import { createBus, type AppEvent } from '../../src/app/bus';
import { Game } from '../../src/app/game';
import { parseParams } from '../../src/app/params';

const names = (ev: readonly AppEvent[]) => ev.map((e) => e.e);

describe('Game bus events', () => {
  it('run_start on start, first_shot once, wave_clear, run_end once (via advance)', () => {
    const bus = createBus(1000);
    const g = new Game(parseParams('?seed=1&test'), bus);
    g.start();
    expect(bus.recent()[0]).toMatchObject({ e: 'run_start', resumed: false, config: { seed: 1 } });
    g.placeTurret(17, 'pulse');
    g.fireCannon(50, -40);
    g.fireCannon(50, -40); // cooldown: no second shot anyway
    g.advance(900);
    const ev = names(bus.recent());
    expect(ev.filter((e) => e === 'first_shot')).toHaveLength(1);
    expect(ev.filter((e) => e === 'run_start')).toHaveLength(1);
    expect(ev).toContain('wave_clear');
    expect(ev.filter((e) => e === 'run_end')).toHaveLength(1);
    expect(g.state.phase).toBe('lost');
    const end = bus.recent().find((e) => e.e === 'run_end');
    expect(end).toMatchObject({ won: false });
  });

  it('restart emits retry then a fresh run_start; newRun does not emit retry', () => {
    const bus = createBus();
    const g = new Game(parseParams('?seed=1&test'), bus);
    g.start();
    g.restart();
    expect(names(bus.recent())).toEqual(['run_start', 'retry', 'run_start']);
    g.newRun({ startMoney: 999 });
    expect(names(bus.recent())).toEqual(['run_start', 'retry', 'run_start', 'run_start']);
    expect(g.state.money).toBe(999);
  });

  it('setNextRunConfig applies to the menu state now, and is consumed once', () => {
    const g = new Game(parseParams('?seed=4&test'), createBus());
    g.setNextRunConfig({ opening: 'firstRun' });
    expect(g.state.config).toEqual({ seed: 4, opening: 'firstRun' });
    g.start();
    g.restart(false);
    expect(g.state.config.opening).toBeUndefined();
    g.setNextRunConfig({ startMoney: 777 });
    expect(g.state.money).toBe(777); // restart(false) left a fresh menu state: applied at once
    g.start();
    g.restart(false);
    expect(g.state.money).not.toBe(777);
  });

  it('replaceState emits run_start{resumed:true} and resets the loop', () => {
    const bus = createBus();
    const a = new Game(parseParams('?seed=2&test'), createBus());
    a.start();
    a.advance(30);
    const g = new Game(parseParams('?seed=9&test'), bus);
    let restarted = 0;
    g.onRestart = () => restarted++;
    g.pause(true);
    g.replaceState(a.state);
    expect(restarted).toBe(1);
    expect(g.loop.paused).toBe(false);
    expect(bus.recent()).toEqual([{ e: 'run_start', config: a.state.config, resumed: true }]);
  });
});
