import { describe, expect, it } from 'vitest';
import { ENEMY_CAP, FINAL_WAVE, NEXT_WAVE_TIMER } from '../../src/sim/constants';
import { ENEMIES, hpMult } from '../../src/sim/data/enemies';
import { WAVES } from '../../src/sim/data/waves';
import { continueEndless, placeTurret, startGame } from '../../src/sim/commands';
import { spawnEnemy } from '../../src/sim/enemies';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import { budget, generateEndlessWave } from '../../src/sim/waves';
import { run } from './helpers';

describe('waves', () => {
  it('data integrity: lanes match flying, storms 7/13/18, bosses on 10 and 20', () => {
    expect(WAVES).toHaveLength(FINAL_WAVE);
    WAVES.forEach((w, i) => {
      for (const g of w.groups) {
        const air = ENEMIES[g.type].flying;
        for (const l of g.lanes) expect(air ? ['N', 'S'] : ['A', 'B']).toContain(l);
      }
      expect(w.storm).toBe([7, 13, 18].includes(i + 1));
    });
    expect(WAVES[9]!.groups.some((g) => g.type === 'leviathan')).toBe(true);
    expect(WAVES[19]!.groups.some((g) => g.type === 'leviathan')).toBe(true);
  });

  it('hpMult', () => {
    expect(hpMult(1)).toBe(1);
    expect(hpMult(10)).toBeCloseTo(1 + 0.12 * 9 + 0.006 * 81);
    expect(hpMult(21)).toBeCloseTo(hpMult(20) * 1.1);
    for (let w = 1; w < 40; w++) expect(hpMult(w + 1)).toBeGreaterThan(hpMult(w));
  });

  it('victory at wave 20, then endless wave 21 starts after the timer', () => {
    const s = createGame({ seed: 1, startWave: 20, god: true });
    startGame(s);
    let won = false;
    for (let i = 0; i < 60 * 900 && !won; i++) {
      step(s, 1 / 60);
      s.events.length = 0;
      won = s.phase === 'won';
    }
    expect(won).toBe(true);
    expect(continueEndless(s)).toEqual({ ok: true });
    expect(s.endless).toBe(true);
    run(s, NEXT_WAVE_TIMER + 0.1);
    expect(s.wave).toBe(21);
    expect(s.phase).toBe('playing');
  });

  it('endless generator is deterministic and near budget', () => {
    for (const w of [21, 25, 30, 40]) {
      const a = generateEndlessWave(7, w);
      expect(generateEndlessWave(7, w)).toEqual(a);
      const total = a.groups.filter((g) => g.type !== 'leviathan').reduce((t, g) => t + g.count * ENEMIES[g.type].bounty, 0);
      const cappedAll = a.groups.every((g) => g.count <= 120 && g.count >= 1);
      expect(cappedAll).toBe(true);
      if (!a.groups.some((g) => g.count === 120)) {
        expect(total).toBeGreaterThanOrEqual(budget(w) * 0.85);
        expect(total).toBeLessThanOrEqual(budget(w) * 1.15);
      }
      expect(a.groups.some((g) => g.type === 'leviathan')).toBe(w % 5 === 0);
    }
  });

  it('enemy cap: never more than 350 alive', () => {
    const s = createGame({ seed: 1, startWave: 19, god: true });
    startGame(s);
    let max = 0;
    for (let i = 0; i < 60 * 120; i++) {
      step(s, 1 / 60);
      s.events.length = 0;
      max = Math.max(max, s.enemies.length);
    }
    expect(max).toBeLessThanOrEqual(ENEMY_CAP);
  });
});

describe('bench', () => {
  it('sim step stays fast at 350 enemies with 22 turrets', () => {
    const s = createGame({ seed: 1, startMoney: 1e6, god: true });
    startGame(s);
    const types = ['pulse', 'mortar', 'arc', 'lance', 'flak', 'stasis'] as const;
    for (let p = 0; p < 22; p++) placeTurret(s, p, types[p % 6]!);
    run(s, 10.1);
    const kinds = ['scuttler', 'raider', 'shieldbearer', 'crawler', 'flitwing', 'gunship', 'walker'] as const;
    const top = () => {
      while (s.enemies.length < ENEMY_CAP) {
        const k = kinds[s.enemies.length % kinds.length]!;
        const e = spawnEnemy(s, k, ENEMIES[k].flying ? (s.enemies.length % 2 ? 'N' : 'S') : s.enemies.length % 2 ? 'A' : 'B', 30);
        e.dist = (s.enemies.length * 7.3) % 100;
      }
    };
    top();
    const N = 600;
    const t0 = performance.now();
    for (let i = 0; i < N; i++) {
      if (i % 30 === 0) top();
      step(s, 1 / 60);
      s.events.length = 0;
    }
    const avg = (performance.now() - t0) / N;
    console.log(`[bench] avg step ${avg.toFixed(3)} ms at ~${s.enemies.length} enemies`);
    expect(avg).toBeLessThan(4);
  });
});
