// Debris chunks (instanced, gravity + one bounce, 512 cap) and burning wreck chunks (24 cap, 6 s, emit fire/smoke).
import * as THREE from 'three';
import { Geo } from '../render/geometry/builders';
import { glowMaterial } from '../render/materials';
import { groundHeight } from '../render/terrain';

interface Chunk {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number; wx: number; wy: number; wz: number;
  s: number; life: number; max: number; bounced: boolean; heat: number; col: THREE.Color; rest: boolean;
}

export class Debris {
  readonly mesh: THREE.InstancedMesh;
  readonly wreckMesh: THREE.InstancedMesh;
  private list: Chunk[] = [];
  private wrecks: Chunk[] = [];
  private heatAttr: THREE.InstancedBufferAttribute;
  private wreckHeat: THREE.InstancedBufferAttribute;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private sc = new THREE.Vector3();
  limit: number;
  /** called per live wreck per frame so the juice layer can emit fire/smoke */
  onWreck: ((x: number, y: number, z: number, k: number, dt: number) => void) | null = null;

  constructor(readonly cap = 512, readonly wreckCap = 24) {
    this.limit = cap;
    const g = new Geo();
    g.box(1, 1, 1, { color: 0xffffff });
    g.box(0.6, 0.5, 0.9, { x: 0.3, y: 0.35, z: -0.1, rz: 0.4, color: 0xdddddd });
    const geo = g.build();
    const heat = new Float32Array(cap);
    this.heatAttr = new THREE.InstancedBufferAttribute(heat, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iFlash', this.heatAttr);
    const mat = glowMaterial({ instanced: true, roughness: 0.75, metalness: 0.3 });
    mat.userData.u.uFlashColor.value.setRGB(1.0, 0.38, 0.08);
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;

    const wg = new Geo();
    wg.box(2.2, 0.9, 1.6, { rz: 0.2, color: 0x2b1d24 });
    wg.box(1.2, 0.7, 1.4, { x: 0.9, y: 0.5, rz: -0.5, color: 0x3a262e });
    wg.box(0.3, 0.15, 1.5, { x: -0.3, y: 0.48, color: 0xff2e4d, glow: 0.6 });
    const wgeo = wg.build();
    this.wreckHeat = new THREE.InstancedBufferAttribute(new Float32Array(wreckCap), 1).setUsage(THREE.DynamicDrawUsage);
    wgeo.setAttribute('iFlash', this.wreckHeat);
    const wmat = glowMaterial({ instanced: true, roughness: 0.8, metalness: 0.3 });
    wmat.userData.u.uFlashColor.value.setRGB(1.0, 0.35, 0.06);
    this.wreckMesh = new THREE.InstancedMesh(wgeo, wmat, wreckCap);
    this.wreckMesh.count = 0;
    this.wreckMesh.frustumCulled = false;
    this.wreckMesh.castShadow = true;
  }

  get active(): number { return this.list.length; }

  spawn(x: number, y: number, z: number, n: number, speed: number, color: number, size = 0.35, heat = 0.8, up = 0.9, life = 2.2): void {
    for (let i = 0; i < n; i++) {
      if (this.list.length >= this.limit) this.list.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      const upv = (0.4 + Math.random()) * up;
      this.list.push({
        x, y, z,
        vx: Math.cos(a) * sp, vy: sp * upv + 2, vz: Math.sin(a) * sp,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
        wx: (Math.random() - 0.5) * 18, wy: (Math.random() - 0.5) * 18, wz: (Math.random() - 0.5) * 18,
        s: size * (0.5 + Math.random()), life: life * (0.7 + Math.random() * 0.6), max: life, bounced: false,
        heat: heat * (0.5 + Math.random() * 0.5), col: new THREE.Color(color).multiplyScalar(0.7 + Math.random() * 0.5), rest: false,
      });
    }
  }

  /** brass shell casing ejected sideways from (x,y,z) relative to yaw */
  casing(x: number, y: number, z: number, yaw: number): void {
    if (this.list.length >= this.limit) return;
    const side = yaw + Math.PI / 2;
    const sp = 3 + Math.random() * 2;
    this.list.push({
      x, y, z, vx: Math.sin(side) * sp, vy: 4 + Math.random() * 2, vz: Math.cos(side) * sp,
      rx: 0, ry: 0, rz: 0, wx: 20, wy: 5, wz: 14, s: 0.12, life: 0.9, max: 0.9, bounced: false, heat: 0.3,
      col: new THREE.Color(0xd9a441), rest: false,
    });
  }

  wreck(x: number, z: number, life = 6): void {
    if (this.wrecks.length >= this.wreckCap) this.wrecks.shift();
    this.wrecks.push({
      x, y: groundHeight(x, z) + 0.3, z, vx: 0, vy: 0, vz: 0, rx: (Math.random() - 0.5) * 0.4, ry: Math.random() * 6, rz: (Math.random() - 0.5) * 0.4,
      wx: 0, wy: 0, wz: 0, s: 0.9 + Math.random() * 0.4, life, max: life, bounced: true, heat: 1, col: new THREE.Color(1, 1, 1), rest: true,
    });
  }

  update(dt: number): void {
    let n = 0;
    const heat = this.heatAttr.array as Float32Array;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i]!;
      c.life -= dt;
      if (c.life <= 0) { this.list.splice(i, 1); continue; }
      if (!c.rest) {
        c.vy -= 28 * dt;
        c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
        c.rx += c.wx * dt; c.ry += c.wy * dt; c.rz += c.wz * dt;
        const gh = groundHeight(c.x, c.z) + c.s * 0.4;
        if (c.y < gh) {
          c.y = gh;
          if (!c.bounced) {
            c.bounced = true;
            c.vy = -c.vy * 0.35; c.vx *= 0.5; c.vz *= 0.5; c.wx *= 0.4; c.wy *= 0.4; c.wz *= 0.4;
          } else { c.rest = true; }
        }
      }
      c.heat = Math.max(0, c.heat - dt * 1.4);
      const shrink = Math.min(1, c.life / 0.5);
      this.e.set(c.rx, c.ry, c.rz);
      this.q.setFromEuler(this.e);
      this.p.set(c.x, c.y, c.z);
      this.sc.setScalar(c.s * shrink);
      this.m.compose(this.p, this.q, this.sc);
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, c.col);
      heat[n] = c.heat;
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.heatAttr.needsUpdate = true;

    let w = 0;
    const wh = this.wreckHeat.array as Float32Array;
    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      const c = this.wrecks[i]!;
      c.life -= dt;
      if (c.life <= 0) { this.wrecks.splice(i, 1); continue; }
      const k = c.life / c.max;
      this.onWreck?.(c.x, c.y, c.z, k, dt);
      this.e.set(c.rx, c.ry, c.rz);
      this.q.setFromEuler(this.e);
      this.p.set(c.x, c.y - (k < 0.15 ? (0.15 - k) * 8 : 0), c.z);
      this.sc.setScalar(c.s);
      this.m.compose(this.p, this.q, this.sc);
      this.wreckMesh.setMatrixAt(w, this.m);
      wh[w] = 0.25 + 0.35 * k * (0.7 + 0.3 * Math.sin(c.life * 20 + i));
      w++;
    }
    this.wreckMesh.count = w;
    this.wreckMesh.instanceMatrix.needsUpdate = true;
    this.wreckHeat.needsUpdate = true;
  }

  clear(): void {
    this.list.length = 0;
    this.wrecks.length = 0;
  }
}
