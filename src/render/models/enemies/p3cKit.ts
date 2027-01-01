// Shared helpers for the P3-C enemy models (splitter, jammer, burrower, bulwark): instanced part batches drawn with the
// shared enemy material (needs the per-instance `iFlash` attribute) or with an additive energy material (walls, aura
// rings). One draw call per batch, hidden while empty.
import * as THREE from 'three';

/** A batch of instanced parts; `add` per instance each frame between `begin` and `end`. */
export class PartBatch {
  readonly mesh: THREE.InstancedMesh;
  private readonly flash: THREE.InstancedBufferAttribute | null;
  private n = 0;

  constructor(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, opts: { shadow?: boolean; flash?: boolean; order?: number } = {}) {
    const useFlash = opts.flash ?? true;
    this.flash = useFlash ? new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage) : null;
    if (this.flash) geo.setAttribute('iFlash', this.flash);
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = opts.shadow ?? false;
    if (opts.order !== undefined) this.mesh.renderOrder = opts.order;
    scene.add(this.mesh);
  }

  begin(): void { this.n = 0; }

  add(m: THREE.Matrix4, color: THREE.Color, flash = 0): void {
    if (this.n >= this.mesh.instanceMatrix.count) return;
    this.mesh.setMatrixAt(this.n, m);
    this.mesh.setColorAt(this.n, color);
    if (this.flash) (this.flash.array as Float32Array)[this.n] = flash;
    this.n++;
  }

  end(): void {
    const m = this.mesh;
    m.count = this.n;
    m.visible = this.n > 0;
    if (this.n === 0) return;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    if (this.flash) this.flash.needsUpdate = true;
  }
}

/** Additive, unlit, double-sided energy material; brightness = vertex colour × instance colour. */
export function energyMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide, toneMapped: false,
  });
}

/** Give a plain geometry a uniform vertex colour (for energyMaterial). */
export function paint(g: THREE.BufferGeometry, hex: number, k = 1): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  const n = ng.attributes.position!.count;
  const c = new THREE.Color(hex).multiplyScalar(k);
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return ng;
}

/** Scratch objects for part placement (render thread only). */
export const K = {
  m: new THREE.Matrix4(),
  m2: new THREE.Matrix4(),
  p: new THREE.Vector3(),
  q: new THREE.Quaternion(),
  s: new THREE.Vector3(),
  c: new THREE.Color(),
  up: new THREE.Vector3(0, 1, 0),
  zero: new THREE.Matrix4().makeScale(0, 0, 0),
};

/** World position of a body matrix (translation column). */
export function bodyPos(body: THREE.Matrix4, out: THREE.Vector3): THREE.Vector3 {
  return out.setFromMatrixPosition(body);
}
