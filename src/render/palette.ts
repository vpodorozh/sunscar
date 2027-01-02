// Visual tokens (DESIGN §12).
export const C = {
  skyZenith: 0x1b2a4a, skyHorizon: 0xf2a65a, sun: 0xffd2a1,
  sandLit: 0xd9a066, sandShadow: 0x8a5a3c, lane: 0x8e5e3c, rock: 0x6b4a3a,
  fortress: 0xb08a62, metal: 0x3b3f46, metalDark: 0x1f2226,
  padIdle: 0x5a4632, padHover: 0x3ad1ff,
  enemyBody: 0x2b1d24, enemyEmissive: 0xff2e4d, shield: 0x6ae0ff,
  tracer: 0xffc46b, arc: 0x7df3ff, lanceCore: 0xfff1c9, lanceHalo: 0xff6a00,
  soliteOrange: 0xff8a1f, soliteBlue: 0x3ad1ff, danger: 0xff3b30, good: 0x7dffb0,
  fog: 0xd8a06a,
};

// ---- cosmetic FX palettes (roadmap 2.3c, P2-C) ------------------------------------------------------------------
// Explosion + cannon-trail colours bought in the Arsenal (STYLE tab). Pure cosmetics: no gameplay reads these.
// 'default' reproduces the phase-1 look exactly. Particles / juice read activePalette() at spawn time.

export const PALETTE_IDS = ['default', 'cobalt', 'toxic', 'rose', 'phosphor', 'violet', 'crimson', 'verdant', 'solstice'] as const; // CAMPAIGN §1.4: two earned palettes
export type PaletteId = (typeof PALETTE_IDS)[number];

/** [start colour, end colour] of a particle preset. */
export type Ramp = [number, number];

export interface FxPalette {
  id: PaletteId;
  name: string;
  /** Cores; 0 = free (unless `granted`). */
  price: number;
  /** CAMPAIGN §1.4: earned, never sold (campaign rewards; app/arsenal.ts grantUnlock). */
  granted?: boolean;
  fireball: Ramp; fire: Ramp; spark: Ramp; hot: Ramp; ember: Ramp;
  /** Ground shock ring of explosions (when the caller gives no colour) / of cannon shells. */
  ring: number; cannonRing: number;
  /** Point-light flash of explosions. */
  light: number;
  /** Cannon shell trail. */
  trail: Ramp;
}

export const FX_PALETTES: Record<PaletteId, FxPalette> = {
  default: {
    id: 'default', name: 'SOLAR', price: 0,
    fireball: [0xffe8c0, 0xff5a10], fire: [0xffd090, 0xc02808], spark: [0xfff2c0, 0xff7a20], hot: [0xffffff, 0xffb050],
    ember: [0xffd080, 0xff3a08], ring: 0xffa040, cannonRing: 0xffc46b, light: 0xff9a40, trail: [0xffd090, 0xc02808],
  },
  cobalt: {
    id: 'cobalt', name: 'COBALT', price: 50,
    fireball: [0xd8f2ff, 0x2a78ff], fire: [0xa8e0ff, 0x1440c0], spark: [0xe8f8ff, 0x3ad1ff], hot: [0xffffff, 0x70c8ff],
    ember: [0xb0e8ff, 0x2060ff], ring: 0x4aa8ff, cannonRing: 0x8ad8ff, light: 0x5ab0ff, trail: [0xb8ecff, 0x1a50ff],
  },
  toxic: {
    id: 'toxic', name: 'TOXIC', price: 50,
    fireball: [0xf0ffc8, 0x58d020], fire: [0xd8ff98, 0x1c8a10], spark: [0xf4ffd0, 0x8aff3a], hot: [0xffffff, 0xb8ff60],
    ember: [0xe0ffa0, 0x30c010], ring: 0x8aff40, cannonRing: 0xc8ff70, light: 0x90ff50, trail: [0xe0ff9a, 0x24a010],
  },
  rose: {
    id: 'rose', name: 'ROSE', price: 70,
    fireball: [0xffe0f4, 0xff3a9a], fire: [0xffc0e4, 0xb01268], spark: [0xfff0fa, 0xff6ac0], hot: [0xffffff, 0xff9ad6],
    ember: [0xffc8ec, 0xe01878], ring: 0xff5ab4, cannonRing: 0xff9ad0, light: 0xff60b0, trail: [0xffc8ea, 0xc0187a],
  },
  phosphor: {
    id: 'phosphor', name: 'PHOSPHOR', price: 70,
    fireball: [0xffffff, 0xd8e4f0], fire: [0xffffff, 0x8894a8], spark: [0xffffff, 0xdfe8ff], hot: [0xffffff, 0xf0f4ff],
    ember: [0xffffff, 0xa8b4c8], ring: 0xe8f0ff, cannonRing: 0xffffff, light: 0xe0ecff, trail: [0xffffff, 0x9aa8bc],
  },
  violet: {
    id: 'violet', name: 'VIOLET', price: 90,
    fireball: [0xf0e0ff, 0x8a3aff], fire: [0xdcc0ff, 0x4a10b0], spark: [0xf6eeff, 0xb07aff], hot: [0xffffff, 0xcaa0ff],
    ember: [0xe4c8ff, 0x6a20e0], ring: 0x9a5aff, cannonRing: 0xc8a0ff, light: 0xa070ff, trail: [0xdcc4ff, 0x5a18d0],
  },
  crimson: {
    id: 'crimson', name: 'CRIMSON', price: 100,
    fireball: [0xffd0c0, 0xe01010], fire: [0xffa890, 0x780404], spark: [0xffe0d8, 0xff2a20], hot: [0xffffff, 0xff5a40],
    ember: [0xffb0a0, 0xb00808], ring: 0xff2a20, cannonRing: 0xff6a50, light: 0xff3020, trail: [0xffb0a0, 0x900808],
  },
  // CAMPAIGN §1.4: earned (mission 9 won / 30 stars), never sold
  verdant: {
    id: 'verdant', name: 'VERDANT', price: 0, granted: true,
    fireball: [0xf0ffe0, 0x3cc060], fire: [0xd0f8b0, 0x1a7a30], spark: [0xf4ffe8, 0x7dffb0], hot: [0xffffff, 0xb0ffc8],
    ember: [0xd8ffc0, 0x2a9a40], ring: 0x5ae08a, cannonRing: 0xa8ffc8, light: 0x70e890, trail: [0xd0f8b8, 0x1c8a3a],
  },
  solstice: {
    id: 'solstice', name: 'SOLSTICE', price: 0, granted: true,
    fireball: [0xfffbe8, 0xffc020], fire: [0xfff0b0, 0xd07a08], spark: [0xffffff, 0xffe070], hot: [0xffffff, 0xfff0a0],
    ember: [0xfff0c0, 0xf0a010], ring: 0xffd84a, cannonRing: 0xfff0a0, light: 0xffd060, trail: [0xfff4c0, 0xe08a10],
  },
};

let active: FxPalette = FX_PALETTES.default;

/** The palette explosions and cannon trails use right now (read at spawn time). */
export function activePalette(): FxPalette { return active; }

/** Switch the FX palette (unknown id → default). */
export function setActivePalette(id: string): void {
  active = FX_PALETTES[id as PaletteId] ?? FX_PALETTES.default;
}

/** CSS hex of a palette colour (Arsenal swatches). */
export const cssHex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
