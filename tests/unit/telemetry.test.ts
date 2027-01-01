import { describe, expect, it } from 'vitest';
import { createBus } from '../../src/app/bus';
import { createProfile } from '../../src/app/profile';
import { addSink, connectTelemetry, createCounterSink } from '../../src/app/telemetry';
import type { GameState } from '../../src/sim/types';
import { MemoryStorage, installStorage } from './fakeStorage';

const DAY = 86_400_000;
let keys = 0;

function setup() {
  installStorage(new MemoryStorage());
  const clock = { t: Date.UTC(2027, 0, 1, 12) };
  const storageKey = `test.telemetry.${++keys}`; // storage.ts keeps a memory copy across tests
  const profile = createProfile({ bus: createBus(), storageKey });
  const sink = createCounterSink(profile, () => clock.t);
  return { clock, profile, sink, storageKey };
}
const start = (resumed = false) => ({ e: 'run_start', config: { seed: 1 }, resumed }) as const;
const end = (won: boolean) => ({ e: 'run_end', won, state: {} as GameState }) as const;

describe('counter sink', () => {
  it('counts runs, wins, retries and first-shot time', () => {
    const { clock, sink } = setup();
    sink.send(start());
    clock.t += 3200;
    sink.send({ e: 'first_shot' });
    sink.send(end(true));
    sink.send({ e: 'retry' });
    sink.send(start());
    sink.send(end(false));
    sink.addPlayTime(5.25);
    expect(sink.counters()).toMatchObject({ runs: 2, wins: 1, retries: 1, secondsPlayed: 5.3, firstShotMs: [3200] });
  });

  it('a resumed run is not a new run and has no first-shot time', () => {
    const { sink } = setup();
    sink.send(start(true));
    sink.send({ e: 'first_shot' });
    expect(sink.counters()).toMatchObject({ runs: 0, firstShotMs: [] });
  });

  it('keeps the last 10 first-shot durations', () => {
    const { clock, sink } = setup();
    for (let i = 1; i <= 12; i++) {
      sink.send(start());
      clock.t += i;
      sink.send({ e: 'first_shot' });
    }
    expect(sink.counters().firstShotMs).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('counts a day once per UTC date', () => {
    const { clock, sink } = setup();
    sink.send(start());
    sink.send(start());
    expect(sink.counters()).toMatchObject({ daysPlayed: 1, lastPlayedDay: '2027-01-01' });
    clock.t += DAY;
    sink.addPlayTime(1);
    expect(sink.counters()).toMatchObject({ daysPlayed: 2, lastPlayedDay: '2027-01-02' });
  });

  it('funnel only moves forward', () => {
    const { sink } = setup();
    expect(sink.counters().funnel).toBe('boot');
    sink.send(start());
    sink.send({ e: 'wave_clear', wave: 1 });
    sink.send({ e: 'first_shot' });
    sink.send(start());
    expect(sink.counters().funnel).toBe('wave_clear');
  });

  it('survives a reload', () => {
    const { profile, sink, storageKey } = setup();
    sink.send(start());
    profile.flush();
    const again = createCounterSink(createProfile({ bus: createBus(), storageKey }), () => 0);
    expect(again.counters().runs).toBe(1);
  });
});

describe('connectTelemetry', () => {
  it('external sinks receive everything, and a throwing one breaks nothing', () => {
    const bus = createBus();
    const { sink } = setup();
    const seen: string[] = [];
    addSink({ name: 'broken', send: () => { throw new Error('x'); } });
    addSink({ name: 'spy', send: (e) => seen.push(e.e) });
    const off = connectTelemetry(bus, sink);
    bus.emit({ e: 'app_boot', firstVisit: true });
    bus.emit(start());
    bus.emit({ e: 'screen', id: 'x' });
    off();
    bus.emit({ e: 'retry' });
    expect(seen).toEqual(['app_boot', 'run_start', 'screen']);
    expect(sink.counters().runs).toBe(1);
  });
});
