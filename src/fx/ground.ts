// Ground-plane effects: expanding shock rings (additive, immediate mode) and scorch decals
// (persistent pool of 64, oldest recycled, 25 s lifetime with a hot glowing start).
import * as THREE from 'three';
import { groundHeight } from '../render/terrain';

interface Ring { x: number; z: number; r0: number; r1: number; w: number; life: number; max: number; col: THREE.Color; y: number }

export class GroundFx {
  readonly rings: THREE.Mesh;
  readonly decals: THREE.Mesh;
  private ringGeo: THREE.InstancedBufferGeometry;
  private ringData: Float32Array; // x, y, z, radius
  private ringData2: Float32Array; // r, g, b, thickness
  private rA: THREE.InstancedBufferAttribute;
  private rB: THREE.InstancedBufferAttribute;
  private list: Ring[] = [];
  private readonly ringCap = 128;

  private decalGeo: THREE.InstancedBufferGeometry;
  private dA: Float32Array; // x, y, z, rot
  private dB: Float32Array; // sx, sz, alpha, shape(0 radial,1 line)
  private dC: Float32Array; // heat, seed
  private aDA: THREE.InstancedBufferAttribute;
  private aDB: THREE.InstancedBufferAttribute;
  private aDC: THREE.InstancedBufferAttribute;
  private decalAge: Float32Array;
  private decalLife: Float32Array;
  private decalAlpha: Float32Array;
  private next = 0;
  readonly decalCap = 64;

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    // rings
    this.ringGeo = new THREE.InstancedBufferGeometry();
    this.ringGeo.index = quad.index;
    this.ringGeo.setAttribute('position', quad.attributes.position!);
    this.ringData = new Float32Array(this.ringCap * 4);
    this.ringData2 = new Float32Array(this.ringCap * 4);
    this.rA = new THREE.InstancedBufferAttribute(this.ringData, 4).setUsage(THREE.DynamicDrawUsage);
    this.rB = new THREE.InstancedBufferAttribute(this.ringData2, 4).setUsage(THREE.DynamicDrawUsage);
    this.ringGeo.setAttribute('iA', this.rA);
    this.ringGeo.setAttribute('iB', this.rB);
    this.ringGeo.instanceCount = 0;
    this.rings = new THREE.Mesh(this.ringGeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 iA; attribute vec4 iB; varying vec2 vP; varying vec4 vB; varying float vR;
        void main() {
          float R = iA.w + iB.w;
          vP = position.xz * R; vB = iB; vR = iA.w;
          vec3 p = vec3(iA.x + position.x * R, iA.y, iA.z + position.z * R);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying vec4 vB; varying float vR;
        void main() {
          float d = length(vP) - vR;
          float a = exp(-d * d / max(0.02, vB.w * vB.w)) + smoothstep(0.0, -vR, d) * 0.08;
          gl_FragColor = vec4(vB.rgb * a, 1.0);
        }`,
    }));
    this.rings.frustumCulled = false;
    this.rings.renderOrder = 15;

    // decals
    this.decalGeo = new THREE.InstancedBufferGeometry();
    this.decalGeo.index = quad.index;
    this.decalGeo.setAttribute('position', quad.attributes.position!);
    const n = this.decalCap;
    this.dA = new Float32Array(n * 4);
    this.dB = new Float32Array(n * 4);
    this.dC = new Float32Array(n * 2);
    this.aDA = new THREE.InstancedBufferAttribute(this.dA, 4).setUsage(THREE.DynamicDrawUsage);
    this.aDB = new THREE.InstancedBufferAttribute(this.dB, 4).setUsage(THREE.DynamicDrawUsage);
    this.aDC = new THREE.InstancedBufferAttribute(this.dC, 2).setUsage(THREE.DynamicDrawUsage);
    this.decalGeo.setAttribute('iA', this.aDA);
    this.decalGeo.setAttribute('iB', this.aDB);
    this.decalGeo.setAttribute('iC', this.aDC);
    this.decalGeo.instanceCount = n;
    this.decalAge = new Float32Array(n).fill(1e9);
    this.decalLife = new Float32Array(n).fill(1);
    this.decalAlpha = new Float32Array(n);
    this.decals = new THREE.Mesh(this.decalGeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: /* glsl */ `
        attribute vec4 iA; attribute vec4 iB; attribute vec2 iC;
        varying vec2 vP; varying vec4 vB; varying vec2 vC;
        void main() {
          vP = position.xz; vB = iB; vC = iC;
          float c = cos(iA.w), s = sin(iA.w);
          vec2 q = vec2(position.x * iB.x, position.z * iB.y);
          q = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(iA.x + q.x, iA.y, iA.z + q.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying vec4 vB; varying vec2 vC;
        float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1)) + vC.y * 17.0) * 43758.5); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
        void main() {
          float d = vB.w > 0.5 ? max(abs(vP.y) * 1.0, smoothstep(0.7, 1.0, abs(vP.x))) : length(vP);
          float edge = 0.62 + n(vP * 5.0) * 0.38;
          float a = smoothstep(edge, edge - 0.45, d);
          if (a <= 0.003 || vB.z <= 0.003) discard;
          float heat = vC.x * smoothstep(0.55, 0.0, d);
          vec3 col = mix(vec3(0.07, 0.045, 0.035), vec3(4.0, 1.2, 0.25), heat);
          float alpha = a * vB.z * (0.82 + n(vP * 9.0) * 0.18);
          gl_FragColor = vec4(col, max(alpha, heat * a));
        }`,
    }));
    this.decals.frustumCulled = false;
    this.decals.renderOrder = 2;
  }

  ring(x: number, z: number, r0: number, r1: number, life: number, color: number, intensity = 1.5, width = 0.6): void {
    if (this.list.length >= this.ringCap) this.list.shift();
    this.list.push({ x, z, r0, r1, w: width, life, max: life, col: new THREE.Color(color).multiplyScalar(intensity), y: groundHeight(x, z) + 0.15 });
  }

  /** Scorch decal. shape: 0 radial, 1 line (sx = half length, sz = half width). */
  scorch(x: number, z: number, sx: number, sz: number, rot = 0, shape = 0, life = 25, heat = 1, alpha = 0.5): void {
    const i = this.next;
    this.next = (this.next + 1) % this.decalCap;
    const y = shape > 0.5 ? 0.06 : groundHeight(x, z) + 0.06;
    this.dA[i * 4] = x; this.dA[i * 4 + 1] = y; this.dA[i * 4 + 2] = z; this.dA[i * 4 + 3] = rot;
    this.dB[i * 4] = sx; this.dB[i * 4 + 1] = sz; this.dB[i * 4 + 2] = alpha; this.dB[i * 4 + 3] = shape;
    this.dC[i * 2] = heat; this.dC[i * 2 + 1] = Math.random();
    this.decalAge[i] = 0;
    this.decalLife[i] = life;
    this.decalAlpha[i] = alpha;
  }

  update(dt: number): void {
    // rings
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const r = this.list[i]!;
      r.life -= dt;
      if (r.life <= 0) { this.list.splice(i, 1); continue; }
      const k = 1 - r.life / r.max;
      const e = 1 - Math.pow(1 - k, 3);
      const rad = r.r0 + (r.r1 - r.r0) * e;
      const fade = (1 - k) * (1 - k);
      const j = n * 4;
      this.ringData[j] = r.x; this.ringData[j + 1] = r.y; this.ringData[j + 2] = r.z; this.ringData[j + 3] = rad;
      this.ringData2[j] = r.col.r * fade; this.ringData2[j + 1] = r.col.g * fade; this.ringData2[j + 2] = r.col.b * fade;
      this.ringData2[j + 3] = r.w * (1 + k);
      n++;
    }
    this.ringGeo.instanceCount = n;
    if (n) { this.rA.needsUpdate = true; this.rB.needsUpdate = true; }
    // decals
    for (let i = 0; i < this.decalCap; i++) {
      if (this.decalAge[i]! > 1e8) { this.dB[i * 4 + 2] = 0; continue; }
      const age = (this.decalAge[i] = this.decalAge[i]! + dt);
      const life = this.decalLife[i]!;
      if (age >= life) { this.decalAge[i] = 1e9; this.dB[i * 4 + 2] = 0; continue; }
      const fade = Math.min(1, (life - age) / 4);
      this.dB[i * 4 + 2] = this.decalAlpha[i]! * fade;
      this.dC[i * 2] = Math.max(0, this.dC[i * 2]! - dt * 0.9);
    }
    this.aDB.needsUpdate = true;
    this.aDC.needsUpdate = true;
    this.aDA.needsUpdate = true;
  }

  clear(): void {
    this.list.length = 0;
    this.decalAge.fill(1e9);
  }
}
