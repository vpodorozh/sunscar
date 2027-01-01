// Mouse/keyboard → picking → commands, plus camera controls.
import { PAD_PICK_RADIUS } from '../sim/constants';
import { TURRET_TYPES } from '../sim/data/turrets';
import type { CameraRig } from '../render/camera';
import type { Game } from './game';

export interface InputState {
  mouseX: number;
  mouseY: number;
  ground: { x: number; z: number } | null;
  firing: boolean;
  keys: Set<string>;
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

export function installInput(canvas: HTMLCanvasElement, game: Game, rig: CameraRig, hooks: { toggleMute(): void }): InputState {
  const st: InputState = { mouseX: 0, mouseY: 0, ground: null, firing: false, keys: new Set() };
  let rmb: { x: number; moved: number } | null = null;
  let mmb: { x: number; y: number } | null = null;
  const ui = game.ui;

  const updateHover = () => {
    st.ground = rig.screenToGround(st.mouseX, st.mouseY);
    ui.hoverPad = st.ground ? pickPad(game, st.ground.x, st.ground.z) : null;
  };

  canvas.addEventListener('pointermove', (e) => {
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
      return;
    }
    ui.selectedPad = null;
    ui.branchPrompt = false;
    if (g) {
      game.fireCannon(g.x, g.z);
      st.firing = true;
    }
  });

  const up = (e: PointerEvent) => {
    if (e.button === 0) st.firing = false;
    if (e.button === 2) rmb = null;
    if (e.button === 1) mmb = null;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', () => { st.firing = false; rmb = null; mmb = null; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); rig.zoom(e.deltaY * 0.05); }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    const k = e.key.toLowerCase();
    st.keys.add(k);
    if (e.repeat && !['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) return;
    const focus = game.focusTurret();
    if (k >= '1' && k <= '6') {
      const type = TURRET_TYPES[Number(k) - 1]!;
      const pad = ui.hoverPad ?? ui.selectedPad;
      if (pad !== null && game.state.pads[pad]!.turretId === null) {
        game.placeTurret(pad, type);
        ui.selectedPad = pad;
      } else {
        ui.armed = ui.armed === type ? null : type;
      }
      return;
    }
    switch (k) {
      case 'u':
        if (focus) {
          if (focus.level === 3) ui.branchPrompt = true;
          else game.upgradeTurret(focus.id);
          ui.selectedPad = focus.padId;
        }
        break;
      case 'z':
        if (focus && focus.level === 3) { game.chooseBranch(focus.id, 'A'); ui.branchPrompt = false; }
        break;
      case 'c':
        if (focus && focus.level === 3) { game.chooseBranch(focus.id, 'B'); ui.branchPrompt = false; }
        break;
      case 'x':
        if (focus) game.sellTurret(focus.id);
        break;
      case 't':
        if (focus) game.cycleTargetMode(focus.id);
        break;
      case 'q':
        ui.targeting = ui.targeting === 'orbital' ? null : 'orbital';
        ui.armed = null;
        break;
      case 'e':
        game.castOvercharge();
        break;
      case ' ':
        e.preventDefault();
        if (game.state.phase === 'menu') game.start();
        else game.callNextWave();
        break;
      case 'f':
        game.setSpeed(game.loop.speed === 1 ? 2 : 1);
        break;
      case 'p':
        game.pause(!game.loop.paused);
        break;
      case 'escape':
        if (ui.targeting || ui.armed || ui.selectedPad !== null) {
          ui.targeting = null; ui.armed = null; ui.selectedPad = null; ui.branchPrompt = false;
        } else game.pause(!game.loop.paused);
        break;
      case 'm':
        hooks.toggleMute();
        break;
      case 'home':
        rig.reset();
        break;
    }
  });
  window.addEventListener('keyup', (e) => st.keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => { st.keys.clear(); st.firing = false; });
  return st;
}

/** Per-frame continuous input: WASD pan and hold-to-fire. */
export function updateInput(st: InputState, game: Game, rig: CameraRig, dt: number): void {
  const speed = 60 * dt * (rig.distance / 100);
  let r = 0;
  let f = 0;
  if (st.keys.has('a') || st.keys.has('arrowleft')) r -= 1;
  if (st.keys.has('d') || st.keys.has('arrowright')) r += 1;
  if (st.keys.has('w') || st.keys.has('arrowup')) f += 1;
  if (st.keys.has('s') || st.keys.has('arrowdown')) f -= 1;
  if (r || f) {
    rig.pan(r * speed, f * speed);
  }
  st.ground = rig.screenToGround(st.mouseX, st.mouseY);
  if (st.firing && st.ground && game.ui.targeting === null && game.state.abilities.cannon.cd <= 0) {
    game.fireCannon(st.ground.x, st.ground.z);
  }
}
