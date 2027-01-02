// FinalPass (DESIGN §12): chromatic aberration, additive flash, vignette, red damage vignette,
// desaturation, heat-haze UV wobble in the horizon band, film grain. Runs on linear HDR before OutputPass.
// Release review #1 S2: a highlight shoulder (max channel above uKnee rolls off towards uKnee + uHeadroom, hue kept)
// runs before the additive post flash, so stacked effects read as hot colour while Orbital / Green Flash still
// white out.
import * as THREE from 'three';

export const FinalShader = {
  name: 'SunscarFinal',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uChroma: { value: 0 },
    uFlash: { value: new THREE.Color(0, 0, 0) },
    uVignette: { value: 0.35 },
    uDamage: { value: 0 },
    uDesat: { value: 0 },
    uHaze: { value: 0.0012 },
    uGrain: { value: 0.03 },
    uEdgeGlow: { value: new THREE.Color(0, 0, 0) },
    uLoad: { value: 0 },
    uKnee: { value: 1.4 },
    uHeadroom: { value: 2.6 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uChroma, uVignette, uDamage, uDesat, uHaze, uGrain, uKnee, uHeadroom;
    uniform vec3 uFlash, uEdgeGlow;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      // heat haze in the upper band (towards the horizon)
      float band = smoothstep(0.55, 0.65, uv.y) * (1.0 - smoothstep(0.72, 0.8, uv.y));
      uv.x += sin(uv.y * 160.0 + uTime * 5.0) * uHaze * band;
      uv.y += cos(uv.x * 120.0 + uTime * 3.7) * uHaze * 0.6 * band;
      vec2 c = uv - 0.5;
      vec3 col;
      if (uChroma > 0.0005) {
        vec2 off = c * uChroma * 2.0;
        col.r = texture2D(tDiffuse, uv + off).r;
        col.g = texture2D(tDiffuse, uv).g;
        col.b = texture2D(tDiffuse, uv - off).b;
      } else {
        col = texture2D(tDiffuse, uv).rgb;
      }
      // highlight shoulder: compress the max channel above the knee, scale rgb together so the hue survives
      float m = max(col.r, max(col.g, col.b));
      if (m > uKnee) {
        float over = m - uKnee;
        col *= (uKnee + over / (1.0 + over / uHeadroom)) / m;
      }
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(l), clamp(uDesat, 0.0, 1.0));
      float r2 = dot(c, c);
      float vig = smoothstep(0.15, 0.75, r2 * 1.6);
      col *= 1.0 - vig * uVignette;
      col += vec3(0.9, 0.05, 0.02) * vig * uDamage * 1.6;
      col += uEdgeGlow * vig * 1.2;
      col += uFlash;
      float g = hash(vUv * 1024.0 + fract(uTime * 7.13) * 100.0) - 0.5;
      col += col * g * uGrain * 2.0 + g * uGrain * 0.05;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};
