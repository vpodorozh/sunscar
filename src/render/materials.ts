// Patched MeshStandardMaterial: per-vertex albedo (vertex colours) + per-vertex glow mask + juice uniforms.
import * as THREE from 'three';

/**
 * Share of the scene fog that gameplay objects (enemies, turrets, pads, the fortress) take, 0..1. world.ts eases it
 * down while a storm runs so the field stays readable through storm fog (release review #1 S2); terrain, props and
 * sky keep the full fog, so the storm still reads as a storm.
 */
export const GAMEPLAY_FOG = { value: 1 };
/** Storm rim light on gameplay glow materials (fresnel, linear RGB); world.ts scales it with the storm. */
export const STORM_RIM = { value: new THREE.Color(0, 0, 0) };

const FOG_LIFT_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor * uGameplayFog );
#endif`;

/** Patch a compiled shader so its fog follows GAMEPLAY_FOG (call from onBeforeCompile). */
export function patchGameplayFog(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uGameplayFog = GAMEPLAY_FOG;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uGameplayFog;')
    .replace('#include <fog_fragment>', FOG_LIFT_FRAGMENT);
}

/** Make a built-in material a gameplay object for fog purposes (chains any existing onBeforeCompile). */
export function liftFromFog<T extends THREE.Material>(mat: T): T {
  const prev = mat.onBeforeCompile.bind(mat);
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, r) => { prev(shader, r); patchGameplayFog(shader); };
  mat.customProgramCacheKey = () => `${prevKey()}|gameplay-fog`;
  return mat;
}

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
  /** Gameplay object: fog follows GAMEPLAY_FOG (storm readability). */
  gameplay?: boolean;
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
  const gameplay = !!o.gameplay;
  mat.customProgramCacheKey = () => (instanced ? 'glow-inst' : 'glow') + (gameplay ? '-gp' : '');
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
    if (gameplay) {
      patchGameplayFog(shader);
      shader.uniforms.uStormRim = STORM_RIM;
      shader.fragmentShader = shader.fragmentShader
        .replace('uniform vec3 uRim;', 'uniform vec3 uRim;\nuniform vec3 uStormRim;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\ntotalEmissiveRadiance += uStormRim * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0);');
    }
  };
  return mat;
}
