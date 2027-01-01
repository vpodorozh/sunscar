// Dune terrain (DESIGN §12): layered sine + value-noise dunes, flattened near lanes/pads/fortress,
// vertex-coloured, with a procedural ripple normal map whose strength fades on packed lanes. Colours and shape
// follow the map's Look (P3-A): dune amplitude, outer ramp, fused-glass plates (gloss), rock strata, ridges.
import * as THREE from 'three';
import { pointSegmentDistance } from '../sim/math';
import type { MapDef, Vec2 } from '../sim/types';
import { lookOf, type Look } from './looks';
import { waterAt, wetDistance, type WaterHit } from './waterShape';

const SIZE_X = 360;
const SIZE_Z = 300;
const SEG_X = 240;
const SEG_Z = 200;

let heights: Float32Array | null = null;

/** Distance from p to the nearest ground-lane centreline of the map. */
function laneDistance(map: MapDef, p: Vec2): number {
  let best = Infinity;
  for (const id of map.groundLanes) {
    const pts = map.lanes[id];
    if (!pts) continue;
    for (let i = 1; i < pts.length; i++) best = Math.min(best, pointSegmentDistance(p, pts[i - 1]!, pts[i]!));
  }
  return best;
}

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function duneHeight(x: number, z: number): number {
  // asymmetric crest lines (windward slope shallow, lee slope steep) + noise warp
  const w = vnoise(x * 0.02, z * 0.02) * 6;
  const ph = x * 0.055 + z * 0.02 + w;
  const crest = Math.pow(0.5 + 0.5 * Math.sin(ph), 2.2);
  const ph2 = x * 0.021 - z * 0.047 + 1.3 + w * 0.5;
  const crest2 = Math.pow(0.5 + 0.5 * Math.sin(ph2), 1.6);
  const n = vnoise(x * 0.07, z * 0.07);
  return crest * 3.2 + crest2 * 2.4 + n * 0.8;
}

/** Procedural ripple normal map (tangent space). */
function rippleNormalMap(): THREE.DataTexture {
  const N = 256;
  const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      const warp = Math.sin(v * Math.PI * 2 * 2 + Math.sin(u * Math.PI * 2 * 3) * 0.8) * 0.06;
      const r = Math.sin((u + warp) * Math.PI * 2 * 9 + Math.sin(v * Math.PI * 2) * 1.2);
      h[y * N + x] = Math.pow(0.5 + 0.5 * r, 1.5) + hash2(x, y) * 0.04;
    }
  }
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const hx = h[y * N + ((x + 1) % N)]! - h[y * N + ((x - 1 + N) % N)]!;
      const hy = h[((y + 1) % N) * N + x]! - h[((y - 1 + N) % N) * N + x]!;
      const nx = -hx * 1.5;
      const ny = -hy * 1.5;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * N + x) * 4;
      data[i] = Math.round((nx / l * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny / l * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Raised ridges of a look at (x, z): sum of soft ellipses (0 for looks without ridges). */
function ridgeHeight(look: Look, x: number, z: number): number {
  const rs = look.terrain.ridges;
  if (!rs) return 0;
  let h = 0;
  for (const [cx, cz, rx, rz, hh] of rs) {
    const d2 = ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2;
    if (d2 < 4) h += hh * Math.exp(-d2 * 1.6) * (0.75 + 0.5 * vnoise(x * 0.18 + cx, z * 0.18 + cz));
  }
  return h;
}

/** Fused-glass plate mask at (x, z): 0 sand … 1 glass, plus a crack-line factor at plate edges. */
function glassAt(look: Look, x: number, z: number): { k: number; crack: number; tone: number } {
  const g = look.terrain.glass;
  if (!g) return { k: 0, crack: 0, tone: 0 };
  const n = vnoise(x * g.scale + 31.7, z * g.scale - 12.4) * 0.75 + vnoise(x * g.scale * 3.1, z * g.scale * 3.1) * 0.25;
  const k = THREE.MathUtils.smoothstep(n, g.threshold, g.threshold + 0.025);
  const crackN = Math.abs(vnoise(x * 0.32 + 5, z * 0.32 - 3) - 0.5);
  const crack = k * (1 - THREE.MathUtils.smoothstep(crackN, 0.0, 0.035)) + Math.exp(-Math.pow((n - g.threshold) / 0.01, 2)) * 0.8;
  return { k, crack: Math.min(1, crack), tone: vnoise(x * 0.02 - 9, z * 0.02 + 4) };
}

/** Half extents of the dune edge ramp / haze: the map bounds plus a 2-unit margin (The Scar: 66 × 46). */
function edgeOf(map: MapDef): { x: number; z: number } {
  return { x: Math.max(-map.bounds.min.x, map.bounds.max.x) + 2, z: Math.max(-map.bounds.min.z, map.bounds.max.z) + 2 };
}

export function buildTerrain(map: MapDef): THREE.Mesh {
  const look = lookOf(map);
  const T = look.terrain;
  const LANE_WIDTH = map.laneWidth;
  const FORTRESS_MIN = map.fortress.min;
  const FORTRESS_MAX = map.fortress.max;
  const EDGE = edgeOf(map);
  const geo = new THREE.PlaneGeometry(SIZE_X, SIZE_Z, SEG_X, SEG_Z);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const ripple = new Float32Array(pos.count);
  const gloss = new Float32Array(pos.count);
  heights = new Float32Array(pos.count);
  const lit = new THREE.Color(T.sandLit);
  const shadow = new THREE.Color(T.sandShadow);
  const lane = new THREE.Color(T.lane);
  const laneDark = new THREE.Color(T.laneDark);
  const edgeCol = new THREE.Color(T.edge);
  const plaza = new THREE.Color(T.plaza);
  const glassA = new THREE.Color(T.glass?.color ?? 0);
  const glassB = new THREE.Color(T.glass?.color2 ?? 0);
  const crackCol = new THREE.Color(T.glass?.crack ?? 0);
  const strataA = new THREE.Color(T.strata?.a ?? 0);
  const strataB = new THREE.Color(T.strata?.b ?? 0);
  const grassA = new THREE.Color(T.green?.grass ?? 0);
  const grassB = new THREE.Color(T.green?.grass2 ?? 0);
  const wetCol = new THREE.Color(T.green?.wet ?? 0);
  // dry riverbed mud (MAPS2 Drowned Wadi): pale lit mud, damp patches, dark crack lines
  const mudLit = new THREE.Color(0xd2bb90);
  const mudDamp = new THREE.Color(0xa48a64);
  const mudCrack = new THREE.Color(0x5f4f3c);
  const tmp2 = new THREE.Color();
  const tmp = new THREE.Color();
  const p: Vec2 = { x: 0, z: 0 };
  const laneD = new Float32Array(pos.count);
  // MAPS2 water / green (absent on the phase-1..4 looks: every factor below is then identity)
  const W = T.water;
  const G = T.green;
  const hit: WaterHit = { d: Infinity, depth: 0, mud: false };
  const waterD = W ? new Float32Array(pos.count) : null;
  const mudK = W ? new Float32Array(pos.count) : null;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    p.x = x; p.z = z;
    const ld = laneDistance(map, p);
    laneD[i] = ld;
    let clear = ld - LANE_WIDTH / 2;
    let padD = Infinity;
    for (const pad of map.pads) padD = Math.min(padD, Math.hypot(pad.x - x, pad.z - z));
    clear = Math.min(clear, padD - 3);
    const fx = Math.max(FORTRESS_MIN.x - 3 - x, 0, x - FORTRESS_MAX.x - 3);
    const fz = Math.max(FORTRESS_MIN.z - 3 - z, 0, z - FORTRESS_MAX.z - 3);
    const fortD = Math.hypot(fx, fz);
    clear = Math.min(clear, fortD);
    const flat = THREE.MathUtils.smoothstep(clear, 0.5, 11);
    // MAPS2: carve pools / channels (lanes stay at y = 0, so a stream crossing a lane is an ankle-deep ford) and
    // flatten the dunes toward the water
    let carve = 0;
    let waterFlat = 1;
    if (W) {
      waterAt(W, x, z, hit);
      waterD![i] = hit.d;
      mudK![i] = hit.mud ? THREE.MathUtils.smoothstep(-hit.d, -1.5, 2.5) : 0;
      waterFlat = THREE.MathUtils.smoothstep(hit.d, 0, 9);
      if (hit.depth > 0) {
        const keep = THREE.MathUtils.smoothstep(ld - LANE_WIDTH / 2, 0.2, 2.2) * THREE.MathUtils.smoothstep(padD, 3.0, 4.6);
        carve = hit.depth * THREE.MathUtils.smoothstep(-hit.d, -1.2, 2.4) * keep;
      }
    }
    const outer = Math.max(Math.abs(x) - EDGE.x, Math.abs(z) - EDGE.z, 0);
    const edge = THREE.MathUtils.smoothstep(outer, 0, 50) * T.edgeRamp;
    // the look's dune amplitude applies inside the play area; the outer dunes keep their full height
    const amp = T.duneAmp + (1 - T.duneAmp) * THREE.MathUtils.smoothstep(outer, 0, 24);
    const dunes = duneHeight(x, z) * amp * (0.55 + 0.45 * THREE.MathUtils.smoothstep(Math.abs(x) + Math.abs(z) * 1.2, 20, 90)) + ridgeHeight(look, x, z);
    // low berm along lane edges
    const berm = Math.exp(-Math.pow((ld - LANE_WIDTH / 2 - 1.2) / 0.9, 2)) * 0.35;
    const h = dunes * flat * waterFlat + edge * flat + berm * (1 - THREE.MathUtils.smoothstep(fortD, 0, 1) * 0) - carve;
    pos.setY(i, h - 0.04);
    heights[i] = h - 0.04;
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = heights[i]!;
    const ld = laneD[i]!;
    // slope-based light/shadow (sun from -x): lee faces darker
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    const sunFacing = THREE.MathUtils.clamp(-nx * 1.6 + ny * 0.4, -1, 1);
    const n = vnoise(x * 0.35, z * 0.35);
    let k = 0.58 + h * 0.045 + sunFacing * 0.22 + (n - 0.5) * 0.1;
    tmp.copy(shadow).lerp(lit, THREE.MathUtils.clamp(k, 0, 1));
    // rock strata on raised ground (canyon walls, ridges)
    if (T.strata && h > T.strata.from) {
      const band = 0.5 + 0.5 * Math.sin((h + vnoise(x * 0.08, z * 0.08) * 0.8) * (Math.PI * 2 / T.strata.period));
      tmp2.copy(strataA).lerp(strataB, band).multiplyScalar(0.75 + Math.max(0, sunFacing) * 0.45);
      tmp.lerp(tmp2, THREE.MathUtils.smoothstep(h, T.strata.from, T.strata.from + 2.5) * 0.75);
    }
    // MAPS2 green: grass near water and inside patches (ragged by noise, thinning up the dune slopes), a wet shore
    // ring, a darker bed under the water, cracked pale mud in dry beds
    let greenK = 0;
    if (G) {
      const wd = W ? wetDistance(W, x, z) : Infinity;
      if (G.reach > 0 && wd < G.reach) greenK = 1 - THREE.MathUtils.smoothstep(wd, G.reach * 0.45, G.reach);
      for (const [px, pz, pr] of G.patches) {
        const d = Math.hypot(x - px, z - pz);
        if (d < pr) greenK = Math.max(greenK, 1 - THREE.MathUtils.smoothstep(d, pr * 0.55, pr));
      }
      const n2 = vnoise(x * 0.11 + 17, z * 0.11 - 5);
      greenK = THREE.MathUtils.clamp(greenK * 1.35 - (1 - n2) * 0.45, 0, 1) * (1 - THREE.MathUtils.smoothstep(h, 3.5, 7));
      if (greenK > 0) {
        tmp2.copy(grassA).lerp(grassB, vnoise(x * 0.07 - 3, z * 0.07 + 8)).multiplyScalar(0.82 + Math.max(0, sunFacing) * 0.3 + (n - 0.5) * 0.18);
        tmp.lerp(tmp2, greenK * 0.94);
      }
      if (W && wd < 3 && wd > -3) tmp.lerp(wetCol, Math.exp(-Math.pow((wd - 0.2) / 1.3, 2)) * 0.75);
      if (W && wd <= -0.5) tmp.lerp(wetCol, 0.6).multiplyScalar(0.7);
    }
    if (mudK && mudK[i]! > 0) {
      const crackN = Math.abs(vnoise(x * 0.45 + 3, z * 0.45 - 7) - 0.5);
      const crack = 1 - THREE.MathUtils.smoothstep(crackN, 0.0, 0.04);
      tmp2.copy(mudLit).lerp(mudDamp, THREE.MathUtils.smoothstep(vnoise(x * 0.05 + 2, z * 0.05), 0.55, 0.8));
      tmp2.lerp(mudCrack, crack * 0.6);
      tmp.lerp(tmp2, mudK[i]! * 0.9);
    }
    // fused-glass plates: smoky teal / amber, pale crack lines; glossy (see the gloss attribute)
    const gl = glassAt(look, x, z);
    let glassK = 0;
    if (gl.k > 0 || gl.crack > 0) {
      const away = THREE.MathUtils.smoothstep(ld, LANE_WIDTH / 2 + 1, LANE_WIDTH / 2 + 4);
      glassK = gl.k * away;
      tmp2.copy(glassA).lerp(glassB, THREE.MathUtils.smoothstep(gl.tone, 0.35, 0.75)).multiplyScalar(0.8 + sunFacing * 0.35 + (n - 0.5) * 0.25);
      tmp.lerp(tmp2, glassK * 0.72);
      tmp.lerp(crackCol, gl.crack * away * 0.55);
    }
    // lanes: packed darker sand with tread darkening toward the centre
    const laneK = 1 - THREE.MathUtils.smoothstep(ld, LANE_WIDTH / 2 - 0.6, LANE_WIDTH / 2 + 0.9);
    if (laneK > 0) {
      const centre = Math.exp(-Math.pow(ld / 1.2, 2));
      const bed = mudK ? 1 - mudK[i]! * 0.7 : 1; // MAPS2: a lane down a dry riverbed stays mostly mud
      tmp.lerp(lane, laneK * bed);
      tmp.lerp(laneDark, laneK * centre * 0.45 * bed);
    }
    const edgeLine = Math.exp(-Math.pow((ld - LANE_WIDTH / 2) / 0.45, 2));
    tmp.lerp(edgeCol, edgeLine * 0.7 * (mudK ? 1 - mudK[i]! * 0.6 : 1));
    // fortress plaza
    const fx = Math.max(FORTRESS_MIN.x - 6 - x, 0, x - FORTRESS_MAX.x - 4);
    const fz = Math.max(FORTRESS_MIN.z - 4 - z, 0, z - FORTRESS_MAX.z - 4);
    const plazaK = 1 - THREE.MathUtils.smoothstep(Math.hypot(fx, fz), 0, 3);
    if (plazaK > 0) tmp.lerp(plaza, plazaK * 0.7);
    // distant haze: slightly desaturate far edges
    const far = THREE.MathUtils.smoothstep(Math.max(Math.abs(x) - EDGE.x - 4, Math.abs(z) - EDGE.z - 4, 0), 0, 60);
    tmp.lerp(lit, far * 0.25);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    ripple[i] = THREE.MathUtils.clamp(1 - laneK * 0.85 - plazaK - glassK - greenK * 0.75 - (mudK ? mudK[i]! * 0.7 : 0), 0.1, 1);
    gloss[i] = glassK * (1 - plazaK);
    k = 0;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('ripple', new THREE.BufferAttribute(ripple, 1));
  if (T.glass) geo.setAttribute('gloss', new THREE.BufferAttribute(gloss, 1));
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (SIZE_X / 4.5), uv.getY(i) * (SIZE_Z / 4.5));
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: T.roughness, metalness: 0, normalMap: rippleNormalMap(), normalScale: new THREE.Vector2(T.ripple, T.ripple),
  });
  const glassy = T.glass !== undefined;
  const glassRough = (T.glass?.roughness ?? 1).toFixed(3);
  mat.customProgramCacheKey = () => (glassy ? 'terrain-glass' : 'terrain');
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float ripple;\nvarying float vRipple;${glassy ? '\nattribute float gloss;\nvarying float vGloss;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRipple = ripple;${glassy ? '\nvGloss = gloss;' : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vRipple;${glassy ? '\nvarying float vGloss;' : ''}`)
      .replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * vRipple;');
    if (glassy) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, ${glassRough}, vGloss);`)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.08, vGloss);');
    }
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/** Terrain height at world (x, z) (bilinear on the terrain grid). 0 before the terrain is built. */
export function groundHeight(x: number, z: number): number {
  if (!heights) return 0;
  const gx = ((x + SIZE_X / 2) / SIZE_X) * SEG_X;
  const gz = ((z + SIZE_Z / 2) / SIZE_Z) * SEG_Z;
  const ix = Math.max(0, Math.min(SEG_X - 1, Math.floor(gx)));
  const iz = Math.max(0, Math.min(SEG_Z - 1, Math.floor(gz)));
  const fx = Math.min(1, Math.max(0, gx - ix));
  const fz = Math.min(1, Math.max(0, gz - iz));
  const row = SEG_X + 1;
  const a = heights[iz * row + ix]!;
  const b = heights[iz * row + ix + 1]!;
  const c = heights[(iz + 1) * row + ix]!;
  const d = heights[(iz + 1) * row + ix + 1]!;
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

export { vnoise, laneDistance };
