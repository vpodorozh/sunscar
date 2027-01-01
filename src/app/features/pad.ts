// Gamepad in game (ST-B, STEAM.md §3.1–3.2): polls the pad sources once per frame, processes dead zones / edges /
// repeat, switches the input mode to 'pad' on deliberate input (locked to 'pad' on Steam Deck, D9) and, in plain
// gameplay (no focus scope open), drives the cursor, camera, build selection, abilities and the Bastion Cannon.
// Menus and panels are padnav's (order 160); this feature only publishes the state for it. Inert without a pad.
import { PAD_PICK_RADIUS } from '../../sim/constants';
import { ENEMIES } from '../../sim/data/enemies';
import type { GameEvent, TurretType } from '../../sim/types';
import { glyph, setGlyphFamily } from '../../ui/glyphs';
import { PadCursorView, type PadCursorState } from '../../ui/padCursor';
import type { AppContext, Feature } from '../features';
import { TOUCH_PICK_PX, inFortress } from '../input';
import { cycleCard, padCancel, padConfirm, PAD_SHARED_ACTIONS } from '../pad/actions';
import { mapActionPick, onMapAction } from '../mechPick';
import { assistPoint, jumpTarget, PadCursor, snapTarget, type ScreenTarget } from '../pad/cursor';
import { padRuntime } from '../pad/runtime';
import { createPadSources, pickSnapshot, shellBridge } from '../pad/sources';
import { PAD_DIRS, PadProcessor, padHasInput } from '../pad/state';
import type { PadButton } from '../pad/types';

/** Camera speeds for the right stick (world units / s at distance 100; rad / s; distance units / s). */
const CAM = { pan: 70, rotate: 2.4, zoom: 90, edgePan: 55 };
/** Rumble presets: [duration ms, weak, strong]. */
const RUMBLE = { cannon: [70, 0.35, 0.1], leak: [220, 0.4, 0.9], orbital: [260, 0.5, 0.7], boss: [420, 0.6, 1] } as const;

function init(ctx: AppContext): void {
  const { game, rig, input, inputMode, settings } = ctx;
  const sources = createPadSources();
  const proc = new PadProcessor();
  const cursor = new PadCursor();
  const view = new PadCursorView(ctx.hudRoot);
  let lastCard: TurretType | null = null;
  let firingByPad = false;
  let wasPad = false;
  /** RT confirmed an Orbital strike: ignore it for hold-fire until released. */
  let rtLatched = false;

  if (ctx.params.deck || shellBridge()?.boot.isDeck) inputMode.lock('pad');

  // LB / RB caps at the ends of the build bar (shown in pad mode only, pad.css)
  const bar = ctx.hudRoot.querySelector<HTMLElement>('[data-testid="build-bar"]');
  if (bar) {
    bar.prepend(glyph('prevCard', { pin: 'pad', cls: 'bar-cap' }));
    bar.append(glyph('nextCard', { pin: 'pad', cls: 'bar-cap' }));
  }

  const c = { x: 0, y: 0 };
  const e = { x: 0, y: 0 };
  /** Pads projected to the screen with their pick radius (min TOUCH_PICK_PX), for snap and d-pad jumps. */
  const padTargets = (): ScreenTarget[] => {
    const out: ScreenTarget[] = [];
    for (const p of game.state.pads) {
      if (!rig.project(p.x, 0.35, p.z, c)) continue;
      rig.project(p.x + PAD_PICK_RADIUS, 0.35, p.z, e);
      let r = Math.hypot(e.x - c.x, e.y - c.y);
      rig.project(p.x, 0.35, p.z + PAD_PICK_RADIUS, e);
      r = Math.max(r, Math.hypot(e.x - c.x, e.y - c.y), TOUCH_PICK_PX);
      out.push({ id: p.id, x: c.x, y: c.y, r });
    }
    return out;
  };
  const enemyPoints = (): { x: number; y: number }[] => {
    const out: { x: number; y: number }[] = [];
    for (const en of game.state.enemies) {
      if (en.burrowed || en.hp <= 0) continue;
      if (rig.project(en.x, 1, en.z, c)) out.push({ x: c.x, y: c.y });
    }
    return out;
  };

  const release = () => {
    if (firingByPad) { input.firing = false; firingByPad = false; }
    view.hide();
  };

  ctx.onFrame((dt) => {
    const now = performance.now();
    const tun = settings.get();
    const pick = pickSnapshot(sources.list, now);
    const st = proc.update(pick?.snap ?? null, pick?.kind ?? null, now, tun.padDeadzone);
    padRuntime.state = st;
    if (st.connected) setGlyphFamily(st.family);
    if (padHasInput(st) && inputMode.device() !== 'pad') inputMode.set('pad');

    const padMode = inputMode.device() === 'pad' && st.connected;
    if (!padMode) {
      if (wasPad) { release(); wasPad = false; }
      return;
    }
    if (!wasPad) {
      wasPad = true;
      // take over from the mouse: start where the pointer was, else the centre
      const w = window.innerWidth, h = window.innerHeight;
      const mx = input.mouseX, my = input.mouseY;
      cursor.place(mx > 0 && mx < w ? mx : w / 2, my > 0 && my < h ? my : h / 2);
    }

    const s = game.state;
    const ui = game.ui;
    const playing = (s.phase === 'playing' || s.phase === 'countdown') && !game.loop.paused && !game.replaying;
    const scope = padRuntime.scope();
    const camera = (playing && (scope === null || scope === 'turret')) || scope === 'watch';

    // ---- camera: right stick pans; with LT held, X rotates and Y zooms ----
    if (camera) {
      const rx = st.axes.rx;
      const ry = st.axes.ry * (tun.padInvertY ? -1 : 1);
      if (st.triggers.lt > 0.3) {
        if (rx) rig.rotate(-rx * CAM.rotate * dt);
        if (ry) rig.zoom(ry * CAM.zoom * dt);
      } else if (rx || ry) {
        const k = CAM.pan * dt * (rig.distance / 100);
        rig.pan(rx * k, -ry * k);
      }
    }

    if (!playing || scope !== null) {
      if (firingByPad) { input.firing = false; firingByPad = false; }
      if (playing && scope === 'turret') view.show(cursor.x, cursor.y, 'pad');
      else view.hide();
      return;
    }

    // ---- cursor: d-pad jumps pad to pad, left stick moves with snap + sticky aim ----
    const w = window.innerWidth, h = window.innerHeight;
    let targets = padTargets();
    for (const d of PAD_DIRS) {
      if (!st.pressed[d]) continue;
      const t = jumpTarget(cursor, d, targets, ui.hoverPad);
      if (t) cursor.place(t.x, t.y);
      break;
    }
    const snapBefore = snapTarget(cursor, targets);
    const edge = cursor.step(dt, st.axes.lx, st.axes.ly, tun.padCursorSpeed, w, h, snapBefore);
    if (edge.panX || edge.panY) {
      const k = CAM.edgePan * dt * (rig.distance / 100);
      rig.pan(edge.panX * k, -edge.panY * k);
      rig.apply();
      targets = padTargets();
    }
    const snap = snapTarget(cursor, targets);
    ui.hoverPad = snap ? snap.id : null;
    let aim = { x: cursor.x, y: cursor.y };
    if (!snap && ui.targeting === null && ui.armed === null) aim = assistPoint(cursor, enemyPoints()) ?? aim;
    input.mouseX = aim.x;
    input.mouseY = aim.y;
    if (input.touch) input.touchTrack = true;
    const ground = rig.screenToGround(aim.x, aim.y);

    // ---- buttons ----
    const lt = st.triggers.lt > 0.3;
    if (st.pressed.a) {
      const armed = ui.armed;
      if (lt && mapActionPick(s)) input.dispatch('gate'); // MAPS2: LT + A = gate (LT + X / Y belong to the fortress)
      else {
        const out = padConfirm(game, ground, lastCard, (x, z) => inFortress(game, x, z));
        if (out === 'placed' && armed) lastCard = armed;
        else if (out === 'none' && onMapAction(s, ground)) input.dispatch('gate'); // MAPS2: A on the sluice doors
      }
    }
    if (st.pressed.b) padCancel(ui);
    if (st.pressed.lb || st.pressed.rb) {
      const t = cycleCard(game, st.pressed.lb ? -1 : 1, lastCard);
      if (t) {
        lastCard = t;
        ctx.audio.ui('click');
        ctx.hudRoot.querySelector<HTMLElement>(`[data-testid="build-${t}"]`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      }
    }
    // fort: LT + Y toggles the Fortress Works panel, LT + X fires the Green Flash (chords beat plain X / Y)
    if (lt && st.pressed.y) input.dispatch('fort');
    if (lt && st.pressed.x) input.dispatch('flash');
    for (const [b, action] of Object.entries(PAD_SHARED_ACTIONS) as [PadButton, NonNullable<(typeof PAD_SHARED_ACTIONS)[PadButton]>][]) {
      if (lt && (b === 'x' || b === 'y')) continue;
      if (st.pressed[b]) input.dispatch(action);
    }
    // RT: Orbital confirm while targeting, else hold to fire the Bastion Cannon (hold-fire in updateInput)
    if (!st.down.rt) rtLatched = false;
    if (st.pressed.rt && ui.targeting === 'orbital') {
      if (ground) game.castOrbital(ground.x, ground.z);
      ui.targeting = null;
      rtLatched = true; // the same pull must not go on to fire the cannon
    } else {
      const hold = st.down.rt && !rtLatched && ui.targeting === null;
      if (hold) {
        if (!firingByPad && ground && s.abilities.cannon.cd <= 0) game.fireCannon(ground.x, ground.z);
        input.firing = true;
        firingByPad = true;
      } else if (firingByPad) { input.firing = false; firingByPad = false; }
    }

    const state: PadCursorState = ui.targeting === 'orbital' ? 'orbital' : snap ? 'pad' : ui.armed ? 'armed' : 'free';
    view.show(cursor.x, cursor.y, state);
  });

  // ---- rumble (setting padVibration, off by default): cannon shots, Core hits, Orbital strikes, boss kills ----
  let rumbleUntil = 0;
  ctx.onSimEvents((events: readonly GameEvent[]) => {
    if (!events.length || !settings.get().padVibration || inputMode.device() !== 'pad') return;
    let best: readonly [number, number, number] | null = null;
    const take = (r: readonly [number, number, number]) => { if (!best || r[2] + r[1] > best[2] + best[1]) best = r; };
    for (const ev of events) {
      if (ev.t === 'cannonFire') take(RUMBLE.cannon);
      else if (ev.t === 'leak') take(RUMBLE.leak);
      else if (ev.t === 'explode' && ev.kind === 'orbital') take(RUMBLE.orbital);
      else if (ev.t === 'death' && ENEMIES[ev.type]?.boss) take(RUMBLE.boss);
    }
    const r = best as readonly [number, number, number] | null;
    const now = performance.now();
    if (!r || (now < rumbleUntil && r !== RUMBLE.boss && r !== RUMBLE.leak)) return;
    const act = sources.web.current()?.vibrationActuator;
    if (!act?.playEffect) return;
    rumbleUntil = now + r[0];
    act.playEffect('dual-rumble', { startDelay: 0, duration: r[0], weakMagnitude: r[1], strongMagnitude: r[2] }).catch(() => {});
  });

  if (ctx.params.test) {
    (window.__game as unknown as { padInfo(): unknown }).padInfo = () => ({
      mode: inputMode.get(), device: inputMode.device(), connected: padRuntime.state.connected, family: padRuntime.state.family,
      scope: padRuntime.scope(), cursor: { x: cursor.x, y: cursor.y }, cursorShown: view.visible,
      hoverPad: game.ui.hoverPad, selectedPad: game.ui.selectedPad, armed: game.ui.armed, targeting: game.ui.targeting,
      firing: input.firing,
    });
  }
}

export default { id: 'pad', order: 95, init } satisfies Feature;
