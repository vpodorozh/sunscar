// Turret stats, auras, targeting + firing. Per-turret behaviour is dispatched through the registry
// (sim/kinds/turrets, PHASE3 §P3-0); this file owns only the shared loop and the range rule.
import { STORM_RANGE_MULT } from './constants';
import { overchargeActive } from './abilities';
import { OVERCHARGE } from './data/abilities';
import { ENEMY_TYPES } from './data/enemies';
import { TURRETS } from './data/turrets';
import { ENEMY_HOOKS } from './kinds/enemies';
import { TURRET_KINDS } from './kinds/turrets';
import { stormCoversPad } from './map';
import { dist2 } from './math';
import { findTarget } from './targeting';
import type { EnemyType, GameState, Turret, TurretLevelStats } from './types';

export { predictPosition } from './predict';

export function turretStats(t: Turret): TurretLevelStats {
  const def = TURRETS[t.type];
  if (t.level === 4) return def.branches[t.branch ?? 'A'];
  return def.levels[t.level - 1]!;
}

let auraTypes: EnemyType[] | null = null;
/** Available enemy types with a rangeAura hook (computed once; registries are static per build). */
function rangeAuraTypes(): EnemyType[] {
  return (auraTypes ??= ENEMY_TYPES.filter((t) => ENEMY_HOOKS[t].rangeAura !== undefined));
}

/** Range multiplier from enemy range auras (Jammer): the smallest mult among live aura enemies within radius. */
export function rangeAuraMult(s: GameState, t: { x: number; z: number }): number {
  const types = rangeAuraTypes();
  if (types.length === 0) return 1;
  let m = 1;
  for (const e of s.enemies) {
    if (e.hp <= 0 || !types.includes(e.type)) continue;
    const a = ENEMY_HOOKS[e.type].rangeAura!;
    if (a.mult < m && dist2(t.x, t.z, e.x, e.z) <= a.radius * a.radius) m = a.mult;
  }
  return m;
}

export function effectiveRange(s: GameState, t: Turret): number {
  let r = turretStats(t).range * (stormCoversPad(s, t.padId) ? STORM_RANGE_MULT : 1) * s.mods.turretRangeMult; // mods: turretRangeMult
  const pr = s.mech?.padRange?.[t.padId]; // mech: MAPS2 grove range
  if (pr !== undefined && pr !== 1) r *= pr;
  const aura = rangeAuraMult(s, t); // P3-0 hook: EnemyHooks.rangeAura (1 while no aura enemy is live)
  return aura === 1 ? r : r * aura;
}

/** Step 4: reset per-step aura flags, then run every turret kind's `aura` (Stasis slow / resonance / cryo pulses). */
export function applyAuras(s: GameState, dt: number): void {
  for (const e of s.enemies) { e.slow = 0; e.resonance = false; }
  for (const t of s.turrets) {
    const kind = TURRET_KINDS[t.type];
    if (!kind.aura || t.stunT > 0) continue;
    kind.aura(s, t, turretStats(t), effectiveRange(s, t), dt);
  }
}

/** Step 6: cooldowns, targeting and firing for every turret kind with `fire`; `onIdle` when nothing is in range. */
export function updateTurrets(s: GameState, dt: number): void {
  const ocMult = overchargeActive(s) ? OVERCHARGE.rateMult : 1; // mods: overchargePermanent
  for (const t of s.turrets) {
    const kind = TURRET_KINDS[t.type];
    if (!kind.fire && !kind.onIdle) continue;
    if (t.stunT > 0) {
      t.cooldown = Math.max(0, t.cooldown - dt);
      continue;
    }
    const st = turretStats(t);
    const range = effectiveRange(s, t);
    t.cooldown -= dt;
    const target = kind.fire ? findTarget(s, t, st, range) : null;
    if (!target) {
      if (t.cooldown < 0) t.cooldown = 0;
      t.targetId = -1;
      t.idleT += dt;
      if (t.idleT >= 1) { t.spin = 0; t.rampHits = 0; t.rampTarget = -1; }
      kind.onIdle?.(s, t, st, range, dt);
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
      kind.fire!(s, t, st, target, range);
      const echo = s.mods.echoShots[t.type]; // mods: echoShots (P3-D Twin Tubes)
      if (echo) for (let k = 0; k < echo && target.hp > 0; k++) kind.fire!(s, t, st, target, range);
      t.cooldown += 1 / (st.rate * ocMult * spinMult * s.mods.fireRateMult); // mods: fireRateMult (P3-D)
    }
  }
}
