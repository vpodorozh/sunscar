// Dune terrain (DESIGN §12): layered sine + value-noise dunes, flattened near lanes/pads/fortress,
// vertex-coloured, with a procedural ripple normal map whose strength fades on packed lanes.
import * as THREE from 'three';
import { pointSegmentDistance } from '../sim/math';
import type { MapDef, Vec2 } from '../sim/types';
import { C } from './palette';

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

/** Half extents of the dune edge ramp / haze: the map bounds plus a 2-unit margin (The Scar: 66 × 46). */
function edgeOf(map: MapDef): { x: number; z: number } {
  return { x: Math.max(-map.bounds.min.x, map.bounds.max.x) + 2, z: Math.max(-map.bounds.min.z, map.bounds.max.z) + 2 };
}

export function buildTerrain(map: MapDef): THREE.Mesh {
  const LANE_WIDTH = map.laneWidth;
  const FORTRESS_MIN = map.fortress.min;
  const FORTRESS_MAX = map.fortress.max;
  const EDGE = edgeOf(map);
  const geo = new THREE.PlaneGeometry(SIZE_X, SIZE_Z, SEG_X, SEG_Z);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const ripple = new Float32Array(pos.count);
  heights = new Float32Array(pos.count);
  const lit = new THREE.Color(C.sandLit);
  const shadow = new THREE.Color(C.sandShadow);
  const lane = new THREE.Color(C.lane);
  const laneDark = new THREE.Color(0x7c5034);
  const edgeCol = new THREE.Color(0x5a3a24);
  const plaza = new THREE.Color(0x9a7a58);
  const tmp = new THREE.Color();
  const p: Vec2 = { x: 0, z: 0 };
  const laneD = new Float32Array(pos.count);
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
    const edge = THREE.MathUtils.smoothstep(Math.max(Math.abs(x) - EDGE.x, Math.abs(z) - EDGE.z, 0), 0, 50) * 9;
    const dunes = duneHeight(x, z) * (0.55 + 0.45 * THREE.MathUtils.smoothstep(Math.abs(x) + Math.abs(z) * 1.2, 20, 90));
    // low berm along lane edges
    const berm = Math.exp(-Math.pow((ld - LANE_WIDTH / 2 - 1.2) / 0.9, 2)) * 0.35;
    const h = dunes * flat + edge * flat + berm * (1 - THREE.MathUtils.smoothstep(fortD, 0, 1) * 0);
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
    // lanes: packed darker sand with tread darkening toward the centre
    const laneK = 1 - THREE.MathUtils.smoothstep(ld, LANE_WIDTH / 2 - 0.6, LANE_WIDTH / 2 + 0.9);
    if (laneK > 0) {
      const centre = Math.exp(-Math.pow(ld / 1.2, 2));
      tmp.lerp(lane, laneK);
      tmp.lerp(laneDark, laneK * centre * 0.45);
    }
    const edgeLine = Math.exp(-Math.pow((ld - LANE_WIDTH / 2) / 0.45, 2));
    tmp.lerp(edgeCol, edgeLine * 0.7);
    // fortress plaza
    const fx = Math.max(FORTRESS_MIN.x - 6 - x, 0, x - FORTRESS_MAX.x - 4);
    const fz = Math.max(FORTRESS_MIN.z - 4 - z, 0, z - FORTRESS_MAX.z - 4);
    const plazaK = 1 - THREE.MathUtils.smoothstep(Math.hypot(fx, fz), 0, 3);
    if (plazaK > 0) tmp.lerp(plaza, plazaK * 0.7);
    // distant haze: slightly desaturate far edges
    const far = THREE.MathUtils.smoothstep(Math.max(Math.abs(x) - EDGE.x - 4, Math.abs(z) - EDGE.z - 4, 0), 0, 60);
    tmp.lerp(lit, far * 0.25);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    ripple[i] = THREE.MathUtils.clamp(1 - laneK * 0.85 - plazaK, 0.1, 1);
    k = 0;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('ripple', new THREE.BufferAttribute(ripple, 1));
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (SIZE_X / 4.5), uv.getY(i) * (SIZE_Z / 4.5));
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.93, metalness: 0, normalMap: rippleNormalMap(), normalScale: new THREE.Vector2(0.32, 0.32),
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float ripple;\nvarying float vRipple;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRipple = ripple;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRipple;')
      .replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * vRipple;');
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
