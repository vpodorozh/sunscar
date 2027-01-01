// Golden run fixture (OVERVIEW §2.3 #8): the greedy bot on The Scar, seeds 1–30, must reproduce the recorded
// end state exactly. Re-baseline only in a balance pass, with the reason in the commit message:
//   GOLDEN_RECORD=1 npx vitest run tests/unit/golden.test.ts
// Default run compares seeds 1–10; GOLDEN_ALL=1 compares all 30.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runBot } from './helpers';

interface GoldenRow { seed: number; phase: string; wave: number; coreHp: number; money: number; kills: number; leaks: number; tick: number; rngState: number }

const FIXTURE = join(__dirname, 'fixtures/golden-scar.json');
const ALL = 30;
const RECORD = process.env.GOLDEN_RECORD === '1';
const COUNT = RECORD || process.env.GOLDEN_ALL === '1' ? ALL : 10;

function row(seed: number): GoldenRow {
  const s = runBot({ seed }, 3600, { fortress: 'off' });
  return { seed, phase: s.phase, wave: s.wave, coreHp: s.coreHp, money: s.money, kills: s.stats.kills, leaks: s.stats.leaks, tick: s.tick, rngState: s.rngState };
}

describe('golden runs (greedy bot, The Scar)', () => {
  if (RECORD) {
    it('records the fixture', () => {
      const rows = Array.from({ length: ALL }, (_, i) => row(i + 1));
      writeFileSync(FIXTURE, JSON.stringify(rows, null, 1) + '\n');
      expect(rows.length).toBe(ALL);
    });
    return;
  }
  const golden: GoldenRow[] = existsSync(FIXTURE) ? JSON.parse(readFileSync(FIXTURE, 'utf8')) : [];
  it('fixture has every seed', () => expect(golden.map((r) => r.seed)).toEqual(Array.from({ length: ALL }, (_, i) => i + 1)));
  for (let seed = 1; seed <= COUNT; seed++) {
    it(`seed ${seed} matches`, () => expect(row(seed)).toEqual(golden[seed - 1]));
  }
});
