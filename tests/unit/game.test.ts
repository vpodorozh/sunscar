import { describe, expect, it } from 'vitest';
import { FINAL_WAVE } from '../../src/sim/constants';
import { placeTurret, startGame } from '../../src/sim/commands';
import { createGame } from '../../src/sim/state';
import { toSnapshot } from '../../src/sim/snapshot';
import { run, runBot } from './helpers';

describe('M1 acceptance (sim level)', () => {
  it('one pulse on pad 17 kills and earns within 60 s', () => {
    const s = createGame({ seed: 1 });
    startGame(s);
    expect(placeTurret(s, 17, 'pulse')).toEqual({ ok: true });
    expect(s.money).toBe(150);
    expect(placeTurret(s, 17, 'pulse')).toEqual({ ok: false, reason: 'occupied' });
    run(s, 60);
    expect(s.stats.spawned).toBeGreaterThanOrEqual(10);
    expect(s.stats.kills).toBeGreaterThanOrEqual(1);
    expect(s.money).toBeGreaterThan(150);
  });

  it('no turrets → lost within 600 s with core 0', () => {
    const s = createGame({ seed: 1 });
    startGame(s);
    run(s, 600);
    expect(s.phase).toBe('lost');
    expect(s.coreHp).toBe(0);
  });

  it('same seed + same commands → deep-equal snapshots and rng state', () => {
    const script = (seed: number) => {
      const s = createGame({ seed });
      startGame(s);
      placeTurret(s, 17, 'pulse');
      run(s, 30);
      placeTurret(s, 14, 'mortar');
      run(s, 90);
      return s;
    };
    const a = script(5);
    const b = script(5);
    expect(toSnapshot(a)).toEqual(toSnapshot(b));
    expect(a.rngState).toBe(b.rngState);
    const snap = toSnapshot(a);
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
  });

  it('different seeds → different lateral offsets', () => {
    const offs = (seed: number) => {
      const s = createGame({ seed });
      startGame(s);
      run(s, 15);
      return s.enemies.map((e) => e.offset);
    };
    expect(offs(1)).not.toEqual(offs(2));
  });
});

describe('bot full run', () => {
  it('seed 1 runs deterministically to a terminal state with invariants intact', () => {
    const t0 = performance.now();
    const a = runBot({ seed: 1 });
    const ms = performance.now() - t0;
    const b = runBot({ seed: 1 });
    expect(toSnapshot(a)).toEqual(toSnapshot(b));
    expect(a.wave).toBeGreaterThanOrEqual(8);
    expect(['won', 'lost']).toContain(a.phase);
    expect(a.money).toBeGreaterThanOrEqual(0);
    // report for humans
    console.log(`[bot seed 1] phase=${a.phase} wave=${a.wave}/${FINAL_WAVE} core=${a.coreHp} money=${a.money} kills=${a.stats.kills} leaks=${a.stats.leaks} simTime=${a.time.toFixed(0)}s wall=${ms.toFixed(0)}ms`);
  });
});
