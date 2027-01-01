// Instanced glowing projectiles, oriented along their flight direction, with arcing heights.
import * as THREE from 'three';
import { getMap, mapOf } from '../sim/map';
import type { GameState, Projectile } from '../sim/types';
import { Geo } from './geometry/builders';
import { glowMaterial } from './materials';

const CAP = 600;
const COLORS: Record<Projectile['kind'], number> = {
  mortar: 0xff9a3a, bomblet: 0xffb060, flak: 0xffe14a, missile: 0xfff0d0, cannon: 0xffd080,
};
const SIZES: Record<Projectile['kind'], number> = { mortar: 0.75, bomblet: 0.45, flak: 0.45, missile: 0.55, cannon: 1.0 };

const DEFAULT_MUZZLE_Y = getMap().cannonMuzzle.y;

/** Visual altitude of a projectile. `muzzleY` = the run map's cannonMuzzle.y (cannon shells start there). */
export function projectileHeight(pr: Projectile, muzzleY = DEFAULT_MUZZLE_Y): number {
  const k = pr.flightTime > 0 ? Math.min(1, pr.t / pr.flightTime) : 0;
  if (pr.kind === 'mortar' || pr.kind === 'bomblet') return 2.4 * (1 - k) + 60 * k * (1 - k) + 0.3;
  if (pr.kind === 'cannon') return muzzleY * (1 - k) + 14 * k * (1 - k) + 0.4;
  if (pr.kind === 'missile') return 2.5 + Math.min(1, pr.t * 2) * 4 + Math.sin(pr.t * 9 + pr.id) * 0.4;
  return 2.6 + Math.min(1, pr.t * 4) * 3;
}

export class ProjectileViews {
  private mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private p = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private d = new THREE.Vector3();
  private z = new THREE.Vector3(0, 0, 1);
  private prev = new Map<number, THREE.Vector3>();

  constructor(scene: THREE.Scene) {
    const g = new Geo();
    g.add(new THREE.OctahedronGeometry(1, 0).scale(0.55, 0.55, 1.4), { color: 0xffffff, glow: 1 });
    this.mesh = new THREE.InstancedMesh(g.build(), glowMaterial({ instanced: false, glowIntensity: 4, roughness: 0.4 }), CAP);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  sync(s: GameState): void {
    const muzzleY = mapOf(s).cannonMuzzle.y;
    let n = 0;
    const seen = new Set<number>();
    for (const pr of s.projectiles) {
      if (n >= CAP) break;
      const y = projectileHeight(pr, muzzleY);
      this.p.set(pr.x, y, pr.z);
      let pv = this.prev.get(pr.id);
      if (!pv) { pv = new THREE.Vector3(pr.ox, y, pr.oz); this.prev.set(pr.id, pv); }
      seen.add(pr.id);
      this.d.subVectors(this.p, pv);
      if (this.d.lengthSq() > 1e-6) this.q.setFromUnitVectors(this.z, this.d.normalize());
      pv.copy(this.p);
      this.s.setScalar(SIZES[pr.kind]);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      this.c.setHex(COLORS[pr.kind]);
      this.mesh.setColorAt(n, this.c);
      n++;
    }
    if (this.prev.size > seen.size + 32) for (const id of this.prev.keys()) if (!seen.has(id)) this.prev.delete(id);
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear(): void { this.prev.clear(); }
}
