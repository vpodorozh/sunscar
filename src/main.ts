// Bootstrap: parse params → create sim → create presentation → install debug hook → start loop.
import * as THREE from 'three';
import { installDebugHook, installErrorCapture, type PerfInfo } from './app/debugHook';
import { Game } from './app/game';
import { installInput, updateInput } from './app/input';
import { parseParams } from './app/params';
import { CameraRig } from './render/camera';
import { EnemyViews } from './render/enemyViews';
import { FxLite } from './render/fxLite';
import { Overlays } from './render/overlays';
import { ProjectileViews } from './render/projectileViews';
import { createRenderer } from './render/renderer';
import { TurretViews } from './render/turretViews';
import { buildWorld } from './render/world';
import { C } from './render/palette';
import { TURRETS } from './sim/data/turrets';
import { ORBITAL } from './sim/data/abilities';
import { effectiveRange, turretStats } from './sim/turrets';
import { Hud } from './ui/hud';

const errors = installErrorCapture();
const params = parseParams(window.location.search);
const game = new Game(params);

const canvas = document.getElementById('game') as HTMLCanvasElement;
const { renderer, resize } = createRenderer(canvas);
const rig = new CameraRig();
const world = buildWorld();
const scene = world.scene;
const turretViews = new TurretViews(scene);
const enemyViews = new EnemyViews(scene);
const projectileViews = new ProjectileViews(scene);
const fx = new FxLite(scene, enemyViews.lastPos);
const overlays = new Overlays(scene);

resize(rig.camera);
window.addEventListener('resize', () => resize(rig.camera));
rig.apply();

const toggleMute = () => { game.ui.muted = !game.ui.muted; };
const input = installInput(canvas, game, rig, { toggleMute });
const hud = new Hud(document.getElementById('hud')!, document.getElementById('overlay')!, game, {
  toggleMute,
  turretScreen: (padId) => {
    const p = game.state.pads[padId]!;
    return rig.worldToScreen(p.x, 2, p.z);
  },
});
game.onResult = (a, r) => hud.onResult(a, r);
game.onRestart = () => { turretViews.clear(); enemyViews.clear(); fx.clear(); };

// perf tracking
let fps = 60;
let frameMs = 16;
const perf = (): PerfInfo => ({
  fps: Math.round(fps * 10) / 10,
  frameMs: Math.round(frameMs * 100) / 100,
  simMs: Math.round(game.simMs * 100) / 100,
  drawCalls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  particles: fx.active,
});
const hook = installDebugHook(game, errors, (x, y, z) => rig.worldToScreen(x, y, z), perf);

if (params.autostart) game.start();

const padCol = new THREE.Color();
const padMat = new THREE.Matrix4();
const padKey: string[] = [];
function syncPads(): void {
  const ui = game.ui;
  const s = game.state;
  let dirty = false;
  for (const pad of s.pads) {
    const hot = pad.id === ui.hoverPad || pad.id === ui.selectedPad;
    const key = `${hot}|${pad.id === ui.selectedPad}|${pad.turretId === null}`;
    if (padKey[pad.id] === key) continue;
    padKey[pad.id] = key;
    dirty = true;
    world.pads.setColorAt(pad.id, padCol.setHex(pad.id === ui.selectedPad ? 0x7fe6ff : hot ? C.padHover : C.padIdle));
    const scale = pad.turretId === null ? 1 : 0;
    world.padRims.setMatrixAt(pad.id, padMat.makeScale(scale, scale, scale).setPosition(pad.x, 0.37, pad.z));
  }
  if (dirty) {
    world.pads.instanceColor!.needsUpdate = true;
    world.padRims.instanceMatrix.needsUpdate = true;
  }
}

let last = performance.now();
let cannonYaw = -Math.PI / 2;

function frame(now: number): void {
  const realDt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const t0 = performance.now();

  updateInput(input, game, rig, realDt);
  const events = game.frame(realDt);
  const s = game.state;

  // event-driven presentation
  for (const e of events) {
    if (e.t === 'hit') enemyViews.onHit(e.id);
    else if (e.t === 'fire') turretViews.kick(e.turretId);
    else if (e.t === 'cannonFire') cannonYaw = Math.atan2(e.tx - 50, e.tz - 0);
  }
  fx.handle(events, s);
  hud.handle(events);

  // state-synced views
  const time = now / 1000;
  turretViews.sync(s, realDt, time);
  enemyViews.sync(s, realDt, time, rig.yaw);
  projectileViews.sync(s);
  fx.update(realDt, s, time);
  overlays.sync(s, (id) => {
    const t = s.turrets.find((x) => x.id === id);
    return t ? effectiveRange(s, t) : 0;
  });

  // pads + range ring + reticle
  const ui = game.ui;
  syncPads();
  const sel = game.selectedTurret() ?? game.focusTurret();
  const previewPad = ui.armed !== null ? ui.hoverPad ?? ui.selectedPad : null;
  if (sel) {
    const st = turretStats(sel);
    overlays.setRange(sel.x, sel.z, effectiveRange(s, sel), st.minRange ?? 0);
  } else if (previewPad !== null && ui.armed && s.pads[previewPad]!.turretId === null) {
    const p = s.pads[previewPad]!;
    const st = TURRETS[ui.armed].levels[0];
    overlays.setRange(p.x, p.z, st.range * (s.storm ? 0.85 : 1), st.minRange ?? 0);
  } else overlays.setRange(0, 0, null);
  if (ui.targeting === 'orbital' && input.ground) overlays.setReticle(input.ground.x, input.ground.z, ORBITAL.radius);
  else overlays.setReticle(0, 0, null);

  // cannon head
  let d = cannonYaw - world.cannonHead.rotation.y;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  world.cannonHead.rotation.y += d * Math.min(1, realDt * 12);

  // storm fog
  const targetFog = s.storm ? 0.012 : 0.0045;
  world.fog.density += (targetFog - world.fog.density) * Math.min(1, realDt / 3 * 3);

  rig.update(realDt);
  renderer.render(scene, rig.camera);

  frameMs = frameMs * 0.9 + (performance.now() - t0) * 0.1;
  if (realDt > 0) fps = fps * 0.95 + (1 / realDt) * 0.05;
  const dbg = params.debug
    ? `fps ${fps.toFixed(0)}  frame ${frameMs.toFixed(2)}ms  sim ${game.simMs.toFixed(2)}ms\ncalls ${renderer.info.render.calls}  tris ${renderer.info.render.triangles}\nenemies ${s.enemies.length}  fx ${fx.active}`
    : undefined;
  hud.update(realDt, dbg);
  if (!hook.ready) hook.ready = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
