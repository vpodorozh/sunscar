// Damage formula (DESIGN §4.3), splash, knockback, stun.
import {
  BOSS_STUN_CAP, OVERKILL_FRACTION, RESONANCE_MULT, SHIELD_BREAK_STAGGER, SPLASH_EDGE, SPLASH_INNER,
} from './constants';
import { ENEMIES, ENEMY_TYPES } from './data/enemies';
import { BOSSES } from './bosses';
import { emit } from './events';
import { ENEMY_HOOKS } from './kinds/enemies';
import { dist2 } from './math';
import { enemyArmor, updateEnemyPosition } from './enemies';
import type { Enemy, EnemyType, GameState, TurretType } from './types';

export type HitSrc = TurretType | 'cannon' | 'orbital' | 'overload';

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
