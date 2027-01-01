// Telemetry-lite (roadmap 1.7, PHASE1 P1-D): local counters in the profile plus a hook for external sinks.
// The event stream is the app bus (OVERVIEW C-4); nothing here leaves the device unless a sink is added.
import type { AppBus, AppEvent } from './bus';
import type { Profile } from './profile';

export interface ExternalSink { name: string; send(e: AppEvent): void } // portal SDK / analytics implement later (4.1)

const external: ExternalSink[] = [];

export function addSink(s: ExternalSink): void { external.push(s); }

export type FunnelStep = 'boot' | 'start' | 'first_shot' | 'wave_clear' | 'run_end' | 'retry';
const FUNNEL: readonly FunnelStep[] = ['boot', 'start', 'first_shot', 'wave_clear', 'run_end', 'retry'];
const FIRST_SHOT_KEEP = 10;

export interface Counters {
  runs: number; wins: number; retries: number; secondsPlayed: number; daysPlayed: number;
  lastPlayedDay: string | null; // 'YYYY-MM-DD' UTC, set in app layer
  firstShotMs: number[]; // last 10 click-to-first-shot durations
  funnel: FunnelStep; // furthest step ever reached
}

export interface CounterSink extends ExternalSink {
  counters(): Readonly<Counters>;
  /** Add time spent in a running, unpaused run. */
  addPlayTime(seconds: number): void;
}

const defaults = (): Counters => ({
  runs: 0, wins: 0, retries: 0, secondsPlayed: 0, daysPlayed: 0, lastPlayedDay: null, firstShotMs: [], funnel: 'boot',
});

/** Fill invalid or missing fields (a parsable but damaged stored value must not break counting). */
function sanitize(v: unknown): Counters {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0);
  return {
    runs: n(o.runs), wins: n(o.wins), retries: n(o.retries),
    secondsPlayed: n(o.secondsPlayed), daysPlayed: n(o.daysPlayed),
    lastPlayedDay: typeof o.lastPlayedDay === 'string' ? o.lastPlayedDay : null,
    firstShotMs: Array.isArray(o.firstShotMs) ? o.firstShotMs.filter((x): x is number => typeof x === 'number').slice(-FIRST_SHOT_KEEP) : [],
    funnel: FUNNEL.includes(o.funnel as FunnelStep) ? (o.funnel as FunnelStep) : 'boot',
  };
}

/** Defines the `counters` slice: call once per profile. `now` is epoch milliseconds. */
export function createCounterSink(profile: Profile, now: () => number): CounterSink {
  const slice = profile.defineSlice<Counters>({ key: 'counters', version: 1, defaults });
  let startedAt: number | null = null;

  const update = (fn: (c: Counters) => void) => slice.update((d) => {
    Object.assign(d, sanitize(d));
    fn(d);
  });
  const markDay = (c: Counters) => {
    const day = new Date(now()).toISOString().slice(0, 10);
    if (c.lastPlayedDay === day) return;
    c.lastPlayedDay = day;
    c.daysPlayed++;
  };
  const reach = (c: Counters, step: FunnelStep) => {
    if (FUNNEL.indexOf(step) > FUNNEL.indexOf(c.funnel)) c.funnel = step;
  };

  return {
    name: 'counters',
    counters: () => sanitize(slice.get()),
    addPlayTime(seconds) {
      if (!(seconds > 0)) return;
      update((c) => {
        markDay(c);
        c.secondsPlayed = Math.round((c.secondsPlayed + seconds) * 10) / 10;
      });
    },
    send(e) {
      switch (e.e) {
        case 'run_start':
          // a resumed run was already counted, and its first shot is long gone
          startedAt = e.resumed ? null : now();
          update((c) => { if (!e.resumed) c.runs++; markDay(c); reach(c, 'start'); });
          break;
        case 'first_shot': {
          const ms = startedAt === null ? null : Math.max(0, Math.round(now() - startedAt));
          startedAt = null;
          update((c) => {
            if (ms !== null) c.firstShotMs = [...c.firstShotMs, ms].slice(-FIRST_SHOT_KEEP);
            reach(c, 'first_shot');
          });
          break;
        }
        case 'wave_clear': update((c) => reach(c, 'wave_clear')); break;
        case 'run_end': update((c) => { if (e.won) c.wins++; reach(c, 'run_end'); }); break;
        case 'retry': update((c) => { c.retries++; reach(c, 'retry'); }); break;
      }
    },
  };
}

/** Forward every bus event to the counter sink and the registered external sinks. Returns the unsubscribe function. */
export function connectTelemetry(bus: AppBus, counter: ExternalSink): () => void {
  return bus.on('*', (e) => {
    for (const sink of [counter, ...external]) {
      try { sink.send(e); } catch (err) { console.warn(`[telemetry] sink '${sink.name}' failed`, err); }
    }
  });
}
