// Shifting Sands (roadmap 4.7, PHASE4 §P4-F): a seeded generator of valid MapDefs. Pure and deterministic: the same
// seed always yields the same map (a run's config carries `map: 'gen'` + `mapSeed`, so replays, resumes and shared
// operations rebuild it exactly). Layout grammar, kept close to the handcrafted maps so the wave tables still fit:
//   - the fortress, gate, core and bounds of The Scar (gate at (46, 0), enemies come from the west);
//   - one long switchback ground lane (Glasspan's waves at a lower HP scale: 'uncharted') or two lanes, one per flank, that merge on a trunk
//     before the gate (The Scar's table); axis-aligned legs on an even grid, spawns on the west or a flank edge;
//   - two air lanes N / S (every wave table uses both);
//   - pads scored for coverage (diminishing returns per lane sample, so they spread) at a readable lane distance.
// validateMap is the constraint set (lengths, bends, lane clearance, pad spacing / distance / coverage); generateMap
// retries sub-seeds until a candidate passes, with a fixed valid layout as the last resort (never throws). Fairness
// beyond geometry (difficulty band) is checked offline by the bot: only those seeds enter data/maps/genSeeds.ts.
import { buildPath, pointAt, type Path } from './path';
import { mixSeed, mulberry32 } from './rng';
import type { LaneId, MapDef, Vec2 } from './types';

// ---- i18n: generated-map display label (P4-E: move into the string catalog at integration) ----
/** Display name prefix of generated maps; the name is `${GEN_LABEL} ${genCode(seed)}`. */
export const GEN_LABEL = 'UNCHARTED';
// ---- end i18n ----

/** Constraint numbers (world units). The property tests and validateMap read these; tune here only. */
export const GEN_RULES = {
  laneWidth: 5,
  /** Ground lanes spawn at x = spawnX (west edge) or on a flank edge at z = ±edgeZ. */
  spawnX: -62,
  edgeZ: 42,
  /** Single lane: arc length and bends (Glasspan's lane is 318 long with 8 bends). */
  single: { minLength: 250, maxLength: 360, minBends: 5 },
  /** Two lanes: each lane's arc length and bends (The Scar's are 188 / 194 long with 10–11 bends). */
  double: { minLength: 165, maxLength: 240, minBends: 4 },
  /** Lane centrelines of different legs stay this far apart (readability: no hugging legs, pads fit between). */
  laneClear: 11,
  /** Arc distance below which two samples of one lane count as the same leg (corners). */
  sameLeg: 16,
  /** Pad centre to the nearest ground-lane centreline. */
  padLaneMin: 5.5,
  padLaneMax: 11,
  /** Pad centre to pad centre. */
  padSpacing: 8,
  /** Coverage radius used to score pads (Pulse level-1 range). */
  padRange: 14,
  /** Pads per map: single lane / two lanes (Glasspan 14, The Scar 22). */
  padsSingle: [14, 16] as const,
  padsDouble: [20, 22] as const,
  /** Fraction of ground-lane samples within padRange of at least one pad. */
  minCoverage: 0.6,
  /** Pads within gateRadius of the gate (the last line of defence). */
  gatePads: 2,
  gateRadius: 20,
  /** Sub-seed attempts before the fallback layout. */
  attempts: 64,
} as const;

const R = GEN_RULES;
const BOUNDS = { min: { x: -64, z: -44 }, max: { x: 64, z: 44 } };
const GATE: Vec2 = { x: 46, z: 0 };
const p = (x: number, z: number): Vec2 => ({ x, z });

/** Four-character base-36 code of a map seed (shown after GEN_LABEL). */
export function genCode(seed: number): string {
  return ((seed >>> 0) % 1_679_616).toString(36).toUpperCase().padStart(4, '0');
}

type Rand = () => number;
const randEven = (r: Rand, a: number, b: number): number => {
  const lo = Math.ceil(a / 2);
  const hi = Math.floor(b / 2);
  return 2 * (lo + Math.floor(r() * (hi - lo + 1)));
};

/** Drop repeated and collinear middle points. */
function clean(pts: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const q of pts) {
    const last = out[out.length - 1];
    if (last && last.x === q.x && last.z === q.z) continue;
    out.push(q);
    while (out.length >= 3) {
      const a = out[out.length - 3]!, b = out[out.length - 2]!, c = out[out.length - 1]!;
      if ((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x) !== 0) break;
      out.splice(out.length - 2, 1);
    }
  }
  return out;
}

/**
 * Switchback legs east from `start` inside the z band [zLo, zHi]: horizontal runs of 14–24, vertical jumps of at
 * least `minDz`, stopping while x + 12 <= xEnd. Returns the points (start included).
 */
function switchbacks(r: Rand, start: Vec2, zLo: number, zHi: number, xEnd: number, minDz: number): Vec2[] {
  const pts = [start];
  let { x, z } = start;
  for (let guard = 0; guard < 12; guard++) {
    const dx = randEven(r, 14, 24);
    if (x + dx > xEnd - 12) break;
    let nz = z;
    for (let t = 0; t < 16 && Math.abs(nz - z) < minDz; t++) nz = randEven(r, zLo, zHi);
    if (Math.abs(nz - z) < minDz) break;
    x += dx;
    pts.push(p(x, z), p(x, nz));
    z = nz;
  }
  return pts;
}

/** Spawn point and the first vertical leg for a lane that may enter from the west or from its flank edge. */
function spawn(r: Rand, zLo: number, zHi: number, flank: -1 | 1): Vec2[] {
  if (r() < 0.35) {
    const x = randEven(r, -58, -44);
    return [p(x, flank * R.edgeZ), p(x, randEven(r, zLo, zHi))];
  }
  return [p(R.spawnX, randEven(r, zLo, zHi))];
}

function airLanes(r: Rand): Partial<Record<LaneId, Vec2[]>> {
  const lane = (sign: -1 | 1): Vec2[] => {
    const z0 = sign * randEven(r, 12, 30);
    if (r() < 0.5) return [p(-64, z0), GATE];
    const xw = randEven(r, 10, 32);
    return [p(-64, z0), p(xw, sign * randEven(r, 8, Math.abs(z0))), GATE];
  };
  return { N: lane(-1), S: lane(1) };
}

function singleLane(r: Rand): Vec2[] {
  const head = spawn(r, -32, 32, r() < 0.5 ? -1 : 1);
  const legs = switchbacks(r, head[head.length - 1]!, -32, 32, 36, 24);
  const last = legs[legs.length - 1]!;
  const xf = randEven(r, Math.max(last.x + 12, 22), 36);
  return clean([...head, ...legs.slice(1), p(xf, last.z), p(xf, 0), GATE]);
}

function doubleLanes(r: Rand): { A: Vec2[]; B: Vec2[] } {
  const xm = randEven(r, 0, 22);
  let trunk: Vec2[] = [p(xm, 0), GATE];
  if (46 - xm >= 34 && r() < 0.6) {
    const x1 = randEven(r, xm + 12, xm + 14);
    const x2 = Math.min(38, x1 + randEven(r, 12, 16));
    const zn = (r() < 0.5 ? -1 : 1) * randEven(r, 12, 16);
    trunk = [p(xm, 0), p(x1, 0), p(x1, zn), p(x2, zn), p(x2, 0), GATE];
  }
  const flank = (sign: -1 | 1): Vec2[] => {
    const [zLo, zHi] = sign < 0 ? [-34, -8] : [8, 34];
    const head = spawn(r, zLo, zHi, sign);
    const legs = switchbacks(r, head[head.length - 1]!, zLo, zHi, xm, 12);
    const last = legs[legs.length - 1]!;
    return clean([...head, ...legs.slice(1), p(xm, last.z), ...trunk]);
  };
  return { A: flank(-1), B: flank(1) };
}

// ---- geometry helpers shared by placement and validation ----

interface Sample { x: number; z: number; s: number }

function samples(path: Path, step: number, until = path.length): Sample[] {
  const out: Sample[] = [];
  for (let s = 0; s <= until + 1e-9; s += step) {
    const q = pointAt(path, s);
    out.push({ x: q.x, z: q.z, s });
  }
  return out;
}

/** Arc length on `a` where its shared suffix with `b` starts (a.length when they share nothing but maybe the gate). */
function mergeArc(a: Vec2[], b: Vec2[]): number {
  let i = a.length - 1, j = b.length - 1;
  while (i > 0 && j > 0 && a[i - 1]!.x === b[j - 1]!.x && a[i - 1]!.z === b[j - 1]!.z) { i--; j--; }
  return buildPath(a.slice(0, i + 1)).length;
}

/** Ground-lane samples (step 2) with the shared trunk counted once: coverage scoring and validation use the same set. */
function groundSamples(def: Pick<MapDef, 'lanes' | 'groundLanes'>): Sample[] {
  const out: Sample[] = [];
  const first = def.lanes[def.groundLanes[0]!]!;
  def.groundLanes.forEach((id, k) => {
    const pts = def.lanes[id]!;
    const path = buildPath(pts);
    out.push(...samples(path, 2, k === 0 ? path.length : mergeArc(pts, first) - 1));
  });
  return out;
}

const dist2 = (a: Vec2, b: Vec2): number => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

function nearestLane(q: Vec2, pts: readonly Sample[]): number {
  let best = Infinity;
  for (const s of pts) best = Math.min(best, dist2(q, s));
  return Math.sqrt(best);
}

const inFortressZone = (q: Vec2, margin: number): boolean => q.x >= 46 - margin && Math.abs(q.z) <= 10 + margin;

function placePads(r: Rand, ground: Sample[], fine: Sample[], count: number): Vec2[] {
  const cand: { q: Vec2; cover: number[] }[] = [];
  const r2 = R.padRange ** 2;
  for (let x = -60; x <= 44; x += 2) {
    for (let z = -40; z <= 40; z += 2) {
      const q = p(x, z);
      if (inFortressZone(q, 3)) continue;
      const d = nearestLane(q, fine);
      if (d < R.padLaneMin || d > R.padLaneMax) continue;
      const cover: number[] = [];
      ground.forEach((s, i) => { if (dist2(q, s) <= r2) cover.push(i); });
      cand.push({ q, cover });
    }
  }
  const hits = new Array<number>(ground.length).fill(0);
  const pads: Vec2[] = [];
  const s2 = R.padSpacing ** 2;
  while (pads.length < count) {
    let best = -1, bestScore = -1;
    for (let i = 0; i < cand.length; i++) {
      const c = cand[i]!;
      if (pads.some((q) => dist2(q, c.q) < s2)) continue;
      let score = 0;
      for (const k of c.cover) score += 1 / (1 + hits[k]!) ** 2;
      score += r() * 0.01; // seeded tie-break
      if (score > bestScore) { bestScore = score; best = i; }
    }
    if (best < 0) break;
    const c = cand[best]!;
    pads.push(c.q);
    for (const k of c.cover) hits[k]!++;
  }
  return pads.sort((a, b) => a.x - b.x || a.z - b.z);
}

function hullOf(lanes: Vec2[][], pads: Vec2[]): [number, number][] {
  const pts = [...lanes.flat(), ...pads];
  const clampX = (v: number) => Math.max(-62, Math.min(62, v));
  const clampZ = (v: number) => Math.max(-40, Math.min(40, v));
  const minX = clampX(Math.min(...pts.map((q) => q.x)) - 2);
  const minZ = clampZ(Math.min(...pts.map((q) => q.z)) - 3);
  const maxZ = clampZ(Math.max(...pts.map((q) => q.z)) + 3);
  const wide = pts.filter((q) => Math.abs(q.z) > 12);
  const xr = Math.max(minX + 10, clampX(Math.max(...wide.map((q) => q.x), minX) + 3));
  return [[minX, minZ], [minX, maxZ], [xr, minZ], [xr, maxZ], [64, -12], [64, 12]];
}

/** Assemble a MapDef from lanes (no validation). */
function assemble(seed: number, r: Rand, ground: Partial<Record<LaneId, Vec2[]>>): MapDef {
  const groundLanes = Object.keys(ground) as LaneId[];
  const lanes: Partial<Record<LaneId, Vec2[]>> = { ...ground, ...airLanes(r) };
  const base = { lanes, groundLanes };
  const coarse = groundSamples(base);
  const fine = groundLanes.flatMap((id) => samples(buildPath(lanes[id]!), 1));
  const [lo, hi] = groundLanes.length === 1 ? R.padsSingle : R.padsDouble;
  const pads = placePads(r, coarse, fine, lo + Math.floor(r() * (hi - lo + 1)));
  // opening: the two pads that cover the most ground (level-1 Pulse range)
  const r2 = R.padRange ** 2;
  const rank = pads.map((q, i) => ({ i, n: coarse.filter((s) => dist2(q, s) <= r2).length }))
    .sort((a, b) => b.n - a.n || a.i - b.i);
  return {
    id: 'gen',
    name: `${GEN_LABEL} ${genCode(seed)}`,
    seed,
    lanes,
    groundLanes,
    airLanes: ['N', 'S'],
    laneWidth: R.laneWidth,
    pads,
    gates: [GATE],
    core: p(52, 0),
    fortress: { min: p(46, -10), max: p(62, 10), yaw: 0 },
    cannonMuzzle: { x: 50, y: 14, z: 0 },
    bounds: { min: { ...BOUNDS.min }, max: { ...BOUNDS.max } },
    cameraHull: hullOf(groundLanes.map((id) => lanes[id]!), pads),
    look: 'gen',
    terrainSeed: ((seed >>> 0) % 99_991) + 1,
    waves: groundLanes.length === 1 ? 'uncharted' : 'scar',
    storm: 'table',
    opening: rank.slice(0, 2).map(({ i }) => [i, 'pulse']),
  };
}

function candidate(seed: number, attempt: number): MapDef {
  const r = mulberry32(mixSeed(seed, attempt));
  const ground = r() < 0.45 ? { A: singleLane(r) } : doubleLanes(r);
  return assemble(seed, r, ground);
}

/** Fixed valid layout (single switchback lane) used if every attempt of a seed fails validation. */
export function fallbackMap(seed: number): MapDef {
  const r = mulberry32(mixSeed(seed, 0x5a5a));
  const A = [p(-62, -28), p(-44, -28), p(-44, 28), p(-24, 28), p(-24, -28), p(-4, -28), p(-4, 28), p(16, 28), p(16, 0), GATE];
  const def = assemble(seed, r, { A });
  def.lanes.N = [p(-64, -16), GATE];
  def.lanes.S = [p(-64, 16), GATE];
  return def;
}

/** Which attempt produced the map of a seed (-1 = fallback). Exposed for tests / tooling. */
export function genAttempt(seed: number): number {
  const s = seed >>> 0;
  for (let a = 0; a < R.attempts; a++) if (validateMap(candidate(s, a)).length === 0) return a;
  return -1;
}

/** The generated map of a seed (uint32; other numbers are coerced with >>> 0). Always valid, never throws. */
export function generateMap(seed: number): MapDef {
  const s = seed >>> 0;
  for (let a = 0; a < R.attempts; a++) {
    const def = candidate(s, a);
    if (validateMap(def).length === 0) return def;
  }
  return fallbackMap(s);
}

// ---- constraints ----

/** Every broken constraint of a generated map, as short messages (empty = valid). */
export function validateMap(def: MapDef): string[] {
  const bad: string[] = [];
  const g = def.groundLanes;
  if (g.length < 1 || g.length > 2) bad.push(`ground lanes ${g.length}`);
  if (def.airLanes.length !== 2 || !def.lanes.N || !def.lanes.S) bad.push('air lanes');
  const inside = (q: Vec2, m: number) => q.x >= BOUNDS.min.x + m && q.x <= BOUNDS.max.x - m && q.z >= BOUNDS.min.z + m && q.z <= BOUNDS.max.z - m;
  const rule = g.length === 1 ? R.single : R.double;
  const fine: Sample[][] = [];
  for (const id of [...g, ...def.airLanes]) {
    const pts = def.lanes[id];
    if (!pts || pts.length < 2) { bad.push(`lane ${id} missing`); continue; }
    const end = pts[pts.length - 1]!;
    if (end.x !== GATE.x || end.z !== GATE.z) bad.push(`lane ${id} misses the gate`);
    if (!pts.every((q) => inside(q, g.includes(id) ? 1 : 0))) bad.push(`lane ${id} leaves the bounds`);
    if (!g.includes(id)) continue;
    const path = buildPath(pts);
    if (path.length < rule.minLength || path.length > rule.maxLength) bad.push(`lane ${id} length ${Math.round(path.length)}`);
    if (pts.length - 2 < rule.minBends) bad.push(`lane ${id} bends ${pts.length - 2}`);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!, b = pts[i]!;
      if (a.x !== b.x && a.z !== b.z) bad.push(`lane ${id} diagonal leg`);
    }
    const s = samples(path, 1);
    fine.push(s);
    if (s.some((q) => q.x > GATE.x + 1e-9)) bad.push(`lane ${id} crosses the fortress`);
    for (let i = 0; i < s.length; i++) {
      for (let j = i + 1; j < s.length; j++) {
        if (s[j]!.s - s[i]!.s <= R.sameLeg) continue;
        if (dist2(s[i]!, s[j]!) < R.laneClear ** 2 && s[j]!.s < path.length - 1) { bad.push(`lane ${id} legs too close`); i = s.length; break; }
      }
    }
  }
  if (g.length === 2 && fine.length === 2) {
    const [a, b] = [def.lanes[g[0]!]!, def.lanes[g[1]!]!];
    const ma = mergeArc(a, b) - R.sameLeg, mb = mergeArc(b, a) - R.sameLeg;
    const sa = fine[0]!.filter((q) => q.s < ma), sb = fine[1]!.filter((q) => q.s < mb);
    if (sa.some((q) => sb.some((w) => dist2(q, w) < R.laneClear ** 2))) bad.push('lanes too close');
  }
  const allFine = fine.flat();
  const [lo, hi] = g.length === 1 ? R.padsSingle : R.padsDouble;
  if (def.pads.length < lo || def.pads.length > hi) bad.push(`pads ${def.pads.length}`);
  def.pads.forEach((q, i) => {
    if (!inside(q, 4) || inFortressZone(q, 3)) bad.push(`pad ${i} out of place`);
    const d = nearestLane(q, allFine);
    if (d < R.padLaneMin - 1e-9 || d > R.padLaneMax + 1e-9) bad.push(`pad ${i} lane distance ${d.toFixed(1)}`);
    for (let j = 0; j < i; j++) if (dist2(q, def.pads[j]!) < R.padSpacing ** 2 - 1e-9) bad.push(`pads ${j}/${i} overlap`);
  });
  if (g.length >= 1 && fine.length === g.length) {
    const ground = groundSamples(def);
    const r2 = R.padRange ** 2;
    const covered = ground.filter((s) => def.pads.some((q) => dist2(q, s) <= r2)).length;
    if (covered < R.minCoverage * ground.length) bad.push(`coverage ${(covered / ground.length).toFixed(2)}`);
  }
  if (def.pads.filter((q) => dist2(q, GATE) <= R.gateRadius ** 2).length < R.gatePads) bad.push('gate pads');
  const op = def.opening.map(([i]) => i);
  if (op.length !== 2 || op[0] === op[1] || op.some((i) => !def.pads[i])) bad.push('opening');
  return bad;
}
