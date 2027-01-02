// GameEvent union — the only channel from sim to presentation.
import type { Branch, EnemyType, GameState, LaneId, ProjectileKind, TurretType } from './types';

export type GameEvent =
  | { t: 'waveStart'; wave: number; storm: boolean; boss: boolean }
  | { t: 'waveClear'; wave: number; bonus: number }
  | { t: 'spawn'; id: number; type: EnemyType; lane: LaneId }
  | { t: 'fire'; turretId: number; type: TurretType; branch: Branch | null; x: number; z: number; tx: number; tz: number; targetIds: number[] }
  | { t: 'hit'; id: number; x: number; z: number; dmg: number; shield: boolean; armored: boolean; src: TurretType | 'cannon' | 'orbital' | 'overload' | 'fort' | 'flash' }
  | { t: 'shieldBreak'; id: number; x: number; z: number }
  | { t: 'explode'; x: number; z: number; r: number; kind: ProjectileKind | 'overload' | 'orbital'; kills: number }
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
  | { t: 'gameOver'; won: boolean }
  // ---- reserved by P3-0 for the phase-3 packages (emitted only once their content is available) ----
  /** P3-C Burrower surfaces. */
  | { t: 'surface'; id: number; type: EnemyType; x: number; z: number }
  /** P3-C Splitter bursts into `n` children. */
  | { t: 'split'; id: number; x: number; z: number; n: number }
  /** P3-C Bulwark wall absorbed `dmg` (wallHp left) / broke (wallHp 0). */
  | { t: 'wallHit'; id: number; x: number; z: number; dmg: number; wallHp: number }
  /** P3-B Mine Layer seeded a mine (projectile id). */
  | { t: 'mineSeed'; turretId: number; id: number; x: number; z: number }
  /** P3-E Sand Colossus lost armour plate `plate` (0..2). */
  | { t: 'plateBreak'; id: number; plate: number; x: number; z: number }
  /** P3-E Sand Colossus launched a scuttler pod landing at (tx, tz). */
  | { t: 'podLaunch'; id: number; x: number; z: number; tx: number; tz: number }
  /** P3-D Gauntlet draft opened / boon picked. */
  | { t: 'draftOpen'; wave: number; options: string[] }
  | { t: 'boonPick'; id: string; wave: number }
  /** MAPS2 map mechanics (sim/mechanics); `a`, `b` per kind are documented in docs/tech/MAPS2.md. */
  | { t: 'mech'; k: MechEventKind; a: number; b: number; x: number; z: number }
  /** Fortress Works (FORTRESS §4.2): see FortEventKind for a / b. */
  | { t: 'fort'; k: FortEventKind; a: number; b: number; x: number; z: number };

export type MechEventKind =
  | 'grow' | 'wither' | 'ford' | 'floodWarn' | 'floodSurge' | 'swept' | 'floodHold' | 'floodDrain' | 'floodDry' | 'submerge' | 'gate' | 'bloom'
  // CAMPAIGN §3: beamMove a = zone · beamOn a = zone · erupt a = vent, b = enemies hit · vein a = pad, b = extra · veinDry a = pad
  | 'beamMove' | 'beamOn' | 'erupt' | 'vein' | 'veinDry';

/**
 * forge: a = price paid, b = Oasite held · fortify: a = FORT_TRACKS index, b = new tier (plates / charge) ·
 * gun: a = gun index, b = target id, x/z = target · plate: a = absorbed, b = plates left, x/z = leak position ·
 * flashCast: a = delay · flash: a = kills, b = enemies hit. x/z = gate 0 unless noted.
 */
export type FortEventKind = 'forge' | 'fortify' | 'gun' | 'plate' | 'flashCast' | 'flash';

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
