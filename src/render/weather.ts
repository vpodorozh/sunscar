// Drifting sand streaks (DESIGN §12): GPU-animated instanced quads; storm raises the visible count. On maps whose
// storms sweep one flank (MapDef.storm 'alternate', GameState.stormSide; P3-A) the extra storm streaks and a rolling
// dust wall stay inside that flank's area, so the player reads which side the storm is on.
import * as THREE from 'three';

const MAX = 1500;
const BASE = 400;

/** Ground area a one-sided storm covers: centre and radius (world units). */
export interface StormArea { x: number; z: number; r: number }

export class Weather {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private storm = 0;
  /** 0 = storm everywhere, 1 = storm confined to `area` (eased). */
  private sided = 0;
  private area: StormArea = { x: 0, z: 0, r: 1 };
  /** Rolling dust wall around a one-sided storm's area. */
  readonly wall: THREE.Mesh;
  private wallMat: THREE.ShaderMaterial;

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position!);
    geo.setAttribute('uv', quad.attributes.uv!);
    const seeds = new Float32Array(MAX * 4);
    for (let i = 0; i < MAX; i++) {
      seeds[i * 4] = Math.random();
      seeds[i * 4 + 1] = Math.random();
      seeds[i * 4 + 2] = Math.random();
      seeds[i * 4 + 3] = i / MAX;
    }
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    geo.instanceCount = MAX;
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uCenter: { value: new THREE.Vector3() },
        uVisible: { value: BASE / MAX },
        uStorm: { value: 0 },
        uColor: { value: new THREE.Color(0xf2c48a) },
        uBaseFrac: { value: BASE / MAX },
        uSide: { value: new THREE.Vector4(0, 0, 1, 0) },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime; uniform vec3 uCenter; uniform float uVisible; uniform float uStorm;
        uniform float uBaseFrac; uniform vec4 uSide;
        varying vec2 vUv; varying float vA;
        void main() {
          vUv = uv;
          float on = step(aSeed.w, uVisible);
          float speed = mix(14.0, 34.0, aSeed.z) * (1.0 + uStorm * 1.2);
          vec3 box = vec3(180.0, 10.0, 130.0);
          vec3 p = vec3(aSeed.x * box.x, 0.4 + aSeed.y * aSeed.y * box.y * (1.0 + uStorm), aSeed.z * box.z);
          p.x = mod(p.x + uTime * speed - uCenter.x + box.x * 0.5, box.x) - box.x * 0.5 + uCenter.x;
          p.z = mod(p.z + uTime * speed * 0.18 - uCenter.z + box.z * 0.5, box.z) - box.z * 0.5 + uCenter.z;
          p.y += sin(uTime * 2.0 + aSeed.x * 40.0) * 0.3;
          // one-sided storm: storm-only streaks (and the storm boost) fade outside the flank's area
          float inSide = 1.0 - smoothstep(uSide.z * 0.75, uSide.z * 1.1, distance(p.xz, uSide.xy));
          float sideK = mix(1.0, inSide, uSide.w);
          on *= mix(1.0, sideK, step(uBaseFrac, aSeed.w));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vec3 wdir = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.18, 0.0)).xyz);
          vec2 ax = normalize(wdir.xy + 1e-4);
          vec2 pe = vec2(-ax.y, ax.x);
          float st = uStorm * sideK;
          float len = mix(2.5, 7.0, aSeed.y) * (1.0 + st * 0.8);
          float w = mix(0.05, 0.14, aSeed.x);
          mv.xy += ax * position.x * len + pe * position.y * w;
          gl_Position = projectionMatrix * mv;
          vA = on * mix(0.08, 0.22, aSeed.z) * (1.0 + st * 1.5);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying vec2 vUv; varying float vA;
        void main() {
          float a = vA * (1.0 - abs(vUv.x * 2.0 - 1.0)) * (1.0 - abs(vUv.y * 2.0 - 1.0));
          if (a < 0.002) discard;
          gl_FragColor = vec4(uColor, a);
        }`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;

    // dust wall: an open cylinder (unit radius, scaled to the area) with scrolling billows, brightest at the base
    const wallGeo = new THREE.CylinderGeometry(1, 1.08, 1, 48, 1, true);
    wallGeo.translate(0, 0.5, 0);
    this.wallMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uAmount: { value: 0 }, uColor: { value: new THREE.Color(0xf2c48a) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uAmount; uniform vec3 uColor; varying vec2 vUv;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 p = vec2(vUv.x * 40.0 + uTime * 1.6, vUv.y * 3.0 - uTime * 0.35);
          float b = n(p) * 0.6 + n(p * 2.3 + 7.0) * 0.4;
          float a = uAmount * (1.0 - vUv.y) * (1.0 - vUv.y) * (0.3 + 0.7 * b) * 0.32;
          if (a < 0.003) discard;
          gl_FragColor = vec4(uColor * (0.85 + 0.3 * b), a);
        }`,
    });
    this.wall = new THREE.Mesh(wallGeo, this.wallMat);
    this.wall.frustumCulled = false;
    this.wall.renderOrder = 4;
    this.wall.visible = false;
    this.mesh.add(this.wall); // one scene node: world.ts adds `mesh`
  }

  /** Streak tint (calm, storm) from the map's look. */
  setColors(calm: number, storm: number): void {
    this.calm.setHex(calm);
    this.stormCol.setHex(storm);
  }
  private calm = new THREE.Color(0xf2c48a);
  private stormCol = new THREE.Color(0xf2c48a);

  /**
   * `side`: area of a one-sided storm (null = table storm over the whole map). Callers pass the current area while
   * the storm lasts; after it ends the last area is kept so the fade-out stays put.
   */
  update(dt: number, time: number, center: THREE.Vector2, storm: boolean, side: StormArea | null = null): void {
    this.storm += ((storm ? 1 : 0) - this.storm) * Math.min(1, dt / 1.5);
    if (side && storm) this.area = side;
    this.sided += ((side && storm ? 1 : storm ? 0 : this.sided) - this.sided) * Math.min(1, dt / 0.8);
    const u = this.mat.uniforms;
    u.uTime!.value = time;
    (u.uCenter!.value as THREE.Vector3).set(center.x, 0, center.y);
    u.uStorm!.value = this.storm;
    // a one-sided storm raises fewer streaks overall (they gather in one flank)
    u.uVisible!.value = (BASE + (MAX - BASE) * this.storm * (1 - 0.35 * this.sided)) / MAX;
    (u.uSide!.value as THREE.Vector4).set(this.area.x, this.area.z, this.area.r, this.sided);
    (u.uColor!.value as THREE.Color).copy(this.calm).lerp(this.stormCol, this.storm);
    const wallK = this.storm * this.sided;
    this.wall.visible = wallK > 0.01;
    if (this.wall.visible) {
      this.wall.position.set(this.area.x, -0.5, this.area.z);
      this.wall.scale.set(this.area.r, 9, this.area.r);
      this.wallMat.uniforms.uTime!.value = time;
      this.wallMat.uniforms.uAmount!.value = wallK;
      (this.wallMat.uniforms.uColor!.value as THREE.Color).copy(this.stormCol);
    }
  }

  get stormAmount(): number { return this.storm; }
}
