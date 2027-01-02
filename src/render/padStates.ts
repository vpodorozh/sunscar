// Build-pad colours and rim state (moved out of main.ts in P1-0). `setHint(padId)` makes one pad's rim pulse cyan at
// 2 Hz regardless of armed state (onboarding build prompt, P1-B).
// Shape coding (colour-independent): empty = 4 corner ticks, selected = double rim, armed and empty = ticks pulse in
// scale, occupied = no ticks.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Game } from '../app/game';
import { buildCost } from '../sim/economy';
import { rangeStyle } from './overlays';
import { C } from './palette';
import type { World } from './world';

const HINT = 0x7fe6ff;

/** Four L-shaped ticks just outside the rim, on the diagonals, as one merged geometry. */
function tickGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const d = 2.35; // half-size of the square the corners mark
  const len = 0.9;
  const w = 0.24;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push(new THREE.BoxGeometry(len, 0.08, w).translate(sx * (d - len / 2), 0, sz * d));
      parts.push(new THREE.BoxGeometry(w, 0.08, len).translate(sx * d, 0, sz * (d - len / 2)));
    }
  }
  const merged = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return merged;
}

export class PadStates {
  private readonly col = new THREE.Color();
  private readonly mat = new THREE.Matrix4();
  private key: string[] = [];
  private hint: number | null = null;

  private ticks: THREE.InstancedMesh;
  private readonly outer: THREE.InstancedMesh;

  constructor(private readonly world: World, private readonly game: Game) {
    // unfogged and drawn after the flood water, like the pad rims (render/props.ts buildPads)
    const mat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false, transparent: true });
    this.ticks = new THREE.InstancedMesh(tickGeometry(), mat(), game.state.pads.length);
    this.outer = new THREE.InstancedMesh(world.padRims.geometry, mat(), 1);
    this.ticks.renderOrder = this.outer.renderOrder = 3;
    this.outer.setColorAt(0, this.col.setHex(HINT).multiplyScalar(1.6));
    this.outer.visible = false;
    this.ticks.frustumCulled = this.outer.frustumCulled = false;
    world.scene.add(this.ticks, this.outer);
  }

  /** After World.setMap: re-key every pad and resize the tick mesh to the new pad count. */
  onMapChanged(): void {
    this.key = [];
    this.hint = null;
    const n = this.game.state.pads.length;
    if (this.ticks.count !== n) {
      const next = new THREE.InstancedMesh(this.ticks.geometry, this.ticks.material, n);
      next.frustumCulled = false;
      next.renderOrder = 3;
      this.world.scene.remove(this.ticks);
      this.ticks.dispose();
      this.ticks = next;
      this.world.scene.add(next);
    }
  }

  /** Highlight one pad (pulsing cyan rim, 2 Hz), or null to clear. */
  setHint(padId: number | null): void {
    this.hint = padId;
  }

  get hinted(): number | null { return this.hint; }

  sync(time: number): void {
    const { game, world, col, mat } = this;
    const ui = game.ui;
    const s = game.state;
    let dirty = false;
    const armed = ui.armed !== null;
    rangeStyle.unaffordable = ui.armed !== null && !game.focusTurret() && buildCost(s, ui.armed) > s.money;
    const sel = ui.selectedPad === null ? undefined : s.pads[ui.selectedPad];
    this.outer.visible = !!sel;
    if (sel) {
      this.outer.setMatrixAt(0, mat.makeScale(1.15, 1, 1.15).setPosition(sel.x, 0.34, sel.z));
      this.outer.instanceMatrix.needsUpdate = true;
    }
    for (const pad of s.pads) {
      const empty = pad.turretId === null;
      const hot = pad.id === ui.hoverPad || pad.id === ui.selectedPad;
      const hinted = pad.id === this.hint;
      const pulse = hinted ? Math.floor(time * 4) % 2 : armed && empty ? Math.floor(time * 4) % 2 : 0;
      const key = `${hot}|${pad.id === ui.selectedPad}|${empty}|${pulse}|${hinted}`;
      if (this.key[pad.id] === key) continue;
      this.key[pad.id] = key;
      dirty = true;
      world.pads.setColorAt(pad.id, col.setHex(pad.id === ui.selectedPad ? 0x4a6a78 : hot ? 0x6a5a48 : C.padIdle));
      const rim = hinted
        ? (pulse ? HINT : C.padHover)
        : pad.id === ui.selectedPad ? 0x7fe6ff : hot ? C.padHover : armed && empty ? (pulse ? 0x7fe6ff : C.padHover) : empty ? C.soliteOrange : 0x3a2a1c;
      world.padRims.setColorAt(pad.id, col.setHex(rim).multiplyScalar(empty || hot || hinted ? 1.6 : 0.6));
      const sc = empty || hot || hinted ? 1 : 0.96;
      world.padRims.setMatrixAt(pad.id, mat.makeScale(sc, 1, sc).setPosition(pad.x, 0.34, pad.z));
      const tick = !empty ? 0 : (armed || hinted) && pulse ? 1.18 : 1;
      this.ticks.setMatrixAt(pad.id, mat.makeScale(tick, 1, tick).setPosition(pad.x, 0.36, pad.z));
      this.ticks.setColorAt(pad.id, col.setHex(rim).multiplyScalar(1.4));
    }
    if (dirty) {
      world.pads.instanceColor!.needsUpdate = true;
      world.padRims.instanceColor!.needsUpdate = true;
      world.padRims.instanceMatrix.needsUpdate = true;
      this.ticks.instanceColor!.needsUpdate = true;
      this.ticks.instanceMatrix.needsUpdate = true;
    }
  }
}
