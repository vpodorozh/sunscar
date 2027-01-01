import { describe, expect, it } from 'vitest';
import { decode, encode, type RunSpec } from '../../src/app/runCode';
import { MUTATOR_IDS, type MutatorId } from '../../src/sim/ids';

const base: RunSpec = { map: 'scar', length: 'skirmish', difficulty: 'veteran', mutators: [], seed: 7 };
const tamper = (code: string, byte: number, value: number): string => {
  const b = Buffer.from(code, 'base64url');
  b[byte] = value;
  return b.toString('base64url');
};

describe('run code', () => {
  it('round-trips every mutator subset up to 3 and the seed edges', () => {
    const subsets: MutatorId[][] = [[]];
    const n = MUTATOR_IDS.length;
    for (let a = 0; a < n; a++) {
      subsets.push([MUTATOR_IDS[a]!]);
      for (let b = a + 1; b < n; b++) {
        subsets.push([MUTATOR_IDS[a]!, MUTATOR_IDS[b]!]);
        for (let c = b + 1; c < n; c++) subsets.push([MUTATOR_IDS[a]!, MUTATOR_IDS[b]!, MUTATOR_IDS[c]!]);
      }
    }
    for (const mutators of subsets) for (const seed of [0, 2 ** 31 - 1, -1]) {
      const spec: RunSpec = { ...base, difficulty: 'scorched', length: 'siege', mutators, seed, target: 48210 };
      const code = encode(spec);
      expect(code).toMatch(/^[A-Za-z0-9_-]{18}$/);
      expect(decode(code)).toEqual(spec);
    }
  });
  it('works without a target', () => {
    expect(encode(base)).toHaveLength(12);
    expect(decode(encode(base))).toEqual(base);
  });
  it('rejects bad input', () => {
    const code = encode({ ...base, target: 1 });
    for (const bad of ['', 'abc', code.slice(0, -1), `${code}A`, `${code.slice(0, -1)}!`]) expect(decode(bad)).toBeNull();
    expect(decode(tamper(code, 0, 2))).toBeNull(); // unknown version
    expect(decode(tamper(code, 1, 9))).toBeNull(); // map index out of range
    expect(decode(tamper(code, 1, 1))).toBeNull(); // reserved, unregistered map
    expect(decode(tamper(code, 2, 3))).toBeNull(); // difficulty
    expect(decode(tamper(code, 2, 8))).toBeNull(); // length
    expect(decode(tamper(code, 4, 0x80))).toBeNull(); // unknown mutator bit
  });
});
