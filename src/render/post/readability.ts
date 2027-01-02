// Release review #1 S2: readability under heavy effects. Per-map post settings (Look.post), the capped bloom
// high-pass, and the adaptive response to the effects load Juice reports each frame (PostUniforms.uLoad, 0..1).
//
// How the budget works, brightest source first:
//   - additive particles and beams scale down together as the live additive count climbs (fx/juice.ts → gain);
//   - the bloom high-pass clamps each pixel's contribution (`cap`, luminance), so a pile of overlapping sparks blooms
//     like one hot spark instead of a white disc; strength and cap shrink further with load;
//   - the final pass compresses highlights above a knee (max channel, hue kept) before ACES, and exposure eases off a
//     little with load, so sustained fire reads as hot colour rather than clipped white.
// The post flash (uFlash: Orbital strike, Green Flash, the core hit) is added after the shoulder and stays a white-out.

/** Per-map post settings (render/looks). Every field is optional; DEFAULT_POST fills the rest. */
export interface PostLook {
  /** Bloom luminance threshold (linear HDR). */
  bloomThreshold?: number;
  bloomStrength?: number;
  bloomRadius?: number;
  /** Highest luminance one pixel feeds into the bloom. */
  bloomCap?: number;
  /** Tone-mapping exposure at rest. */
  exposure?: number;
  /** Final-pass shoulder: highlights above `knee` (max channel, linear) roll off towards knee + headroom. */
  knee?: number;
  headroom?: number;
  /** 0..1: share of the storm fog that stays (the rest is lifted: density eases back toward the calm value). */
  stormFog?: number;
  /** Storm sun floor (main.ts dims the sun by 1.3 in a storm); 0 = no floor. */
  stormSun?: number;
}

export const DEFAULT_POST: Required<PostLook> = {
  bloomThreshold: 1.6,
  bloomStrength: 0.9,
  bloomRadius: 0.6,
  bloomCap: 3.2,
  exposure: 1.0,
  knee: 1.4,
  headroom: 2.6,
  stormFog: 0.8,
  stormSun: 0,
};

export function postOf(look: PostLook | undefined): Required<PostLook> {
  return { ...DEFAULT_POST, ...look };
}

/** Bloom and exposure for a frame: the map's settings eased by the effects load (0 = calm, 1 = saturated). */
export function adaptPost(p: Required<PostLook>, load: number): { strength: number; radius: number; threshold: number; cap: number; exposure: number; headroom: number } {
  const k = Math.min(1, Math.max(0, load));
  return {
    strength: p.bloomStrength * (1 - 0.45 * k),
    radius: p.bloomRadius,
    threshold: p.bloomThreshold * (1 + 0.25 * k),
    cap: p.bloomCap * (1 - 0.35 * k),
    exposure: p.exposure * (1 - 0.08 * k),
    headroom: p.headroom * (1 - 0.4 * k),
  };
}

/** UnrealBloomPass high-pass with a per-pixel luminance cap (`luminosityCap`). */
export const CAPPED_HIGH_PASS = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec3 defaultColor;
  uniform float defaultOpacity;
  uniform float luminosityThreshold;
  uniform float smoothWidth;
  uniform float luminosityCap;
  varying vec2 vUv;
  void main() {
    vec4 texel = clamp(texture2D(tDiffuse, vUv), 0.0, 65504.0);
    float v = luminance(texel.xyz);
    vec4 outputColor = vec4(defaultColor.rgb, defaultOpacity);
    float alpha = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, v);
    texel.rgb *= min(1.0, luminosityCap / max(v, 1e-4));
    gl_FragColor = mix(outputColor, texel, alpha);
  }`;

/**
 * Enemy hit-flash fatigue: each hit adds 1 heat (capped at HEAT_MAX), heat decays at HEAT_DECAY per second. The first
 * hits flash at full strength; an enemy under sustained fire settles at HIT_FLASH_FLOOR instead of staying white.
 */
export const HEAT_MAX = 8;
export const HEAT_DECAY = 3;
export const HIT_FLASH_FLOOR = 0.3;
export function hitFlashAmp(heat: number): number {
  return HIT_FLASH_PEAK * Math.max(HIT_FLASH_FLOOR, 1 / (1 + 0.4 * Math.max(0, heat - 1.5)));
}
/** Peak per-enemy hit flash (was 1: a full flash saturated enemies on the bright maps). */
export const HIT_FLASH_PEAK = 0.8;

/**
 * Group flash budget: with more than GROUP_FLASH_FREE enemies flashing at once (an arc chain, a mortar splash on a
 * packed column) every flash scales by sqrt(free / n), down to GROUP_FLASH_FLOOR.
 */
export const GROUP_FLASH_FREE = 5;
export const GROUP_FLASH_FLOOR = 0.4;
export function groupFlashK(flashing: number): number {
  return flashing <= GROUP_FLASH_FREE ? 1 : Math.max(GROUP_FLASH_FLOOR, Math.sqrt(GROUP_FLASH_FREE / flashing));
}
