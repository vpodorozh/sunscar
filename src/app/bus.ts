// Typed app event bus (OVERVIEW C-4). The telemetry stream of roadmap 1.7 *is* this bus: counters, feats, portal
// adapter and share subscribe to it. New events are appended only by each phase's step-0 package.
import type { DifficultyId, GameConfig, GameState, LengthId, MapId, MissionId } from '../sim/types';
import type { InputMode } from './inputMode';

export type AppEvent =
  | { e: 'app_boot'; firstVisit: boolean }
  | { e: 'run_start'; config: GameConfig; resumed: boolean }
  | { e: 'first_shot' } // first 'fire' or 'cannonFire' sim event of a run
  | { e: 'wave_clear'; wave: number }
  | { e: 'run_end'; won: boolean; state: Readonly<GameState> } // consumers compute score themselves
  | { e: 'retry' }
  | { e: 'setting_changed'; key: string }
  | { e: 'share'; via: 'native' | 'clipboard' }
  | { e: 'screen'; id: string }
  // ── P2-A (phase 2 contracts; payload producers: P2-B medals, P2-C feats/arsenal, P2-D daily) ──
  | { e: 'medal_awarded'; cell: MedalCell; medal: Medal }
  | { e: 'feat_unlocked'; id: string }
  | { e: 'cores_changed'; delta: number; total: number; reason: CoresReason }
  | { e: 'daily_complete'; day: string; score: number } // day = 'YYYY-MM-DD' (UTC)
  | { e: 'unlock'; id: string } // id = unlockable id (mutator / perk slot / cosmetic / phase-3 content)
  // ── P4-0 (portal-facing; producer: P4-A features/portal.ts) ──
  | { e: 'gameplay_start' }
  | { e: 'gameplay_stop' }
  | { e: 'happy_moment' }
  // ── ST-0 (Steam phase; producer: src/app/inputMode.ts) ──
  | { e: 'input_mode'; mode: InputMode }
  // ── CAMPAIGN P0 (producer: features/campaign.ts) ──
  /** A mission run ended (not autoplay, not a replay): its stars (0 on a loss); `first` = first win of that mission. */
  | { e: 'mission_end'; id: MissionId; stars: 0 | 1 | 2 | 3; first: boolean }
  /** Mission 9 won for the first time (the completion reward was just granted). Emitted once per profile. */
  | { e: 'campaign_complete' };

/** Medal grid cell key: `${map}:${length}:${difficulty}` (P2-B `medals` slice). */
export type MedalCell = `${MapId}:${LengthId}:${DifficultyId}`;
export type Medal = 'win' | 'flawless';
/** Why the Cores balance moved (P2-C ledger; P2-D pays 'daily' through grantCores). */
export type CoresReason = 'run' | 'medal' | 'feat' | 'daily' | 'operation' | 'purchase' | 'test' | 'campaign';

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
