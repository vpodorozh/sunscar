// GameEvent union — the only channel from sim to presentation.
import type { Branch, EnemyType, GameState, LaneId, TurretType } from './types';

export type GameEvent =
  | { t: 'waveStart'; wave: number; storm: boolean; boss: boolean }
  | { t: 'waveClear'; wave: number; bonus: number }
  | { t: 'spawn'; id: number; type: EnemyType; lane: LaneId }
  | { t: 'fire'; turretId: number; type: TurretType; branch: Branch | null; x: number; z: number; tx: number; tz: number; targetIds: number[] }
  | { t: 'hit'; id: number; x: number; z: number; dmg: number; shield: boolean; armored: boolean; src: TurretType | 'cannon' | 'orbital' | 'overload' }
  | { t: 'shieldBreak'; id: number; x: number; z: number }
  | { t: 'explode'; x: number; z: number; r: number; kind: 'mortar' | 'bomblet' | 'flak' | 'missile' | 'cannon' | 'overload' | 'orbital'; kills: number }
  | { t: 'death'; id: number; type: EnemyType; x: number; z: number; flying: boolean; overkill: boolean; bounty: number; combo: number; src: string }
  | { t: 'leak'; id: number; type: EnemyType; dmg: number; coreHp: number }
  | { t: 'knockback'; id: number; amount: number }
  | { t: 'build' | 'upgrade' | 'sell'; turretId: number; padId: number; type: TurretType; level: number; branch: Branch | null; amount: number }
  | { t: 'turretStun'; turretId: number; duration: number }
  | { t: 'bossSurface' | 'bossBurrow'; id: number; x: number; z: number }
  | { t: 'cannonFire'; tx: number; tz: number }
  | { t: 'orbitalCast'; x: number; z: number; delay: number }
  | { t: 'overcharge'; on: boolean }
  | { t: 'combo'; count: number; tier: number; callout: string | null }
  | { t: 'earlyCall'; bonus: number }
  | { t: 'money'; delta: number; total: number }
  | { t: 'gameOver'; won: boolean };

export type GameEventType = GameEvent['t'];

export function emit(s: GameState, e: GameEvent): void {
  s.events.push(e);
}

/** Remove and return all queued events. */
export function drainEvents(s: GameState): GameEvent[] {
  const out = s.events;
  s.events = [];
  return out;
}
