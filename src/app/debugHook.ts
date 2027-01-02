// window.__game (PLAN §3.2, OVERVIEW C-8). Read methods are always installed; write methods (anything that changes
// the game) only with `?test` or `?debug` (portal hygiene, roadmap 1.6). All e2e boot URLs carry `&test`
// (tests/e2e/helpers.ts).
import type { FortTrack } from '../sim/data/fortress';
import { ENEMIES } from '../sim/data/enemies';
import { spawnEnemy } from '../sim/enemies';
import { mapOf } from '../sim/map';
import type { Branch, EnemyType, LaneId, Result, Snapshot, TargetMode, TurretType } from '../sim/types';
import type { AppEvent } from './bus';
import type { CampaignData } from './slices/campaign';
import type { Game } from './game';
import type { PadSnapshot } from './pad/types';
import { setVirtualPad } from './pad/virtual';

export interface PerfInfo { fps: number; frameMs: number; simMs: number; drawCalls: number; triangles: number; particles: number }

/** Always present. */
export interface DebugReadHook {
  ready: boolean;
  errors: string[];
  getState(): Snapshot;
  padScreenPos(padId: number): { x: number; y: number };
  worldToScreen(x: number, z: number): { x: number; y: number };
  perf(): PerfInfo;
  /** MOBILE C7 */
  device: { touch: boolean; tier: string };
  camera(): { yaw: number; distance: number; focusX: number; focusZ: number };
  /** App bus ring buffer (last 200 events). `run_end.state` is omitted to keep the payload small. */
  telemetry(): AppEvent[];
  /** Read-only deep copy of the profile document: { v: 1, slices: { [key]: { v, d } } }. */
  profile(): unknown;
  /** Frame-loop state: the effective slow-mo scale (hit-stop × Gauntlet draft), speed and pause. Lets e2e assert on
   *  the loop instead of wall-clock sim progress (software rendering can drop to a few frames per second). */
  loopInfo(): { timeScale: number; speed: number; paused: boolean };
}

/** Present only with `?test` or `?debug`. */
export interface DebugWriteHook {
  start(): Result; pause(on: boolean): void; setSpeed(n: number): void;
  advance(seconds: number): Snapshot;
  placeTurret(padId: number, type: TurretType): Result;
  upgradeTurret(turretId: number): Result; chooseBranch(turretId: number, b: Branch): Result;
  sellTurret(turretId: number): Result; setTargetMode(turretId: number, m: TargetMode): Result;
  callNextWave(): Result; upgradeCannon(): Result;
  fireCannon(x: number, z: number): Result; castOrbital(x: number, z: number): Result; castOvercharge(): Result;
  /** MAPS2: the map's player action (Nightbloom gate: 0). */
  mapAction(id: number): Result;
  /** P3-D: pick boon `id` from the open Gauntlet draft (getState().draft.options). */
  chooseBoon(id: string): Result;
  /** fort: Fortress Works commands and panel (FORTRESS §4.6). */
  forge(): Result; fortify(track: FortTrack): Result; fireFlash(): Result; openFortress(on: boolean): void;
  /** P3-F perf sweep: spawn `count` enemies of `type` into the current wave on `lane` (default: every ground lane in turn). */
  spawn(type: EnemyType, count: number, lane?: LaneId): number;
  /** Store capture (scripts/capture-steam.ts): where the live boss stands (a Colossus first, then a Leviathan). */
  bossAt(): { type: string; x: number; z: number } | null;
  /** ST-0: set the virtual pad's raw input (null = disconnect). Read once per frame by ST-B's pad feature. */
  pad(state: PadSnapshot | null): void;
  /**
   * CAMPAIGN §5.3: read the `campaign` slice, or merge `patch` into it first (sanitized). Installed by
   * features/campaign.ts through addDebugMethods.
   */
  campaign(patch?: Partial<CampaignData>): CampaignData;
}

/** Declared with the write half for e2e convenience; at runtime the write half exists only when gated in. */
export type DebugHook = DebugReadHook & DebugWriteHook;

/** Write methods installed later by features (gated like the rest of the write half). */
let lateWrites: Partial<DebugWriteHook> = {};
let installed: { hook: DebugReadHook; writable: boolean } | null = null;

/**
 * CAMPAIGN P0: a feature adds write methods (e.g. `campaign`) to `window.__game`. Installed only with `?test` /
 * `?debug`, like every write method; a call before installDebugHook is remembered and applied when it runs.
 */
export function addDebugMethods(methods: Partial<DebugWriteHook>): void {
  lateWrites = { ...lateWrites, ...methods };
  if (installed?.writable) Object.assign(installed.hook, methods);
}

export interface DebugExtras {
  device: { touch: boolean; tier: string };
  camera(): { yaw: number; distance: number; focusX: number; focusZ: number };
  telemetry(): readonly AppEvent[];
  profile(): unknown;
  /** `params.test || params.debug`. */
  writable: boolean;
}

declare global {
  interface Window { __game: DebugHook }
}

export function installErrorCapture(): string[] {
  const errors: string[] = [];
  window.addEventListener('error', (e) => errors.push(String(e.message || e.error || 'error')));
  window.addEventListener('unhandledrejection', (e) => errors.push(String((e.reason && e.reason.message) || e.reason || 'unhandledrejection')));
  return errors;
}

const NO_EXTRAS: DebugExtras = {
  device: { touch: false, tier: 'desktop' },
  camera: () => ({ yaw: 0, distance: 0, focusX: 0, focusZ: 0 }),
  telemetry: () => [],
  profile: () => null,
  writable: false,
};

export function installDebugHook(
  game: Game,
  errors: string[],
  worldToScreen: (x: number, y: number, z: number) => { x: number; y: number },
  perf: () => PerfInfo,
  extras: DebugExtras = NO_EXTRAS,
): DebugReadHook {
  const read: DebugReadHook = {
    ready: false,
    errors,
    getState: () => game.snapshot(),
    padScreenPos: (id) => {
      const p = game.state.pads[id];
      return p ? worldToScreen(p.x, 0.35, p.z) : { x: -1, y: -1 };
    },
    worldToScreen: (x, z) => worldToScreen(x, 0, z),
    perf,
    device: extras.device,
    camera: extras.camera,
    telemetry: () => extras.telemetry().map((e) => (e.e === 'run_end' ? ({ e: 'run_end', won: e.won } as unknown as AppEvent) : e)),
    profile: extras.profile,
    loopInfo: () => ({ timeScale: game.loop.timeScale, speed: game.loop.speed, paused: game.loop.paused }),
  };
  if (extras.writable) {
    const write: DebugWriteHook = {
      start: () => game.start(),
      pause: (on) => game.pause(on),
      setSpeed: (n) => game.setSpeed(n),
      advance: (s) => game.advance(s),
      placeTurret: (p, t) => game.placeTurret(p, t),
      upgradeTurret: (id) => game.upgradeTurret(id),
      chooseBranch: (id, b) => game.chooseBranch(id, b),
      sellTurret: (id) => game.sellTurret(id),
      setTargetMode: (id, m) => game.setTargetMode(id, m),
      callNextWave: () => game.callNextWave(),
      upgradeCannon: () => game.upgradeCannon(),
      fireCannon: (x, z) => game.fireCannon(x, z),
      castOrbital: (x, z) => game.castOrbital(x, z),
      castOvercharge: () => game.castOvercharge(),
      mapAction: (id) => game.mapAction(id),
      chooseBoon: (id) => game.chooseBoon(id),
      forge: () => game.forge(),
      fortify: (t) => game.fortify(t),
      fireFlash: () => game.fireFlash(),
      openFortress: (on) => { game.ui.fortOpen = on; if (on) { game.ui.selectedPad = null; game.ui.armed = null; game.ui.targeting = null; } },
      bossAt: () => {
        const en = game.state.enemies;
        const b = en.find((e) => e.type === 'colossus' && e.hp > 0) ?? en.find((e) => e.type === 'leviathan' && e.hp > 0);
        return b ? { type: b.type, x: b.x, z: b.z } : null;
      },
      spawn: (type, count, lane) => {
        const s = game.state;
        if (!Object.hasOwn(ENEMIES, type)) return 0;
        const lanes = lane ? [lane] : ENEMIES[type].flying ? mapOf(s).airLanes : mapOf(s).groundLanes;
        const w = Math.max(1, s.wave);
        for (let i = 0; i < count; i++) spawnEnemy(s, type, lanes[i % lanes.length]!, w, 1, 20 + (i >> 1) * 1.5); // a little way down the lane, inside the defences
        return count;
      },
      pad: (state) => setVirtualPad(state),
      campaign: () => { throw new Error('campaign(): features/campaign.ts not installed'); },
    };
    Object.assign(read, write, lateWrites);
  }
  installed = { hook: read, writable: extras.writable };
  window.__game = read as DebugHook;
  return read;
}
