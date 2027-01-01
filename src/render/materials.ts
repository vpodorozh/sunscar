// Patched MeshStandardMaterial: per-vertex albedo (vertex colours) + per-vertex glow mask + juice uniforms.
import * as THREE from 'three';

export interface GlowUniforms {
  uGlowColor: { value: THREE.Color };
  uGlowIntensity: { value: number };
  /** whole-mesh white flash (additive emissive) */
  uFlash: { value: number };
  /** local-Y of a white band sweeping up the mesh (upgrade); < -50 = off */
  uSweep: { value: number };
  /** recoil distance applied along -Z to vertices with recoil mask */
  uRecoil: { value: number };
  /** additive emissive tint (overcharge) */
  uTint: { value: THREE.Color };
  /** 0..1 multiplier on glow (stun dimming) */
  uDim: { value: number };
  /** colour of the per-instance flash */
  uFlashColor: { value: THREE.Color };
  /** fresnel rim light (readability against sand) */
  uRim: { value: THREE.Color };
}

export interface GlowOptions {
  glowColor?: number;
  glowIntensity?: number;
  roughness?: number;
  metalness?: number;
  /** enables the per-instance `iFlash` attribute (InstancedMesh) */
  instanced?: boolean;
  transparent?: boolean;
  opacity?: number;
  rim?: number;
}

export type GlowMaterial = THREE.MeshStandardMaterial & { userData: { u: GlowUniforms } };

export function glowMaterial(o: GlowOptions = {}): GlowMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: o.roughness ?? 0.7,
    metalness: o.metalness ?? 0.25,
    flatShading: false,
    transparent: o.transparent ?? false,
    opacity: o.opacity ?? 1,
  }) as GlowMaterial;
  const u: GlowUniforms = {
    uGlowColor: { value: new THREE.Color(o.glowColor ?? 0xffffff) },
    uGlowIntensity: { value: o.glowIntensity ?? 2 },
    uFlash: { value: 0 },
    uSweep: { value: -100 },
    uRecoil: { value: 0 },
    uTint: { value: new THREE.Color(0, 0, 0) },
    uDim: { value: 1 },
    uFlashColor: { value: new THREE.Color(1, 0.97, 0.9) },
    uRim: { value: new THREE.Color(o.rim ?? 0x000000) },
  };
  mat.userData.u = u;
  const instanced = !!o.instanced;
  mat.customProgramCacheKey = () => (instanced ? 'glow-inst' : 'glow');
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float glow;
attribute float recoil;
${instanced ? 'attribute float iFlash;' : ''}
uniform float uRecoil;
varying float vGlow;
varying float vFlashI;
varying float vLocalY;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
transformed.z -= recoil * uRecoil;
vGlow = glow;
vLocalY = position.y;
${instanced ? 'vFlashI = iFlash;' : 'vFlashI = 0.0;'}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uGlowColor;
uniform float uGlowIntensity;
uniform float uFlash;
uniform float uSweep;
uniform vec3 uTint;
uniform float uDim;
uniform vec3 uFlashColor;
uniform vec3 uRim;
varying float vGlow;
varying float vFlashI;
varying float vLocalY;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
float sweepBand = uSweep > -50.0 ? exp(-pow((vLocalY - uSweep) * 1.6, 2.0)) : 0.0;
totalEmissiveRadiance += vColor.rgb * uGlowColor * vGlow * uGlowIntensity * uDim;
totalEmissiveRadiance += vec3(1.0, 0.97, 0.9) * (uFlash + sweepBand * 3.0) + uFlashColor * vFlashI * 2.5;
totalEmissiveRadiance += uTint * (0.35 + vGlow);
totalEmissiveRadiance += uRim * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);`,
      );
  };
  return mat;
}
