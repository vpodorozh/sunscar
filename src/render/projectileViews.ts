// Instanced projectile spheres with arcing heights.
import * as THREE from 'three';
import { CANNON_MUZZLE } from '../sim/constants';
import type { GameState, Projectile } from '../sim/types';

const CAP = 600;
const COLORS: Record<Projectile['kind'], number> = {
  mortar: 0xff9a3a, bomblet: 0xffb060, flak: 0xffe14a, missile: 0xffffff, cannon: 0xffd080,
};
const SIZES: Record<Projectile['kind'], number> = { mortar: 0.55, bomblet: 0.35, flak: 0.28, missile: 0.32, cannon: 0.7 };

export class ProjectileViews {
  private mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private p = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private c = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), CAP);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  sync(s: GameState): void {
    let n = 0;
    for (const pr of s.projectiles) {
      if (n >= CAP) break;
      let y: number;
      if (pr.kind === 'mortar' || pr.kind === 'bomblet') {
        const k = Math.min(1, pr.t / pr.flightTime);
        y = 2 * (1 - k) + 56 * k * (1 - k); // peak ≈ 15 u
      } else if (pr.kind === 'cannon') {
        const k = Math.min(1, pr.t / pr.flightTime);
        y = CANNON_MUZZLE.y * (1 - k) + 12 * k * (1 - k);
      } else {
        y = 3 + Math.min(1, pr.t * 3) * 2;
      }
      this.p.set(pr.x, y, pr.z);
      this.s.setScalar(SIZES[pr.kind]);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      this.c.setHex(COLORS[pr.kind]).multiplyScalar(2);
      this.mesh.setColorAt(n, this.c);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
