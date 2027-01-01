// Ground overlays: range ring (+ min range), orbital reticle, cannon reticle with cooldown arc, stasis aura discs.
import * as THREE from 'three';
import type { GameState } from '../sim/types';
import { C } from './palette';

/**
 * Set each frame before setRange (by PadStates): the previewed build is unaffordable, so its range ring is dashed.
 */
export const rangeStyle = { unaffordable: false };

const DASHES = { range: 32, minRange: 24 };

function ringMaterial(color: number, dashes: number, fill: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: {
      uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uDash: { value: dashes }, uFill: { value: fill },
      uGap: { value: 0.35 }, uArc: { value: 1 }, uWidth: { value: 0.03 }, uAlpha: { value: 1 }, uPulse: { value: 0 },
    },
    vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uDash, uFill, uArc, uWidth, uAlpha, uPulse, uGap;
      varying vec2 vP;
      void main() {
        float r = length(vP);
        if (r > 1.0) discard;
        float ang = atan(vP.y, vP.x) / 6.28318 + 0.5;
        float ring = smoothstep(1.0, 1.0 - uWidth * 0.5, r) * smoothstep(1.0 - uWidth * 2.0, 1.0 - uWidth, r);
        float dash = uDash > 0.0 ? step(0.5, fract(ang * uDash + uTime * 0.05)) : 1.0;
        float arc = step(ang, uArc);
        float fill = uFill * smoothstep(0.0, 1.0, r) * (0.6 + 0.4 * sin(r * 30.0 - uTime * 4.0) * uPulse);
        float a = (ring * mix(uGap, 1.0, dash) * mix(0.25, 1.0, arc) + fill) * uAlpha;
        gl_FragColor = vec4(uColor * (1.0 + ring), a);
      }`,
  });
}

export class Overlays {
  private range: THREE.Mesh;
  private minRange: THREE.Mesh;
  private orbital: THREE.Mesh;
  private cannon: THREE.Mesh;
  private auras: THREE.InstancedMesh;
  private auraMat: THREE.ShaderMaterial;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    // solid ring = range; dashed (full gaps) = minimum range, or a build you cannot afford
    this.range = new THREE.Mesh(disc, ringMaterial(C.padHover, 0, 0.06));
    (this.range.material as THREE.ShaderMaterial).uniforms.uGap!.value = 0;
    this.minRange = new THREE.Mesh(disc, ringMaterial(C.danger, DASHES.minRange, 0.05));
    (this.minRange.material as THREE.ShaderMaterial).uniforms.uGap!.value = 0;
    (this.minRange.material as THREE.ShaderMaterial).uniforms.uWidth!.value = 0.06;
    this.orbital = new THREE.Mesh(disc, ringMaterial(0xbfefff, 0, 0.14));
    (this.orbital.material as THREE.ShaderMaterial).uniforms.uPulse!.value = 1;
    this.cannon = new THREE.Mesh(disc, ringMaterial(0xffc46b, 0, 0.1));
    (this.cannon.material as THREE.ShaderMaterial).uniforms.uWidth!.value = 0.08;
    for (const o of [this.range, this.minRange, this.orbital, this.cannon]) { o.visible = false; o.renderOrder = 40; o.frustumCulled = false; }
    this.auraMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(C.soliteBlue) } },
      vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uColor; varying vec2 vP;
        void main() {
          float r = length(vP);
          if (r > 1.0) discard;
          float edge = smoothstep(0.9, 1.0, r) * smoothstep(1.0, 0.97, r);
          float wave = smoothstep(0.08, 0.0, abs(r - fract(uTime * 0.35)));
          float a = 0.035 + edge * 0.35 + wave * 0.12 * (1.0 - r);
          gl_FragColor = vec4(uColor * a, 1.0);
        }`,
    });
    this.auras = new THREE.InstancedMesh(disc, this.auraMat, 22);
    this.auras.count = 0;
    this.auras.frustumCulled = false;
    this.auras.renderOrder = 3;
    scene.add(this.range, this.minRange, this.orbital, this.cannon, this.auras);
  }

  setRange(x: number, z: number, r: number | null, minR = 0, color: number = C.padHover): void {
    this.range.visible = r !== null;
    if (r !== null) {
      this.range.position.set(x, 0.3, z);
      this.range.scale.setScalar(r);
      const u = (this.range.material as THREE.ShaderMaterial).uniforms;
      u.uColor!.value.setHex(color);
      u.uDash!.value = rangeStyle.unaffordable ? DASHES.range : 0;
    }
    this.minRange.visible = r !== null && minR > 0;
    if (r !== null && minR > 0) { this.minRange.position.set(x, 0.32, z); this.minRange.scale.setScalar(minR); }
  }

  setOrbital(x: number, z: number, r: number | null): void {
    this.orbital.visible = r !== null;
    if (r !== null) { this.orbital.position.set(x, 0.4, z); this.orbital.scale.setScalar(r); }
  }

  /** Cannon reticle: splash radius and cooldown arc (ready = 1). */
  setCannon(x: number, z: number, r: number | null, ready: number): void {
    this.cannon.visible = r !== null;
    if (r !== null) {
      this.cannon.position.set(x, 0.4, z);
      this.cannon.scale.setScalar(r);
      const u = (this.cannon.material as THREE.ShaderMaterial).uniforms;
      u.uArc!.value = ready;
      u.uAlpha!.value = ready >= 1 ? 1 : 0.55;
    }
  }

  sync(s: GameState, rangeOf: (id: number) => number, time: number): void {
    let n = 0;
    for (const t of s.turrets) {
      if (t.type !== 'stasis') continue;
      const r = rangeOf(t.id);
      this.p.set(t.x, 0.12, t.z);
      this.s.set(r, 1, r);
      this.m.compose(this.p, this.q, this.s);
      this.auras.setMatrixAt(n++, this.m);
    }
    this.auras.count = n;
    this.auras.instanceMatrix.needsUpdate = true;
    this.auraMat.uniforms.uTime!.value = time;
    for (const o of [this.range, this.minRange, this.orbital, this.cannon]) (o.material as THREE.ShaderMaterial).uniforms.uTime!.value = time;
  }
}
