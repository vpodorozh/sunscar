// Turret stats, auras, targeting + firing per kind.
import { STORM_RANGE_MULT } from './constants';
import { overchargeActive } from './abilities';
import { OVERCHARGE } from './data/abilities';
import { ENEMIES } from './data/enemies';
import { ARC_JUMP_RANGE, FLAK_SHELL_SPEED, LANCE_BEAM_WIDTH, MISSILE_SPEED, MORTAR_FLIGHT_TIME, TURRETS } from './data/turrets';
import { applyDamage, applyStun } from './damage';
import { enemySpeed } from './enemies';
import { emit } from './events';
import { laneOf } from './map';
import { dist2, pointSegmentDistance } from './math';
import { normalAt, pointAt } from './path';
import { spawnProjectile } from './projectiles';
import { rand } from './rng';
import { findTarget, findTargets, inRange, isTargetable } from './targeting';
import type { Enemy, GameState, Turret, TurretLevelStats, Vec2 } from './types';

export function turretStats(t: Turret): TurretLevelStats {
  const def = TURRETS[t.type];
  if (t.level === 4) return def.branches[t.branch ?? 'A'];
  return def.levels[t.level - 1]!;
}

export function effectiveRange(s: GameState, t: Turret): number {
  return turretStats(t).range * (s.storm ? STORM_RANGE_MULT : 1) * s.mods.turretRangeMult; // mods: turretRangeMult
}

/** Step 4: reset per-step aura flags, then apply Stasis slow / resonance / cryo pulses. */
export function applyAuras(s: GameState, dt: number): void {
  for (const e of s.enemies) { e.slow = 0; e.resonance = false; }
  for (const t of s.turrets) {
    if (t.type !== 'stasis' || t.stunT > 0) continue;
    const st = turretStats(t);
    const range = effectiveRange(s, t);
    for (const e of s.enemies) {
      if (!isTargetable(e) || !inRange(t, e, range)) continue;
      if ((st.slow ?? 0) > e.slow) e.slow = st.slow ?? 0;
      if (st.resonance) e.resonance = true;
    }
    if (st.cryoPulse) {
      t.pulseT += dt;
      if (t.pulseT >= st.cryoPulse.interval) {
        t.pulseT -= st.cryoPulse.interval;
        const ids: number[] = [];
        for (const e of s.enemies) {
          if (!isTargetable(e) || !inRange(t, e, range)) continue;
          applyStun(e, ENEMIES[e.type].boss ? st.cryoPulse.bossStun : st.cryoPulse.stun);
          ids.push(e.id);
        }
        emit(s, { t: 'fire', turretId: t.id, type: t.type, branch: t.branch, x: t.x, z: t.z, tx: t.x, tz: t.z, targetIds: ids });
      }
    }
  }
}

const aimTmp: Vec2 = { x: 0, z: 0 };
const nTmp: Vec2 = { x: 0, z: 0 };

/** Predicted position of e after `time` seconds on its lane, incl. lateral offset. */
export function predictPosition(s: GameState, e: Enemy, time: number, out: Vec2 = { x: 0, z: 0 }): Vec2 {
  const lane = laneOf(s, e.lane);
  const d = Math.min(lane.length, e.dist + enemySpeed(e) * time);
  pointAt(lane, d, aimTmp);
  normalAt(lane, d, nTmp);
  out.x = aimTmp.x + nTmp.x * e.offset;
  out.z = aimTmp.z + nTmp.z * e.offset;
  return out;
}

/** Step 6: cooldowns, targeting and firing for every non-aura turret. */
export function updateTurrets(s: GameState, dt: number): void {
  const ocMult = overchargeActive(s) ? OVERCHARGE.rateMult : 1; // mods: overchargePermanent
  for (const t of s.turrets) {
    if (t.type === 'stasis') continue;
    if (t.stunT > 0) {
      t.cooldown = Math.max(0, t.cooldown - dt);
      continue;
    }
    const st = turretStats(t);
    const range = effectiveRange(s, t);
    t.cooldown -= dt;
    const target = findTarget(s, t, st, range);
    if (!target) {
      if (t.cooldown < 0) t.cooldown = 0;
      t.targetId = -1;
      t.idleT += dt;
      if (t.idleT >= 1) { t.spin = 0; t.rampHits = 0; t.rampTarget = -1; }
      continue;
    }
    t.idleT = 0;
    t.targetId = target.id;
    t.aim = Math.atan2(target.x - t.x, target.z - t.z);
    let spinMult = 1;
    if (st.spinUp) {
      spinMult = 0.5 + 0.5 * Math.min(1, t.spin / st.spinUp);
      t.spin += dt;
    }
    if (t.cooldown <= 0) {
      fire(s, t, st, target, range);
      t.cooldown += 1 / (st.rate * ocMult * spinMult);
    }
  }
}

function fire(s: GameState, t: Turret, st: TurretLevelStats, target: Enemy, range: number): void {
  switch (t.type) {
    case 'pulse': return firePulse(s, t, st, target);
    case 'mortar': return fireMortar(s, t, st, target);
    case 'arc': return fireArc(s, t, st, target);
    case 'lance': return st.pierceLine ? fireLanceBeam(s, t, st, target, range) : firePrism(s, t, st, target);
    case 'flak': return fireFlak(s, t, st, target, range);
    case 'stasis': return;
  }
}

function fireEvent(s: GameState, t: Turret, tx: number, tz: number, ids: number[]): void {
  emit(s, { t: 'fire', turretId: t.id, type: t.type, branch: t.branch, x: t.x, z: t.z, tx, tz, targetIds: ids });
}

function firePulse(s: GameState, t: Turret, st: TurretLevelStats, e: Enemy): void {
  fireEvent(s, t, e.x, e.z, [e.id]);
  applyDamage(s, e, st.damage, { src: 'pulse', turretId: t.id, armorPierce: st.armorPierce, airMult: st.airMult });
}

function fireMortar(s: GameState, t: Turret, st: TurretLevelStats, e: Enemy): void {
  const aim = predictPosition(s, e, MORTAR_FLIGHT_TIME);
  fireEvent(s, t, aim.x, aim.z, [e.id]);
  if (st.bomblets) {
    for (let i = 0; i < st.bomblets.count; i++) {
      const ang = rand(s) * Math.PI * 2;
      const rad = Math.sqrt(rand(s)) * st.bomblets.scatter;
      spawnProjectile(s, 'bomblet', t.id, t.x, t.z, aim.x + Math.cos(ang) * rad, aim.z + Math.sin(ang) * rad, -1, MORTAR_FLIGHT_TIME, 0, st);
    }
  } else {
    spawnProjectile(s, 'mortar', t.id, t.x, t.z, aim.x, aim.z, e.id, MORTAR_FLIGHT_TIME, 0, st);
  }
}

const chainHit: Enemy[] = [];

function fireArc(s: GameState, t: Turret, st: TurretLevelStats, first: Enemy): void {
  chainHit.length = 0;
  chainHit.push(first);
  const maxN = st.chains ?? 1;
  const jump2 = ARC_JUMP_RANGE * ARC_JUMP_RANGE;
  let prev = first;
  while (chainHit.length < maxN) {
    let best: Enemy | null = null;
    let bestD = Infinity;
    for (const e of s.enemies) {
      if (!isTargetable(e) || chainHit.includes(e)) continue;
      const d2 = dist2(prev.x, prev.z, e.x, e.z);
      if (d2 > jump2) continue;
      if (d2 < bestD || (d2 === bestD && best && e.id < best.id)) { best = e; bestD = d2; }
    }
    if (!best) break;
    chainHit.push(best);
    prev = best;
  }
  fireEvent(s, t, first.x, first.z, chainHit.map((e) => e.id));
  const falloff = st.chainFalloff ?? 1;
  let mult = 1;
  for (const e of chainHit) {
    applyDamage(s, e, st.damage * mult, { src: 'arc', turretId: t.id, shieldMult: st.shieldMult, overload: !!st.overload });
    mult *= falloff;
  }
}

function fireLanceBeam(s: GameState, t: Turret, st: TurretLevelStats, target: Enemy, range: number): void {
  const dx = target.x - t.x;
  const dz = target.z - t.z;
  const len = Math.hypot(dx, dz) || 1;
  const end = { x: t.x + (dx / len) * range, z: t.z + (dz / len) * range };
  const start = { x: t.x, z: t.z };
  const ids: number[] = [];
  const hits: Enemy[] = [];
  for (const e of s.enemies) {
    if (!isTargetable(e)) continue;
    if (pointSegmentDistance(e, start, end) <= LANCE_BEAM_WIDTH) { hits.push(e); ids.push(e.id); }
  }
  fireEvent(s, t, end.x, end.z, ids);
  for (const e of hits) applyDamage(s, e, st.damage, { src: 'lance', turretId: t.id, armorPierce: st.armorPierce });
}

function firePrism(s: GameState, t: Turret, st: TurretLevelStats, e: Enemy): void {
  if (t.rampTarget === e.id) t.rampHits++;
  else t.rampHits = 0;
  t.rampTarget = e.id;
  const ramp = st.ramp ? Math.min(st.ramp.max, st.ramp.perHit * t.rampHits) : 0;
  fireEvent(s, t, e.x, e.z, [e.id]);
  applyDamage(s, e, st.damage * (1 + ramp), { src: 'lance', turretId: t.id, armorPierce: st.armorPierce });
}

function fireFlak(s: GameState, t: Turret, st: TurretLevelStats, target: Enemy, range: number): void {
  if (st.salvo) {
    const targets = findTargets(s, t, st, range, st.salvo);
    if (targets.length === 0) targets.push(target);
    const ids: number[] = [];
    for (let i = 0; i < st.salvo; i++) {
      const e = targets[i % targets.length]!;
      ids.push(e.id);
      spawnProjectile(s, 'missile', t.id, t.x, t.z, e.x, e.z, e.id, 0, MISSILE_SPEED, st);
    }
    fireEvent(s, t, target.x, target.z, ids);
    return;
  }
  fireEvent(s, t, target.x, target.z, [target.id]);
  spawnProjectile(s, 'flak', t.id, t.x, t.z, target.x, target.z, target.id, 0, FLAK_SHELL_SPEED, st);
}
