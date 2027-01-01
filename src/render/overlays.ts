// Range rings, pad highlight, stasis aura discs, cursor reticle.
import * as THREE from 'three';
import type { GameState } from '../sim/types';
import { C } from './palette';

export class Overlays {
  private ring: THREE.Mesh;
  private ring2: THREE.Mesh;
  private reticle: THREE.Mesh;
  private auras: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const ringGeo = new THREE.RingGeometry(0.97, 1, 96).rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: C.padHover, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
    this.ring.visible = false;
    this.ring2 = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: C.danger, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }));
    this.ring2.visible = false;
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
    this.reticle.visible = false;
    this.auras = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: C.shield, transparent: true, opacity: 0.08, depthWrite: false }),
      22,
    );
    this.auras.count = 0;
    this.auras.frustumCulled = false;
    scene.add(this.ring, this.ring2, this.reticle, this.auras);
  }

  /** range ring at (x,z) radius r (null hides); minR draws an inner red ring. */
  setRange(x: number, z: number, r: number | null, minR = 0): void {
    this.ring.visible = r !== null;
    if (r !== null) { this.ring.position.set(x, 0.45, z); this.ring.scale.setScalar(r); }
    this.ring2.visible = r !== null && minR > 0;
    if (r !== null && minR > 0) { this.ring2.position.set(x, 0.45, z); this.ring2.scale.setScalar(minR); }
  }

  setReticle(x: number, z: number, r: number | null): void {
    this.reticle.visible = r !== null;
    if (r !== null) { this.reticle.position.set(x, 0.5, z); this.reticle.scale.setScalar(r); }
  }

  sync(s: GameState, rangeOf: (id: number) => number): void {
    let n = 0;
    for (const t of s.turrets) {
      if (t.type !== 'stasis') continue;
      const r = rangeOf(t.id);
      this.p.set(t.x, 0.08, t.z);
      this.s.set(r, 1, r);
      this.m.compose(this.p, this.q, this.s);
      this.auras.setMatrixAt(n++, this.m);
    }
    this.auras.count = n;
    this.auras.instanceMatrix.needsUpdate = true;
  }
}
