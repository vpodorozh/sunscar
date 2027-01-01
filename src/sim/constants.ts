// Rule parameters (balance tables live in ./data; map geometry in ./data/maps). Values that difficulty, mutators or
// perks change are the identity defaults of RunMods (sim/mods.ts).
export const FIXED_DT = 1 / 60;
export const START_MONEY = 250;
export const START_CORE = 20;
export const PREGAME_COUNTDOWN = 10;
export const NEXT_WAVE_TIMER = 18;
export const EARLY_CALL_PER_SECOND = 3;
export const EARLY_CALL_CD_FACTOR = 0.5;
export const SELL_REFUND = 0.7;
export const ENEMY_CAP = 350;
/** Identity value of RunMods.finalWave (Siege length). Sim code reads s.mods.finalWave, never this. */
export const FINAL_WAVE = 20;

export const STORM_RANGE_MULT = 0.85;
export const RESONANCE_MULT = 1.3;
export const SHIELD_REGEN_DELAY = 3;
export const SHIELD_REGEN_RATE = 0.2; // fraction of max per second
export const SHIELD_BREAK_STAGGER = 0.4;
export const OVERKILL_FRACTION = 0.5;
export const SPLASH_INNER = 0.5; // full damage inside half radius
export const SPLASH_EDGE = 0.5; // multiplier at the edge

export const BOSS_SLOW_FACTOR = 0.5;
export const BOSS_STUN_CAP = 0.3;

export const COMBO_WINDOW = 1.5;
export const COMBO_TIERS = [10, 20, 40] as const;
export const COMBO_BONUS_PER_TIER = 0.1;
export const COMBO_CALLOUTS: Record<number, string> = { 5: 'SHREDDING', 10: 'RAMPAGE', 20: 'ANNIHILATION', 40: 'CATACLYSM' };

export const GROUND_OFFSET = 1.6;
export const AIR_OFFSET = 3;

// Map geometry (gate, core, fortress, cannon muzzle, play bounds, lanes, pads) lives in sim/data/maps (MapDef).

export const PAD_PICK_RADIUS = 3.5;
