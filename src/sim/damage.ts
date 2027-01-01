// Damage formula (DESIGN §4.3), splash, knockback, stun.
import {
  BOSS_STUN_CAP, OVERKILL_FRACTION, RESONANCE_MULT, SHIELD_BREAK_STAGGER, SPLASH_EDGE, SPLASH_INNER,
} from './constants';
import { ENEMIES, ENEMY_TYPES } from './data/enemies';
import { BOSSES } from './bosses';
import { CHAIN_DMG, CHAIN_JUMP } from './data/boons';
import { emit } from './events';
import { ENEMY_HOOKS } from './kinds/enemies';
import { dist2 } from './math';
import { enemyArmor, updateEnemyPosition } from './enemies';
import type { Enemy, EnemyType, GameState, TurretType } from './types';

export type HitSrc = TurretType | 'cannon' | 'orbital' | 'overload' | 'fort' | 'flash'; // fort: wall guns, Green Flash

export interface DamageOpts {
  src: HitSrc;
  turretId: number; // -1 = player
  airMult?: number;
  shieldMult?: number;
  armorPierce?: number;
  falloff?: number;
  overload?: boolean; // kills get chain-explosion mark
  /** Set by applySplash for its hits (EnemyHooks.interceptDamage: splash bypasses the Bulwark wall). */
  splash?: boolean;
}

let interceptorTypes: EnemyType[] | null = null;
/** Available enemy types with an interceptDamage hook (computed once; registries are static per build). */
function interceptors(): EnemyType[] {
  return (interceptorTypes ??= ENEMY_TYPES.filter((t) => ENEMY_HOOKS[t].interceptDamage !== undefined));
}

/** P3-0 hook: let live interceptor enemies (Bulwark) absorb part of a hit on `e`. Identity while none exist. */
function intercept(s: GameState, e: Enemy, d: number, o: DamageOpts): number {
  const types = interceptors();
  if (types.length === 0) return d;
  for (const x of s.enemies) {
    if (d <= 0) break;
    if (x === e || x.hp <= 0 || !types.includes(x.type)) continue;
    d = ENEMY_HOOKS[x.type].interceptDamage!(s, x, e, d, o);
  }
  return d;
}

/**
 * Apply damage to one enemy. Returns total damage dealt (shield + HP).
 * Burrowed and dead enemies take nothing.
 */
export function applyDamage(s: GameState, e: Enemy, base: number, o: DamageOpts): number {
  if (e.hp <= 0 || e.burrowed || base <= 0) return 0;
  const def = ENEMIES[e.type];
  const shieldMult = o.shieldMult ?? 1;
  const ap = o.armorPierce ?? 0;
  let d = base * (def.flying ? (o.airMult ?? 1) : 1) * (e.resonance ? RESONANCE_MULT : 1) * (o.falloff ?? 1);
  const bm = turretDmgMult(s, o); // mods: turretDmgMult, typeDmgMult (P3-D boons)
  if (bm !== 1) d *= bm;
  d = intercept(s, e, d, o); // P3-0 hook: EnemyHooks.interceptDamage
  if (def.boss) { const b = BOSSES[e.type]; if (b?.onHit) d = b.onHit(s, e, d, o); } // P3-0 hook: BossBehavior.onHit
  if (d <= 0) return 0;
  let dealt = 0;
  let hitShield = false;
  e.sinceHit = 0;
  e.lastHitBy = o.turretId;
  if (e.shield > 0) {
    hitShield = true;
    const sd = d * shieldMult;
    if (sd < e.shield) {
      e.shield -= sd;
      s.stats.damageDealt += sd;
      emit(s, { t: 'hit', id: e.id, x: e.x, z: e.z, dmg: sd, shield: true, armored: false, src: o.src });
      return sd;
    }
    dealt += e.shield;
    d = (sd - e.shield) / shieldMult;
    e.shield = 0;
    applyStun(e, SHIELD_BREAK_STAGGER);
    emit(s, { t: 'shieldBreak', id: e.id, x: e.x, z: e.z });
  }
  const armor = enemyArmor(s, e); // mods: enemyArmorAdd
  let hpDmg = 0;
  if (d > 0) {
    hpDmg = Math.max(1, d - armor * (1 - ap));
    e.hp -= hpDmg;
    dealt += hpDmg;
  }
  s.stats.damageDealt += dealt;
  emit(s, { t: 'hit', id: e.id, x: e.x, z: e.z, dmg: dealt, shield: hitShield, armored: armor > 0 && ap < 1, src: o.src });
  if (e.hp <= 0) {
    e.hp = 0;
    e.killSrc = o.src;
    e.overkill = hpDmg >= OVERKILL_FRACTION * e.maxHp;
    e.overloadMark = !!o.overload;
  }
  return dealt;
}

/** P3-D boon damage multiplier for turret-sourced hits (1 for the cannon, orbital, overload and identity mods). */
export function turretDmgMult(s: GameState, o: DamageOpts): number {
  if (o.turretId < 0 || o.src === 'cannon' || o.src === 'orbital' || o.src === 'overload' || o.src === 'fort' || o.src === 'flash') return 1;
  const m = s.mods;
  const t = m.typeDmgMult[o.src];
  const base = t === undefined ? m.turretDmgMult : m.turretDmgMult * t;
  return s.mech?.padDmg ? base * padDmgOf(s, o.turretId) : base; // mech: MAPS2 per-pad damage (grove, bloom)
}

/** MAPS2 per-pad damage multiplier of the turret with id `turretId` (1 without a mechanic table). */
function padDmgOf(s: GameState, turretId: number): number {
  const pd = s.mech?.padDmg;
  if (!pd) return 1;
  for (const t of s.turrets) if (t.id === turretId) return pd[t.padId] ?? 1;
  return 1;
}

/**
 * P3-D Thunder Shell: lightning jumps from a cannon impact to up to `s.mods.cannonChain` enemies outside the blast
 * (nearest first, each jump from the previous victim). Returns kills.
 */
function cannonChain(s: GameState, x: number, z: number, r: number, base: number): number {
  const j2 = CHAIN_JUMP * CHAIN_JUMP;
  const r2 = r * r;
  const hit: number[] = [];
  let px = x;
  let pz = z;
  let kills = 0;
  for (let k = 0; k < s.mods.cannonChain; k++) {
    let best: Enemy | null = null;
    let bestD = Infinity;
    for (const e of s.enemies) {
      if (e.hp <= 0 || e.burrowed || hit.includes(e.id) || dist2(x, z, e.x, e.z) <= r2) continue;
      const d2 = dist2(px, pz, e.x, e.z);
      if (d2 > j2) continue;
      if (d2 < bestD || (d2 === bestD && best && e.id < best.id)) { best = e; bestD = d2; }
    }
    if (!best) break;
    hit.push(best.id);
    applyDamage(s, best, base * CHAIN_DMG, { src: 'cannon', turretId: -1 });
    const killed = best.hp <= 0;
    if (killed) kills++;
    emit(s, { t: 'explode', x: best.x, z: best.z, r: 1.2, kind: 'overload', kills: killed ? 1 : 0 });
    px = best.x;
    pz = best.z;
  }
  return kills;
}

/** 1.0 inside half radius, linear to 0.5 at the edge, 0 outside. */
export function splashFalloff(d: number, r: number): number {
  if (r <= 0 || d > r) return 0;
  const inner = r * SPLASH_INNER;
  if (d <= inner) return 1;
  return 1 - (1 - SPLASH_EDGE) * ((d - inner) / (r - inner));
}

export interface SplashOpts extends DamageOpts {
  hitAir: boolean;
  hitGround: boolean;
  knockback?: number;
  stun?: number;
}

/** Damage everything in radius r around (x,z). Returns the number of enemies killed. */
export function applySplash(s: GameState, x: number, z: number, r: number, base: number, o: SplashOpts): number {
  let kills = 0;
  const r2 = r * r;
  const list = s.enemies;
  for (let i = 0; i < list.length; i++) {
    const e = list[i]!;
    if (e.hp <= 0 || e.burrowed) continue;
    const flying = ENEMIES[e.type].flying;
    if (flying ? !o.hitAir : !o.hitGround) continue;
    const d2 = dist2(x, z, e.x, e.z);
    if (d2 > r2) continue;
    const f = splashFalloff(Math.sqrt(d2), r);
    o.falloff = f;
    o.splash = true;
    applyDamage(s, e, base, o);
    if (e.hp <= 0) kills++;
    else {
      if (o.knockback) applyKnockback(s, e, o.knockback);
      if (o.stun) applyStun(e, o.stun);
    }
  }
  o.falloff = 1;
  o.splash = false;
  if (o.src === 'cannon' && s.mods.cannonChain > 0) kills += cannonChain(s, x, z, r, base); // mods: cannonChain (P3-D)
  return kills;
}

/** Push back along the lane by amount / mass (never below 0). Flyers and bosses are immune. */
export function applyKnockback(s: GameState, e: Enemy, amount: number): number {
  const def = ENEMIES[e.type];
  if (def.flying || def.boss || !Number.isFinite(def.mass) || e.burrowed) return 0;
  const before = e.dist;
  e.dist = Math.max(0, e.dist - amount / def.mass);
  const moved = before - e.dist;
  if (moved > 0) {
    updateEnemyPosition(s, e);
    emit(s, { t: 'knockback', id: e.id, amount: moved });
  }
  return moved;
}

/** Stun/stagger; bosses are capped at 0.3 s; burrowed bosses ignore it. */
export function applyStun(e: Enemy, t: number): void {
  if (e.burrowed) return;
  const dur = ENEMIES[e.type].boss ? Math.min(t, BOSS_STUN_CAP) : t;
  if (dur > e.stunT) e.stunT = dur;
}
