// Bastion Cannon, Orbital Lance, Overcharge (DESIGN §8). Effective numbers go through the helpers below, which read
// s.mods (cooldown / radius / duration multipliers); UI and render call the same helpers.
import { CANNON_FLIGHT_TIME, CANNON_LEVELS, ORBITAL, OVERCHARGE } from './data/abilities';
import { applySplash } from './damage';
import { emit } from './events';
import { getMap } from './map';
import { spawnProjectile } from './projectiles';
import type { GameState, TurretLevelStats } from './types';

/** Cannon cooldown at the current level. */
export function cannonCooldown(s: GameState): number {
  const lv = CANNON_LEVELS[s.abilities.cannon.level - 1]!;
  return lv.cooldown * s.mods.cannonCdMult * s.mods.abilityCdMult; // mods: cannonCdMult, abilityCdMult
}

export function orbitalCooldown(s: GameState): number {
  return ORBITAL.cooldown * s.mods.orbitalCdMult * s.mods.abilityCdMult; // mods: orbitalCdMult, abilityCdMult
}

export function orbitalRadius(s: GameState): number {
  return ORBITAL.radius * s.mods.orbitalRadiusMult; // mods: orbitalRadiusMult
}

export function overchargeCooldown(s: GameState): number {
  return OVERCHARGE.cooldown * s.mods.abilityCdMult; // mods: abilityCdMult
}

export function overchargeDuration(s: GameState): number {
  return OVERCHARGE.duration * s.mods.overchargeDurMult; // mods: overchargeDurMult
}

/** Overcharge doubles fire rate while active, or all run long with RunMods.overchargePermanent. */
export function overchargeActive(s: GameState): boolean {
  return s.abilities.overcharge.activeT > 0 || s.mods.overchargePermanent; // mods: overchargePermanent
}

export function cannonStats(s: GameState): TurretLevelStats {
  const lv = CANNON_LEVELS[s.abilities.cannon.level - 1]!;
  return { cost: lv.cost, damage: lv.damage * s.mods.cannonDmgMult, rate: 1 / lv.cooldown, range: 999, splash: lv.splash }; // mods: cannonDmgMult (P3-D)
}

export function launchCannon(s: GameState, x: number, z: number): void {
  s.abilities.cannon.cd = cannonCooldown(s);
  const m = getMap(s.config.map).cannonMuzzle;
  spawnProjectile(s, 'cannon', -1, m.x, m.z, x, z, -1, CANNON_FLIGHT_TIME, 0, cannonStats(s));
  emit(s, { t: 'cannonFire', tx: x, tz: z });
}

export function beginOrbital(s: GameState, x: number, z: number): void {
  s.abilities.orbital.cd = orbitalCooldown(s);
  s.abilities.orbital.pending = { x, z, t: ORBITAL.delay };
  emit(s, { t: 'orbitalCast', x, z, delay: ORBITAL.delay });
}

export function beginOvercharge(s: GameState): void {
  s.abilities.overcharge.cd = overchargeCooldown(s);
  s.abilities.overcharge.activeT = overchargeDuration(s);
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
      const r = orbitalRadius(s);
      const kills = applySplash(s, p.x, p.z, r, ORBITAL.damage * s.mods.orbitalDmgMult, { // mods: orbitalDmgMult (P3-D)
        src: 'orbital', turretId: -1, hitAir: true, hitGround: true, armorPierce: ORBITAL.armorPierce,
      });
      emit(s, { t: 'explode', x: p.x, z: p.z, r, kind: 'orbital', kills });
    }
  }
  // mods: overchargeWave (P3-D Surge Lock): hold the timer while the current wave is still alive
  if (a.overcharge.activeT > 0 && !(s.mods.overchargeWave && s.waveRemaining[s.wave] !== undefined)) {
    a.overcharge.activeT = Math.max(0, a.overcharge.activeT - dt);
    if (a.overcharge.activeT === 0) emit(s, { t: 'overcharge', on: false });
  }
}
