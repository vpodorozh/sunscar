// Typed app event bus (OVERVIEW C-4). The telemetry stream of roadmap 1.7 *is* this bus: counters, feats, portal
// adapter and share subscribe to it. New events are appended only by each phase's step-0 package.
import type { GameConfig, GameState } from '../sim/types';

export type AppEvent =
  | { e: 'app_boot'; firstVisit: boolean }
  | { e: 'run_start'; config: GameConfig; resumed: boolean }
  | { e: 'first_shot' } // first 'fire' or 'cannonFire' sim event of a run
  | { e: 'wave_clear'; wave: number }
  | { e: 'run_end'; won: boolean; state: Readonly<GameState> } // consumers compute score themselves
  | { e: 'retry' }
  | { e: 'setting_changed'; key: string }
  | { e: 'share'; via: 'native' | 'clipboard' }
  | { e: 'screen'; id: string };
// P2-A appends: medal_awarded, feat_unlocked, cores_changed, daily_complete, unlock
// P4-0 appends: gameplay_start, gameplay_stop, happy_moment (portal-facing)

export type AppEventName = AppEvent['e'];
type Handler<K extends AppEventName> = (e: Extract<AppEvent, { e: K }>) => void;

export interface AppBus {
  emit(e: AppEvent): void;
  /** Subscribe to one event kind, or '*' for every event. Returns the unsubscribe function. */
  on<K extends AppEventName>(k: K, fn: Handler<K>): () => void;
  on(k: '*', fn: (e: AppEvent) => void): () => void;
  /** Last RECENT_CAP events, oldest first. */
  recent(): readonly AppEvent[];
}

export const RECENT_CAP = 200;

export function createBus(cap = RECENT_CAP): AppBus {
  const handlers = new Map<string, Set<(e: AppEvent) => void>>();
  const ring: AppEvent[] = [];
  return {
    emit(e) {
      ring.push(e);
      if (ring.length > cap) ring.splice(0, ring.length - cap);
      for (const key of [e.e, '*']) {
        const set = handlers.get(key);
        if (!set) continue;
        for (const fn of [...set]) {
          try { fn(e); } catch (err) { console.error(`[bus] ${e.e} handler failed`, err); }
        }
      }
    },
    on(k: string, fn: (e: never) => void) {
      let set = handlers.get(k);
      if (!set) handlers.set(k, (set = new Set()));
      const h = fn as (e: AppEvent) => void;
      set.add(h);
      return () => { set!.delete(h); };
    },
    recent: () => ring.slice(),
  };
}

/** App-wide singleton. */
export const bus: AppBus = createBus();
