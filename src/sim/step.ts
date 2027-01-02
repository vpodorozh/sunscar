// step(state, dt) — runs all systems in a fixed order:
//  1 timers/countdown -> wave start   2 spawners   3 boss cycle
//  4 clear per-step aura flags, apply stasis auras   5 enemy movement + leaks
//  6 turret targeting + firing   7 projectiles   8 abilities (orbital pending, overcharge timer)
//  9 deaths (bounty, combo, overload chain, wave-clear check)   10 win/lose check   11 time += dt; tick++
import { ENEMIES } from './data/enemies';
import { TURRETS } from './data/turrets';
import { updateAbilities } from './abilities';
import { updateBosses } from './boss';
import { comboBonus, registerKill, updateCombo } from './combo';
import { applySplash } from './damage';
import { addMoney, killBounty } from './economy';
import { moveEnemies, removeEnemyAt } from './enemies';
import { mechAuras, mechDeath, updateMech } from './mechanics';
import { updateMission } from './mission';
import { emit } from './events';
import { ENEMY_HOOKS } from './kinds/enemies';
import { updateFortress } from './fortress';
import { updateProjectiles } from './projectiles';
import { applyAuras, updateTurrets } from './turrets';
import { WAVE_BOSS, WAVE_FELL, logWave } from './waveLog';
import { allWavesCleared, checkWaveClears, startNextWave, updateSpawners } from './waves';
import type { GameState } from './types';

const OVERLOAD = TURRETS.arc.branches.B.overload!;

export function step(s: GameState, dt: number): void {
  if (s.phase !== 'countdown' && s.phase !== 'playing') return;

  // 1 timers / countdown
  updateCombo(s, dt);
  for (const t of s.turrets) if (t.stunT > 0) t.stunT = Math.max(0, t.stunT - dt);
  if (s.countdown >= 0 && !s.draft) { // P3-D: an open Gauntlet draft freezes the next-wave countdown
    s.countdown -= dt;
    if (s.countdown <= 0) startNextWave(s);
  }
  if (s.mech) updateMech(s, dt); // mech: MAPS2 map mechanic timers
  // 2 spawners
  updateSpawners(s, dt);
  // 3 boss cycle
  updateBosses(s, dt);
  // 4 auras
  applyAuras(s, dt);
  if (s.mech) mechAuras(s); // mech: lane slow zones (fords, flood wading)
  // 5 movement + leaks
  moveEnemies(s, dt);
  // 6 turrets
  updateTurrets(s, dt);
  if (s.fort) updateFortress(s, dt); // fort: wall guns, Green Flash (FORTRESS §4.4)
  // 7 projectiles
  updateProjectiles(s, dt);
  // 8 abilities
  updateAbilities(s, dt);
  // 9 deaths + wave clears
  processDeaths(s);
  checkWaveClears(s);
  // 10 win / lose
  if (s.coreHp <= 0 && !s.config.god) {
    s.phase = 'lost';
    logWave(s, s.wave, WAVE_FELL);
    if (!s.gameOverEmitted) { s.gameOverEmitted = true; emit(s, { t: 'gameOver', won: false }); }
  } else if (!s.endless && s.wave >= s.mods.finalWave && allWavesCleared(s)) { // mods: finalWave
    s.phase = 'won';
    if (!s.gameOverEmitted) { s.gameOverEmitted = true; emit(s, { t: 'gameOver', won: true }); }
  }
  if (s.mission) updateMission(s); // mission: goal polling (CAMPAIGN §4.2)
  // 11 clock
  s.time += dt;
  s.tick++;
}

/** Pay bounties, advance combo, trigger overload chains, remove dead enemies. */
export function processDeaths(s: GameState): void {
  let found = true;
  while (found) {
    found = false;
    for (let i = s.enemies.length - 1; i >= 0; i--) {
      const e = s.enemies[i];
      if (!e || e.hp > 0) continue;
      found = true;
      const def = ENEMIES[e.type];
      const tier = registerKill(s);
      const base = killBounty(s, def.bounty); // mods: bountyMult (before the combo bonus)
      const bounty = base + comboBonus(base, tier);
      s.stats.kills++;
      s.waveRemaining[e.wave] = (s.waveRemaining[e.wave] ?? 1) - 1;
      addMoney(s, bounty, true);
      if (def.boss) logWave(s, e.wave, WAVE_BOSS);
      emit(s, {
        t: 'death', id: e.id, type: e.type, x: e.x, z: e.z, flying: def.flying, overkill: e.overkill,
        bounty, combo: s.combo.count, src: e.killSrc,
      });
      ENEMY_HOOKS[e.type].onDeath?.(s, e); // P3-0 hook (Splitter children are appended; index i still holds e)
      if (s.mech) mechDeath(s, e, bounty); // mech: CAMPAIGN §4.3 kill hook (vents feed, vein bonus)
      removeEnemyAt(s, i);
      if (e.overloadMark) {
        const dmg = Math.min(OVERLOAD.pct * e.maxHp, OVERLOAD.cap);
        const kills = applySplash(s, e.x, e.z, OVERLOAD.radius, dmg, {
          src: 'overload', turretId: e.lastHitBy, hitAir: true, hitGround: true, overload: true,
        });
        emit(s, { t: 'explode', x: e.x, z: e.z, r: OVERLOAD.radius, kind: 'overload', kills });
      }
    }
  }
}
