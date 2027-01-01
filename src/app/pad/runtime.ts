// Shared pad runtime (ST-B): the pad feature (order 95) writes the processed state once per frame; the focus
// navigation feature (padnav, order 160) reads it and reports which focus scope is open, so game actions and menu
// navigation never both consume one press.
import { emptyPadState } from './state';
import type { PadState } from './types';

export const padRuntime: {
  /** This frame's processed pad state. */
  state: PadState;
  /** Id of the open focus scope (menus, overlays, turret panel), or null in plain gameplay. Live, not cached. */
  scope: () => string | null;
} = {
  state: emptyPadState(),
  scope: () => null,
};
