// window.__game (PLAN §3.2).
import type { Branch, Result, Snapshot, TargetMode, TurretType } from '../sim/types';
import type { Game } from './game';

export interface PerfInfo { fps: number; frameMs: number; simMs: number; drawCalls: number; triangles: number; particles: number }

export interface DebugHook {
  ready: boolean;
  errors: string[];
  getState(): Snapshot;
  start(): Result; pause(on: boolean): void; setSpeed(n: number): void;
  advance(seconds: number): Snapshot;
  placeTurret(padId: number, type: TurretType): Result;
  upgradeTurret(turretId: number): Result; chooseBranch(turretId: number, b: Branch): Result;
  sellTurret(turretId: number): Result; setTargetMode(turretId: number, m: TargetMode): Result;
  callNextWave(): Result; upgradeCannon(): Result;
  fireCannon(x: number, z: number): Result; castOrbital(x: number, z: number): Result; castOvercharge(): Result;
  padScreenPos(padId: number): { x: number; y: number };
  worldToScreen(x: number, z: number): { x: number; y: number };
  perf(): PerfInfo;
  /** MOBILE C7 */
  device: { touch: boolean; tier: string };
  camera(): { yaw: number; distance: number; focusX: number; focusZ: number };
}

export interface DebugExtras {
  device: { touch: boolean; tier: string };
  camera(): { yaw: number; distance: number; focusX: number; focusZ: number };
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

export function installDebugHook(
  game: Game,
  errors: string[],
  worldToScreen: (x: number, y: number, z: number) => { x: number; y: number },
  perf: () => PerfInfo,
  extras: DebugExtras = { device: { touch: false, tier: 'desktop' }, camera: () => ({ yaw: 0, distance: 0, focusX: 0, focusZ: 0 }) },
): DebugHook {
  const hook: DebugHook = {
    ready: false,
    errors,
    getState: () => game.snapshot(),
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
    padScreenPos: (id) => {
      const p = game.state.pads[id];
      return p ? worldToScreen(p.x, 0.35, p.z) : { x: -1, y: -1 };
    },
    worldToScreen: (x, z) => worldToScreen(x, 0, z),
    perf,
    device: extras.device,
    camera: extras.camera,
  };
  window.__game = hook;
  return hook;
}
