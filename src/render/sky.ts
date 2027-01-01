// Sky dome: vertical dusk gradient + sun disc + three faint moons (DESIGN §12). Colours come from the map's Look
// (P3-A); applySkyLook re-tints the same mesh on a map change.
import * as THREE from 'three';
import { SCAR_LOOK } from './looks/scar';
import type { Look } from './looks';

/** Point the sky's colours, sun and moons at a look (same material, uniforms only). */
export function applySkyLook(sky: THREE.Mesh, look: Look, sunDir: THREE.Vector3): void {
  const u = (sky.material as THREE.ShaderMaterial).uniforms;
  (u.uZenith!.value as THREE.Color).setHex(look.sky.zenith);
  (u.uHorizon!.value as THREE.Color).setHex(look.sky.horizon);
  (u.uGround!.value as THREE.Color).setHex(look.sky.ground);
  (u.uSunCol!.value as THREE.Color).setHex(look.sky.sunCol);
  (u.uStormCol!.value as THREE.Vector3).set(...look.sky.storm);
  (u.uSunDir!.value as THREE.Vector3).copy(sunDir).normalize();
  u.uMoons!.value = look.sky.moons;
}

export function buildSky(sunDir: THREE.Vector3, look: Look = SCAR_LOOK): THREE.Mesh {
  const geo = new THREE.SphereGeometry(600, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uSunCol: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() },
      uStorm: { value: 0 },
      uStormCol: { value: new THREE.Vector3() },
      uMoons: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * p;
        gl_Position.z = gl_Position.w; // at far plane
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uSunCol; uniform vec3 uSunDir; uniform float uStorm;
      uniform vec3 uStormCol; uniform float uMoons;
      varying vec3 vDir;
      float moon(vec3 d, vec3 c, float r) { float a = dot(d, normalize(c)); return smoothstep(cos(r), cos(r * 0.8), a); }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55));
        col = mix(col, uGround, smoothstep(0.02, -0.12, h));
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunCol * (pow(s, 900.0) * 6.0 + pow(s, 24.0) * 0.55 + pow(s, 4.0) * 0.18);
        float m = moon(d, vec3(0.5, 0.55, -0.65), 0.03) + moon(d, vec3(0.2, 0.42, -0.9), 0.018) + moon(d, vec3(-0.35, 0.62, -0.7), 0.012);
        col += vec3(0.85, 0.9, 1.0) * m * 0.35 * uMoons * smoothstep(0.1, 0.5, h);
        col = mix(col, uStormCol, uStorm * 0.6);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  applySkyLook(mesh, look, sunDir);
  return mesh;
}
