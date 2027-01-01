// Build-pad colours and rim state (moved out of main.ts in P1-0). `setHint(padId)` makes one pad's rim pulse cyan at
// 2 Hz regardless of armed state (onboarding build prompt, P1-B). P1-C adds shape coding here.
import * as THREE from 'three';
import type { Game } from '../app/game';
import { C } from './palette';
import type { World } from './world';

const HINT = 0x7fe6ff;

export class PadStates {
  private readonly col = new THREE.Color();
  private readonly mat = new THREE.Matrix4();
  private readonly key: string[] = [];
  private hint: number | null = null;

  constructor(private readonly world: World, private readonly game: Game) {}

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
    }
    if (dirty) {
      world.pads.instanceColor!.needsUpdate = true;
      world.padRims.instanceColor!.needsUpdate = true;
      world.padRims.instanceMatrix.needsUpdate = true;
    }
  }
}
