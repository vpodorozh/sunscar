// Player abilities (DESIGN §8).

export const CANNON_FLIGHT_TIME = 0.45;
export const CANNON_KNOCKBACK = 1.0;
export interface CannonLevel { cost: number; damage: number; splash: number; cooldown: number }
export const CANNON_LEVELS: CannonLevel[] = [
  { cost: 0, damage: 60, splash: 3.5, cooldown: 1.2 },
  { cost: 300, damage: 110, splash: 4.0, cooldown: 1.0 },
  { cost: 600, damage: 180, splash: 4.5, cooldown: 0.8 },
];

export const ORBITAL = { delay: 0.6, damage: 600, radius: 7, armorPierce: 1, cooldown: 40 };
export const OVERCHARGE = { duration: 6, cooldown: 60, rateMult: 2 };
