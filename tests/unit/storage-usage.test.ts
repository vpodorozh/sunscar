// Only src/app/storage.ts may touch localStorage / sessionStorage (PHASE1 P1-0 acceptance).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|js)$/.test(p) ? [p] : [];
  });
}

describe('storage usage', () => {
  const root = join(__dirname, '../../src');
  const list = files(root).filter((f) => !f.endsWith(join('app', 'storage.ts')));
  it('finds source files', () => expect(list.length).toBeGreaterThan(50));
  it('no localStorage/sessionStorage outside src/app/storage.ts', () => {
    const offenders = list.filter((f) => /\b(localStorage|sessionStorage)\b/.test(readFileSync(f, 'utf8')));
    expect(offenders.map((f) => f.slice(root.length + 1))).toEqual([]);
  });
});
