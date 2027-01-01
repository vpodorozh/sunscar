// Shifting Sands seed validation (PHASE4 §P4-F). Two modes, both under `npm run balance` (vitest.balance.config.ts):
//   - default: every published GEN_SEEDS entry still passes genVerdict (a balance change that pushes a generated map
//     out of its band fails here, like a matrix cell);
//   - GEN_SCAN=<n> (node scripts/balance-matrix.mjs --gen-scan <n>): scans n candidate seeds and rewrites
//     src/sim/data/maps/genSeeds.ts with the published seeds followed by every new passing candidate (append-only).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GEN_SEEDS } from '../../src/sim/data/maps/genSeeds';
import { generateMap } from '../../src/sim/mapgen';
import { mixSeed } from '../../src/sim/rng';
import { runBot } from '../unit/helpers';
import { FAST_SEEDS, genVerdict } from './bands';

const scan = Number(process.env.GEN_SCAN ?? 0);
/** Optional scan filters: only candidates with this many ground lanes; GEN_DRY=1 prints without writing. */
const lanes = Number(process.env.GEN_LANES ?? 0);
const dry = process.env.GEN_DRY === '1';

describe('generated maps: published seeds stay in band', () => {
  it.skipIf(scan > 0)('every GEN_SEEDS entry passes', () => {
    const bad = GEN_SEEDS.map((seed) => ({ seed, why: genVerdict(seed, runBot) })).filter((r) => r.why.length > 0);
    expect(bad).toEqual([]);
  });
});

describe('generated maps: scan', () => {
  it.skipIf(scan <= 0)(`scans ${scan} candidates`, () => {
    const found: number[] = [];
    const rejected: Record<string, number> = {};
    for (let i = 0; i < scan; i++) {
      const seed = mixSeed(0x5a4d_0000, i) >>> 0;
      if (GEN_SEEDS.includes(seed) || (lanes > 0 && generateMap(seed).groundLanes.length !== lanes)) continue;
      const why = genVerdict(seed, runBot);
      if (why.length === 0) found.push(seed);
      for (const w of why) rejected[w.replace(/\d+/g, '#')] = (rejected[w.replace(/\d+/g, '#')] ?? 0) + 1;
    }
    console.log(`gen scan: ${found.length}/${scan} pass (fast seeds ${FAST_SEEDS.join(',')}); rejections`, rejected);
    if (dry) return;
    const file = join(__dirname, '../../src/sim/data/maps/genSeeds.ts');
    const src = readFileSync(file, 'utf8');
    const all = [...GEN_SEEDS, ...found];
    const rows: string[] = [];
    for (let i = 0; i < all.length; i += 6) rows.push(`  ${all.slice(i, i + 6).join(', ')},`);
    writeFileSync(file, src.replace(/export const GEN_SEEDS: readonly number\[\] = \[[\s\S]*?\];/, `export const GEN_SEEDS: readonly number[] = [\n${rows.join('\n')}\n];`));
  });
});
