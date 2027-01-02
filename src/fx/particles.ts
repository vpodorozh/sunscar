// CPU-simulated billboard particles in one instanced draw call (DESIGN §13: 4096 cap, ring buffer).
// Additive mode supports velocity-stretched sparks and homing Solite motes; normal mode is for smoke/sand.
import * as THREE from 'three';

// per-particle CPU state stride
const S_LIFE = 0, S_MAX = 1, S_S0 = 2, S_S1 = 3, S_DRAG = 4, S_GRAV = 5, S_HOME = 6, S_A0 = 7;
const S_C0 = 8; // 3
const S_C1 = 11; // 3
const S_ST = 14;
const STRIDE = 15;

export interface Preset {
  c0: THREE.Color; c1: THREE.Color; alpha: number; s0: number; s1: number; drag: number; grav: number; stretch: number;
}

export function preset(c0: number, c1: number, o: Partial<Omit<Preset, 'c0' | 'c1'>> & { i0?: number; i1?: number } = {}): Preset {
  return {
    c0: new THREE.Color(c0).multiplyScalar(o.i0 ?? 1),
    c1: new THREE.Color(c1).multiplyScalar(o.i1 ?? 1),
    alpha: o.alpha ?? 1, s0: o.s0 ?? 1, s1: o.s1 ?? 0.2, drag: o.drag ?? 1, grav: o.grav ?? 0, stretch: o.stretch ?? 0,
  };
}

/**
 * Cosmetic palette hook (P2-C): a copy of `base` with its colour ramp replaced; size, drag, gravity and stretch are
 * kept. `i0`/`i1` are the HDR intensities the base preset was built with.
 */
export function tinted(base: Preset, c0: number, c1: number, i0 = 1, i1 = 1): Preset {
  return { ...base, c0: new THREE.Color(c0).multiplyScalar(i0), c1: new THREE.Color(c1).multiplyScalar(i1) };
}

export class Particles {
  readonly mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private posSize: Float32Array;
  private col: Float32Array;
  private velSt: Float32Array;
  private st: Float32Array;
  private aPos: THREE.InstancedBufferAttribute;
  private aCol: THREE.InstancedBufferAttribute;
  private aVel: THREE.InstancedBufferAttribute;
  count = 0;
  /** soft cap (nofx / quality) */
  limit: number;
  /** homing target for motes */
  readonly home = new THREE.Vector3(56, 12, 0);
  onHomeArrive: (() => void) | null = null;
  /** Brightness budget (additive pools): Juice lowers it as the live additive count climbs (release review #1 S2). */
  private readonly uGain = { value: 1 };
  get gain(): number { return this.uGain.value; }
  set gain(k: number) { this.uGain.value = k; }

  constructor(readonly cap: number, additive: boolean) {
    this.limit = cap;
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position!);
    geo.setAttribute('uv', quad.attributes.uv!);
    this.posSize = new Float32Array(cap * 4);
    this.col = new Float32Array(cap * 4);
    this.velSt = new Float32Array(cap * 4);
    this.st = new Float32Array(cap * STRIDE);
    this.aPos = new THREE.InstancedBufferAttribute(this.posSize, 4).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aVel = new THREE.InstancedBufferAttribute(this.velSt, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPosSize', this.aPos);
    geo.setAttribute('iCol', this.aCol);
    geo.setAttribute('iVelSt', this.aVel);
    geo.instanceCount = 0;
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uGain: this.uGain },
      vertexShader: /* glsl */ `
        attribute vec4 iPosSize; attribute vec4 iCol; attribute vec4 iVelSt;
        varying vec2 vUv; varying vec4 vCol;
        void main() {
          vUv = uv; vCol = iCol;
          vec4 mv = modelViewMatrix * vec4(iPosSize.xyz, 1.0);
          float size = iPosSize.w;
          vec2 q = position.xy;
          if (iVelSt.w > 0.0) {
            vec2 vv = (modelViewMatrix * vec4(iVelSt.xyz, 0.0)).xy;
            float l = length(vv);
            vec2 ax = l > 1e-4 ? vv / l : vec2(1.0, 0.0);
            vec2 pe = vec2(-ax.y, ax.x);
            mv.xy += ax * q.x * (size + l * iVelSt.w) + pe * q.y * size;
          } else {
            mv.xy += q * size;
          }
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: additive
        ? /* glsl */ `
        uniform float uGain;
        varying vec2 vUv; varying vec4 vCol;
        void main() {
          float r = length(vUv * 2.0 - 1.0);
          float a = pow(max(0.0, 1.0 - r), 1.6) + pow(max(0.0, 1.0 - r * 2.2), 3.0) * 1.5;
          gl_FragColor = vec4(vCol.rgb * a * vCol.a * uGain, 1.0);
        }`
        : /* glsl */ `
        varying vec2 vUv; varying vec4 vCol;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float a = smoothstep(1.0, 0.15, r);
          a *= 0.75 + 0.25 * sin(p.x * 5.0 + p.y * 3.0 + vCol.a * 3.0);
          vec3 c = vCol.rgb * (0.85 + 0.3 * vUv.y);
          gl_FragColor = vec4(c, a * vCol.a);
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 20 : 10;
  }

  /** Emit one particle. Returns false when at the limit. */
  emit(p: Preset, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, sizeMul = 1, homeDelay = -1): boolean {
    if (this.count >= this.limit) return false;
    const i = this.count++;
    const s = i * STRIDE;
    const st = this.st;
    st[s + S_LIFE] = life; st[s + S_MAX] = life;
    st[s + S_S0] = p.s0 * sizeMul; st[s + S_S1] = p.s1 * sizeMul;
    st[s + S_DRAG] = p.drag; st[s + S_GRAV] = p.grav; st[s + S_HOME] = homeDelay; st[s + S_A0] = p.alpha;
    st[s + S_C0] = p.c0.r; st[s + S_C0 + 1] = p.c0.g; st[s + S_C0 + 2] = p.c0.b;
    st[s + S_C1] = p.c1.r; st[s + S_C1 + 1] = p.c1.g; st[s + S_C1 + 2] = p.c1.b;
    st[s + S_ST] = p.stretch;
    const j = i * 4;
    this.posSize[j] = x; this.posSize[j + 1] = y; this.posSize[j + 2] = z; this.posSize[j + 3] = p.s0 * sizeMul;
    this.velSt[j] = vx; this.velSt[j + 1] = vy; this.velSt[j + 2] = vz; this.velSt[j + 3] = p.stretch;
    this.col[j] = p.c0.r; this.col[j + 1] = p.c0.g; this.col[j + 2] = p.c0.b; this.col[j + 3] = p.alpha;
    return true;
  }

  /** Burst of n particles in a random sphere/cone. */
  burst(p: Preset, n: number, x: number, y: number, z: number, speedMin: number, speedMax: number, life: number, opts: { up?: number; spread?: number; sizeVar?: number; lifeVar?: number; jitter?: number } = {}): void {
    const up = opts.up ?? 0;
    const spread = opts.spread ?? 1;
    const sv = opts.sizeVar ?? 0.4;
    const lv = opts.lifeVar ?? 0.4;
    const jit = opts.jitter ?? 0;
    for (let k = 0; k < n; k++) {
      let dx = Math.random() * 2 - 1;
      let dy = Math.random() * 2 - 1;
      let dz = Math.random() * 2 - 1;
      const l = Math.hypot(dx, dy, dz) || 1;
      dx = (dx / l) * spread; dy = (dy / l) * spread + up; dz = (dz / l) * spread;
      const l2 = Math.hypot(dx, dy, dz) || 1;
      const sp = speedMin + Math.random() * (speedMax - speedMin);
      if (!this.emit(p,
        x + (Math.random() - 0.5) * jit, y + (Math.random() - 0.5) * jit * 0.5, z + (Math.random() - 0.5) * jit,
        (dx / l2) * sp, (dy / l2) * sp, (dz / l2) * sp,
        life * (1 - lv * 0.5 + Math.random() * lv), 1 - sv * 0.5 + Math.random() * sv)) return;
    }
  }

  private kill(i: number): void {
    const last = --this.count;
    if (i === last) return;
    this.st.copyWithin(i * STRIDE, last * STRIDE, last * STRIDE + STRIDE);
    this.posSize.copyWithin(i * 4, last * 4, last * 4 + 4);
    this.col.copyWithin(i * 4, last * 4, last * 4 + 4);
    this.velSt.copyWithin(i * 4, last * 4, last * 4 + 4);
  }

  update(dt: number): void {
    const st = this.st;
    const ps = this.posSize;
    const vs = this.velSt;
    const col = this.col;
    const hx = this.home.x, hy = this.home.y, hz = this.home.z;
    for (let i = this.count - 1; i >= 0; i--) {
      const s = i * STRIDE;
      let life = st[s + S_LIFE]! - dt;
      const j = i * 4;
      const home = st[s + S_HOME]!;
      if (home >= 0) {
        // motes: float, then vacuum to the fortress
        const hd = home - dt;
        st[s + S_HOME] = Math.max(0, hd);
        if (hd <= 0) {
          const dx = hx - ps[j]!, dy = hy - ps[j + 1]!, dz = hz - ps[j + 2]!;
          const d = Math.hypot(dx, dy, dz);
          if (d < 1.5) { this.onHomeArrive?.(); this.kill(i); continue; }
          const acc = 260;
          vs[j] = vs[j]! * (1 - 4 * dt) + (dx / d) * acc * dt;
          vs[j + 1] = vs[j + 1]! * (1 - 4 * dt) + (dy / d) * acc * dt;
          vs[j + 2] = vs[j + 2]! * (1 - 4 * dt) + (dz / d) * acc * dt;
          life = Math.max(life, 0.05);
        } else {
          const k = 1 - 3 * dt;
          vs[j] = vs[j]! * k; vs[j + 1] = vs[j + 1]! * k + 2 * dt; vs[j + 2] = vs[j + 2]! * k;
        }
      }
      if (life <= 0) { this.kill(i); continue; }
      st[s + S_LIFE] = life;
      const drag = Math.max(0, 1 - st[s + S_DRAG]! * dt);
      if (home < 0) {
        vs[j] = vs[j]! * drag;
        vs[j + 1] = vs[j + 1]! * drag + st[s + S_GRAV]! * dt;
        vs[j + 2] = vs[j + 2]! * drag;
      }
      ps[j] = ps[j]! + vs[j]! * dt;
      let y = ps[j + 1]! + vs[j + 1]! * dt;
      if (y < 0.05 && vs[j + 1]! < 0) { y = 0.05; vs[j + 1] = -vs[j + 1]! * 0.3; vs[j] = vs[j]! * 0.6; vs[j + 2] = vs[j + 2]! * 0.6; }
      ps[j + 1] = y;
      ps[j + 2] = ps[j + 2]! + vs[j + 2]! * dt;
      const k = 1 - life / st[s + S_MAX]!; // 0 → 1
      ps[j + 3] = st[s + S_S0]! + (st[s + S_S1]! - st[s + S_S0]!) * k;
      col[j] = st[s + S_C0]! + (st[s + S_C1]! - st[s + S_C0]!) * k;
      col[j + 1] = st[s + S_C0 + 1]! + (st[s + S_C1 + 1]! - st[s + S_C0 + 1]!) * k;
      col[j + 2] = st[s + S_C0 + 2]! + (st[s + S_C1 + 2]! - st[s + S_C0 + 2]!) * k;
      const fadeIn = Math.min(1, k * 12);
      col[j + 3] = st[s + S_A0]! * fadeIn * (1 - k * k);
    }
    this.geo.instanceCount = this.count;
    if (this.count > 0) {
      this.aPos.addUpdateRange(0, this.count * 4);
      this.aCol.addUpdateRange(0, this.count * 4);
      this.aVel.addUpdateRange(0, this.count * 4);
      this.aPos.needsUpdate = true;
      this.aCol.needsUpdate = true;
      this.aVel.needsUpdate = true;
    }
  }

  clear(): void {
    this.count = 0;
    this.geo.instanceCount = 0;
  }
}
