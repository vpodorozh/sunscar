// Shared `fire` event helper for turret kinds.
import { emit } from '../../events';
import type { GameState, Turret } from '../../types';

export function fireEvent(s: GameState, t: Turret, tx: number, tz: number, ids: number[]): void {
  emit(s, { t: 'fire', turretId: t.id, type: t.type, branch: t.branch, x: t.x, z: t.z, tx, tz, targetIds: ids });
}
