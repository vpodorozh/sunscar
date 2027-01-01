import { describe, expect, it } from 'vitest';
import { RECENT_CAP, createBus, type AppEvent } from '../../src/app/bus';

describe('app bus', () => {
  it('delivers typed events to their subscribers only', () => {
    const bus = createBus();
    const waves: number[] = [];
    const retries: string[] = [];
    bus.on('wave_clear', (e) => waves.push(e.wave));
    bus.on('retry', (e) => retries.push(e.e));
    bus.emit({ e: 'wave_clear', wave: 3 });
    bus.emit({ e: 'retry' });
    expect(waves).toEqual([3]);
    expect(retries).toEqual(['retry']);
  });

  it("'*' receives everything", () => {
    const bus = createBus();
    const all: AppEvent['e'][] = [];
    bus.on('*', (e) => all.push(e.e));
    bus.emit({ e: 'first_shot' });
    bus.emit({ e: 'screen', id: 'x' });
    expect(all).toEqual(['first_shot', 'screen']);
  });

  it('unsubscribe stops delivery', () => {
    const bus = createBus();
    let n = 0;
    const off = bus.on('first_shot', () => n++);
    bus.emit({ e: 'first_shot' });
    off();
    bus.emit({ e: 'first_shot' });
    expect(n).toBe(1);
  });

  it('a throwing handler does not stop the others', () => {
    const bus = createBus();
    let n = 0;
    const err = console.error;
    console.error = () => {};
    bus.on('retry', () => { throw new Error('boom'); });
    bus.on('retry', () => n++);
    bus.emit({ e: 'retry' });
    console.error = err;
    expect(n).toBe(1);
  });

  it('keeps a ring buffer of the last RECENT_CAP events', () => {
    const bus = createBus();
    for (let i = 0; i < RECENT_CAP + 50; i++) bus.emit({ e: 'wave_clear', wave: i });
    const r = bus.recent();
    expect(r).toHaveLength(RECENT_CAP);
    expect(r[0]).toEqual({ e: 'wave_clear', wave: 50 });
    expect(r[RECENT_CAP - 1]).toEqual({ e: 'wave_clear', wave: RECENT_CAP + 49 });
  });
});
