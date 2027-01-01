import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

const FORBIDDEN: [string, RegExp][] = [
  ['three import', /from\s+['"]three/],
  ['window', /\bwindow\b/],
  ['document', /\bdocument\b/],
  ['Math.random', /Math\.random/],
  ['Date', /\bDate\b/],
  ['performance', /\bperformance\b/],
];

describe('sim purity', () => {
  const list = files(join(__dirname, '../../src/sim'));
  it('finds sim files', () => expect(list.length).toBeGreaterThan(10));
  for (const f of list) {
    it(`${f.split('src/sim/')[1]} is pure`, () => {
      const src = readFileSync(f, 'utf8');
      for (const [name, re] of FORBIDDEN) expect(re.test(src), `${name} in ${f}`).toBe(false);
    });
  }
});
