// Balance matrix v2 (PHASE3 §P3-0 / §F): greedy bot over every REGISTERED map × length × difficulty × SEEDS, plus the
// build-only Veteran Siege cell. Excluded from `npm test`; run with `npm run balance` (vitest.balance.config.ts).
// Prints a markdown table; with BALANCE_OUT=<dir> also writes matrix.json / matrix.md there (scripts/balance-matrix.mjs).
// Band assertions are enforced when BALANCE_ENFORCE=1 (P3-F makes enforcement the default once every cell is tuned).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { DIFFICULTY_IDS, LENGTH_IDS } from '../../src/sim/ids';
import { registeredMaps } from '../../src/sim/map';
import type { DifficultyId, LengthId, MapId } from '../../src/sim/ids';
import { runBot } from '../unit/helpers';
import { SEEDS, bandFor, cellKey, coreInBand } from './bands';

const seeds = process.env.BALANCE_SEEDS ? process.env.BALANCE_SEEDS.split(',').map(Number) : SEEDS;
const enforce = process.env.BALANCE_ENFORCE === '1';

interface Row {
  cell: string; map: MapId; length: LengthId; difficulty: DifficultyId; bot: 'greedy' | 'build-only';
  wins: number; runs: number; medianCore: number | null; medianDefeatWave: number | null; finalWave: number; startCore: number;
  simMs: number; ok: boolean; notes: string[];
}
const rows: Row[] = [];

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

function runCell(map: MapId, length: LengthId, difficulty: DifficultyId, buildOnly: boolean): Row {
  const t0 = performance.now();
  const runs = seeds.map((seed) => runBot({ seed, map, length, difficulty }, 3600, buildOnly ? { upgrades: false } : undefined));
  const simMs = performance.now() - t0;
  const won = runs.filter((s) => s.phase === 'won');
  const lost = runs.filter((s) => s.phase === 'lost');
  const finalWave = runs[0]!.mods.finalWave;
  const startCore = runs[0]!.mods.startCore;
  const band = bandFor(map, length, difficulty);
  const notes: string[] = [];
  const need = (n: number | null) => (n === null ? null : Math.ceil((n / 10) * seeds.length)); // bands are "of 10"
  if (buildOnly) {
    if (lost.length !== runs.length) notes.push(`build-only won ${won.length}`);
  } else {
    const minW = need(band.minWins);
    const minL = need(band.minLosses);
    if (minW !== null && won.length < minW) notes.push(`wins ${won.length} < ${minW}`);
    if (minL !== null && lost.length < minL) notes.push(`losses ${lost.length} < ${minL}`);
    if (band.winCoreFrac) for (const s of won) if (!coreInBand(s.coreHp, startCore, band.winCoreFrac)) notes.push(`core ${s.coreHp} seed ${s.seed}`);
    if (band.lossWaveFrac) {
      const [lo, hi] = band.lossWaveFrac;
      for (const s of lost) if (s.wave < Math.ceil(lo * finalWave) || s.wave > Math.floor(hi * finalWave)) notes.push(`fell w${s.wave} seed ${s.seed}`);
    }
  }
  return {
    cell: cellKey(map, length, difficulty), map, length, difficulty, bot: buildOnly ? 'build-only' : 'greedy',
    wins: won.length, runs: runs.length, medianCore: median(won.map((s) => s.coreHp)), medianDefeatWave: median(lost.map((s) => s.wave)),
    finalWave, startCore, simMs, ok: notes.length === 0, notes,
  };
}

function table(): string {
  const head = '| Cell | Bot | Wins | Median core (win) | Median defeat wave | Sim time | Band |\n|---|---|---|---|---|---|---|';
  const lines = rows.map((r) => `| ${r.cell} | ${r.bot} | ${r.wins}/${r.runs} | ${r.medianCore === null ? '—' : `${r.medianCore} / ${r.startCore}`} | ${r.medianDefeatWave === null ? '—' : `${r.medianDefeatWave} / ${r.finalWave}`} | ${(r.simMs / 1000).toFixed(1)} s | ${r.ok ? 'ok' : r.notes.slice(0, 3).join('; ')} |`);
  return [head, ...lines].join('\n');
}

describe('balance matrix', () => {
  for (const map of registeredMaps()) {
    for (const length of LENGTH_IDS) {
      for (const difficulty of DIFFICULTY_IDS) {
        it(`${map}:${length}:${difficulty}`, () => {
          const r = runCell(map, length, difficulty, false);
          rows.push(r);
          if (enforce) expect(r.notes, r.cell).toEqual([]);
        });
        if (bandFor(map, length, difficulty).buildOnlyLosesAll) {
          it(`${map}:${length}:${difficulty} build-only`, () => {
            const r = runCell(map, length, difficulty, true);
            rows.push(r);
            if (enforce) expect(r.notes, `${r.cell} build-only`).toEqual([]);
          });
        }
      }
    }
  }

  afterAll(() => {
    const md = table();
    console.log(`\n${md}\n`);
    const out = process.env.BALANCE_OUT;
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, 'matrix.json'), JSON.stringify({ seeds, rows }, null, 2));
      writeFileSync(join(out, 'matrix.md'), `${md}\n`);
    }
  });
});
