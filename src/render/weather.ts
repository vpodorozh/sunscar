// Drifting sand streaks (DESIGN §12): GPU-animated instanced quads; storm raises the visible count.
import * as THREE from 'three';

const MAX = 1500;
const BASE = 400;

export class Weather {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private storm = 0;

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
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime; uniform vec3 uCenter; uniform float uVisible; uniform float uStorm;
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
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vec3 wdir = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.18, 0.0)).xyz);
          vec2 ax = normalize(wdir.xy + 1e-4);
          vec2 pe = vec2(-ax.y, ax.x);
          float len = mix(2.5, 7.0, aSeed.y) * (1.0 + uStorm * 0.8);
          float w = mix(0.05, 0.14, aSeed.x);
          mv.xy += ax * position.x * len + pe * position.y * w;
          gl_Position = projectionMatrix * mv;
          vA = on * mix(0.08, 0.22, aSeed.z) * (1.0 + uStorm * 1.5);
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
  }

  update(dt: number, time: number, center: THREE.Vector2, storm: boolean): void {
    this.storm += ((storm ? 1 : 0) - this.storm) * Math.min(1, dt / 1.5);
    const u = this.mat.uniforms;
    u.uTime!.value = time;
    (u.uCenter!.value as THREE.Vector3).set(center.x, 0, center.y);
    u.uStorm!.value = this.storm;
    u.uVisible!.value = (BASE + (MAX - BASE) * this.storm) / MAX;
  }

  get stormAmount(): number { return this.storm; }
}
