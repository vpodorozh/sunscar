// P2-B runConfig: URL > remembered > default precedence, sanitising, config patch.
import { describe, expect, it } from 'vitest';
import { cleanMutators, resolveRunOptions, sameOptions, toConfigPatch, type RunParams } from '../../src/app/runConfig';
import { DEFAULT_LAST_RUN, type LastRunData } from '../../src/app/slices/lastRun';
import { parseParams } from '../../src/app/params';
import { buildMods } from '../../src/sim/mods';

const none: RunParams = { map: null, length: null, difficulty: null, mutators: [] };
const remembered: LastRunData = { map: 'scar', length: 'siege', difficulty: 'scorched', mutators: ['glass', 'swarm'] };

describe('resolveRunOptions', () => {
  it('nothing given → DEFAULT_LAST_RUN (Skirmish Veteran on The Scar)', () => {
    expect(resolveRunOptions(none, undefined)).toEqual(DEFAULT_LAST_RUN);
    expect(resolveRunOptions(none, null)).toEqual(DEFAULT_LAST_RUN);
  });
  it('remembered slice wins over the default', () => {
    expect(resolveRunOptions(none, remembered)).toEqual({ ...remembered, mutators: ['swarm', 'glass'] }); // MUTATOR_IDS order
  });
  it('URL fields override the remembered slice field by field', () => {
    const p = parseParams('?len=skirmish&diff=recruit', () => 1);
    expect(resolveRunOptions(p, remembered)).toEqual({ map: 'scar', length: 'skirmish', difficulty: 'recruit', mutators: ['swarm', 'glass'] });
    const q = parseParams('?mut=budget', () => 1);
    expect(resolveRunOptions(q, remembered).mutators).toEqual(['budget']);
  });
  it('unregistered map → scar; invalid remembered values → defaults', () => {
    expect(resolveRunOptions({ ...none, map: 'glasspan' }, remembered).map).toBe('glasspan'); // registered (P3-A)
    expect(resolveRunOptions(none, { ...remembered, map: 'glasspan' }, () => false).map).toBe('scar'); // locked
    const junk = { map: 'atlantis', length: 'forever', difficulty: 7, mutators: ['nope', 'swarm', 'swarm'] } as unknown as LastRunData;
    expect(resolveRunOptions(none, junk)).toEqual({ ...DEFAULT_LAST_RUN, mutators: ['swarm'] });
    expect(resolveRunOptions(none, { mutators: 'x' } as unknown as LastRunData).mutators).toEqual([]);
  });
  it('the unlock filter drops locked mutators from both sources', () => {
    const allowed = (id: string) => id !== 'glass';
    expect(resolveRunOptions(none, remembered, allowed).mutators).toEqual(['swarm']);
    expect(resolveRunOptions({ ...none, mutators: ['glass'] }, remembered, allowed).mutators).toEqual([]);
  });
});

describe('toConfigPatch / helpers', () => {
  it('patch carries the four fields and builds the expected mods', () => {
    const o: LastRunData = { map: 'scar', length: 'skirmish', difficulty: 'scorched', mutators: ['budget'] };
    const p = toConfigPatch(o);
    expect(p).toEqual(o);
    expect(p.mutators).not.toBe(o.mutators);
    const m = buildMods({ seed: 1, ...p });
    expect(m.padLimit).toBe(10);
    expect(m.finalWave).toBeLessThan(20);
  });
  it('cleanMutators and sameOptions', () => {
    expect(cleanMutators(['overclock', 'swarm', 1, 'x'])).toEqual(['swarm', 'overclock']);
    expect(cleanMutators(null)).toEqual([]);
    expect(sameOptions(remembered, { ...remembered, mutators: [...remembered.mutators] })).toBe(true);
    expect(sameOptions(remembered, { ...remembered, mutators: ['glass'] })).toBe(false);
  });
});
