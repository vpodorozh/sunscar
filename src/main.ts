// Bootstrap: parse params → create sim → create presentation → install debug hook → start loop.
import * as THREE from 'three';
import { installDebugHook, installErrorCapture, type PerfInfo } from './app/debugHook';
import { Game } from './app/game';
import { installInput, updateInput } from './app/input';
import { parseParams } from './app/params';
import { QualityLadder } from './app/quality';
import { createAudio, type AudioView } from './audio';
import { HitStop } from './fx/hitstop';
import { Juice } from './fx/juice';
import { Trauma } from './fx/shake';
import { CameraRig } from './render/camera';
import { EnemyViews } from './render/enemyViews';
import { Overlays } from './render/overlays';
import { C } from './render/palette';
import { ProjectileViews } from './render/projectileViews';
import { createRenderer } from './render/renderer';
import { TurretViews } from './render/turretViews';
import { FOG_CLEAR, FOG_COLOR, FOG_STORM, FOG_STORM_COLOR, buildWorld } from './render/world';
import { CANNON_LEVELS, ORBITAL } from './sim/data/abilities';
import { TURRETS } from './sim/data/turrets';
import { effectiveRange, turretStats } from './sim/turrets';
import { Hud } from './ui/hud';

const errors = installErrorCapture();
const params = parseParams(window.location.search);
const game = new Game(params);

const canvas = document.getElementById('game') as HTMLCanvasElement;
const gfx = createRenderer(canvas, { nofx: params.nofx });
const { renderer } = gfx;
renderer.info.autoReset = false;
const rig = new CameraRig();
const world = buildWorld();
const scene = world.scene;
const turretViews = new TurretViews(scene);
const enemyViews = new EnemyViews(scene);
const projectileViews = new ProjectileViews(scene);
const overlays = new Overlays(scene);
const trauma = new Trauma();
const hitstop = new HitStop();
if (params.nofx) { trauma.scale = 0; hitstop.enabled = false; }
const audio = createAudio({ disabled: params.mute });
const hudRoot = document.getElementById('hud')!;
const juice = new Juice({
  scene, enemies: enemyViews, turrets: turretViews, fortress: world.fortress, rig, post: gfx.post, trauma, hitstop,
  hudRoot, nofx: params.nofx, speed: () => game.loop.speed,
});
const quality = new QualityLadder({
  get pixelRatio() { return gfx.pixelRatio; },
  setPixelRatio: (n) => gfx.setPixelRatio(n),
  setShadows: (on) => gfx.setShadows(on, scene),
  setBloom: (on) => gfx.setBloom(on),
});

gfx.resize(rig.camera);
window.addEventListener('resize', () => gfx.resize(rig.camera));
rig.apply();

// hit-stop gates the sim; slow-mo scales it
game.loop.frozen = () => hitstop.frozen;

const startGame = () => { audio.resume(); game.start(); };
const toggleMute = () => { game.ui.muted = !game.ui.muted; audio.setMuted(game.ui.muted); };
audio.setMuted(game.ui.muted);
// any first gesture unlocks audio
const unlock = () => audio.resume();
window.addEventListener('pointerdown', unlock, { capture: true });
window.addEventListener('keydown', unlock, { capture: true });

const input = installInput(canvas, game, rig, { toggleMute });
const hud = new Hud(hudRoot, document.getElementById('overlay')!, game, {
  toggleMute,
  start: startGame,
  turretScreen: (padId) => {
    const p = game.state.pads[padId]!;
    return rig.worldToScreen(p.x, 2, p.z);
  },
  project: (x, y, z, out) => rig.project(x, y, z, out),
  ui: (kind) => audio.ui(kind),
});
game.onResult = (a, r) => hud.onResult(a, r);
game.onRestart = () => {
  turretViews.clear(); enemyViews.clear(); projectileViews.clear(); juice.clear(); hitstop.reset(); audio.reset(); hud.reset();
  trauma.trauma = 0;
};

// perf tracking
let fps = 60;
let frameMs = 16;
const perf = (): PerfInfo => ({
  fps: Math.round(fps * 10) / 10,
  frameMs: Math.round(frameMs * 100) / 100,
  simMs: Math.round(game.simMs * 100) / 100,
  drawCalls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  particles: juice.active,
});
const hook = installDebugHook(game, errors, (x, y, z) => rig.worldToScreen(x, y, z), perf);
(window as unknown as { __quality: QualityLadder; __rig: CameraRig }).__quality = quality;
(window as unknown as { __rig: CameraRig }).__rig = rig;

if (params.autostart) game.start();

const padCol = new THREE.Color();
const padMat = new THREE.Matrix4();
const padKey: string[] = [];
function syncPads(time: number): void {
  const ui = game.ui;
  const s = game.state;
  let dirty = false;
  const armed = ui.armed !== null;
  for (const pad of s.pads) {
    const empty = pad.turretId === null;
    const hot = pad.id === ui.hoverPad || pad.id === ui.selectedPad;
    const pulse = armed && empty ? Math.floor(time * 4) % 2 : 0;
    const key = `${hot}|${pad.id === ui.selectedPad}|${empty}|${pulse}`;
    if (padKey[pad.id] === key) continue;
    padKey[pad.id] = key;
    dirty = true;
    world.pads.setColorAt(pad.id, padCol.setHex(pad.id === ui.selectedPad ? 0x4a6a78 : hot ? 0x6a5a48 : C.padIdle));
    const rim = pad.id === ui.selectedPad ? 0x7fe6ff : hot ? C.padHover : armed && empty ? (pulse ? 0x7fe6ff : C.padHover) : empty ? C.soliteOrange : 0x3a2a1c;
    world.padRims.setColorAt(pad.id, padCol.setHex(rim).multiplyScalar(empty || hot ? 1.6 : 0.6));
    const sc = empty || hot ? 1 : 0.96;
    world.padRims.setMatrixAt(pad.id, padMat.makeScale(sc, 1, sc).setPosition(pad.x, 0.34, pad.z));
  }
  if (dirty) {
    world.pads.instanceColor!.needsUpdate = true;
    world.padRims.instanceColor!.needsUpdate = true;
    world.padRims.instanceMatrix.needsUpdate = true;
  }
}

const audioView: AudioView = { state: game.state, panOf: (x, z) => rig.panOf(x, z), speed: 1 };
const shakeOut = { yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, z: 0 };
const stormTarget = new THREE.Color();
let last = performance.now();
let cannonYaw = -Math.PI / 2;
let stormK = 0;

function frame(now: number): void {
  const realDt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const t0 = performance.now();
  const time = now / 1000;

  hitstop.update(realDt);
  game.loop.timeScale = hitstop.timeScale;
  updateInput(input, game, rig, realDt);
  const events = game.frame(realDt);
  const s = game.state;

  for (const e of events) if (e.t === 'cannonFire') cannonYaw = Math.atan2(e.tx - 50, e.tz - 0);
  juice.handle(events, s);
  hud.handle(events);
  audioView.state = s;
  audioView.speed = game.loop.speed;
  audio.handle(events, audioView);
  audio.update(realDt, audioView);

  // state-synced views
  const overcharge = s.abilities.overcharge.activeT > 0;
  turretViews.sync(s, realDt, time, overcharge);
  enemyViews.sync(s, realDt, time, rig.yaw);
  projectileViews.sync(s);
  overlays.sync(s, (id) => {
    const t = s.turrets.find((x) => x.id === id);
    return t ? effectiveRange(s, t) : 0;
  }, time);

  // pads, range ring, ghost, reticles
  const ui = game.ui;
  syncPads(time);
  const sel = game.focusTurret();
  const previewPad = ui.armed !== null ? ui.hoverPad ?? ui.selectedPad : null;
  if (sel) {
    const st = turretStats(sel);
    overlays.setRange(sel.x, sel.z, effectiveRange(s, sel), st.minRange ?? 0);
    turretViews.setGhost(null);
  } else if (previewPad !== null && ui.armed && s.pads[previewPad]!.turretId === null) {
    const p = s.pads[previewPad]!;
    const st = TURRETS[ui.armed].levels[0];
    overlays.setRange(p.x, p.z, st.range * (s.storm ? 0.85 : 1), st.minRange ?? 0);
    turretViews.setGhost(ui.armed, p.x, p.z, time);
  } else {
    overlays.setRange(0, 0, null);
    turretViews.setGhost(null);
  }
  const g = input.ground;
  const playing = s.phase === 'playing' || s.phase === 'countdown';
  if (ui.targeting === 'orbital' && g) overlays.setOrbital(g.x, g.z, ORBITAL.radius);
  else overlays.setOrbital(0, 0, null);
  if (g && playing && ui.targeting === null && ui.armed === null && ui.hoverPad === null) {
    const lv = CANNON_LEVELS[s.abilities.cannon.level - 1]!;
    overlays.setCannon(g.x, g.z, lv.splash, 1 - s.abilities.cannon.cd / lv.cooldown);
  } else overlays.setCannon(0, 0, null, 1);
  canvas.style.cursor = ui.targeting || (g && playing && ui.hoverPad === null) ? 'crosshair' : ui.hoverPad !== null ? 'pointer' : 'default';

  // fortress main gun tracks the last shot
  const gun = world.fortress.gunYaw;
  let d = cannonYaw - gun.rotation.y;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  gun.rotation.y += d * Math.min(1, realDt * 12);

  // storm: fog + sun + streaks, lerped over ~3 s
  stormK += ((s.storm ? 1 : 0) - stormK) * Math.min(1, realDt / 3 * 3);
  world.fog.density = FOG_CLEAR + (FOG_STORM - FOG_CLEAR) * stormK;
  stormTarget.copy(FOG_COLOR).lerp(FOG_STORM_COLOR, stormK);
  world.fog.color.copy(stormTarget);
  (scene.background as THREE.Color).copy(stormTarget);
  world.sun.intensity = 3.0 - stormK * 1.3;
  (world.sky.material as THREE.ShaderMaterial).uniforms.uStorm!.value = stormK;
  world.weather.update(realDt, time, rig.focus, s.storm);

  juice.update(realDt, s, time);
  trauma.update(realDt);
  rig.setShake(trauma.sample(time, shakeOut));
  rig.update(realDt);
  renderer.info.reset();
  gfx.render(scene, rig.camera);

  frameMs = frameMs * 0.9 + (performance.now() - t0) * 0.1;
  if (realDt > 0) fps = fps * 0.95 + (1 / realDt) * 0.05;
  if (!params.nofx && !document.hidden && !game.loop.paused) quality.sample(realDt);
  const dbg = params.debug
    ? `FPS ${fps.toFixed(0)}  FRAME ${frameMs.toFixed(2)}ms  SIM ${game.simMs.toFixed(2)}ms\nCALLS ${renderer.info.render.calls}  TRIS ${renderer.info.render.triangles}\nENEMIES ${s.enemies.length}  FX ${juice.active}  Q${quality.level}  DPR ${gfx.pixelRatio}`
    : undefined;
  hud.update(realDt, dbg);
  if (!hook.ready) hook.ready = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
