// Pad → game actions (ST-B, STEAM.md §3.2). Shared actions go through the keyboard path (`dispatchAction`); the
// pad-only behaviour (LB / RB card cycle, the A context action, B cancel without the pause fallback) lives here and
// works on a narrow view of Game so it is unit-tested without a renderer (tests/unit/pad-actions.test.ts).
import type { TurretType } from '../../sim/types';
import type { Result } from '../../sim/types';
import { barTurrets } from '../buildBar';
import type { UiState } from '../game';
import type { KeyAction } from '../input';
import type { PadButton } from './types';

/** Buttons that run an existing keyboard action, in game mode. */
export const PAD_SHARED_ACTIONS: Readonly<Partial<Record<PadButton, KeyAction>>> = {
  x: 'orbital', y: 'overcharge', view: 'next', menu: 'pause', l3: 'home', r3: 'speed',
};

export interface PadGame {
  readonly state: { readonly pads: readonly { readonly turretId: number | null }[] };
  readonly ui: UiState;
  readonly params: { allturrets?: boolean };
  placeTurret(padId: number, type: TurretType): Result;
  castOrbital(x: number, z: number): Result;
}

/** Build-bar cards the pad can arm, in bar order (Arsenal-locked cards skipped). */
export function cardOrder(game: Pick<PadGame, 'ui' | 'params'>): TurretType[] {
  return barTurrets(game.params).filter((t) => !game.ui.lockedTurrets.has(t));
}

/** LB (-1) / RB (+1): arm the previous / next card, wrapping; starts after `last` when nothing is armed. */
export function cycleCard(game: Pick<PadGame, 'ui' | 'params'>, dir: 1 | -1, last: TurretType | null): TurretType | null {
  const order = cardOrder(game);
  if (!order.length) return null;
  const from = game.ui.armed ?? last;
  const i = from ? order.indexOf(from) : -1;
  const next = i < 0 ? order[dir > 0 ? 0 : order.length - 1]! : order[(i + dir + order.length) % order.length]!;
  game.ui.armed = next;
  game.ui.targeting = null;
  return next;
}

export type ConfirmOutcome = 'orbital' | 'placed' | 'denied' | 'armed' | 'selected' | 'fortress' | 'none';

/**
 * A in game mode. Orbital targeting: cast at the ground point. Empty pad + armed card: place (the card disarms on
 * success). Empty pad, nothing armed: arm the last used card (or the first one). Turret: select it (the turret panel
 * opens and takes focus).
 */
export function padConfirm(
  game: PadGame, ground: { x: number; z: number } | null, last: TurretType | null,
  /** fort: is the ground point on the fortress (input.inFortress)? A on the fortress opens its panel. */
  onFortress?: (x: number, z: number) => boolean,
): ConfirmOutcome {
  const ui = game.ui;
  if (ui.targeting === 'orbital') {
    if (!ground) return 'none';
    game.castOrbital(ground.x, ground.z);
    ui.targeting = null;
    return 'orbital';
  }
  const pad = ui.hoverPad;
  if (pad === null && ground && ui.armed === null && onFortress?.(ground.x, ground.z)) { // fort:
    ui.fortOpen = true; ui.selectedPad = null; ui.branchPrompt = false;
    return 'fortress';
  }
  if (pad === null) return 'none';
  const p = game.state.pads[pad];
  if (!p) return 'none';
  if (p.turretId === null) {
    if (ui.armed) {
      const r = game.placeTurret(pad, ui.armed);
      if (!r.ok) return 'denied';
      ui.armed = null;
      return 'placed';
    }
    const order = cardOrder(game);
    const pick = last && order.includes(last) ? last : order[0] ?? null;
    if (!pick) return 'none';
    ui.armed = pick;
    return 'armed';
  }
  ui.armed = null;
  ui.selectedPad = pad;
  ui.branchPrompt = false;
  ui.fortOpen = false; // fort:
  return 'selected';
}

/** B in game mode: cancel targeting → disarm → close the panel (deselect). No pause fallback. */
export function padCancel(ui: UiState): boolean {
  if (ui.fortOpen) { ui.fortOpen = false; return true; } // fort: the panel closes first
  if (ui.targeting) { ui.targeting = null; return true; }
  if (ui.armed) { ui.armed = null; return true; }
  if (ui.selectedPad !== null) { ui.selectedPad = null; ui.branchPrompt = false; return true; }
  return false;
}
