#!/usr/bin/env node
// Runs the balance matrix (tests/balance/matrix.test.ts) and prints its markdown table for docs/BALANCE.md §8.
// Usage: node scripts/balance-matrix.mjs [--enforce] [--seeds 1,2,3]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const out = mkdtempSync(join(tmpdir(), 'sunscar-balance-'));
const env = { ...process.env, BALANCE_OUT: out };
env.BALANCE_ENFORCE = args.includes('--enforce') ? '1' : '0'; // the matrix test enforces by default (P3-F); the table prints either way
const si = args.indexOf('--seeds');
if (si >= 0 && args[si + 1]) env.BALANCE_SEEDS = args[si + 1];

const r = spawnSync('npx', ['vitest', 'run', '--config', 'vitest.balance.config.ts', '--reporter=dot'], { stdio: 'inherit', env, shell: process.platform === 'win32' });
const md = join(out, 'matrix.md');
if (existsSync(md)) {
  console.log('\n## Balance matrix\n');
  console.log(readFileSync(md, 'utf8'));
}
process.exit(r.status ?? 1);
