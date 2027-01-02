// Player commands: validate, mutate, emit, return Result.
import { EARLY_CALL_CD_FACTOR } from './constants';
import { CANNON_LEVELS } from './data/abilities';
import { MISSIONS } from './data/missions';
import { TURRETS } from './data/turrets';
import { beginOrbital, beginOvercharge, launchCannon, reduceCooldowns } from './abilities';
import { pickBoon } from './boons';
import { SELL_BLAST_DMG, SELL_BLAST_RADIUS } from './data/boons';
import { applySplash } from './damage';
import { addMoney, branchCost, buildCost, earlyCallBonus, sellValue, trySpend, upgradeCost } from './economy';
import { emit } from './events';
import { clamp } from './math';
import { mechAction } from './mechanics';
import { mapOf } from './map';
import { gateAim, pregameCountdown } from './state';
import { nextWaveTimer, startNextWave } from './waves';
import type { Branch, FailReason, GameState, Result, TargetMode, Turret, TurretType } from './types';

const OK: Result = { ok: true };
const fail = (reason: FailReason): Result => ({ ok: false, reason });
const MODES: TargetMode[] = ['first', 'last', 'strongest', 'weakest', 'closest'];

function active(s: GameState): boolean {
  return s.phase === 'countdown' || s.phase === 'playing';
}

function isInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n);
}

export function findTurret(s: GameState, id: number): Turret | undefined {
  return s.turrets.find((t) => t.id === id);
}

export function startGame(s: GameState): Result {
  if (s.phase !== 'menu') return fail('phase');
  s.phase = 'countdown';
  s.countdown = pregameCountdown(s.config); // P1-B: 3 s in the first-run opening
  return OK;
}

export function placeTurret(s: GameState, padId: number, type: TurretType): Result {
  if (!active(s)) return fail('phase');
  if (!isInt(padId) || padId < 0 || padId >= s.pads.length || !Object.prototype.hasOwnProperty.call(TURRETS, type) || !TURRETS[type].available) return fail('invalid');
  const allow = s.config.mission !== undefined ? MISSIONS[s.config.mission]?.allow : null;
  if (allow && !allow.includes(type)) return fail('disabled'); // mission: turret not in the allow list
  const pad = s.pads[padId]!;
  if (pad.turretId !== null) return fail('occupied');
  if (s.mods.padLimit !== null && s.turrets.length >= s.mods.padLimit) return fail('limit'); // mods: padLimit
  const def = TURRETS[type];
  const cost = buildCost(s, type);
  if (!trySpend(s, cost)) return fail('money');
  const t: Turret = {
    id: s.nextId++, padId, type, level: 1, branch: null, mode: def.defaultMode,
    cooldown: 0, stunT: 0, spent: cost, targetId: -1, rampHits: 0, rampTarget: -1, spin: 0, idleT: 0, pulseT: 0,
    aim: gateAim(s, pad.x, pad.z), x: pad.x, z: pad.z,
  };
  s.turrets.push(t);
  pad.turretId = t.id;
  emit(s, { t: 'build', turretId: t.id, padId, type, level: 1, branch: null, amount: cost });
  return OK;
}

export function upgradeTurret(s: GameState, turretId: number): Result {
  if (!active(s)) return fail('phase');
  const t = findTurret(s, turretId);
  if (!t) return fail('invalid');
  if (t.level === 4) return fail('maxLevel');
  const cost = upgradeCost(s, t);
  if (cost === null) return fail('needBranch');
  if (!trySpend(s, cost)) return fail('money');
  t.level = (t.level + 1) as Turret['level'];
  t.spent += cost;
  emit(s, { t: 'upgrade', turretId: t.id, padId: t.padId, type: t.type, level: t.level, branch: null, amount: cost });
  return OK;
}

export function chooseBranch(s: GameState, turretId: number, branch: Branch): Result {
  if (!active(s)) return fail('phase');
  const t = findTurret(s, turretId);
  if (!t || (branch !== 'A' && branch !== 'B')) return fail('invalid');
  if (t.level === 4) return fail('maxLevel');
  if (t.level !== 3) return fail('invalid');
  const cost = branchCost(s, t, branch);
  if (!trySpend(s, cost)) return fail('money');
  t.level = 4;
  t.branch = branch;
  t.spent += cost;
  t.spin = 0;
  t.rampHits = 0;
  t.pulseT = 0;
  emit(s, { t: 'upgrade', turretId: t.id, padId: t.padId, type: t.type, level: 4, branch, amount: cost });
  return OK;
}

export function sellTurret(s: GameState, turretId: number): Result {
  if (!active(s)) return fail('phase');
  if (!isInt(turretId) || turretId < 0) return fail('invalid');
  const idx = s.turrets.findIndex((t) => t.id === turretId);
  if (idx < 0) return fail('empty');
  const t = s.turrets[idx]!;
  const refund = sellValue(s, t);
  s.turrets.splice(idx, 1);
  s.pads[t.padId]!.turretId = null;
  addMoney(s, refund);
  emit(s, { t: 'sell', turretId: t.id, padId: t.padId, type: t.type, level: t.level, branch: t.branch, amount: refund });
  if (s.mods.sellBlast > 0) { // mods: sellBlast (P3-D Parting Gift)
    const dmg = t.spent * SELL_BLAST_DMG * s.mods.sellBlast;
    const kills = applySplash(s, t.x, t.z, SELL_BLAST_RADIUS, dmg, { src: t.type, turretId: -1, hitAir: true, hitGround: true });
    emit(s, { t: 'explode', x: t.x, z: t.z, r: SELL_BLAST_RADIUS, kind: 'cannon', kills });
  }
  return OK;
}

export function setTargetMode(s: GameState, turretId: number, mode: TargetMode): Result {
  const t = findTurret(s, turretId);
  if (!t || !MODES.includes(mode)) return fail('invalid');
  t.mode = mode;
  return OK;
}

export function cycleTargetMode(s: GameState, turretId: number): Result {
  const t = findTurret(s, turretId);
  if (!t) return fail('invalid');
  return setTargetMode(s, turretId, MODES[(MODES.indexOf(t.mode) + 1) % MODES.length]!);
}

export function callNextWave(s: GameState): Result {
  if (s.phase === 'countdown') {
    startNextWave(s); // pre-game skip, no bonus
    return OK;
  }
  if (s.phase !== 'playing' || s.countdown <= 0) return fail('phase');
  if (s.draft) return fail('phase'); // mods: P3-D an open Gauntlet draft holds the next wave
  const remaining = s.countdown;
  const bonus = earlyCallBonus(s, remaining);
  addMoney(s, bonus, true);
  s.stats.earlyBonus += bonus;
  reduceCooldowns(s, EARLY_CALL_CD_FACTOR * remaining);
  emit(s, { t: 'earlyCall', bonus });
  startNextWave(s);
  return OK;
}

export function upgradeCannon(s: GameState): Result {
  if (!active(s)) return fail('phase');
  if (!s.mods.cannonEnabled) return fail('disabled'); // mods: cannonEnabled
  const c = s.abilities.cannon;
  if (c.level >= CANNON_LEVELS.length) return fail('maxLevel');
  const cost = CANNON_LEVELS[c.level]!.cost;
  if (!trySpend(s, cost)) return fail('money');
  c.level = (c.level + 1) as 1 | 2 | 3;
  return OK;
}

function validXZ(x: number, z: number): boolean {
  return Number.isFinite(x) && Number.isFinite(z);
}

/** Clamp an ability target into the map's playable bounds. */
function clampToBounds(s: GameState, x: number, z: number): { x: number; z: number } {
  const b = mapOf(s).bounds;
  return { x: clamp(x, b.min.x, b.max.x), z: clamp(z, b.min.z, b.max.z) };
}

export function fireCannon(s: GameState, x: number, z: number): Result {
  if (!active(s)) return fail('phase');
  if (!s.mods.cannonEnabled) return fail('disabled'); // mods: cannonEnabled
  if (!validXZ(x, z)) return fail('invalid');
  if (s.abilities.cannon.cd > 0) return fail('cooldown');
  const p = clampToBounds(s, x, z);
  launchCannon(s, p.x, p.z);
  return OK;
}

export function castOrbital(s: GameState, x: number, z: number): Result {
  if (!active(s)) return fail('phase');
  if (!validXZ(x, z)) return fail('invalid');
  if (s.abilities.orbital.cd > 0 || s.abilities.orbital.pending) return fail('cooldown');
  const p = clampToBounds(s, x, z);
  beginOrbital(s, p.x, p.z);
  return OK;
}

export function castOvercharge(s: GameState): Result {
  if (!active(s)) return fail('phase');
  if (s.abilities.overcharge.cd > 0) return fail('cooldown');
  beginOvercharge(s);
  return OK;
}

/** P3-D Gauntlet: take boon `id` from the open draft. 'phase' without an active draft, 'invalid' for an id not on offer. */
export function chooseBoon(s: GameState, id: string): Result {
  if (!active(s) || !s.draft) return fail('phase');
  return pickBoon(s, id) ? OK : fail('invalid');
}

/** MAPS2: player action `id` of the map's mechanic (Nightbloom gate = 0). 'invalid' on maps without an action. */
export function mapAction(s: GameState, id: number): Result {
  if (!active(s)) return fail('phase');
  if (!isInt(id) || id < 0 || id > 15) return fail('invalid');
  return mechAction(s, id);
}

export function continueEndless(s: GameState): Result {
  if (s.mission) return fail('invalid'); // mission: no endless continuation (CAMPAIGN §1.1)
  if (s.phase !== 'won') return fail('phase');
  s.phase = 'playing';
  s.endless = true;
  s.countdown = nextWaveTimer(s);
  s.gameOverEmitted = false;
  return OK;
}

// fort: Fortress Works commands (FORTRESS §4.4); logic in sim/fortress.ts
export { forge, fortify, fireFlash } from './fortress';
