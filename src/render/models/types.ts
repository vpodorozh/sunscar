// Per-entity render model contracts (PHASE3 §P3-0). Phase-1 entities keep their built-in code paths in
// geometry/builders.ts, turretViews.ts, enemyViews.ts and projectileViews.ts; phase-3 entities plug in here and are
// consulted first. Packages edit only their own model files.
import type * as THREE from 'three';
import type { Branch, Enemy, Projectile } from '../../sim/types';
import type { TurretParts } from '../geometry/builders';

export interface TurretModel {
  /** Accent colour (pips, ghost, fx tint) at levels 1–3; branches use BRANCH_ACCENT. */
  accent: number;
  /** Head geometry + muzzles for a level / branch (cached by TurretViews per key). Build with Geo from geometry/geo. */
  parts(level: number, branch: Branch | null): TurretParts;
  /** Non-yaw heads: idle spin speed (rad/s), like the Stasis emitter. */
  idleSpin?: number;
  /** Bob the head up and down (Stasis-style float). */
  float?: boolean;
  /** No blue overcharge tint (aura / passive turrets). */
  noOverchargeTint?: boolean;
}

/** Extra instanced parts drawn with an enemy body (legs, plates, wings). Created once per model by EnemyViews. */
export interface EnemyParts {
  /** Once per frame before any put(). */
  begin(): void;
  /** Per live enemy of this type; `body` is the body's world matrix, `flash` 0..1. */
  put(e: Enemy, body: THREE.Matrix4, color: THREE.Color, flash: number, time: number): void;
  /** Once per frame after the last put(): set counts / needsUpdate. */
  end(): void;
}

export interface EnemyModel {
  /** Body geometry, origin at ground contact (flyers: body centre). */
  geometry(): THREE.BufferGeometry;
  /** Instance tint multiplier (mostly white: albedo comes from vertex colours). */
  tint: number;
  /** Visual scale at gameplay zoom. */
  scale: number;
  /** Flyers: hover altitude. Absent = ground unit (casts shadows). */
  altitude?: number;
  /** Vertical bob offset for animation phase `ph` (multiplied by the slow factor). */
  bob?(ph: number): number;
  /** Extra parts (created with the shared enemy material; add meshes to `scene`). */
  parts?(scene: THREE.Scene, material: THREE.Material): EnemyParts;
}

export interface ProjectileModel {
  color: number;
  size: number;
  /** Visual altitude; absent = the flak-style default. */
  height?(pr: Projectile, muzzleY: number): number;
}
