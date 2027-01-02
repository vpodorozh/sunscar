// Bootstrap: parse params → create sim → create presentation → install debug hook → start loop.
import * as THREE from 'three';
import { bus } from './app/bus';
import { installDebugHook, installErrorCapture, type PerfInfo } from './app/debugHook';
import { PRESETS, detectDevice, readDeviceEnv } from './app/device';
import { Game } from './app/game';
import { createFeatureHooks, initFeatures, type AppContext } from './app/features';
import { installInput, updateInput } from './app/input';
import { createInputMode, installInputModeDom } from './app/inputMode';
import { parseParams } from './app/params';
import { flags, profile } from './app/profile';
import { QualityLadder } from './app/quality';
import { createSettings } from './app/settings';
import { localeSlice } from './app/slices/locale';
import { createAudio, type AudioView } from './audio';
import { HitStop } from './fx/hitstop';
import { Juice } from './fx/juice';
import { Trauma } from './fx/shake';
import { CameraRig, DEFAULT_DIST, NO_INSETS, type Insets } from './render/camera';
import { EnemyViews } from './render/enemyViews';
import { Overlays } from './render/overlays';
import { PadStates } from './render/padStates';
import { ProjectileViews } from './render/projectileViews';
import { createRenderer } from './render/renderer';
import { TurretViews } from './render/turretViews';
import { FOG_CLEAR, FOG_COLOR, FOG_STORM, FOG_STORM_COLOR, buildWorld } from './render/world';
import { cannonCooldown, orbitalRadius } from './sim/abilities';
import { STORM_RANGE_MULT } from './sim/constants';
import { CANNON_LEVELS } from './sim/data/abilities';
import { TURRETS } from './sim/data/turrets';
import { mapOf, stormCoversPad } from './sim/map';
import { effectiveRange, turretStats } from './sim/turrets';
import { Hud } from './ui/hud';
import { loadCatalog, resolveLocale, setLocale } from './ui/i18n';

const errors = installErrorCapture();
const params = parseParams(window.location.search);
const settings = createSettings(profile, matchMedia('(prefers-reduced-motion: reduce)').matches);
// before any UI is built: every label reads the active locale while it is constructed (P4-E)
const localePref = localeSlice(profile).get();
const locale = resolveLocale(localePref.pref, localePref.portal, navigator.languages);
await loadCatalog(locale); // non-English catalogues are lazy chunks (1.1.0)
setLocale(locale);
const game = new Game(params);

const canvas = document.getElementById('game') as HTMLCanvasElement;
const gfx = createRenderer(canvas, { nofx: params.nofx });
const { renderer } = gfx;
renderer.info.autoReset = false;

// device tier + quality preset (MOBILE §A4), before the first frame
const savedQuality = settings.get().quality;
const device = detectDevice(readDeviceEnv(renderer.getContext()), {
  quality: params.quality ?? (savedQuality === 'auto' ? null : savedQuality),
  touch: params.touch,
});
const preset = PRESETS[device.tier];
const html = document.documentElement;
html.dataset.quality = device.tier;
// ST-0: 'kbm' | 'pad' | 'touch' on <html data-input> + bus 'input_mode' (STEAM.md §3.1)
const inputMode = createInputMode(device.touch ? 'touch' : 'kbm', { root: html, bus });
installInputModeDom(inputMode, window);
gfx.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.maxDpr));
if (!preset.bloom) gfx.setBloom(false);
if (!preset.grain) gfx.setGrain(false);

const rig = new CameraRig();
rig.setMap(mapOf(game.state));
const world = buildWorld(mapOf(game.state), { shadowMapSize: preset.shadowMapSize, flora: preset.flora, lowQuality: device.tier === 'mobile-low', reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches });
const scene = world.scene;
if (!preset.shadows) gfx.setShadows(false, scene);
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
  budget: {
    sparks: preset.sparks, smoke: preset.smoke, debris: preset.debris, wrecks: preset.wrecks,
    lights: preset.lights, numbers: preset.numbers, chroma: preset.grain,
  },
});
const quality = new QualityLadder({
  get pixelRatio() { return gfx.pixelRatio; },
  get shadows() { return gfx.shadows; },
  get bloom() { return gfx.bloom; },
  setPixelRatio: (n) => gfx.setPixelRatio(Math.max(1, n)),
  setShadows: (on) => gfx.setShadows(on, scene),
  setBloom: (on) => gfx.setBloom(on),
  setParticleScale: (k) => juice.setParticleScale(k),
}, preset.ladderMs);

// ---- layout: viewport size + HUD insets (C2) → renderer size + camera framing (MOBILE §A3) ----
const readInsets = (): Insets => {
  const probe = document.getElementById('hud-insets');
  if (!probe) return NO_INSETS;
  const cs = getComputedStyle(probe);
  const n = (v: string) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
  return { top: n(cs.paddingTop), right: n(cs.paddingRight), bottom: n(cs.paddingBottom), left: n(cs.paddingLeft) };
};
const layout = () => {
  gfx.resize(rig.camera);
  rig.frame(window.innerWidth, window.innerHeight, readInsets());
  rig.apply();
};
let layoutQueued = false;
const scheduleLayout = () => {
  if (layoutQueued) return;
  layoutQueued = true;
  requestAnimationFrame(() => { layoutQueued = false; layout(); });
};
layout();
window.addEventListener('resize', scheduleLayout);
window.addEventListener('orientationchange', scheduleLayout);
window.visualViewport?.addEventListener('resize', scheduleLayout);
window.addEventListener('sunscar:layout', scheduleLayout);
window.addEventListener('sunscar:camera-reset', () => {
  rig.frame(window.innerWidth, window.innerHeight, readInsets());
  rig.reset();
});

// hit-stop gates the sim; slow-mo scales it
game.loop.frozen = () => hitstop.frozen;

const startGame = () => { audio.resume(); game.start(); };
const toggleMute = () => { game.ui.muted = !game.ui.muted; audio.setMuted(game.ui.muted); if (!game.ui.muted) audio.resume(); };
audio.setMuted(game.ui.muted);
// Audio unlock (MOBILE §A5): iOS only counts touchend / pointerup / click / keydown as activation. The listeners
// stay registered: resume() is a no-op while running, and retries after an iOS interruption.
const unlock = () => { if (!document.hidden) audio.resume(); };
for (const t of ['pointerdown', 'touchend', 'pointerup', 'click', 'keydown']) window.addEventListener(t, unlock, { capture: true });

const input = installInput(canvas, game, rig, {
  toggleMute,
  forceTouch: params.touch,
  touch: device.touch,
  onInputKind: (touch) => inputMode.set(touch ? 'touch' : 'kbm'),
});
const overlay = document.getElementById('overlay')!;
const hud = new Hud(hudRoot, overlay, game, {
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
const pads = new PadStates(world, game);
/** Swap the map-dependent world (terrain, props, pads, fortress placement, camera hull) for the current run's map. */
const rebuildWorld = () => {
  const map = mapOf(game.state);
  world.setMap(map);
  pads.onMapChanged();
  rig.setMap(map);
  rig.frame(window.innerWidth, window.innerHeight, readInsets());
  rig.reset();
  rig.apply();
};
game.onRestart = () => {
  turretViews.clear(); enemyViews.clear(); projectileViews.clear(); juice.clear(); hitstop.reset(); audio.reset(); hud.reset();
  trauma.trauma = 0;
  if (mapOf(game.state).key !== world.mapKey) rebuildWorld(); // PHASE2 §A.2: a new run on another map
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
const hook = installDebugHook(game, errors, (x, y, z) => rig.worldToScreen(x, y, z), perf, {
  device: { touch: device.touch, tier: device.tier },
  camera: () => rig.state,
  telemetry: () => bus.recent(),
  profile: () => profile.snapshot(),
  writable: params.test || params.debug,
});
if (params.test || params.debug) {
  (window as unknown as { __quality: QualityLadder; __rig: CameraRig }).__quality = quality;
  (window as unknown as { __rig: CameraRig }).__rig = rig;
  // P2-A render smoke: force the map rebuild path and read GPU geometry count (tests/e2e/p2-a-map.spec.ts)
  (window as unknown as { __world: { rebuild(): void; geometries(): number; mapId(): string; mapKey(): string } }).__world = {
    rebuild: rebuildWorld,
    geometries: () => renderer.info.memory.geometries,
    mapId: () => world.mapId,
    mapKey: () => world.mapKey, // P4-F: 'gen:<seed>' for generated maps
  };
}

// ── features: init ── (src/app/features/*.ts, OVERVIEW C-1; no other package edits main.ts in phase 1)
const features = createFeatureHooks(errors);
const ctx: AppContext = {
  game, bus, profile, settings, params, device, audio, juice, trauma, hitstop, gfx, rig, pads,
  screens: hud.screens, hud, hudRoot, overlay, errors, input, inputMode,
  onFrame: features.onFrame, onSimEvents: features.onSimEvents,
};
initFeatures(ctx);
bus.emit({ e: 'app_boot', firstVisit: flags.get().firstVisit });
if (flags.get().firstVisit) flags.update((f) => { f.firstVisit = false; });

if (params.autostart) game.start();

const audioView: AudioView = { state: game.state, panOf: (x, z) => rig.panOf(x, z), speed: 1 };
const shakeOut = { yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, z: 0 };
const stormTarget = new THREE.Color();
let last = performance.now();
let cannonYaw = -Math.PI / 2;
let stormK = 0;
let contextLost = false;

// ---- lifecycle (MOBILE §A6) ----
const pauseForBackground = () => {
  input.reset();
  audio.suspend();
  const ph = game.state.phase;
  if (!params.autoplay && (ph === 'playing' || ph === 'countdown')) game.pause(true);
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseForBackground();
  else { last = performance.now(); audio.wake(); }
});
window.addEventListener('pagehide', pauseForBackground);
window.addEventListener('pageshow', () => { last = performance.now(); if (!document.hidden) audio.wake(); });
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  contextLost = true;
  pauseForBackground();
});
canvas.addEventListener('webglcontextrestored', () => { contextLost = false; last = performance.now(); });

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

  const runMap = mapOf(s);
  for (const e of events) {
    if (e.t === 'cannonFire') cannonYaw = Math.atan2(e.tx - runMap.cannonMuzzle.x, e.tz - runMap.cannonMuzzle.z) - runMap.fortress.yaw;
  }
  juice.handle(events, s);
  hud.handle(events);
  audioView.state = s;
  audioView.speed = game.loop.speed;
  audioView.paused = game.loop.paused;
  audio.handle(events, audioView);
  // ── features: onSimEvents ──
  features.runSimEvents(events, s);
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
  pads.sync(time);
  const sel = game.focusTurret();
  const previewPad = ui.armed !== null ? ui.hoverPad ?? ui.selectedPad : null;
  if (sel) {
    const st = turretStats(sel);
    overlays.setRange(sel.x, sel.z, effectiveRange(s, sel), st.minRange ?? 0);
    turretViews.setGhost(null);
  } else if (previewPad !== null && ui.armed && s.pads[previewPad]!.turretId === null) {
    const p = s.pads[previewPad]!;
    const st = TURRETS[ui.armed].levels[0];
    overlays.setRange(p.x, p.z, st.range * (stormCoversPad(s, previewPad) ? STORM_RANGE_MULT : 1) * s.mods.turretRangeMult, st.minRange ?? 0);
    turretViews.setGhost(ui.armed, p.x, p.z, time);
  } else {
    overlays.setRange(0, 0, null);
    turretViews.setGhost(null);
  }
  const g = input.ground;
  const playing = s.phase === 'playing' || s.phase === 'countdown';
  if (ui.targeting === 'orbital' && g) overlays.setOrbital(g.x, g.z, orbitalRadius(s));
  else overlays.setOrbital(0, 0, null);
  if (g && playing && s.mods.cannonEnabled && ui.targeting === null && ui.armed === null && ui.hoverPad === null) {
    const lv = CANNON_LEVELS[s.abilities.cannon.level - 1]!;
    overlays.setCannon(g.x, g.z, lv.splash, 1 - s.abilities.cannon.cd / cannonCooldown(s));
  } else overlays.setCannon(0, 0, null, 1);
  if (!input.touch) canvas.style.cursor = ui.targeting || (g && playing && ui.hoverPad === null) ? 'crosshair' : ui.hoverPad !== null ? 'pointer' : 'default';

  // fortress main gun tracks the last shot
  const gun = world.fortress.gunYaw;
  let d = cannonYaw - gun.rotation.y;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  gun.rotation.y += d * Math.min(1, realDt * 12);

  // storm: fog + sun + streaks, lerped over ~3 s
  stormK += ((s.storm ? 1 : 0) - stormK) * Math.min(1, realDt / 3 * 3);
  // pull-back (portrait) thins the fog so the far lane is not washed out
  const fogK = Math.min(1, Math.max(0.5, DEFAULT_DIST / rig.distance));
  world.fog.density = (FOG_CLEAR + (FOG_STORM - FOG_CLEAR) * stormK) * fogK;
  stormTarget.copy(FOG_COLOR).lerp(FOG_STORM_COLOR, stormK);
  world.fog.color.copy(stormTarget);
  (scene.background as THREE.Color).copy(stormTarget);
  world.sun.intensity = world.sunIntensity - stormK * 1.3;
  (world.sky.material as THREE.ShaderMaterial).uniforms.uStorm!.value = stormK;
  world.weather.update(realDt, time, rig.focus, s.storm, world.stormArea(s.stormSide)); // P3-A: one-sided storms
  world.update(s, realDt, time); // MAPS2: wind, water, map mechanic view, lightning

  juice.update(realDt, s, time);
  trauma.update(realDt);
  rig.setShake(trauma.sample(time, shakeOut));
  rig.update(realDt);
  renderer.info.reset();
  if (!contextLost) gfx.render(scene, rig.camera);

  frameMs = frameMs * 0.9 + (performance.now() - t0) * 0.1;
  if (realDt > 0) fps = fps * 0.95 + (1 / realDt) * 0.05;
  if (!params.nofx && !document.hidden && !game.loop.paused) quality.sample(realDt);
  const dbg = params.debug
    ? `FPS ${fps.toFixed(0)}  FRAME ${frameMs.toFixed(2)}ms  SIM ${game.simMs.toFixed(2)}ms\nCALLS ${renderer.info.render.calls}  TRIS ${renderer.info.render.triangles}\nENEMIES ${s.enemies.length}  FX ${juice.active}  Q${quality.level}  DPR ${gfx.pixelRatio}`
    : undefined;
  hud.update(realDt, dbg);
  // ── features: onFrame ──
  features.runFrame(realDt);
  if (!hook.ready) hook.ready = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
