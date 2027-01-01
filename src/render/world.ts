// Static world: lights, fog, sky colour, terrain, lanes, fortress, pads.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FORTRESS_MAX, FORTRESS_MIN } from '../sim/constants';
import { GROUND_LANES, LANE_POINTS, LANE_WIDTH, PAD_POSITIONS } from '../sim/data/map';
import { pointSegmentDistance } from '../sim/math';
import type { Vec2 } from '../sim/types';
import { C } from './palette';

export interface World {
  scene: THREE.Scene;
  pads: THREE.InstancedMesh;
  padRims: THREE.InstancedMesh;
  cannonHead: THREE.Object3D;
  fog: THREE.FogExp2;
  sun: THREE.DirectionalLight;
}

function laneDistance(p: Vec2): number {
  let best = Infinity;
  for (const id of GROUND_LANES) {
    const pts = LANE_POINTS[id];
    for (let i = 1; i < pts.length; i++) best = Math.min(best, pointSegmentDistance(p, pts[i - 1]!, pts[i]!));
  }
  return best;
}

function buildTerrain(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(240, 200, 120, 100);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const lit = new THREE.Color(C.sandLit);
  const shadow = new THREE.Color(C.sandShadow);
  const tmp = new THREE.Color();
  const p: Vec2 = { x: 0, z: 0 };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    p.x = x; p.z = z;
    let clear = laneDistance(p) - LANE_WIDTH / 2;
    for (const pad of PAD_POSITIONS) clear = Math.min(clear, Math.hypot(pad.x - x, pad.z - z) - 2.5);
    const fx = Math.max(FORTRESS_MIN.x - 2 - x, 0, x - FORTRESS_MAX.x - 2);
    const fz = Math.max(FORTRESS_MIN.z - 2 - z, 0, z - FORTRESS_MAX.z - 2);
    clear = Math.min(clear, Math.hypot(fx, fz));
    const flat = THREE.MathUtils.smoothstep(clear, 0.5, 8);
    const dunes =
      Math.sin(x * 0.06 + z * 0.025) * 0.7 + Math.sin(x * 0.018 - z * 0.045 + 1.3) * 0.9 +
      Math.sin(x * 0.15 + z * 0.1) * 0.15 + 0.9;
    const edge = THREE.MathUtils.smoothstep(Math.max(Math.abs(x) - 64, Math.abs(z) - 44, 0), 0, 30) * 5;
    const h = Math.max(0, dunes * flat) + edge * flat;
    pos.setY(i, h - 0.05);
    tmp.copy(shadow).lerp(lit, THREE.MathUtils.clamp(0.55 + h * 0.08 + Math.sin(x * 0.9 + z * 0.4) * 0.04, 0, 1));
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  mesh.receiveShadow = true;
  return mesh;
}

function buildLanes(scene: THREE.Scene): void {
  const mat = new THREE.MeshStandardMaterial({ color: C.lane, roughness: 1 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x7a5234, roughness: 1 });
  const segs: THREE.BufferGeometry[] = [];
  const edges: THREE.BufferGeometry[] = [];
  for (const id of GROUND_LANES) {
    const pts = LANE_POINTS[id];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      segs.push(new THREE.BoxGeometry(LANE_WIDTH, 0.06, len + LANE_WIDTH).rotateY(yaw).translate((a.x + b.x) / 2, 0.01 + (id === 'B' ? 0.002 : 0), (a.z + b.z) / 2));
      edges.push(new THREE.BoxGeometry(LANE_WIDTH + 0.8, 0.03, len + LANE_WIDTH + 0.8).rotateY(yaw).translate((a.x + b.x) / 2, 0, (a.z + b.z) / 2));
    }
  }
  for (const [geos, m] of [[segs, mat], [edges, edgeMat]] as const) {
    const mesh = new THREE.Mesh(mergeGeometries(geos as THREE.BufferGeometry[], false)!, m);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  // air lanes: faint dashed guide lines at flyer altitude
  const airMat = new THREE.LineDashedMaterial({ color: 0xff8a6a, dashSize: 2, gapSize: 2, transparent: true, opacity: 0.35 });
  for (const id of ['N', 'S'] as const) {
    const pts = LANE_POINTS[id].map((p) => new THREE.Vector3(p.x, 6, p.z));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), airMat);
    line.computeLineDistances();
    scene.add(line);
  }
}

function buildFortress(scene: THREE.Scene): THREE.Object3D {
  const sand = new THREE.MeshStandardMaterial({ color: C.fortress, roughness: 0.9 });
  const metal = new THREE.MeshStandardMaterial({ color: C.metal, roughness: 0.5, metalness: 0.6 });
  const glow = new THREE.MeshStandardMaterial({ color: C.soliteBlue, emissive: C.soliteBlue, emissiveIntensity: 2 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  add(new THREE.BoxGeometry(16, 6, 20), sand, 54, 3, 0); // main block
  add(new THREE.BoxGeometry(3, 9, 6), sand, 47.5, 4.5, -7); // gate towers
  add(new THREE.BoxGeometry(3, 9, 6), sand, 47.5, 4.5, 7);
  add(new THREE.BoxGeometry(1.2, 5, 8), metal, 46.6, 2.5, 0); // gate
  add(new THREE.BoxGeometry(8, 4, 10), sand, 54, 8, 0); // upper deck
  add(new THREE.BoxGeometry(0.4, 0.6, 18), glow, 46.9, 6.4, 0); // solite channel
  add(new THREE.CylinderGeometry(2, 2.4, 3, 8), glow, 58, 7.5, 0); // core
  add(new THREE.CylinderGeometry(1.6, 2, 2, 10), metal, 50, 11, 0); // gun base
  const head = new THREE.Group();
  head.position.set(50, 13, 0);
  const body = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 3), metal);
  body.castShadow = true;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 6, 10), metal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.3, 3.5);
  barrel.castShadow = true;
  head.add(body, barrel);
  head.rotation.y = -Math.PI / 2;
  scene.add(head);
  return head;
}

function buildPads(scene: THREE.Scene): { pads: THREE.InstancedMesh; rims: THREE.InstancedMesh } {
  const padGeo = new THREE.CylinderGeometry(2.3, 2.5, 0.35, 8).rotateY(Math.PI / 8);
  const rimGeo = new THREE.TorusGeometry(2.45, 0.08, 4, 8);
  rimGeo.rotateX(Math.PI / 2);
  rimGeo.rotateY(Math.PI / 8);
  const n = PAD_POSITIONS.length;
  const pads = new THREE.InstancedMesh(padGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.4 }), n);
  const rims = new THREE.InstancedMesh(rimGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, toneMapped: false }), n);
  const m = new THREE.Matrix4();
  const idle = new THREE.Color(C.padIdle);
  const rimCol = new THREE.Color(C.soliteOrange);
  PAD_POSITIONS.forEach((p, id) => {
    pads.setMatrixAt(id, m.makeTranslation(p.x, 0.17, p.z));
    pads.setColorAt(id, idle);
    rims.setMatrixAt(id, m.makeTranslation(p.x, 0.37, p.z));
    rims.setColorAt(id, rimCol);
  });
  pads.receiveShadow = true;
  scene.add(pads, rims);
  return { pads, rims };
}

export function buildWorld(): World {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe0a870);
  const fog = new THREE.FogExp2(C.fog, 0.0045);
  scene.fog = fog;
  const hemi = new THREE.HemisphereLight(0x8fb4ff, 0xc98a55, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(C.sun, 2.6);
  const elev = THREE.MathUtils.degToRad(28);
  sun.position.set(-Math.cos(elev) * 90, Math.sin(elev) * 90, Math.cos(elev) * 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -80; sc.right = 80; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 250;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  scene.add(sun.target);
  scene.add(buildTerrain());
  buildLanes(scene);
  const cannonHead = buildFortress(scene);
  const { pads, rims } = buildPads(scene);
  return { scene, pads, padRims: rims, cannonHead, fog, sun };
}
