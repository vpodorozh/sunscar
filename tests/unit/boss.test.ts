import { describe, expect, it } from 'vitest';
import { BOSS_SLOW_FACTOR, BOSS_STUN_CAP } from '../../src/sim/constants';
import { applyKnockback, applySplash, applyStun } from '../../src/sim/damage';
import { BOSS, ENEMIES, hpMult } from '../../src/sim/data/enemies';
import { TURRET_TYPES, TURRETS } from '../../src/sim/data/turrets';
import { castOrbital, fireCannon } from '../../src/sim/commands';
import { enemySpeed } from '../../src/sim/enemies';
import { ELDER_HP_SCALE, YOUNG_HP_SCALE } from '../../src/sim/data/waves';
import { createGame } from '../../src/sim/state';
import { startNextWave, updateSpawners } from '../../src/sim/waves';
import { addTurret, arena, ofType, spawnEnemy, stepN } from './helpers';

describe('leviathan', () => {
  it('spawns burrowed, surfaces after burrowTime, burrows after surfaceTime, repeating', () => {
    const s = arena();
    const e = spawnEnemy(s, 'leviathan', 'A', 0);
    expect(e.burrowed).toBe(true);
    const marks: { t: string; step: number }[] = [];
    const total = (BOSS.burrowTime + BOSS.surfaceTime) * 2 * 60 + 5;
    for (let i = 1; i <= total; i++) {
      for (const ev of stepN(s, 1)) if (ev.t === 'bossSurface' || ev.t === 'bossBurrow') marks.push({ t: ev.t, step: i });
    }
    const cycle = BOSS.burrowTime + BOSS.surfaceTime;
    expect(marks.map((m) => m.t)).toEqual(['bossSurface', 'bossBurrow', 'bossSurface', 'bossBurrow']);
    [BOSS.burrowTime, cycle, cycle + BOSS.burrowTime, 2 * cycle].forEach((sec, i) =>
      expect(Math.abs(marks[i]!.step - sec * 60)).toBeLessThanOrEqual(1));
  });

  it('moves at burrowed / surfaced speed', () => {
    const s = arena();
    const e = spawnEnemy(s, 'leviathan', 'A', 0);
    stepN(s, 60);
    expect(e.dist).toBeCloseTo(BOSS.burrowedSpeed);
    e.burrowed = false;
    e.cycleT = 0;
    stepN(s, 60);
    expect(e.dist).toBeCloseTo(BOSS.burrowedSpeed + BOSS.surfacedSpeed);
  });

  it('burrowed: immune to every turret, splash, cannon and orbital', () => {
    const s = arena();
    const e = spawnEnemy(s, 'leviathan', 'A', 10);
    TURRET_TYPES.forEach((type, i) => addTurret(s, i, type, 1, null, { x: e.x + 8, z: e.z + 3 }));
    applySplash(s, e.x, e.z, 5, 1000, { src: 'mortar', turretId: 1, hitAir: true, hitGround: true });
    expect(fireCannon(s, e.x, e.z).ok).toBe(true);
    expect(castOrbital(s, e.x, e.z).ok).toBe(true);
    const ev = stepN(s, 120);
    expect(ofType(ev, 'fire')).toHaveLength(0);
    expect(ofType(ev, 'hit')).toHaveLength(0);
    expect(e.hp).toBe(e.maxHp);
    expect(e.slow).toBe(0);
    applyStun(e, 5);
    expect(e.stunT).toBe(0);
  });

  it('surfacing stuns exactly the turrets within the stun radius and emits events', () => {
    const s = arena();
    const e = spawnEnemy(s, 'leviathan', 'A', 0, { cycleT: BOSS.burrowTime - 0.5 / 60 });
    const x = e.x + BOSS.burrowedSpeed / 60 * 0; // boss stun uses the head position before this step's movement
    const near = addTurret(s, 0, 'pulse', 1, null, { x: x + BOSS.stunRadius - 0.01, z: e.z });
    const far = addTurret(s, 1, 'pulse', 1, null, { x: x + BOSS.stunRadius + 0.01, z: e.z });
    const aura = addTurret(s, 2, 'stasis', 1, null, { x, z: e.z + 5 });
    const ev = stepN(s, 1);
    expect(ofType(ev, 'bossSurface')).toHaveLength(1);
    expect(ofType(ev, 'turretStun').map((t) => t.turretId).sort()).toEqual([near.id, aura.id].sort());
    expect(near.stunT).toBeCloseTo(BOSS.stunDuration);
    expect(far.stunT).toBe(0);
    stepN(s, BOSS.stunDuration * 60 - 2);
    expect(near.stunT).toBeGreaterThan(0);
    stepN(s, 3);
    expect(near.stunT).toBe(0);
  });

  it('immune to knockback, slow halved, stun capped', () => {
    const s = arena();
    const e = spawnEnemy(s, 'leviathan', 'A', 30, { burrowed: false });
    expect(applyKnockback(s, e, 100)).toBe(0);
    e.slow = 0.5;
    expect(enemySpeed(e)).toBeCloseTo(BOSS.surfacedSpeed * (1 - 0.5 * BOSS_SLOW_FACTOR));
    applyStun(e, TURRETS.mortar.branches.B.stun!);
    expect(e.stunT).toBeCloseTo(BOSS_STUN_CAP);
    expect(enemySpeed(e)).toBe(0);
  });

  it('wave 20 spawns the elder on A and the young leviathan on B with their HP scales', () => {
    const s = createGame({ seed: 1, startWave: 20 });
    s.phase = 'countdown';
    startNextWave(s);
    for (let i = 0; i < 60 * 25; i++) updateSpawners(s, 1 / 60);
    const [elder, young] = s.enemies.filter((e) => e.type === 'leviathan').sort((a, b) => b.maxHp - a.maxHp);
    const base = ENEMIES.leviathan.hp * hpMult(20);
    expect(elder!.maxHp).toBeCloseTo(base * ELDER_HP_SCALE);
    expect(young!.maxHp).toBeCloseTo(base * YOUNG_HP_SCALE);
    expect(elder!.lane).toBe('A');
    expect(young!.lane).toBe('B');
  });
});
