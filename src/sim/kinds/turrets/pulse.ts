// Pulse Cannon behaviour (moved verbatim from sim/turrets.ts in P3-0).
import { applyDamage } from '../../damage';
import type { Enemy, GameState, Turret, TurretLevelStats } from '../../types';
import type { TurretKind } from '../types';
import { fireEvent } from './fireEvent';

function firePulse(s: GameState, t: Turret, st: TurretLevelStats, e: Enemy): void {
  fireEvent(s, t, e.x, e.z, [e.id]);
  applyDamage(s, e, st.damage, { src: 'pulse', turretId: t.id, armorPierce: st.armorPierce, airMult: st.airMult });
}

export const PULSE_KIND: TurretKind = { fire: firePulse };
