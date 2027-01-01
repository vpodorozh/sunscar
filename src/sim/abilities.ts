// Bastion Cannon, Orbital Lance, Overcharge (DESIGN §8).
import { CANNON_MUZZLE } from './constants';
import { CANNON_FLIGHT_TIME, CANNON_LEVELS, ORBITAL, OVERCHARGE } from './data/abilities';
import { applySplash } from './damage';
import { emit } from './events';
import { spawnProjectile } from './projectiles';
import type { GameState, TurretLevelStats } from './types';

export function cannonStats(s: GameState): TurretLevelStats {
  const lv = CANNON_LEVELS[s.abilities.cannon.level - 1]!;
  return { cost: lv.cost, damage: lv.damage, rate: 1 / lv.cooldown, range: 999, splash: lv.splash };
}

export function launchCannon(s: GameState, x: number, z: number): void {
  const lv = CANNON_LEVELS[s.abilities.cannon.level - 1]!;
  s.abilities.cannon.cd = lv.cooldown;
  spawnProjectile(s, 'cannon', -1, CANNON_MUZZLE.x, CANNON_MUZZLE.z, x, z, -1, CANNON_FLIGHT_TIME, 0, cannonStats(s));
  emit(s, { t: 'cannonFire', tx: x, tz: z });
}

export function beginOrbital(s: GameState, x: number, z: number): void {
  s.abilities.orbital.cd = ORBITAL.cooldown;
  s.abilities.orbital.pending = { x, z, t: ORBITAL.delay };
  emit(s, { t: 'orbitalCast', x, z, delay: ORBITAL.delay });
}

export function beginOvercharge(s: GameState): void {
  s.abilities.overcharge.cd = OVERCHARGE.cooldown;
  s.abilities.overcharge.activeT = OVERCHARGE.duration;
  emit(s, { t: 'overcharge', on: true });
}

/** Reduce all ability cooldowns by `amount` seconds (early call). */
export function reduceCooldowns(s: GameState, amount: number): void {
  const a = s.abilities;
  a.cannon.cd = Math.max(0, a.cannon.cd - amount);
  a.orbital.cd = Math.max(0, a.orbital.cd - amount);
  a.overcharge.cd = Math.max(0, a.overcharge.cd - amount);
}

/** Step 8: cooldowns, pending orbital strike, overcharge timer. */
export function updateAbilities(s: GameState, dt: number): void {
  const a = s.abilities;
  a.cannon.cd = Math.max(0, a.cannon.cd - dt);
  a.orbital.cd = Math.max(0, a.orbital.cd - dt);
  a.overcharge.cd = Math.max(0, a.overcharge.cd - dt);
  const p = a.orbital.pending;
  if (p) {
    p.t -= dt;
    if (p.t <= 0) {
      a.orbital.pending = null;
      const kills = applySplash(s, p.x, p.z, ORBITAL.radius, ORBITAL.damage, {
        src: 'orbital', turretId: -1, hitAir: true, hitGround: true, armorPierce: ORBITAL.armorPierce,
      });
      emit(s, { t: 'explode', x: p.x, z: p.z, r: ORBITAL.radius, kind: 'orbital', kills });
    }
  }
  if (a.overcharge.activeT > 0) {
    a.overcharge.activeT = Math.max(0, a.overcharge.activeT - dt);
    if (a.overcharge.activeT === 0) emit(s, { t: 'overcharge', on: false });
  }
}
