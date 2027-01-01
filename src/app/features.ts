// Feature registry (OVERVIEW C-1). Every file `src/app/features/<id>.ts` default-exports a Feature and is picked up
// automatically — packages add features without touching main.ts:
//
//   import type { Feature } from '../features';
//   export default { id: 'bests', order: 100, init(ctx) { ctx.bus.on('run_end', …); } } satisfies Feature;
//
// Rules for feature modules:
// - Do nothing at module evaluation (no DOM, no window, no slice definitions): everything happens in init(ctx).
//   (Unit tests import this registry in Node, which evaluates every feature module.)
// - init runs once, after the Hud is built and before the first frame, in ascending `order ?? 100`, then id.
// - A throwing init or callback is caught and reported to `__game.errors`; it never kills boot. A callback that
//   throws is unregistered.
import type { AudioSystem } from '../audio';
import type { HitStop } from '../fx/hitstop';
import type { Juice } from '../fx/juice';
import type { Trauma } from '../fx/shake';
import type { CameraRig } from '../render/camera';
import type { PadStates } from '../render/padStates';
import type { RendererBundle } from '../render/renderer';
import type { GameEvent, GameState } from '../sim/types';
import type { Hud } from '../ui/hud';
import type { Screens } from '../ui/screens';
import type { AppBus } from './bus';
import type { DeviceInfo } from './device';
import type { Game } from './game';
import type { InputState } from './input';
import type { InputModeStore } from './inputMode';
import type { Params } from './params';
import type { Profile } from './profile';
import type { SettingsStore } from './settings';

export type Gfx = RendererBundle;
export type FrameCallback = (realDt: number) => void;
export type SimEventsCallback = (events: readonly GameEvent[], s: GameState) => void;

export interface AppContext {
  game: Game; bus: AppBus; profile: Profile; settings: SettingsStore; params: Params; device: DeviceInfo;
  audio: AudioSystem; juice: Juice; trauma: Trauma; hitstop: HitStop; gfx: Gfx; rig: CameraRig; pads: PadStates;
  screens: Screens; hud: Hud; hudRoot: HTMLElement; overlay: HTMLElement;
  /** ST-0: pointer / keyboard state (ground point under the cursor, `dispatch(action)` for the pad). */
  input: InputState;
  /** ST-0: last-used device ('kbm' | 'pad' | 'touch'), mirrored to `<html data-input>`. */
  inputMode: InputModeStore;
  /** Shared with `__game.errors` (e2e asserts it stays empty). */
  errors: string[];
  /** Every frame, after hud.update. */
  onFrame(cb: FrameCallback): void;
  /** Once per frame with that frame's sim events (possibly empty), after juice/hud/audio have handled them. */
  onSimEvents(cb: SimEventsCallback): void;
}

export interface Feature { id: string; order?: number; init(ctx: AppContext): void }

export type FeatureModules = Record<string, { default?: Feature }>;

/** Callback lists behind ctx.onFrame / ctx.onSimEvents; main.ts calls run*() at the marked places in frame(). */
export interface FeatureHooks {
  onFrame(cb: FrameCallback): void;
  onSimEvents(cb: SimEventsCallback): void;
  runFrame(realDt: number): void;
  runSimEvents(events: readonly GameEvent[], s: GameState): void;
}

export function createFeatureHooks(errors: string[]): FeatureHooks {
  const frame: FrameCallback[] = [];
  const sim: SimEventsCallback[] = [];
  const run = <A extends unknown[]>(list: ((...a: A) => void)[], kind: string, args: A) => {
    for (let i = 0; i < list.length; i++) {
      try { list[i]!(...args); } catch (err) {
        errors.push(`feature ${kind} callback: ${err instanceof Error ? err.message : String(err)}`);
        console.error(err);
        list.splice(i--, 1);
      }
    }
  };
  return {
    onFrame: (cb) => { frame.push(cb); },
    onSimEvents: (cb) => { sim.push(cb); },
    runFrame: (dt) => run(frame, 'onFrame', [dt]),
    runSimEvents: (ev, s) => run(sim, 'onSimEvents', [ev, s]),
  };
}

/** Sorted feature list from a module map (order ?? 100, then id). Modules without a valid default are skipped. */
export function collectFeatures(modules: FeatureModules): Feature[] {
  return Object.values(modules)
    .map((m) => m.default)
    .filter((f): f is Feature => !!f && typeof f.id === 'string' && typeof f.init === 'function')
    .sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

let initialised = false;

/** Call exactly once from main.ts. `modules` is injectable for tests; default: every `./features/*.ts`. */
export function initFeatures(ctx: AppContext, modules?: FeatureModules): string[] {
  const list = collectFeatures(modules ?? (import.meta.glob('./features/*.ts', { eager: true }) as FeatureModules));
  if (!modules) {
    if (initialised) throw new Error('initFeatures called twice');
    initialised = true;
  }
  const ran: string[] = [];
  for (const f of list) {
    try {
      f.init(ctx);
      ran.push(f.id);
    } catch (err) {
      ctx.errors.push(`feature ${f.id} init: ${err instanceof Error ? err.message : String(err)}`);
      console.error(err);
    }
  }
  return ran;
}
