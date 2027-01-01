import { describe, expect, it } from 'vitest';
import { collectFeatures, createFeatureHooks, initFeatures, type AppContext, type Feature, type FeatureModules } from '../../src/app/features';

const ctxWith = (errors: string[]) => ({ errors } as unknown as AppContext);

describe('feature registry', () => {
  it('initialises by order (default 100), then id', () => {
    const calls: string[] = [];
    const f = (id: string, order?: number): { default: Feature } => ({ default: { id, order, init: () => { calls.push(id); } } });
    const modules: FeatureModules = {
      './features/z.ts': f('z'), './features/a.ts': f('a'), './features/late.ts': f('late', 900), './features/early.ts': f('early', 10),
      './features/empty.ts': {},
    };
    expect(initFeatures(ctxWith([]), modules)).toEqual(['early', 'a', 'z', 'late']);
    expect(calls).toEqual(['early', 'a', 'z', 'late']);
  });

  it('a throwing init is reported and does not stop the others', () => {
    const errors: string[] = [];
    const orig = console.error;
    console.error = () => {};
    const ran = initFeatures(ctxWith(errors), {
      a: { default: { id: 'a', init: () => { throw new Error('boom'); } } },
      b: { default: { id: 'b', init: () => {} } },
    });
    console.error = orig;
    expect(ran).toEqual(['b']);
    expect(errors).toEqual(['feature a init: boom']);
  });

  it('frame and sim-event callbacks run in registration order; a throwing callback is dropped', () => {
    const errors: string[] = [];
    const h = createFeatureHooks(errors);
    const log: string[] = [];
    h.onFrame((dt) => log.push(`f1:${dt}`));
    h.onFrame(() => { throw new Error('bad'); });
    h.onFrame(() => log.push('f3'));
    h.onSimEvents((ev) => log.push(`s:${ev.length}`));
    const orig = console.error;
    console.error = () => {};
    h.runFrame(0.5);
    h.runFrame(0.25);
    console.error = orig;
    h.runSimEvents([], {} as never);
    expect(log).toEqual(['f1:0.5', 'f3', 'f1:0.25', 'f3', 's:0']);
    expect(errors).toHaveLength(1);
  });

  it('every shipped feature module has a valid default export', () => {
    const list = collectFeatures(import.meta.glob('../../src/app/features/*.ts', { eager: true }) as FeatureModules);
    expect(list.map((f) => f.id)).toContain('profile-io');
    expect(new Set(list.map((f) => f.id)).size).toBe(list.length);
  });
});
