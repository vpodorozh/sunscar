// Camera-facing glowing line segments in one draw call (tracers, lance beams, arcs, orbital column).
// Immediate mode: effects push segments every frame between begin() and end().
import * as THREE from 'three';

export class Beams {
  readonly mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private a: Float32Array;
  private b: Float32Array;
  private c: Float32Array;
  private aA: THREE.InstancedBufferAttribute;
  private aB: THREE.InstancedBufferAttribute;
  private aC: THREE.InstancedBufferAttribute;
  private n = 0;
  /** Brightness budget shared with the additive particles (fx/juice.ts, release review #1 S2). */
  private readonly uGain = { value: 1 };
  get gain(): number { return this.uGain.value; }
  set gain(k: number) { this.uGain.value = k; }

  constructor(readonly cap = 2048) {
    const quad = new THREE.PlaneGeometry(1, 2).translate(0.5, 0, 0); // x: 0..1 along, y: -1..1 across
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position!);
    geo.setAttribute('uv', quad.attributes.uv!);
    this.a = new Float32Array(cap * 4); // start.xyz, width
    this.b = new Float32Array(cap * 4); // end.xyz, softness
    this.c = new Float32Array(cap * 4); // rgb (HDR), alpha
    this.aA = new THREE.InstancedBufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage);
    this.aB = new THREE.InstancedBufferAttribute(this.b, 4).setUsage(THREE.DynamicDrawUsage);
    this.aC = new THREE.InstancedBufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iA', this.aA);
    geo.setAttribute('iB', this.aB);
    geo.setAttribute('iC', this.aC);
    geo.instanceCount = 0;
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uGain: this.uGain },
      vertexShader: /* glsl */ `
        attribute vec4 iA; attribute vec4 iB; attribute vec4 iC;
        varying vec2 vUv; varying vec4 vC; varying float vSoft;
        void main() {
          vec4 a = modelViewMatrix * vec4(iA.xyz, 1.0);
          vec4 b = modelViewMatrix * vec4(iB.xyz, 1.0);
          vec2 d = b.xy - a.xy;
          float l = length(d);
          vec2 ax = l > 1e-5 ? d / l : vec2(1.0, 0.0);
          vec2 pe = vec2(-ax.y, ax.x);
          float w = iA.w;
          vec4 p = mix(a, b, position.x);
          p.xy += ax * (position.x * 2.0 - 1.0) * w * 0.5;
          p.xy += pe * position.y * w;
          gl_Position = projectionMatrix * p;
          vUv = vec2(position.x, position.y);
          vC = iC; vSoft = iB.w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uGain;
        varying vec2 vUv; varying vec4 vC; varying float vSoft;
        void main() {
          float d = abs(vUv.y);
          float core = exp(-d * d * 30.0);
          float halo = exp(-d * d * 4.0) * vSoft;
          float ends = smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.96, vUv.x);
          gl_FragColor = vec4(vC.rgb * (core + halo) * vC.a * ends * uGain, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 22;
  }

  begin(): void { this.n = 0; }

  /** Push a segment; colour is HDR (multiply for intensity). */
  seg(ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, r: number, g: number, b: number, alpha = 1, soft = 0.5): void {
    if (this.n >= this.cap) return;
    const i = this.n++ * 4;
    this.a[i] = ax; this.a[i + 1] = ay; this.a[i + 2] = az; this.a[i + 3] = width;
    this.b[i] = bx; this.b[i + 1] = by; this.b[i + 2] = bz; this.b[i + 3] = soft;
    this.c[i] = r; this.c[i + 1] = g; this.c[i + 2] = b; this.c[i + 3] = alpha;
  }

  end(): void {
    this.geo.instanceCount = this.n;
    if (this.n > 0) {
      for (const at of [this.aA, this.aB, this.aC]) { at.addUpdateRange(0, this.n * 4); at.needsUpdate = true; }
    }
  }

  get count(): number { return this.n; }
}
