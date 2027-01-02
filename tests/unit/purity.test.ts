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

// MAPS2 §1.2 + CAMPAIGN §4.3 import rules (they keep the ESM graph acyclic): mechanics/* and sim/mission.ts may import
// only the listed modules; enemies / damage / turrets never import mechanics/*.
describe('sim import rules', () => {
  const simDir = join(__dirname, '../../src/sim');
  const imports = (f: string) => [...readFileSync(f, 'utf8').matchAll(/^import\s+(?:type\s+)?[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]!);
  const MECH_OK = new Set(['../types', '../events', '../map', '../path', '../math', '../data/enemies', '../enemies', '../boss', '../economy']);
  for (const f of files(join(simDir, 'mechanics'))) {
    it(`mechanics/${f.split('mechanics/')[1]} imports only allowed modules`, () => {
      for (const p of imports(f)) if (!p.startsWith('./')) expect(MECH_OK.has(p), `${p} in ${f}`).toBe(true);
    });
  }
  it('mission.ts imports only data/missions, data/mutators, data/enemies, fortress, waves and types', () => {
    const ok = new Set(['./types', './data/missions', './data/mutators', './data/enemies', './fortress', './waves']);
    for (const p of imports(join(simDir, 'mission.ts'))) expect(ok.has(p), p).toBe(true);
  });
  it('enemies / damage / turrets never import mechanics or mission', () => {
    for (const f of ['enemies.ts', 'damage.ts', 'turrets.ts']) for (const p of imports(join(simDir, f))) expect(/mechanics|mission/.test(p), `${p} in ${f}`).toBe(false);
  });
});
