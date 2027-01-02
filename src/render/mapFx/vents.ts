// Emerald Terraces pressure vents view (CAMPAIGN §3.2), 5 draw calls: travertine stone rings, the hot pool in each ring
// (turquoise centre, amber mineral rim; it boils harder as pressure rises), the pressure gauge (one rim pip per point
// of `need`, amber → white-hot when nearly full), the eruption water column (rises fast, collapses slowly) and steam
// wisps over the vents and the two terrace pools (thicker as a vent fills). Eruptions are detected from the state (a
// vent's cooldown jumping up), so replays and saves look the same. Reads GameState only.
import * as THREE from 'three';
import { TERRACES_POOLS } from '../../sim/data/maps/terraces';
import type { GameState, MapDef, MechState } from '../../sim/types';
import { Geo } from '../geometry/builders';
import { groundHeight } from '../terrain';
import type { MapFxContext, MapFxView } from './index';

type VentsSt = Extract<MechState, { kind: 'vents' }>;

const RING_R = 2.7;
/** Eruption column: rise time, hold, fall time (s) and peak height. */
const RISE = 0.22;
const HOLD = 0.5;
const FALL = 1.1;
const PEAK = 12;
const WISPS_PER_VENT = 4;
const WISPS_PER_POOL = 3;

function ringGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  const k = 11;
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2;
    const r = 0.55 + ((i * 7) % 5) * 0.08;
    const c = [0xe8dcc0, 0xd8c8a4, 0xf0e6cc, 0xcdb890][i % 4]!;
    g.add(new THREE.IcosahedronGeometry(r, 0).scale(1.25, 0.55, 1), { x: Math.cos(a) * RING_R, y: 0.12, z: Math.sin(a) * RING_R, ry: a, color: c });
  }
  // a low travertine lip under the stones
  g.add(new THREE.TorusGeometry(RING_R, 0.42, 3, 22).rotateX(Math.PI / 2).scale(1, 0.5, 1), { y: 0.02, color: 0xe4d6b6 });
  return g.build();
}

const POOL_VS = /* glsl */ `
attribute float aP;
varying vec2 vUv;
varying float vP;
#include <fog_pars_vertex>
void main() {
  vUv = uv * 2.0 - 1.0;
  vP = aP;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const POOL_FS = /* glsl */ `
uniform float uTime;
uniform float uMotion;
varying vec2 vUv;
varying float vP;
#include <fog_pars_fragment>
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  vec3 deep = vec3(0.01, 0.12, 0.15);
  vec3 teal = vec3(0.03, 0.36, 0.34);
  vec3 amber = vec3(0.86, 0.42, 0.1);
  vec3 col = mix(deep, teal, smoothstep(0.0, 0.55, r));
  col = mix(col, amber, smoothstep(0.58, 0.92, r));
  // bubbles: cells that pop faster and wider as pressure rises
  float t = uTime * uMotion;
  vec2 g = vUv * (5.0 + vP * 2.0);
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash(id);
  float ph = fract(t * (0.6 + 1.8 * vP) + h);
  float b = smoothstep(0.32 * ph, 0.32 * ph - 0.08, length(f)) * step(h, 0.25 + 0.6 * vP) * (1.0 - ph);
  col += vec3(0.85, 1.0, 0.95) * b * (0.4 + 0.6 * vP) * (1.0 - smoothstep(0.7, 0.95, r));
  // a hot glow in the centre near eruption
  col += vec3(1.0, 0.75, 0.4) * smoothstep(0.6, 1.0, vP) * (1.0 - smoothstep(0.0, 0.5, r)) * 0.5;
  gl_FragColor = vec4(col, 0.92);
  #include <fog_fragment>
}`;

const WISP_VS = /* glsl */ `
attribute float aA;
varying vec2 vUv;
varying float vA;
#include <fog_pars_vertex>
void main() {
  vUv = uv * 2.0 - 1.0;
  vA = aA;
  // camera-facing quad: centre from the instance matrix, size from its x scale
  vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float sz = length(instanceMatrix[0].xyz);
  vec4 mvPosition = c + vec4(position.xy * sz, 0.0, 0.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const WISP_FS = /* glsl */ `
varying vec2 vUv;
varying float vA;
#include <fog_pars_fragment>
void main() {
  float r = length(vUv);
  float a = (1.0 - smoothstep(0.2, 1.0, r)) * vA;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vec3(0.97, 0.98, 0.95), a);
  #include <fog_fragment>
}`;

export function buildVentsView(map: MapDef, ctx: MapFxContext): MapFxView {
  const def = map.mechanic!;
  if (def.kind !== 'vents') throw new Error('vents view on a non-vents map');
  const group = new THREE.Group();
  group.name = 'mapfx-vents';
  const V = def.vents;
  const nV = V.length;
  const ys = V.map((v) => groundHeight(v.x, v.z));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v3 = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();

  // 1 stone rings
  const rings = new THREE.InstancedMesh(ringGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), nV);
  V.forEach((v, i) => rings.setMatrixAt(i, m.compose(v3.set(v.x, ys[i]!, v.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.3), sc.setScalar(1))));
  rings.instanceMatrix.needsUpdate = true;

  // 2 hot pools
  const poolGeo = new THREE.CircleGeometry(RING_R - 0.15, 28);
  poolGeo.rotateX(-Math.PI / 2);
  const aP = new THREE.InstancedBufferAttribute(new Float32Array(nV), 1);
  poolGeo.setAttribute('aP', aP);
  const poolU = { uTime: { value: 0 }, uMotion: { value: ctx.reducedMotion ? 0.25 : 1 }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) };
  const pools = new THREE.InstancedMesh(poolGeo, new THREE.ShaderMaterial({
    uniforms: poolU, vertexShader: POOL_VS, fragmentShader: POOL_FS, fog: true, transparent: true, depthWrite: false,
  }), nV);
  V.forEach((v, i) => pools.setMatrixAt(i, m.compose(v3.set(v.x, ys[i]! + 0.09, v.z), q.identity(), sc.setScalar(1))));
  pools.instanceMatrix.needsUpdate = true;
  pools.renderOrder = 2;

  // 3 gauge pips around each rim
  const need = Math.max(1, Math.round(def.need));
  const pipGeo = new THREE.BoxGeometry(0.5, 0.3, 0.75);
  const pips = new THREE.InstancedMesh(pipGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), nV * need);
  for (let i = 0; i < nV; i++) {
    for (let k = 0; k < need; k++) {
      const a = (k / need) * Math.PI * 2 - Math.PI / 2;
      const r = RING_R + 1.15;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
      pips.setMatrixAt(i * need + k, m.compose(v3.set(V[i]!.x + Math.cos(a) * r, ys[i]! + 0.3, V[i]!.z + Math.sin(a) * r), q, sc.setScalar(1)));
    }
  }
  pips.instanceMatrix.needsUpdate = true;

  // 4 eruption columns (one per vent, scaled to 0 while idle)
  const colGeo = new THREE.CylinderGeometry(0.7, 1.9, 1, 12, 4, true);
  colGeo.translate(0, 0.5, 0);
  const cpos = colGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cpos.count; i++) { // a ragged top
    const y = cpos.getY(i);
    if (y > 0.9) cpos.setY(i, y + Math.sin(i * 2.7) * 0.08);
  }
  colGeo.computeVertexNormals();
  const columns = new THREE.InstancedMesh(colGeo, new THREE.MeshStandardMaterial({
    color: 0xf4feff, emissive: 0x9fdce0, emissiveIntensity: 0.55, roughness: 0.35, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false,
  }), nV);
  columns.frustumCulled = false;
  columns.renderOrder = 6;

  // 5 steam wisps over vents and pools
  const wispSpots: { x: number; z: number; y: number; vent: number; ph: number }[] = [];
  V.forEach((v, i) => { for (let k = 0; k < WISPS_PER_VENT; k++) wispSpots.push({ x: v.x, z: v.z, y: ys[i]!, vent: i, ph: k / WISPS_PER_VENT }); });
  for (const [x, z, rx, rz] of TERRACES_POOLS) {
    for (let k = 0; k < WISPS_PER_POOL; k++) {
      const a = k * 2.1;
      const px = x + Math.cos(a) * rx * 0.45;
      const pz = z + Math.sin(a) * rz * 0.45;
      wispSpots.push({ x: px, z: pz, y: 0.2, vent: -1, ph: k / WISPS_PER_POOL + 0.13 });
    }
  }
  const quad = new THREE.PlaneGeometry(2, 2);
  const aA = new THREE.InstancedBufferAttribute(new Float32Array(wispSpots.length), 1);
  quad.setAttribute('aA', aA);
  const wisps = new THREE.InstancedMesh(quad, new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog), vertexShader: WISP_VS, fragmentShader: WISP_FS, fog: true,
    transparent: true, depthWrite: false,
  }), wispSpots.length);
  wisps.frustumCulled = false;
  wisps.renderOrder = 7;

  group.add(rings, pools, pips, columns, wisps);

  const prevCd = new Array<number>(nV).fill(0);
  const erupt = new Array<number>(nV).fill(-1); // seconds since the eruption began (-1 = idle)
  const shownP = new Array<number>(nV).fill(0);
  const dim = new THREE.Color(0x2a241c);
  const amber = new THREE.Color(0xffa838);
  const hot = new THREE.Color(0xfff4d0);
  const cool = new THREE.Color(0x5a8a9a);
  let lastPips = '';

  return {
    object: group,
    sync(s: GameState, dt: number, time: number) {
      const st = s.mech as VentsSt | undefined;
      if (!st || st.kind !== 'vents') return;
      poolU.uTime.value = time;
      let key = '';
      for (let i = 0; i < nV; i++) {
        const cd = st.cd[i] ?? 0;
        if (cd > prevCd[i]! + 0.5) erupt[i] = 0; // the cooldown jumped: this vent just erupted
        prevCd[i] = cd;
        const p = Math.max(0, Math.min(need, st.p[i] ?? 0));
        shownP[i] = shownP[i]! + (p / need - shownP[i]!) * Math.min(1, dt * 6);
        (aP.array as Float32Array)[i] = cd > 0 ? 0.15 : shownP[i]!;
        key += `${Math.round(p)}${cd > 0 ? 'c' : ''}|`;
        // column
        let h = 0;
        let w = 1;
        if (erupt[i]! >= 0) {
          const t = (erupt[i]! += dt);
          if (t < RISE) h = t / RISE;
          else if (t < RISE + HOLD) h = 1 + (ctx.reducedMotion ? 0 : 0.05 * Math.sin(t * 30));
          else if (t < RISE + HOLD + FALL) { const k = (t - RISE - HOLD) / FALL; h = 1 - k * k; w = 1 + k * 0.6; }
          else { erupt[i] = -1; h = 0; }
        }
        columns.setMatrixAt(i, m.compose(v3.set(V[i]!.x, ys[i]!, V[i]!.z), q.identity(), sc.set(h > 0 ? w : 0.0001, Math.max(0.0001, h * PEAK), h > 0 ? w : 0.0001)));
      }
      aP.needsUpdate = true;
      columns.instanceMatrix.needsUpdate = true;
      // gauge: recolour only when a vent's pressure or cooldown changes
      if (key !== lastPips) {
        lastPips = key;
        for (let i = 0; i < nV; i++) {
          const p = Math.round(Math.max(0, Math.min(need, st.p[i] ?? 0)));
          const cooling = (st.cd[i] ?? 0) > 0;
          for (let k = 0; k < need; k++) {
            if (cooling) col.copy(cool).multiplyScalar(0.6);
            else if (k < p) col.copy(amber).lerp(hot, p >= need - 2 ? 0.8 : (k / need) * 0.5).multiplyScalar(1.3);
            else col.copy(dim);
            pips.setColorAt(i * need + k, col);
          }
        }
        if (pips.instanceColor) pips.instanceColor.needsUpdate = true;
      }
      // steam: each wisp rises and fades on a loop; vent wisps thicken with pressure and billow after an eruption
      const motion = ctx.reducedMotion ? 0.3 : 1;
      for (let j = 0; j < wispSpots.length; j++) {
        const w = wispSpots[j]!;
        const ph = (time * 0.18 * motion + w.ph) % 1;
        let amt = 0.22;
        let size = 1.6 + ph * 2.4;
        if (w.vent >= 0) {
          amt = 0.12 + 0.45 * shownP[w.vent]!;
          if (erupt[w.vent]! >= 0) { amt = 0.75; size *= 1.8; }
        }
        const drift = ph * 3.5;
        m.compose(v3.set(w.x + Math.sin(j * 1.7 + time * 0.3 * motion) * 0.6 + drift * 0.3, w.y + 0.6 + ph * 6, w.z + Math.cos(j * 2.3) * 0.5), q.identity(), sc.setScalar(size));
        wisps.setMatrixAt(j, m);
        (aA.array as Float32Array)[j] = amt * Math.sin(ph * Math.PI) * 0.55;
      }
      wisps.instanceMatrix.needsUpdate = true;
      aA.needsUpdate = true;
    },
  };
}
