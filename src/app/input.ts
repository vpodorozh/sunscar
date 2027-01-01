// Mouse/keyboard → picking → commands, plus camera controls. Touch goes through the gesture recognizer
// (MOBILE §A1): touch acts on release, mouse acts on press.
import { PAD_PICK_RADIUS } from '../sim/constants';
import { mapOf } from '../sim/map';
import { turretForHotkey } from './buildBar';
import type { CameraRig } from '../render/camera';
import type { Game } from './game';
import { GestureRecognizer, type GestureHandler } from './gestures';
import { onMapAction } from './mechPick';

export type KeyAction =
  | 'forward' | 'back' | 'left' | 'right'
  | 'build1' | 'build2' | 'build3' | 'build4' | 'build5' | 'build6' | 'build7' | 'build8'
  | 'upgrade' | 'branchA' | 'branchB' | 'sell' | 'target' | 'orbital' | 'overcharge'
  | 'next' | 'speed' | 'pause' | 'cancel' | 'mute' | 'home'
  | 'gate' // MAPS2 map action
  | 'fort' | 'flash'; // fort: Fortress Works panel / Green Flash (FORTRESS §4.6)

/** Physical keys (KeyboardEvent.code), so AZERTY / Dvorak keep the same positions. */
const KEYMAP: Record<string, KeyAction> = {
  KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right',
  ArrowUp: 'forward', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right',
  Digit1: 'build1', Digit2: 'build2', Digit3: 'build3', Digit4: 'build4', Digit5: 'build5', Digit6: 'build6', Digit7: 'build7', Digit8: 'build8',
  Numpad1: 'build1', Numpad2: 'build2', Numpad3: 'build3', Numpad4: 'build4', Numpad5: 'build5', Numpad6: 'build6', Numpad7: 'build7', Numpad8: 'build8',
  KeyU: 'upgrade', KeyZ: 'branchA', KeyC: 'branchB', KeyX: 'sell', KeyT: 'target', KeyQ: 'orbital', KeyE: 'overcharge',
  Space: 'next', KeyF: 'speed', KeyP: 'pause', Escape: 'cancel', KeyM: 'mute', Home: 'home',
  KeyG: 'gate',
  KeyB: 'fort', KeyR: 'flash', // fort:
};

const PAN_ACTIONS: ReadonlySet<KeyAction> = new Set<KeyAction>(['forward', 'back', 'left', 'right']);

/** Action for a key event. `key` is only used for digits when `code` is empty (some mobile keyboards). */
export function keyAction(code: string, key: string): KeyAction | null {
  if (code) return Object.hasOwn(KEYMAP, code) ? KEYMAP[code]! : null;
  return /^[1-8]$/.test(key) ? (`build${key}` as KeyAction) : null;
}

/** Keys typed into form controls never reach the game shortcuts. */
function isFormTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.isContentEditable || t.matches('input, textarea, select'));
}

export interface InputState {
  mouseX: number;
  mouseY: number;
  ground: { x: number; z: number } | null;
  firing: boolean;
  keys: Set<string>;
  /** Last pointer was touch (or `?touch=1`). */
  touch: boolean;
  /** Touch path wants a live ground point under the finger (hold-fire / orbital aim). */
  touchTrack: boolean;
  gestures: GestureRecognizer | null;
  /** Run a discrete action through the keyboard path (`dispatchAction` bound to this game, rig and mute toggle). */
  dispatch(action: KeyAction): void;
  /** Drop all pointers, stop firing (page hidden / context lost). */
  reset(): void;
}

/** Minimum touch pick radius in CSS px (MOBILE §A1). */
export const TOUCH_PICK_PX = 28;

/** Screen-space pad pick for touch: nearest pad within max(projected PAD_PICK_RADIUS, 28 px). */
export function pickPadScreen(game: Game, rig: CameraRig, sx: number, sy: number): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  const c = { x: 0, y: 0 };
  const e = { x: 0, y: 0 };
  for (const p of game.state.pads) {
    if (!rig.project(p.x, 0.35, p.z, c)) continue;
    const d = Math.hypot(c.x - sx, c.y - sy);
    if (d >= bestD) continue;
    rig.project(p.x + PAD_PICK_RADIUS, 0.35, p.z, e);
    let r = Math.hypot(e.x - c.x, e.y - c.y);
    rig.project(p.x, 0.35, p.z + PAD_PICK_RADIUS, e);
    r = Math.max(r, Math.hypot(e.x - c.x, e.y - c.y), TOUCH_PICK_PX);
    if (d <= r) { bestD = d; best = p.id; }
  }
  return best;
}

export function pickPad(game: Game, x: number, z: number): number | null {
  let best: number | null = null;
  let bestD = PAD_PICK_RADIUS;
  for (const p of game.state.pads) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d <= bestD) { bestD = d; best = p.id; }
  }
  return best;
}

/** Margin (world units) around MapDef.fortress that still counts as a click on the fortress. */
export const FORT_PICK_MARGIN = 2;

/** fort: is a ground point on the fortress model (its footprint grown by FORT_PICK_MARGIN)? */
export function inFortress(game: Pick<Game, 'state'>, x: number, z: number): boolean {
  const f = mapOf(game.state).fortress;
  const m = FORT_PICK_MARGIN;
  return x >= f.min.x - m && x <= f.max.x + m && z >= f.min.z - m && z <= f.max.z + m;
}

/** fort: open the Fortress Works panel (closes the turret panel, drops an armed card / targeting). */
export function openFortress(game: Pick<Game, 'ui'>, on = true): void {
  const ui = game.ui;
  ui.fortOpen = on;
  if (on) { ui.selectedPad = null; ui.branchPrompt = false; ui.armed = null; ui.targeting = null; }
}

export interface InputOptions {
  toggleMute(): void;
  /** Treat primary-button mouse/pen pointers as touch (`?touch=1`). */
  forceTouch?: boolean;
  /** Initial input kind (from `pointer: coarse`). */
  touch?: boolean;
  /** Called whenever the input kind changes (drives `<html data-input>`). */
  onInputKind?(touch: boolean): void;
}

export function installInput(canvas: HTMLCanvasElement, game: Game, rig: CameraRig, hooks: InputOptions): InputState {
  let rmb: { x: number; moved: number } | null = null;
  let mmb: { x: number; y: number } | null = null;
  const ui = game.ui;
  const st: InputState = {
    mouseX: 0, mouseY: 0, ground: null, firing: false, keys: new Set(),
    touch: !!hooks.touch || !!hooks.forceTouch, touchTrack: false, gestures: null,
    dispatch: () => {},
    reset: () => {
      st.firing = false;
      st.touchTrack = false;
      rmb = null; mmb = null;
      gestures.cancel();
      for (const id of captured) { try { canvas.releasePointerCapture(id); } catch { /* ignore */ } }
      captured.clear();
    },
  };
  const captured = new Set<number>();
  const setKind = (touch: boolean) => {
    if (st.touch === touch) return;
    st.touch = touch;
    hooks.onInputKind?.(touch);
  };
  const isTouch = (e: PointerEvent) => e.pointerType === 'touch' || (!!hooks.forceTouch && e.button <= 0);

  // ---- touch path ----
  const setFinger = (x: number, y: number) => { st.mouseX = x; st.mouseY = y; };
  const handler: GestureHandler = {
    tap(x, y) {
      setFinger(x, y);
      const g = rig.screenToGround(x, y);
      if (ui.armed === null && ui.targeting === null && onMapAction(game.state, g)) { game.mapAction(0); return; } // MAPS2: tap the doors
      const pad = pickPadScreen(game, rig, x, y);
      if (pad !== null) {
        const hasTurret = game.state.pads[pad]!.turretId !== null;
        if (!hasTurret && ui.armed) {
          game.placeTurret(pad, ui.armed);
          ui.armed = null;
        }
        ui.selectedPad = pad;
        ui.branchPrompt = false;
        ui.fortOpen = false; // fort:
        return;
      }
      ui.selectedPad = null;
      ui.branchPrompt = false;
      if (g && ui.armed === null && inFortress(game, g.x, g.z)) { openFortress(game); return; } // fort: a tap on the fortress never fires
      if (g && ui.armed === null) game.fireCannon(g.x, g.z);
    },
    pan(px, py, x, y) {
      const a = rig.screenToGround(px, py);
      const b = rig.screenToGround(x, y);
      if (!a || !b) return;
      rig.panWorld(a.x - b.x, a.z - b.z);
      rig.apply();
    },
    holdStart(x, y) {
      setFinger(x, y);
      st.touchTrack = true;
      st.ground = rig.screenToGround(x, y);
      st.firing = true;
      if (st.ground && game.state.abilities.cannon.cd <= 0) game.fireCannon(st.ground.x, st.ground.z);
    },
    holdMove(x, y) { setFinger(x, y); },
    holdEnd() { st.firing = false; st.touchTrack = false; },
    aimMove(x, y) { setFinger(x, y); st.touchTrack = true; },
    aimEnd(x, y, commit) {
      st.touchTrack = false;
      if (!commit || ui.targeting !== 'orbital') return;
      const g = rig.screenToGround(x, y);
      if (g) game.castOrbital(g.x, g.z);
      ui.targeting = null;
    },
    transform(pcx, pcy, cx, cy, scale, rotation) {
      if (scale > 0 && Math.abs(scale - 1) > 1e-4) rig.zoomBy(1 / scale, true);
      if (rotation) rig.rotate(rotation);
      rig.apply();
      const a = rig.screenToGround(pcx, pcy);
      const b = rig.screenToGround(cx, cy);
      if (a && b) { rig.panWorld(a.x - b.x, a.z - b.z); rig.apply(); }
    },
  };
  const gestures = new GestureRecognizer(handler);
  st.gestures = gestures;
  const clearHover = () => {
    if (gestures.active > 0) return;
    ui.hoverPad = null;
    st.ground = null;
    st.touchTrack = false;
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (!isTouch(e)) return;
    setKind(true);
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    captured.add(e.pointerId);
    ui.hoverPad = null;
    const gp = rig.screenToGround(e.clientX, e.clientY);
    const onPad = pickPadScreen(game, rig, e.clientX, e.clientY) !== null || (!!gp && inFortress(game, gp.x, gp.z)); // fort: no hold-fire on the fortress
    gestures.down(e.pointerId, e.clientX, e.clientY, e.timeStamp || performance.now(), {
      aim: ui.targeting === 'orbital',
      holdAllowed: !onPad && ui.armed === null && ui.targeting === null,
    });
  }, { capture: true });
  canvas.addEventListener('pointermove', (e) => {
    if (!isTouch(e) || !captured.has(e.pointerId)) return;
    gestures.move(e.pointerId, e.clientX, e.clientY, e.timeStamp || performance.now());
  }, { capture: true });
  const touchUp = (e: PointerEvent) => {
    if (!captured.has(e.pointerId)) return;
    captured.delete(e.pointerId);
    gestures.up(e.pointerId, e.clientX, e.clientY, e.timeStamp || performance.now());
    clearHover();
  };
  canvas.addEventListener('pointerup', (e) => { if (captured.has(e.pointerId)) { e.stopImmediatePropagation(); touchUp(e); } }, { capture: true });
  canvas.addEventListener('pointercancel', (e) => {
    if (!captured.has(e.pointerId)) return;
    e.stopImmediatePropagation();
    captured.clear();
    gestures.cancel();
    st.firing = false;
    clearHover();
  }, { capture: true });

  // ---- mouse / pen path (unchanged) ----
  const updateHover = () => {
    st.ground = rig.screenToGround(st.mouseX, st.mouseY);
    ui.hoverPad = st.ground ? pickPad(game, st.ground.x, st.ground.z) : null;
  };

  canvas.addEventListener('pointermove', (e) => {
    if (captured.has(e.pointerId) || e.pointerType === 'touch') return;
    if (rmb) {
      const dx = e.clientX - rmb.x;
      rmb.moved += Math.abs(dx);
      rmb.x = e.clientX;
      rig.rotate(-dx * 0.006);
    }
    if (mmb) {
      const k = rig.distance / 900;
      rig.pan(-(e.clientX - mmb.x) * k, (e.clientY - mmb.y) * k);
      mmb = { x: e.clientX, y: e.clientY };
    }
    st.mouseX = e.clientX;
    st.mouseY = e.clientY;
    updateHover();
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (captured.has(e.pointerId) || e.pointerType === 'touch') return;
    setKind(false);
    st.mouseX = e.clientX;
    st.mouseY = e.clientY;
    updateHover();
    if (e.button === 2) {
      if (ui.targeting || ui.armed) { ui.targeting = null; ui.armed = null; return; }
      rmb = { x: e.clientX, moved: 0 };
      return;
    }
    if (e.button === 1) { mmb = { x: e.clientX, y: e.clientY }; e.preventDefault(); return; }
    if (e.button !== 0) return;
    canvas.setPointerCapture?.(e.pointerId);
    const g = st.ground;
    if (ui.targeting === 'orbital') {
      if (g) game.castOrbital(g.x, g.z);
      ui.targeting = null;
      return;
    }
    const pad = ui.hoverPad;
    if (pad !== null) {
      const hasTurret = game.state.pads[pad]!.turretId !== null;
      if (!hasTurret && ui.armed) {
        game.placeTurret(pad, ui.armed);
        if (!e.shiftKey) ui.armed = null;
      }
      ui.selectedPad = pad;
      ui.branchPrompt = false;
      ui.fortOpen = false; // fort:
      return;
    }
    ui.selectedPad = null;
    ui.branchPrompt = false;
    if (onMapAction(game.state, g)) { game.mapAction(0); return; } // MAPS2: click the sluice doors
    if (g && ui.armed === null && inFortress(game, g.x, g.z)) { openFortress(game); return; } // fort: never fires the cannon
    if (g) {
      game.fireCannon(g.x, g.z);
      st.firing = true;
    }
  });

  const up = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (e.button === 0) st.firing = false;
    if (e.button === 2) rmb = null;
    if (e.button === 1) mmb = null;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', (e) => { if (e.pointerType === 'touch') return; st.firing = false; rmb = null; mmb = null; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); rig.zoom(e.deltaY * 0.05); }, { passive: false });

  const env: ActionEnv = { game, rig, toggleMute: hooks.toggleMute };
  st.dispatch = (action) => dispatchAction(action, env);
  window.addEventListener('keydown', (e) => {
    if (isFormTarget(e.target)) return;
    st.keys.add(e.code);
    const action = keyAction(e.code, e.key);
    if (!action || (e.repeat && !PAN_ACTIONS.has(action))) return;
    // fort: Space / Enter on a focused fortress card activate the card, never the wave call
    if (action === 'next' && e.target instanceof Element && e.target.closest('#fort-panel')) return;
    if (action === 'next') e.preventDefault();
    dispatchAction(action, env);
  });
  window.addEventListener('keyup', (e) => st.keys.delete(e.code));
  window.addEventListener('blur', () => { st.keys.clear(); st.firing = false; });
  installGestureSuppression(canvas, () => st.touch);
  return st;
}

/** What a shared action needs: the game, the camera rig, and the mute toggle. */
export interface ActionEnv {
  game: Game;
  rig: CameraRig;
  toggleMute(): void;
}

/**
 * One discrete action, shared by the keyboard handler and the pad (ST-0, STEAM.md §3.1). Pan actions are continuous
 * (held keys in updateInput) and do nothing here. Build actions place on the hovered / selected empty pad, else arm.
 */
export function dispatchAction(action: KeyAction, env: ActionEnv): void {
  const { game, rig } = env;
  const ui = game.ui;
  const focus = game.focusTurret();
  if (action.startsWith('build')) {
    const type = turretForHotkey(Number(action.slice(5)), game.params, ui.lockedTurrets);
    if (!type) return;
    const pad = ui.hoverPad ?? ui.selectedPad;
    if (pad !== null && game.state.pads[pad]!.turretId === null) {
      game.placeTurret(pad, type);
      ui.selectedPad = pad;
      ui.fortOpen = false; // fort:
    } else {
      ui.armed = ui.armed === type ? null : type;
    }
    return;
  }
  switch (action) {
    case 'upgrade':
      if (focus) {
        if (focus.level === 3) ui.branchPrompt = true;
        else game.upgradeTurret(focus.id);
        ui.selectedPad = focus.padId;
      }
      break;
    case 'branchA':
      if (focus && focus.level === 3) { game.chooseBranch(focus.id, 'A'); ui.branchPrompt = false; }
      break;
    case 'branchB':
      if (focus && focus.level === 3) { game.chooseBranch(focus.id, 'B'); ui.branchPrompt = false; }
      break;
    case 'sell':
      if (focus) game.sellTurret(focus.id);
      break;
    case 'target':
      if (focus) game.cycleTargetMode(focus.id);
      break;
    case 'orbital':
      ui.targeting = ui.targeting === 'orbital' ? null : 'orbital';
      ui.armed = null;
      ui.fortOpen = false; // fort:
      break;
    case 'overcharge':
      game.castOvercharge();
      break;
    case 'gate':
      game.mapAction(0);
      break;
    case 'next':
      if (game.state.phase === 'menu') game.start();
      else game.callNextWave();
      break;
    case 'speed':
      game.setSpeed(game.loop.speed === 1 ? 2 : 1);
      break;
    case 'pause':
      game.pause(!game.loop.paused);
      break;
    case 'fort': // fort: toggle the Fortress Works panel
      openFortress(game, !ui.fortOpen);
      break;
    case 'flash':
      game.fireFlash();
      break;
    case 'cancel':
      if (ui.fortOpen) { ui.fortOpen = false; break; } // fort: the panel closes first
      if (ui.targeting || ui.armed || ui.selectedPad !== null) {
        ui.targeting = null; ui.armed = null; ui.selectedPad = null; ui.branchPrompt = false;
      } else game.pause(!game.loop.paused);
      break;
    case 'mute':
      env.toggleMute();
      break;
    case 'home':
      rig.reset();
      break;
  }
}

/** MOBILE §A2: stop page zoom / scroll / callouts / selection, in JS (independent of CSS). */
function installGestureSuppression(canvas: HTMLCanvasElement, lastTouch: () => boolean): void {
  canvas.style.touchAction = 'none';
  const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };
  canvas.addEventListener('touchstart', stop, { passive: false });
  canvas.addEventListener('touchmove', stop, { passive: false });
  canvas.addEventListener('dblclick', stop);
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, stop, { passive: false });
  document.addEventListener('contextmenu', (e) => { if (lastTouch()) e.preventDefault(); });
  document.addEventListener('selectstart', (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)) return;
    e.preventDefault();
  });
}

/** Per-frame continuous input: WASD pan and hold-to-fire. */
export function updateInput(st: InputState, game: Game, rig: CameraRig, dt: number): void {
  const speed = 60 * dt * (rig.distance / 100);
  let r = 0;
  let f = 0;
  if (st.keys.has('KeyA') || st.keys.has('ArrowLeft')) r -= 1;
  if (st.keys.has('KeyD') || st.keys.has('ArrowRight')) r += 1;
  if (st.keys.has('KeyW') || st.keys.has('ArrowUp')) f += 1;
  if (st.keys.has('KeyS') || st.keys.has('ArrowDown')) f -= 1;
  if (r || f) {
    rig.pan(r * speed, f * speed);
  }
  st.gestures?.tick(performance.now());
  // touch: no sticky hover — only track the ground while a finger is aiming / holding fire
  if (!st.touch || st.touchTrack) st.ground = rig.screenToGround(st.mouseX, st.mouseY);
  else st.ground = null;
  if (st.firing && st.ground && game.ui.targeting === null && game.state.abilities.cannon.cd <= 0) {
    game.fireCannon(st.ground.x, st.ground.z);
  }
}
