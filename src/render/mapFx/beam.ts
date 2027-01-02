// Mirror Flats sun beam view (CAMPAIGN §3.1), 5 draw calls: the mirror field around the brine pool (panels turn toward
// the tower while the beam travels, glint while it shines), the tower with its glowing lens crown, the light shaft
// from the lens to the lit zone (additive), the four lane zone strips (lit zone: white-hot core, orange scorch and a
// heat ripple; other zones: a faint dashed frame = the tap target; a zone the mirrors are turning to pulses) and white
// rims on the dazzled pads. Reads GameState only.
import * as THREE from 'three';
import { MIRROR_POOL, MIRROR_TOWER } from '../../sim/data/maps/mirror';
import { compiledOf } from '../../sim/map';
import { normalAt, pointAt } from '../../sim/path';
import type { GameState, MapDef, MechState } from '../../sim/types';
import { Geo } from '../geometry/builders';
import { glowMaterial } from '../materials';
import { clearOf } from '../props';
import { groundHeight } from '../terrain';
import type { MapFxContext, MapFxView } from './index';

type BeamSt = Extract<MechState, { kind: 'beam' }>;

/** Lens (beam origin) height above the tower foot. */
export const LENS_Y = 12.5;
const MIRRORS = 34;

function towerGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  const stone = 0xd9d0bc;
  const dark = 0x8a8170;
  const brass = 0xc8a060;
  g.cyl(2.6, 3.0, 1.2, 8, { y: 0.6, color: dark });
  g.cyl(2.0, 2.4, 1.0, 8, { y: 1.7, color: stone });
  g.cyl(0.9, 1.35, 8.6, 8, { y: 6.5, color: stone });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    g.box(0.35, 7.6, 0.35, { x: Math.cos(a) * 1.2, y: 5.8, z: Math.sin(a) * 1.2, color: brass });
  }
  g.cyl(1.9, 1.2, 0.6, 10, { y: 10.9, color: brass });
  g.torus(2.2, 0.22, { y: 11.5, color: brass }, 16);
  // crown petals (mirror facets) around the lens
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.box(1.1, 0.12, 1.6, { x: Math.cos(a) * 1.9, y: 12.0, z: Math.sin(a) * 1.9, ry: -a + Math.PI / 2, rx: 0.5, color: 0xe8f4ff, glow: 0.4 });
  }
  g.sphere(0.95, { y: LENS_Y, color: 0xfff2c0, glow: 1 }, 1);
  return g.build();
}

function mirrorGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.cyl(0.12, 0.16, 1.4, 5, { y: 0.7, color: 0x7a7060 });
  g.box(2.2, 1.4, 0.1, { y: 1.55, color: 0x9fd2f4, glow: 1 }); // panel facing +Z (turned toward the tower)
  g.box(2.3, 0.08, 0.16, { y: 0.82, color: 0xb08a50 });
  return g.build();
}

const SHAFT_VS = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const SHAFT_FS = /* glsl */ `
uniform float uK;
uniform float uTime;
uniform vec3 uCol;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  float face = abs(dot(vN, vV));
  float core = pow(face, 2.2);
  float flick = 0.86 + 0.14 * sin(vUv.y * 40.0 - uTime * 18.0) * sin(vUv.x * 18.0 + uTime * 3.0);
  float a = core * uK * flick * (0.35 + 0.65 * smoothstep(0.0, 0.2, vUv.y));
  gl_FragColor = vec4(uCol * a * 1.25, a);
}`;

const STRIP_VS = /* glsl */ `
attribute float aZone;
attribute vec2 aUV;
varying float vZone;
varying vec2 vUV;
#include <fog_pars_vertex>
void main() {
  vZone = aZone;
  vUV = aUV;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const STRIP_FS = /* glsl */ `
uniform vec4 uLit;
uniform vec4 uMark;
uniform vec4 uPulse;
uniform float uTime;
uniform float uMotion;
varying float vZone;
varying vec2 vUV;
#include <fog_pars_fragment>
float pick(vec4 v, float z) { return z < 0.5 ? v.x : z < 1.5 ? v.y : z < 2.5 ? v.z : v.w; }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float lit = pick(uLit, vZone);
  float mark = pick(uMark, vZone);
  float pulse = pick(uPulse, vZone);
  float u = abs(vUV.x);
  float t = uTime * uMotion;
  // lit: white-hot core, orange scorch toward the edges, a slow heat ripple along the lane
  float ripple = noise(vec2(vUV.y * 18.0 - t * 2.2, vUV.x * 3.0 + t * 0.7));
  float core = (1.0 - smoothstep(0.0, 0.75, u)) * (0.75 + 0.5 * ripple);
  float ends = smoothstep(0.0, 0.08, vUV.y) * smoothstep(1.0, 0.92, vUV.y);
  vec3 hot = mix(vec3(0.95, 0.32, 0.04), vec3(1.0, 0.95, 0.78), core * core);
  float a = lit * ends * (0.55 + 0.45 * core) * (1.0 - smoothstep(0.85, 1.0, u));
  vec3 col = hot * (1.0 + 0.9 * core * lit);
  // frame: a thin dashed border on every zone (brighter while the mirrors turn to it)
  float edge = smoothstep(0.8, 0.9, u) * (1.0 - smoothstep(0.96, 1.0, u));
  float endLine = (1.0 - smoothstep(0.0, 0.035, vUV.y)) + smoothstep(0.965, 1.0, vUV.y);
  float dash = step(0.45, fract(vUV.y * 7.0 - t * 0.4));
  float frame = max(edge * dash, endLine * step(u, 0.9)) * (mark + pulse);
  vec3 fcol = vec3(0.95, 0.62, 0.16) * 1.2;
  float fa = frame * 0.95;
  // lit scorch over the frame (straight alpha "over")
  float outA = a + fa * (1.0 - a);
  col = (col * a + fcol * fa * (1.0 - a)) / max(0.001, outA);
  a = outA;
  gl_FragColor = vec4(col, a);
  #include <fog_fragment>
}`;

export function buildBeamView(map: MapDef, ctx: MapFxContext): MapFxView {
  const def = map.mechanic!;
  if (def.kind !== 'beam') throw new Error('beam view on a non-beam map');
  const group = new THREE.Group();
  group.name = 'mapfx-beam';
  const c = compiledOf(map);
  const T = MIRROR_TOWER;
  const towerY = groundHeight(T.x, T.z);
  const lens = new THREE.Vector3(T.x, towerY + LENS_Y, T.z);
  const n = Math.min(4, def.zones.length);
  const centers = def.zones.slice(0, n).map((z) => {
    const q = pointAt(c.paths[z.lane]!, (z.from + z.to) / 2);
    return new THREE.Vector3(q.x, groundHeight(q.x, q.z) + 0.1, q.z);
  });

  // 1 tower
  const towerMat = glowMaterial({ glowColor: 0xfff0c0, glowIntensity: 2.2, roughness: 0.55, metalness: 0.35 });
  const tower = new THREE.Mesh(towerGeometry(), towerMat);
  tower.position.set(T.x, towerY - 0.1, T.z);
  tower.castShadow = true;

  // 2 mirror field: two loose rings around the brine pool, clear of lanes, pads and the water
  const spots: { x: number; z: number; y: number }[] = [];
  const P = MIRROR_POOL;
  for (let ring = 0; ring < 3 && spots.length < MIRRORS; ring++) {
    const rr = 1.7 + ring * 0.55;
    const k = 14 + ring * 6;
    for (let i = 0; i < k && spots.length < MIRRORS; i++) {
      const a = (i / k) * Math.PI * 2 + ring * 0.37;
      const x = P.x + Math.cos(a) * P.rx * rr;
      const z = P.z + Math.sin(a) * P.rz * rr * 1.5;
      if (!clearOf(map, x, z, 0.4) || Math.hypot(x - T.x, z - T.z) < 4.5) continue;
      spots.push({ x, z, y: groundHeight(x, z) });
    }
  }
  const mirrorMat = glowMaterial({ glowColor: 0xbfe6ff, glowIntensity: 0.6, roughness: 0.2, metalness: 0.5 });
  const mirrors = new THREE.InstancedMesh(mirrorGeometry(), mirrorMat, Math.max(1, spots.length));
  mirrors.count = spots.length;
  mirrors.castShadow = true;

  // 3 light shaft: an open tapered tube from the lens (y = 0) down to the target (y = -1), re-aimed every frame
  const shaftGeo = new THREE.CylinderGeometry(0.35, 1, 1, 14, 1, true);
  shaftGeo.translate(0, -0.5, 0);
  const shaftU = { uK: { value: 0 }, uTime: { value: 0 }, uCol: { value: new THREE.Color(1.0, 0.9, 0.66) } };
  const shaft = new THREE.Mesh(shaftGeo, new THREE.ShaderMaterial({
    uniforms: shaftU, vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  }));
  shaft.frustumCulled = false;
  shaft.renderOrder = 5;

  // 4 zone strips: one ribbon per zone along its lane, attributes zone + (across, along)
  const pos: number[] = [];
  const zoneA: number[] = [];
  const uvA: number[] = [];
  const idx: number[] = [];
  const half = map.laneWidth / 2 + 0.9;
  const pt = { x: 0, z: 0 };
  const nm = { x: 0, z: 0 };
  for (let zi = 0; zi < n; zi++) {
    const z = def.zones[zi]!;
    const path = c.paths[z.lane]!;
    const steps = Math.max(2, Math.ceil(z.to - z.from));
    const base = pos.length / 3;
    for (let k = 0; k <= steps; k++) {
      const d = z.from + ((z.to - z.from) * k) / steps;
      pointAt(path, d, pt);
      normalAt(path, d, nm);
      for (const side of [-1, 1]) {
        const x = pt.x + nm.x * half * side;
        const zz = pt.z + nm.z * half * side;
        pos.push(x, groundHeight(x, zz) + 0.07, zz);
        zoneA.push(zi);
        uvA.push(side, k / steps);
      }
      if (k > 0) {
        const a = base + (k - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const stripGeo = new THREE.BufferGeometry();
  stripGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  stripGeo.setAttribute('aZone', new THREE.Float32BufferAttribute(zoneA, 1));
  stripGeo.setAttribute('aUV', new THREE.Float32BufferAttribute(uvA, 2));
  stripGeo.setIndex(idx);
  stripGeo.computeBoundingSphere();
  const stripU = {
    uLit: { value: new THREE.Vector4() }, uMark: { value: new THREE.Vector4() }, uPulse: { value: new THREE.Vector4() },
    uTime: { value: 0 }, uMotion: { value: ctx.reducedMotion ? 0 : 1 },
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
  };
  const strips = new THREE.Mesh(stripGeo, new THREE.ShaderMaterial({
    uniforms: stripU, vertexShader: STRIP_VS, fragmentShader: STRIP_FS, fog: true,
    transparent: true, depthWrite: false, toneMapped: false,
  }));
  strips.renderOrder = 3;

  // 5 dazzle rims on every pad any zone can dazzle
  const rimPads = [...new Set(def.zonePads.slice(0, n).flat())].filter((p) => p >= 0 && p < map.pads.length);
  const ringGeo = new THREE.TorusGeometry(2.15, 0.1, 3, 28);
  ringGeo.rotateX(Math.PI / 2);
  const rims = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }), Math.max(1, rimPads.length));
  rims.count = rimPads.length;
  rims.renderOrder = 4;

  group.add(tower, mirrors, shaft, strips, rims);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const down = new THREE.Vector3(0, -1, 0);
  const dir = new THREE.Vector3();
  const lit = [0, 0, 0, 0];
  let shaftK = 0;
  let aimZone = -1;
  let settle = 0;
  const aim = new THREE.Vector3().copy(centers[0] ?? lens);
  const mirrorYaw = new Float32Array(spots.length);
  let first = true;
  const glare = new THREE.Color(0xfff6dc);

  const placeMirrors = (target: THREE.Vector3, k: number) => {
    // each panel faces the bisector between the tower and the aim point (the "sun" is straight up at noon)
    for (let i = 0; i < spots.length; i++) {
      const p = spots[i]!;
      const toT = Math.atan2(lens.x - p.x, lens.z - p.z);
      const toA = Math.atan2(target.x - p.x, target.z - p.z);
      const want = toT + 0.18 * Math.sin(toA - toT);
      mirrorYaw[i] = first ? want : mirrorYaw[i]! + (want - mirrorYaw[i]!) * k;
      q.setFromAxisAngle(up, mirrorYaw[i]!);
      m.compose(v.set(p.x, p.y - 0.05, p.z), q, sc.setScalar(1));
      mirrors.setMatrixAt(i, m);
    }
    mirrors.instanceMatrix.needsUpdate = true;
  };

  return {
    object: group,
    sync(s: GameState, dt: number, time: number) {
      const st = s.mech as BeamSt | undefined;
      if (!st || st.kind !== 'beam') return;
      const on = st.t <= 0;
      const z = Math.min(n - 1, st.zone);
      // mirrors swing over the travel time, the shaft fades out while they turn and back in on arrival
      if (aimZone !== z) { aimZone = z; settle = 2; }
      if (!on) settle = 2;
      else settle = Math.max(0, settle - dt);
      aim.lerp(centers[z]!, first ? 1 : Math.min(1, dt * (on ? 8 : 1.8)));
      if (first || settle > 0) placeMirrors(aim, Math.min(1, dt * 2.5));
      first = false;
      shaftK += ((on ? 1 : 0) - shaftK) * Math.min(1, dt * (on ? 6 : 10));
      shaftU.uK.value = shaftK;
      shaftU.uTime.value = time;
      dir.subVectors(aim, lens);
      const len = dir.length();
      q.setFromUnitVectors(down, dir.normalize());
      shaft.position.copy(lens);
      shaft.quaternion.copy(q);
      shaft.scale.set(2.6, len, 2.6);
      shaft.visible = shaftK > 0.01;
      towerMat.userData.u.uGlowIntensity.value = 0.6 + 2.2 * shaftK;
      mirrorMat.userData.u.uGlowIntensity.value = on ? 0.75 + (ctx.reducedMotion ? 0 : 0.35 * Math.max(0, Math.sin(time * 2.3))) : 0.35;
      // zone strips: scorch glow follows the beam, lingers for a moment after it leaves; frames on the other zones
      for (let i = 0; i < n; i++) {
        const target = on && i === z ? 1 : 0;
        lit[i] = lit[i]! + (target - lit[i]!) * Math.min(1, dt * (target > lit[i]! ? 5 : 0.9));
      }
      stripU.uLit.value.set(lit[0]!, lit[1]!, lit[2]!, lit[3]!);
      const mk = (i: number) => (i === z && on ? 0 : 0.6);
      stripU.uMark.value.set(mk(0), mk(1), mk(2), mk(3));
      const pulse = !on ? (ctx.reducedMotion ? 0.6 : 0.35 + 0.35 * Math.sin(time * 9)) : 0;
      stripU.uPulse.value.set(z === 0 ? pulse : 0, z === 1 ? pulse : 0, z === 2 ? pulse : 0, z === 3 ? pulse : 0);
      stripU.uTime.value = time;
      // dazzle rims: white on the lit zone's pads, hidden elsewhere
      const dazzled = on ? def.zonePads[z] ?? [] : [];
      for (let i = 0; i < rimPads.length; i++) {
        const pid = rimPads[i]!;
        const p = map.pads[pid]!;
        const d = dazzled.includes(pid);
        const k = d ? (ctx.reducedMotion ? 0.9 : 0.75 + 0.25 * Math.sin(time * 5 + i)) : 0;
        m.compose(v.set(p.x, 0.42, p.z), q.identity(), sc.setScalar(d ? 1 : 0.0001));
        rims.setMatrixAt(i, m);
        rims.setColorAt(i, col.copy(glare).multiplyScalar(k));
      }
      rims.instanceMatrix.needsUpdate = true;
      if (rims.instanceColor) rims.instanceColor.needsUpdate = true;
    },
  };
}
