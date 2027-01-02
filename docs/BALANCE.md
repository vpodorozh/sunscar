# SUNSCAR — M5 balance pass

Status: applied to `src/sim` and `tests/unit` (originally measured on a scratch copy of `src/sim`).
Notes from applying: the edits matched the code, and the section 4.1 outcomes, waves and integrity for seeds 1-5 were
reproduced. The unit suite has 206 passing tests (section 6 says 203). The `docs/DESIGN.md` and `docs/PLAN.md` updates
in section 7 are still pending.
Date: 2027-01-01. Scope: PLAN M5 task 1 and the four open spec ambiguities.

## 1. Result

With the edits in section 3 applied, all M5 targets pass:

| Target (PLAN M5) | Before | After |
|---|---|---|
| Greedy bot wins with core 1..16 in at least 3 of 5 seeds | 0 of 5 (lost on wave 20, core 0) | 5 of 5 (won, core 8) |
| Build-only bot loses between waves 9 and 15 | lost on wave 16 (5 of 5) | lost on wave 15 (5 of 5) |
| No-turret run loses by wave 3 | wave 3 | wave 3 (unchanged) |
| Boss wave 10 takes 45-90 s | never cleared (boss leaked) | 71-73 s |

The same outcome holds on seeds 1-30 (30 of 30 for both bots) and under the perturbations in section 4.4.

What changes: three values and one wave line in the data tables, three HP-scale constants, a smarter bot (it now
uses the cannon and Overcharge and stops calling early around bosses), and one small sim rule for the Prism.

## 2. What was wrong

Measured with the original tables and bot on seeds 1-5 (identical on every seed):

- Greedy: lost on wave 20, core 0. Only two things ever leaked: the wave-10 Leviathan (during wave 14, with 74-77% of
  its 12,830 HP left) and the wave-20 Elder (with 73% of 43,568 HP left). No regular enemy got past 91% of its lane.
- Build-only: lost on wave 16 (Leviathan -12, then gunships).

Three causes, in order of weight:

1. **The Leviathan was about four times too tanky for any general-purpose defence.** In a god-mode run with an
   unkillable boss, the original bot dealt 3,350 damage to the wave-10 worm over its whole trip and 11,600 to the
   Elder. The worm is only targetable in five 10 s windows, just two of them inside the kill zone near the gate; each
   surfacing stuns nearby turrets for 2.5 s; turrets on `first` shoot whatever is closest to the gate, not the worm;
   armor 6 removes 75% of a level-1 Pulse hit. Early calls piling waves on top made it slightly worse but were not the
   cause: with early calls off the boss still leaked with 79% HP.
2. **The bot never touched the player's active tools.** No Bastion Cannon, no Overcharge. A human always has both, so
   the bot was measuring a game nobody plays.
3. **Regular waves were too soft relative to the bosses.** Nothing but bosses ever threatened the core, and 22
   level-1 turrets held through wave 15.

## 3. Edits

### 3.1 `src/sim/data/enemies.ts`

| Field | Old | New |
|---|---|---|
| `ENEMIES.leviathan.hp` | `5000` | `1750` |

Effective HP: wave 10 = 4,491 (was 12,830). Endless bosses scale from the same base.

### 3.2 `src/sim/data/waves.ts`

Add above `WAVES` (and delete the old `export const ELDER_HP_SCALE = 1.6;` below it):

```ts
/** HP scale of the wave-20 Elder (lane A) and of the young Leviathan that follows it on lane B. */
export const ELDER_HP_SCALE = 3.4;
export const YOUNG_HP_SCALE = 0.6;
/** Veteran HP scale for every group of waves 15-19 (the late-game climb). */
export const VETERAN_HP_SCALE = 1.25;
const V = VETERAN_HP_SCALE;
```

Replace waves 14-19 and the two leviathan lines of wave 20:

```ts
  /* 14 */ w([g('crawler', 12, 1.8, 'AB'), g('gunship', 14, 0.9, 'NS'), g('shieldbearer', 12, 0.9, 'AB', 6)]),
  /* 15 */ w([g('walker', 4, 5.0, 'AB', 0, V), g('shieldbearer', 24, 0.7, 'AB', 0, V), g('gunship', 6, 2.5, 'NS', 8, V)]),
  /* 16 */ w([g('scuttler', 80, 0.15, 'AB', 0, V), g('crawler', 16, 1.5, 'AB', 0, V), g('flitwing', 16, 0.5, 'NS', 6, V)]),
  /* 17 */ w([g('walker', 6, 4.0, 'AB', 0, V), g('gunship', 8, 2.0, 'NS', 0, V), g('raider', 30, 0.4, 'AB', 5, V)]),
  /* 18 */ w([g('shieldbearer', 30, 0.6, 'AB', 0, V), g('crawler', 20, 1.3, 'AB', 0, V), g('flitwing', 24, 0.4, 'NS', 6, V)], true),
  /* 19 */ w([g('walker', 8, 3.5, 'AB', 0, V), g('gunship', 10, 1.8, 'NS', 0, V), g('scuttler', 100, 0.12, 'AB', 4, V)]),
  /* 20 */ w([
    g('leviathan', 1, 0, 'A', 0, ELDER_HP_SCALE),
    g('leviathan', 1, 0, 'B', 20, YOUNG_HP_SCALE),
```

Summary of the value changes:

| Where | Old | New | Why |
|---|---|---|---|
| Wave 14 gunships | `4 @2.5 NS` | `14 @0.9 NS` | an air armada: the upgrade check that ends a level-1-only defence |
| Waves 15-19, every group | hpScale 1 | hpScale 1.25 | pushes regular enemies from ~78% to 84-95% of the lane |
| Wave 20 Elder (lane A) | hpScale 1.6 (43,568 HP) | hpScale 3.4 (32,404 HP) | beyond a generic defence, within reach of a boss-focused one |
| Wave 20 second Leviathan (lane B) | hpScale 1 (27,230 HP) | hpScale 0.6 (5,718 HP) | a second threat that dies in the kill zone instead of a second guaranteed -12 |

No change to the HP formula, turret tables, abilities, economy constants, map or endless parameters.

### 3.3 `src/sim/turrets.ts` (Prism rule, see 5.3)

In `updateTurrets`, the no-target branch:

```ts
// old
      if (t.idleT >= 1) t.spin = 0;
// new
      if (t.idleT >= 1) { t.spin = 0; t.rampHits = 0; t.rampTarget = -1; }
```

The branch-A bot owns no Prism, so this does not move any number in section 4.

### 3.4 `src/sim/bot.ts` (replace the whole file)

Behaviour changes, all of them things any human does:

- Fires the Bastion Cannon whenever it is ready: at a surfaced boss if there is one, otherwise at the enemy with the
  least distance left to the gate, led by the shell's flight time.
- Casts Overcharge when a surfaced boss is past 60% of its lane, or when any enemy is past 85% of its lane.
- Cannon upgrades compete in the "cheapest upgrade" rule like turret upgrades (in practice it buys level 2 around
  wave 19 and never level 3).
- Never calls a wave early while a boss is alive, and never calls a boss wave early.

`BotOptions` gains `cannon` and `overcharge` (both default true). `createBot()` with no arguments, `BOT_BUILD_ORDER`,
`BOT_INTERVAL` and `densestCluster` are unchanged, so `src/app/game.ts` and the existing bot tests need no edits.

```ts
// Deterministic greedy autoplayer (balance tests, ?autoplay). PLAN M2 task 9, revised in M5 (docs/BALANCE.md).
import { CANNON_FLIGHT_TIME, CANNON_LEVELS, ORBITAL } from './data/abilities';
import { ENEMIES } from './data/enemies';
import { LANES } from './data/map';
import { TURRETS } from './data/turrets';
import {
  callNextWave, castOrbital, castOvercharge, chooseBranch, fireCannon, placeTurret, startGame, upgradeCannon, upgradeTurret,
} from './commands';
import { branchCost, upgradeCost } from './economy';
import { dist2 } from './math';
import { isTargetable } from './targeting';
import { predictPosition } from './turrets';
import { getWaveDef, isBossWave } from './waves';
import type { Branch, Enemy, GameState, Turret, TurretType } from './types';

export const BOT_INTERVAL = 0.5;
/** Overcharge triggers: a surfaced boss past this fraction of its lane, or any enemy past the panic fraction. */
export const BOT_OVERCHARGE_BOSS_FRAC = 0.6;
export const BOT_OVERCHARGE_PANIC_FRAC = 0.85;

export const BOT_BUILD_ORDER: [number, TurretType][] = [
  [17, 'pulse'], [15, 'pulse'], [14, 'mortar'], [16, 'pulse'], [7, 'arc'], [13, 'stasis'],
  [20, 'flak'], [3, 'mortar'], [10, 'pulse'], [19, 'flak'], [21, 'lance'], [6, 'arc'],
  [2, 'pulse'], [11, 'mortar'], [18, 'lance'], [4, 'flak'], [9, 'stasis'], [1, 'pulse'],
  [8, 'pulse'], [0, 'mortar'], [12, 'flak'], [5, 'arc'],
];

export interface BotOptions {
  upgrades?: boolean; // default true (turrets and the Bastion Cannon)
  build?: boolean; // default true
  branch?: Branch; // default 'A'
  orbital?: boolean; // default true
  cannon?: boolean; // default true
  overcharge?: boolean; // default true
  callEarly?: boolean; // default true (never while a boss is alive, never into a boss wave)
}

export interface Bot { nextAt: number; opts: Required<BotOptions> }

export function createBot(opts: BotOptions = {}): Bot {
  return {
    nextAt: 0,
    opts: { upgrades: true, build: true, branch: 'A', orbital: true, cannon: true, overcharge: true, callEarly: true, ...opts },
  };
}

function nextUpgradeCost(t: Turret, branch: Branch): number | null {
  if (t.level === 4) return null;
  return upgradeCost(t) ?? branchCost(t, branch);
}

function isBoss(e: Enemy): boolean {
  return ENEMIES[e.type].boss;
}

function frac(e: Enemy): number {
  return e.dist / LANES[e.lane].length;
}

/** Densest enemy cluster centre (enemy with most neighbours within the orbital radius). */
export function densestCluster(s: GameState): { x: number; z: number; n: number } | null {
  const r2 = ORBITAL.radius * ORBITAL.radius;
  let best: { x: number; z: number; n: number } | null = null;
  const list = s.enemies;
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    if (!isTargetable(a)) continue;
    let n = 0;
    for (let j = 0; j < list.length; j++) {
      const b = list[j]!;
      if (isTargetable(b) && dist2(a.x, a.z, b.x, b.z) <= r2) n++;
    }
    if (!best || n > best.n) best = { x: a.x, z: a.z, n };
  }
  return best;
}

/** Cannon target: a surfaced boss if any (lowest id), else the enemy with the least distance left to the gate. */
export function cannonTarget(s: GameState): Enemy | null {
  let best: Enemy | null = null;
  let bestK = Infinity;
  for (const e of s.enemies) {
    if (!isTargetable(e)) continue;
    const k = isBoss(e) ? -1 : LANES[e.lane].length - e.dist;
    if (k < bestK || (k === bestK && best && e.id < best.id)) { best = e; bestK = k; }
  }
  return best;
}

/** Call every frame/step; acts at most once per BOT_INTERVAL of sim time. */
export function botTick(bot: Bot, s: GameState): void {
  if (s.phase === 'menu') { startGame(s); bot.nextAt = s.time; }
  if (s.phase !== 'countdown' && s.phase !== 'playing') return;
  if (s.time + 1e-9 < bot.nextAt) return;
  bot.nextAt = s.time + BOT_INTERVAL;
  const o = bot.opts;

  let alive = 0;
  let bossAlive = false;
  let bossInReach = false;
  let panic = false;
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    if (isBoss(e)) {
      bossAlive = true;
      if (!e.burrowed && frac(e) >= BOT_OVERCHARGE_BOSS_FRAC) bossInReach = true;
    } else if (frac(e) >= BOT_OVERCHARGE_PANIC_FRAC) panic = true;
    if (isTargetable(e)) alive++;
  }

  // 1 orbital on the densest cluster
  if (o.orbital && s.abilities.orbital.cd <= 0 && !s.abilities.orbital.pending && alive >= 6) {
    const c = densestCluster(s);
    if (c) castOrbital(s, c.x, c.z);
  }

  // 2 Bastion Cannon, led by the shell's flight time
  if (o.cannon && s.abilities.cannon.cd <= 0) {
    const tgt = cannonTarget(s);
    if (tgt) {
      const p = predictPosition(tgt, CANNON_FLIGHT_TIME);
      fireCannon(s, p.x, p.z);
    }
  }

  // 3 overcharge on a boss in the kill zone, or as a panic button
  if (o.overcharge && s.abilities.overcharge.cd <= 0 && (bossInReach || panic)) castOvercharge(s);

  // 4 buy the cheapest upgrade (turret or cannon) if affordable; else 5 build next
  let acted = false;
  if (o.upgrades) {
    let best: Turret | null = null;
    let bestCost = Infinity;
    for (const t of s.turrets) {
      const c = nextUpgradeCost(t, o.branch);
      if (c !== null && (c < bestCost || (c === bestCost && best && t.id < best.id))) { best = t; bestCost = c; }
    }
    const cl = s.abilities.cannon.level;
    const cannonCost = o.cannon && cl < CANNON_LEVELS.length ? CANNON_LEVELS[cl]!.cost : Infinity;
    if (cannonCost < bestCost) {
      if (cannonCost <= s.money) { upgradeCannon(s); acted = true; }
    } else if (best && bestCost <= s.money) {
      if (best.level === 3) chooseBranch(s, best.id, o.branch);
      else upgradeTurret(s, best.id);
      acted = true;
    }
  }
  if (!acted && o.build) {
    for (const [padId, type] of BOT_BUILD_ORDER) {
      if (s.pads[padId]!.turretId !== null) continue;
      if (TURRETS[type].levels[0].cost <= s.money) placeTurret(s, padId, type);
      break; // strictly in order
    }
  }

  // 6 call waves early, except while a boss is alive or when the next wave is a boss wave
  if (o.callEarly && s.countdown > 0 && !bossAlive && !isBossWave(getWaveDef(s.seed, s.wave + 1))) callNextWave(s);
}
```

## 4. Measured results of the proposed configuration

All runs: fixed 1/60 step, `runBot` as in `tests/unit/helpers.ts`.

### 4.1 Per seed

Greedy bot (`runBot({ seed })`):

| Seed | Outcome | Wave reached | Integrity left | Sim time | Wave 10 cleared in | Wave-10 Leviathan | Elder (A) | Young (B) |
|---|---|---|---|---|---|---|---|---|
| 1 | won | 20 | 8 | 497 s | 72 s | killed at 84% of lane | leaked, 22% HP left | killed at 85% |
| 2 | won | 20 | 8 | 496 s | 71 s | killed at 84% | leaked, 24% HP left | killed at 88% |
| 3 | won | 20 | 8 | 491 s | 73 s | killed at 85% | leaked, 25% HP left | killed at 70% |
| 4 | won | 20 | 8 | 489 s | 72 s | killed at 84% | leaked, 18% HP left | killed at 71% |
| 5 | won | 20 | 8 | 486 s | 71 s | killed at 83% | leaked, 33% HP left | killed at 83% |

Build-only bot (`runBot({ seed }, 3600, { upgrades: false })`):

| Seed | Outcome | Wave reached | Integrity left | Sim time | Cause |
|---|---|---|---|---|---|
| 1 | lost | 15 | 0 | 257 s | Leviathan leaked with 1% HP (-12), then 3 wave-14 gunships |
| 2 | lost | 15 | 0 | 259 s | 7 wave-14 gunships |
| 3 | lost | 15 | 0 | 261 s | 7 wave-14 gunships |
| 4 | lost | 15 | 0 | 261 s | 7 wave-14 gunships |
| 5 | lost | 15 | 0 | 259 s | 7 wave-14 gunships |

No turrets, no bot: lost on wave 3 at 87 s on every seed.

Two side checks, not test targets:

| Variant | Seeds 1-5 |
|---|---|
| Greedy, `callEarly: false` (human pacing, 12.8 min game) | won, core 8 on all five; Elder leaks with 20-23% HP |
| Greedy, `branch: 'B'` (Sabot, Quake, Prism...) | won on all five; Elder killed at 99% of its lane on seeds 2 and 5 (core 20), leaks with 2-3% HP on seeds 1, 3, 4 (core 8) |

The second row is the evidence that the Elder is killable: the same dumb bot with boss-capable branches gets it to
within 3% or kills it at the gate.

### 4.2 Per-wave curve, greedy bot, seed 1

"Clear after" is wave start to the wave's clear bonus. "Avg DPS" is all damage dealt between this wave's start and the
next one's, divided by that time. "Furthest progress" is how far along its lane the most advanced non-boss enemy of
that wave got before dying (100% = leak).

| W | start s | clear after s | core at start | core lost during | Solite banked | Solite in turrets | avg DPS | furthest non-boss progress |
|---|---|---|---|---|---|---|---|---|
| 1 | 0 | 15 | 20 | 0 | 150 | 100 | 38 | 10% |
| 2 | 11 | 34 | 20 | 0 | 70 | 280 | 201 | 62% |
| 3 | 20 | 38 | 20 | 0 | 157 | 360 | 52 | 64% |
| 4 | 31 | 35 | 20 | 0 | 116 | 500 | 331 | 64% |
| 5 | 40 | 35 | 20 | 0 | 79 | 640 | 72 | 69% |
| 6 | 51 | 57 | 20 | 0 | 94 | 800 | 511 | 64% |
| 7 | 62 | 66 | 20 | 0 | 163 | 1110 | 157 | 66% |
| 8 | 78 | 62 | 20 | 0 | 137 | 1580 | 708 | 64% |
| 9 | 91 | 71 | 20 | 0 | 172 | 1960 | 443 | 72% |
| 10 | 124 | 72 | 20 | 0 | 6 | 2880 | 317 | 37% |
| 11 | 160 | 61 | 20 | 0 | 13 | 3480 | 350 | 75% |
| 12 | 192 | 71 | 20 | 0 | 143 | 3890 | 349 | 71% |
| 13 | 208 | 44 | 20 | 0 | 183 | 4650 | 660 | 66% |
| 14 | 226 | 69 | 20 | 0 | 113 | 5400 | 843 | 85% |
| 15 | 246 | 111 | 20 | 0 | 58 | 6030 | 1182 | 81% |
| 16 | 267 | 80 | 20 | 0 | 142 | 7100 | 1886 | 79% |
| 17 | 290 | 111 | 20 | 0 | 144 | 8290 | 1024 | 86% |
| 18 | 310 | 98 | 20 | 0 | 69 | 9060 | 1891 | 82% |
| 19 | 335 | 142 | 20 | 0 | 168 | 9910 | 2272 | 83% |
| 20 | 378 | 119 | 20 | 12 | 49 | 12130 | 1719 | 83% |

End of run: 16,749 Solite earned, 1,038 kills, 1 leak (the Elder), best combo 139, cannon level 2.

Worst case over seeds 1-30 for "furthest non-boss progress": waves 9-13 57-79%, wave 14 87%, then 90 / 86 / 90 / 84 /
95 / 99% for waves 15-20. With the original tables and bot, seed 1 reached 81 / 79 / 78 / 76 / 91 / 82%.

### 4.3 Boss damage budget

Total damage the bot lands on a boss over a full trip (god mode, boss HP set out of reach):

| Bot | Wave-10 Leviathan | Elder | Wave-20 lane B |
|---|---|---|---|
| Original bot, original waves (seed 1) | 3,350 | 11,600 | 8,700 |
| New greedy, new waves (seeds 1-5) | 6,200-6,540 | 16,000-22,600 | 15,000-19,800 |
| New build-only, new waves (seeds 1-5) | 4,430-4,600 | about 3,300 | 3,300-3,800 |

Against that, the new HP values: wave 10 = 4,491 (greedy kills it early in its last surfacing window; build-only sits
right on it: it leaks with 1% HP left on seed 1 and dies at 89-90% of the lane on seeds 2-5), young = 5,718,
Elder = 32,404 (in real runs the greedy bot lands 67-83% of it).

### 4.4 Robustness

Seeds 1-30: greedy 30 of 30 won with core 8; build-only 30 of 30 lost on wave 15. The Elder leaks with 17-33% HP left,
so it is never close to dying to the branch-A bot; the young Leviathan dies at 70-72% or 82-88% of lane B (its last
surfacing window ends at 90%).

Seeds 1-10 unless noted, one change at a time (greedy won with core 1..16 / build-only lost in waves 9-15):

| Perturbation | Greedy | Build-only |
|---|---|---|
| `leviathan.hp` 1600 | 10/10 (core 8) | 10/10 |
| `leviathan.hp` 1900 | 10/10 (nine at core 8, one at core 3) | 10/10 |
| All non-boss HP ×1.05 | 10/10 (core 8) | 10/10 |
| All non-boss HP ×0.95 | 10/10 (core 8) | 10/10 |
| Wave 14 gunships 12 instead of 14 | 10/10 (core 8) | 10/10 |
| `VETERAN_HP_SCALE` 1.30 (30 seeds) | 30/30 (one seed at core 3) | 30/30 |
| `VETERAN_HP_SCALE` 1.35 | 10/10 (two seeds at core 3: a walker leaks on wave 20) | 10/10 |
| `VETERAN_HP_SCALE` 1.45 | 6/10 (four losses on wave 20) | 10/10 |
| `VETERAN_HP_SCALE` 1.60 | 0/10 | 10/10 |
| `ELDER_HP_SCALE` 2.4 | 5/10 (the bot kills the Elder on five seeds and ends on core 20) | 10/10 |
| `ELDER_HP_SCALE` 2.8 | 10/10 (core 8; Elder leaks with 6-19% HP) | 10/10 |
| `ELDER_HP_SCALE` 4.0 | 10/10 (core 8; Elder leaks with 30-43% HP) | 10/10 |

### 4.5 Things to know before signing this off

- **The greedy bot's win is always "Elder leaks, everything else dies": core 8 on every seed.** Seeds differ only in
  lateral offsets and bomblet scatter, so the five seeds are close to one sample. The result sits on a plateau
  (Elder scale 2.8 to 4.0 all give core 8), which is why it is stable, but the bot loses nothing before wave 20.
  The plateau has a lower edge: near scale 2.4 the bot starts killing the Elder, finishes on core 20 and fails the
  "at most 16" bound. Anything that makes the bot stronger against bosses needs the Elder scale raised with it.
- **Build-only dies on wave 15, the last wave the target allows.** It is consistent (30 of 30), but it is the edge of
  the window. It cannot easily move earlier: with early calls an enemy spawned in wave N leaks during wave N+1 or
  later, and the wave-14 armada is the first thing 22 level-1 turrets plus the cannon cannot stop.
- **Late-wave difficulty is a cliff, not a slope.** Waves 19 and 20 overlap for the bot; from `VETERAN_HP_SCALE` 1.35
  the wave-19 walkers arrive together with the Elder and start leaking (5 each); at 1.45 four seeds in ten are lost
  and at 1.6 all of them. 1.25 is the highest value where nothing but the Elder leaks.
  I could not find a setting where the bot takes a few 1-point leaks in waves 15-19: fast light enemies never leak
  even at 2.2× HP, and heavy ones leak in 5s and 12s.
- **Human play is not measured.** The expectation is that a player who upgrades the cannon, picks boss-capable
  branches or sets a few turrets to `strongest` kills the Elder near the gate. Manual playtests should check two
  things: whether waves 15-19 feel threatening at human pacing, and whether the wave-10 worm reaching 84% of its lane
  reads as a fight or as a formality. The knobs are `VETERAN_HP_SCALE` (up to 1.30) and `leviathan.hp` (1600-1900).
- Wave 14 now pays 1,040 bounty instead of 640.

## 5. Spec ambiguity decisions

### 5.1 Leviathan death freeze: 160 ms

The budget wins. DESIGN 10.2 changes "Leviathan death | 180 ms" to "160 ms". One frame of difference is not visible,
and "total freeze never exceeds 160 ms in any 2 s window" stays an unconditional rule. The 0.25× slow-mo for 1.2 s is
separate from the freeze budget and always plays, even if an earlier freeze has used part of the window.

Tests: none to change. `fx.test.ts` "a 180 ms request is clamped to the budget" already pins this; reword its comment
from "spec ambiguity" to "decided in BALANCE.md 5.1".

### 5.2 A stunned Gatling keeps its spin-up

A stunned turret is paused, not idle: its spin and idle timers freeze and its cooldown keeps recovering, so it fires
at full rate the moment the stun ends. The stun already costs 2.5 s of a 10 s window; losing spin on top would make
the Leviathan a hard counter to one branch. This is the current behaviour, and the balance numbers above rely on it
(the bot owns seven Gatlings).

Tests: add "a stunned Gatling is paused, not idle" (section 6.3) to `turrets.test.ts`.

### 5.3 Prism ramp: resets on target change or after 1 s without firing

Current behaviour keeps the ramp through any gap as long as the next shot hits the same enemy, so a Prism keeps full
ramp across a 6 s burrow only when nothing else wandered into range meanwhile. That depends on incidental traffic and
the player cannot read it. New rule, mirroring the Gatling: the ramp resets when the Prism fires at a different enemy
or has had no target for 1 s. A stun does not count (5.2). Against a Leviathan this means the ramp restarts on every
surfacing (15 hits, 3 s, to the cap). Code change in 3.3.

Tests: keep the existing "Prism ramps per consecutive hit..." test; add "Prism ramp survives a stun and resets after
1 s without firing" (section 6.3). PLAN test plan line becomes "resets on target change or after 1 s without a
target".

### 5.4 Storm follows the newest wave

Keep the current behaviour: `state.storm` is the flag of the most recently started wave. The HUD shows one wave
number and one storm icon, and this keeps them true. Calling the next wave early to end a storm is an intended play
(you trade the range penalty for overlap); calling a storm wave early puts the leftovers of the previous wave in the
storm too, which the next-wave preview already warns about.

I tested the alternative (storm lasts while any storm wave has enemies alive). It carries wave 18's storm into waves
19 and 20 for the bot and drops the greedy result to 28 of 30 seeds, with core 3 on several. Rejected.

Tests: the existing `enemies.test.ts` storm test stays; add "on overlap the storm flag follows the newest wave"
(section 6.3). DESIGN 3.4 gets one sentence: "When waves overlap, the newest wave decides."

## 6. Test updates

With these applied to a copy of the suite, all 203 unit tests pass.

### 6.1 `tests/unit/balance.test.ts`

Change both `it.skip(` to `it(` and delete the two "M5 pending" comments and the header note.

### 6.2 Two data-integrity tests that encode the old wave table

`tests/unit/boss.test.ts`: add `import { ELDER_HP_SCALE, YOUNG_HP_SCALE } from '../../src/sim/data/waves';` and
replace the last test's name and body after the spawner loop:

```ts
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
```

`tests/unit/enemies.test.ts`: import `VETERAN_HP_SCALE` and `YOUNG_HP_SCALE` next to `ELDER_HP_SCALE`, rename the test
to "...; hpScale only on veterans (15-19) and the wave-20 leviathans", and replace the three `scaled` lines with:

```ts
    WAVES.forEach((d, i) => {
      const w = i + 1;
      for (const g of d.groups) {
        if (g.type === 'leviathan') expect(g.hpScale).toBe(w === 20 ? (g.lanes[0] === 'A' ? ELDER_HP_SCALE : YOUNG_HP_SCALE) : undefined);
        else expect(g.hpScale).toBe(w >= 15 && w <= 19 ? VETERAN_HP_SCALE : undefined);
      }
    });
```

### 6.3 New tests

Verified as one file; move each into its matching suite (`turrets`, `enemies`, `determinism` > `bot`).

```ts
// New tests proposed in docs/BALANCE.md (M5 decisions). Split into the matching suites when adopted.
import { describe, expect, it } from 'vitest';
import { botTick, cannonTarget, createBot } from '../../src/sim/bot';
import { callNextWave, startGame } from '../../src/sim/commands';
import { createGame } from '../../src/sim/state';
import { turretStats } from '../../src/sim/turrets';
import { startNextWave } from '../../src/sim/waves';
import { arena, combat, dummy, ofType, originTurret, spawnEnemy, stepN } from './helpers';

describe('M5 decisions', () => {
  it('a stunned Gatling is paused, not idle: it keeps its spin-up', () => {
    const s = arena();
    const t = originTurret(s, 'pulse', 4, 'A');
    dummy(s, 5, 0);
    combat(s, Math.ceil(turretStats(t).spinUp! * 60) + 5);
    const spin = t.spin;
    t.stunT = 2.5; // combat() does not tick stun timers, so the turret stays stunned
    expect(ofType(combat(s, 150), 'fire')).toHaveLength(0);
    expect(t.spin).toBe(spin);
    expect(t.idleT).toBe(0);
  });

  it('Prism ramp survives a stun and resets after 1 s without firing', () => {
    const s = arena();
    const t = originTurret(s, 'lance', 4, 'B');
    const st = turretStats(t);
    const e = dummy(s, 5, 0, 'walker');
    combat(s, 120);
    const hits = t.rampHits;
    expect(hits).toBeGreaterThan(0);
    t.stunT = 2.5;
    combat(s, 150);
    expect(t.rampHits).toBe(hits);
    t.stunT = 0;
    e.burrowed = true; // out of sight
    combat(s, 55);
    expect(t.rampHits).toBe(hits);
    combat(s, 10);
    expect(t.rampHits).toBe(0);
    e.burrowed = false;
    expect(ofType(combat(s, 1), 'hit')[0]!.dmg).toBeCloseTo(st.damage);
  });

  it('on overlap the storm flag follows the newest wave', () => {
    const s = createGame({ seed: 1, startWave: 7 });
    startGame(s);
    callNextWave(s); // wave 7, storm
    stepN(s, 120);
    expect(s.storm).toBe(true);
    expect(s.enemies.length).toBeGreaterThan(0);
    startNextWave(s); // wave 8 while wave-7 enemies are alive
    expect(s.storm).toBe(false);
  });

  it('bot: no early call into a boss wave or while a boss is alive', () => {
    const s = arena();
    const bot = createBot({ build: false, upgrades: false, cannon: false, orbital: false, overcharge: false });
    const tick = () => { bot.nextAt = 0; botTick(bot, s); };
    s.wave = 8; s.countdown = 10;
    tick();
    expect(s.wave).toBe(9); // wave 9 is not a boss wave
    s.countdown = 10;
    tick();
    expect(s.wave).toBe(9); // wave 10 is
    s.wave = 10; s.countdown = 10;
    const boss = spawnEnemy(s, 'leviathan', 'A', 40);
    tick();
    expect(s.wave).toBe(10);
    boss.hp = 0;
    tick();
    expect(s.wave).toBe(11);
  });

  it('bot: cannon prefers a surfaced boss, else the enemy nearest the gate', () => {
    const s = arena();
    const far = spawnEnemy(s, 'raider', 'A', 20);
    const near = spawnEnemy(s, 'raider', 'A', 150);
    const boss = spawnEnemy(s, 'leviathan', 'A', 40, { burrowed: false });
    expect(cannonTarget(s)).toBe(boss);
    boss.burrowed = true;
    expect(cannonTarget(s)).toBe(near);
    expect(far.id).toBeLessThan(near.id);
    botTick(createBot({ build: false, upgrades: false, callEarly: false }), s);
    expect(s.projectiles.some((p) => p.kind === 'cannon')).toBe(true);
    expect(s.abilities.cannon.cd).toBeGreaterThan(0);
  });
});
```

## 7. Document updates

`docs/DESIGN.md`
- 3.4: add "When waves overlap, the newest wave decides."
- 4.1: Gatling note adds "a stun pauses the spin-up, it does not reset it"; Prism note becomes "resets on target
  change or after 1 s without a target".
- 5: Leviathan HP 5000 → 1750.
- 5.1: "Wave 20's Elder has HP ×3.4; the second, young Leviathan on lane B has HP ×0.6."
- 6: wave 14 row `gunship×14 @0.9 NS`, Σ bounty 1040; waves 15-19 marked "veteran, HP ×1.25"; wave 20 row names the
  young Leviathan.
- 7: expected income through wave 19 rises by 400 (about 13,300).
- 10.2: Leviathan death 160 ms.

`docs/PLAN.md`
- M2 task 9: "every 0.5 s sim time, in order — orbital on the densest cluster if ready and ≥ 6 enemies alive; fire
  the cannon at a surfaced boss, else at the enemy nearest the gate; Overcharge when a surfaced boss is past 60% of
  its lane or any enemy is past 85%; buy the cheapest upgrade (turret, branch A, or cannon) if affordable; else build
  from the fixed list; call waves early except while a boss is alive or when the next wave is a boss wave."
- Test plan: Prism line as in 5.3.

## 8. Phase 3 balance matrix (P3-F)

`npm run balance` (tests/balance/matrix.test.ts, bands in tests/balance/bands.ts, seeds 1–10, greedy bot, no perks) is
**enforced by default** since P3-F; `BALANCE_ENFORCE=0` prints the table without failing. All 18 medal cells and the
three build-only Veteran Siege cells are inside their bands:

| Cell | Bot | Wins | Median core (win) | Median defeat wave | Sim time | Band |
|---|---|---|---|---|---|---|
| scar:skirmish:recruit | greedy | 10/10 | 30 / 30 | — | 1.6 s | ok |
| scar:skirmish:veteran | greedy | 10/10 | 8 / 20 | — | 1.6 s | ok |
| scar:skirmish:scorched | greedy | 0/10 | — | 10 / 10 | 2.0 s | ok |
| scar:siege:recruit | greedy | 10/10 | 30 / 30 | — | 12.5 s | ok |
| scar:siege:veteran | greedy | 10/10 | 8 / 20 | — | 14.4 s | ok |
| scar:siege:veteran | build-only | 0/10 | — | 15 / 20 | 6.0 s | ok |
| scar:siege:scorched | greedy | 0/10 | — | 12 / 20 | 2.3 s | ok |
| glasspan:skirmish:recruit | greedy | 10/10 | 30 / 30 | — | 1.7 s | ok |
| glasspan:skirmish:veteran | greedy | 10/10 | 8 / 20 | — | 2.2 s | ok |
| glasspan:skirmish:scorched | greedy | 0/10 | — | 10 / 10 | 2.8 s | ok |
| glasspan:siege:recruit | greedy | 10/10 | 30 / 30 | — | 17.6 s | ok |
| glasspan:siege:veteran | greedy | 9/10 | 11 / 20 | 20 / 20 | 21.2 s | ok |
| glasspan:siege:veteran | build-only | 0/10 | — | 12 / 20 | 4.7 s | ok |
| glasspan:siege:scorched | greedy | 0/10 | — | 13 / 20 | 3.6 s | ok |
| twinmaw:skirmish:recruit | greedy | 10/10 | 30 / 30 | — | 1.1 s | ok |
| twinmaw:skirmish:veteran | greedy | 10/10 | 8 / 20 | — | 1.1 s | ok |
| twinmaw:skirmish:scorched | greedy | 0/10 | — | 10 / 10 | 1.3 s | ok |
| twinmaw:siege:recruit | greedy | 10/10 | 30 / 30 | — | 7.5 s | ok |
| twinmaw:siege:veteran | greedy | 8/10 | 9 / 20 | 16 / 20 | 8.1 s | ok |
| twinmaw:siege:veteran | build-only | 0/10 | — | 14 / 20 | 3.6 s | ok |
| twinmaw:siege:scorched | greedy | 0/10 | — | 14 / 20 | 2.2 s | ok |

### 8.1 What was out of band before P3-F

| Cell | Before | Cause |
|---|---|---|
| scar / twinmaw skirmish veteran | 10/10, core 20/20 | nothing leaks in waves 1–10; the wave-10 Leviathan dies before the gate |
| scar / twinmaw skirmish scorched | 10/10 wins | same |
| glasspan siege scorched | falls on waves 8–9 | flitwings on the S air lane: the first flak sat on pad 13, which covers only the N lane |
| glasspan / twinmaw siege veteran | one seed at core 17 | late waves too soft for a good seed |
| twinmaw siege scorched | falls on wave 11 | four gunships on the S flank alone at wave 11 |

### 8.2 Edits (data only, plus two small hooks)

- **Skirmish boss HP × 2** (`LENGTHS.skirmish.bossHpMult` → `RunMods.bossHpMult`, read in `spawnEnemy` for
  `boss: true` only; Siege is identity, so the golden is unaffected by it). Skirmish ends on the Leviathan, so the
  finale is the test: Veteran wins with the Leviathan's leak (core 8), Recruit holds it, Scorched falls to it.
- **Band override** `*:skirmish:scorched` → `lossWaveFrac [0.6, 1]` (reason in bands.ts): Skirmish and Siege share
  waves 1–10, so "Skirmish Scorched falls on 6–9" and "Siege Scorched falls on 12–19" cannot both hold; Skirmish
  Scorched instead reaches its boss and loses there.
- **P3-C Scar insertions** (W6, W8, W10, W12, W14, W16, W18, W19 as proposed in the P3-C merge notes). They change Scar
  Veteran runs, so the golden fixture was **re-recorded** (PHASE3 §F.1 allows it for this reason). The Scar cells
  stay where they were: Veteran 10/10 at core 8, Scorched falls on wave 12, build-only on 15.
- **New enemies on the new maps**: Glasspan W11 jammer, W12 burrower, W13 splitter, W14 bulwark, W16 burrower +
  jammer, W18 bulwark + jammer, W19 splitter + burrower; Twin Maw mirrors the Scar list on its flanks.
- **Glasspan**: bot plan builds the first flak on pad 12 (covers both air lanes near the gate; pad 13 gets the later
  one); W8 gunships 4 → 3; W12 gunships 4 → 5; W17 walkers 7 → 5; W19 gunships 14 → 11.
- **Twin Maw**: W11 gunships 4 on S → 2 on NS; late HP 1.4 → 1.7; W15 gunships 6 → 10; W17 gunships 9 → 8;
  colossus HP scale 2.85 → 2.4 (the finale was steep; the bot never lets it through either way).
- **Storms on Twin Maw are side-aware** (`stormCoversPad`: a pad's nearest ground lane, computed once per map): only
  the swept flank's turrets lose range. Table storms (Scar, Glasspan) still cover every pad.

### 8.3 Perf sweep (`tests/e2e/perf.spec.ts`, mobile-low, SwiftShader)

| Scene | Max draw calls (≤ 180) | Max particles (≤ 1120) |
|---|---|---|
| Scar wave 20 | 36 | 249 |
| Glasspan wave 20 (colossus) | 38 | 432 |
| Twin Maw wave 20 (colossus) | 39 | 190 |
| Worst case: Twin Maw colossus + 12 Cluster Field mine layers + 80 splitters (+ their scuttlers) | 55 | 1024 |

fps is logged only (about 11 under SwiftShader for every scene).

## 9. Maps 2 matrix (Mirage Hollow, Drowned Wadi, Nightbloom)

Same harness and bands as §8 (seeds 1–10, greedy bot, no perks). The three new maps add 18 medal cells and three
build-only cells. All are in band; the existing 21 rows are unchanged.

| Cell | Bot | Wins | Median core (win) | Median defeat wave | Sim time | Band |
| mirage:skirmish:recruit | greedy | 10/10 | 18 / 30 | — | 1.5 s | ok |
| mirage:skirmish:veteran | greedy | 10/10 | 8 / 20 | — | 1.9 s | ok |
| mirage:skirmish:scorched | greedy | 0/10 | — | 10 / 10 | 2.1 s | ok |
| mirage:siege:recruit | greedy | 10/10 | 30 / 30 | — | 7.8 s | ok |
| mirage:siege:veteran | greedy | 10/10 | 8 / 20 | — | 11.8 s | ok |
| mirage:siege:veteran | build-only | 0/10 | — | 15 / 20 | 4.7 s | ok |
| mirage:siege:scorched | greedy | 0/10 | — | 12 / 20 | 2.3 s | ok |
| wadi:skirmish:recruit | greedy | 10/10 | 30 / 30 | — | 1.3 s | ok |
| wadi:skirmish:veteran | greedy | 10/10 | 8 / 20 | — | 1.7 s | ok |
| wadi:skirmish:scorched | greedy | 0/10 | — | 10 / 10 | 2.2 s | ok |
| wadi:siege:recruit | greedy | 10/10 | 30 / 30 | — | 9.5 s | ok |
| wadi:siege:veteran | greedy | 9/10 | 8 / 20 | 20 / 20 | 12.6 s | ok |
| wadi:siege:veteran | build-only | 0/10 | — | 15 / 20 | 5.2 s | ok |
| wadi:siege:scorched | greedy | 0/10 | — | 15 / 20 | 3.7 s | ok |
| nightbloom:skirmish:recruit | greedy | 10/10 | 30 / 30 | — | 1.5 s | ok |
| nightbloom:skirmish:veteran | greedy | 10/10 | 8 / 20 | — | 1.9 s | ok |
| nightbloom:skirmish:scorched | greedy | 0/10 | — | 10 / 10 | 2.1 s | ok |
| nightbloom:siege:recruit | greedy | 10/10 | 18 / 30 | — | 10.2 s | ok |
| nightbloom:siege:veteran | greedy | 9/10 | 8 / 20 | 20 / 20 | 13.5 s | ok |
| nightbloom:siege:veteran | build-only | 0/10 | — | 14 / 20 | 5.7 s | ok |
| nightbloom:siege:scorched | greedy | 0/10 | — | 15 / 20 | 5.0 s | ok |

The design targets in `docs/tech/MAPS2.md` §8 were easy, medium and hard. The greedy bot flattens that spread: it
plants on grove pads, rebuilds after floods and toggles the gate well. The difficulty lives in what a player has to
understand. The mechanic-impact checks below show that each mechanic carries its map.

### 9.1 Mechanic impact (`tests/balance/mechanics.test.ts`, Siege Veteran, seeds 1–10)

| Check | Threshold | Measured |
|---|---|---|
| Mirage with the grove mechanic off | ≤ 4 / 10 wins | 0 / 10 |
| Mirage mean grove-pad stage at wave 12 | ≥ 3 | 3.27 |
| Wadi floods per full run | ≥ 7 | 7.0 |
| Wadi enemies swept per run | ≥ 20 | 33.5 |
| Wadi flood kills, share of kills | ≤ 12% | 0.3% |
| Wadi low-pad turrets offline, share of wave time | 15–35% | 31.5% |
| Nightbloom with a passive gate (`mapActions: false`) | ≤ 4 / 10 wins | 3 / 10 |
| Nightbloom gate toggles per run | 20–120 | 52.8 |
| Nightbloom mean branch-pad damage bonus | ≥ 15% | +29.1% |

### 9.2 Perf

`tests/e2e/perf.spec.ts` runs the new maps on mobile-low under SwiftShader. It includes a worst case for each
mechanic: Wadi at the flood crest with a full lane, and Nightbloom with the gate flipping and both branches busy.
Every scene stays inside the §8.3 caps. The flora, water and mechanic views together add no more than 14 static
draw calls over Scar.

## 10. Fortress Works (docs/tech/FORTRESS.md §8)

Measured with the real implementation (`tests/balance/fortress.test.ts`, seeds 1–5; `FORT_COMPARE=1` adds the
`fortress: 'off'` columns). The FORT numbers of the spec needed no tuning.

**Matrix.** `npm run balance` passes with the default `surplus` bot (it acts only after saturation).

**Endless** (Siege wins continued):

| Cell | Falls at (off) | Falls at (fortress) | Banked at the fall (off → fortress) | Crystals | Flashes |
|---|---|---|---|---|---|
| Scar · Veteran | 29–31 | 33–38 | 26.6–39.5k → 1.6–3.6k | 47–66 | 4–7 |
| Scar · Recruit | 30–36 | 35–40 | 44–115k → 1.3–5.2k | 58–75 | 4–8 |
| Glasspan · Veteran | 23–30 | 27–33 | 13–40k → 0.9–1.6k | 32–50 | 1–6 |
| Glasspan · Recruit | 27–31 | 30–36 | → 1.7–3.6k | 45–62 | 2–7 |
| Twin Maw · Veteran (seeds that reach endless) | 27–30 | 29–30 | → 1.2–1.5k | 34–38 | 3 |
| Twin Maw · Recruit | 29–31 | 33–36 | → 0.2–3.3k | 50–61 | 4–6 |
| Mirage Hollow · Veteran | 29–30 | 30–36 | 30–40k → 0.0–4.1k | 41–59 | 1–5 |
| Mirage Hollow · Recruit | 30–34 | 34–40 | 45–82k → 0.1–8.6k | 56–74 | 2–7 |
| Drowned Wadi · Veteran | 25–30 | 30–31 | 14–35k → 0.2–1.9k | 40–42 | 3–5 |
| Drowned Wadi · Recruit | 30–31 | 33–36 | 42–49k → 0.6–4.5k | 51–61 | 3–5 |
| Nightbloom · Veteran | 29–31 | 34–36 | 30–42k → 1.1–4.1k | 54–60 | 3–5 |
| Nightbloom · Recruit | 29–34 | 35–42 | 35–80k → 0.9–8.3k | 58–78 | 3–7 |

**`rush`** (ARRAY to tier 3 from wave 8, ahead of turret upgrades), Siege · Veteran: Scar 5/5 Core 8 (greedy 5/5),
Glasspan 3/5 Core 2–14 (greedy 5/5), Twin Maw 1/5 (greedy 3/5). Siege · Scorched: rush falls at W12 / W11 / W14
(Scar / Glasspan / Twin Maw) — never later than greedy.

**Maps 2 with the fortress (1.1.0 integration).** The three MAPS2 maps joined `FORTRESS.maps`, so the endless, `rush`
and `rushScorched` guards run on all six hand-made maps. `rush` Siege · Veteran: Mirage 5/5 Core 3–8 (greedy 5/5
Core 1–8), Wadi 3/5 Core 8 (greedy 5/5 Core 8), Nightbloom 2/5 Core 3–8 (greedy 5/5 Core 3–8). `rush` Siege ·
Scorched falls at W12 (Mirage), W11–13 (Wadi) and W11–15 (Nightbloom). One tuning change was needed: the Drowned
Wadi's final-wave young Leviathan went from `young: 2.0` to `2.5` (`WADI_KNOBS`). Without it, the surplus bot's
last-wave ARRAY tiers (seeds 1 and 7) and `rush` (seed 4) killed it before it leaked, and Siege · Veteran was won at
Core 20, above the 80 % band. With the fortress off, every Wadi cell plays exactly as in §9. The §9 matrix also
passes with the default `surplus` bot: on the new maps it first forges on wave 19–20, and no cell leaves its band.

**Deviations from the spec's bands.**
- `rushScorched`: Glasspan rush falls at W11, below the cell's Scorched band floor (W12). Falling *earlier* is the
  point of the guard (an early fortress is not a better buy), so the band asserts a loss no later than the band's upper
  edge instead of inside the band.
- Generated maps (`genVerdict`): generated maps saturate early, so the surplus fortress lifts Siege · Veteran wins to
  Core 17–20 on 11 of the 47 published GEN_SEEDS (band ≤ 16). GEN_SEEDS are append-only and were validated against
  the pre-fortress bot, so `genVerdict` judges the map layout with `fortress: 'off'`. Tuning FORT to pull those cores
  under 16 would have gutted the sink on the handcrafted maps.


## 11. Campaign missions (docs/tech/CAMPAIGN.md §7.1, package D)

Measured with the greedy bot on 10 seeds per mission (the shipped seed 7301+i first; `tests/balance/missions.test.ts`,
part of `npm run balance`; `BALANCE_ENFORCE=0` prints the table without asserting). Bands live in
`tests/balance/bands.ts` (`MISSION_BANDS`): Easy m01–m03 (≥ 5 three-star seeds, a goal met on 7–10 seeds), Mid
m04–s01 (≤ 4 three-star seeds, a goal met on 2–6), Hard m06–m08 (≤ 3, 1–5), Finale m09 (≤ 2, 1–4). Build-only (no
abilities, no fortress) must lose from m05 on. Ops, `allow` lists and money are as in P0; only goal targets and HP
changed.

**Knobs.** Goal targets in `src/sim/data/missions.ts`; per-mission HP multipliers (`MISSION_HP`, boss groups
separately) in `src/sim/data/waves/campaign.ts`: m01 1.0, m02 1.0, m03 1.1, m04 1.8, m05 2.4 (boss 0.5), s01 3.0,
m06 1.7, m07 1.1, m08 1.36, m09 4.78. The fortress bot skips ARRAY when `padLimit` is 0 (it only boosts turrets).

| Mission | Goals | Wins | 3★ seeds | Goal A met | Goal B met | Pinned ★ (shipped seed) | Build-only |
|---|---|---|---|---|---|---|---|
| m01 | leaks ≤ 0, time ≤ 120 s | 10/10 | 10 | 10 | 10 | 3 | — |
| m02 | combo ≥ 100, leaks ≤ 2 | 10/10 | 10 | 10 | 10 | 3 | — |
| m03 | leaks ≤ 1, turrets ≤ 12 | 10/10 | 1 | 5 | 5 | 2 | — |
| m04 | core ≥ 15, time ≤ 149 s | 10/10 | 3 | 5 | 4 | 2 | — |
| m05 | boss ≤ 72 s, leaks ≤ 0 | 10/10 | 2 | 3 | 4 | 2 | lost |
| s01 | core ≥ 15, combo ≥ 100 | 9/10 | 2 | 2 | 4 | 2 | lost |
| m06 | leaks ≤ 2, time ≤ 250 s | 10/10 | 3 | 3 | 4 | 3 | lost |
| m07 | leaks ≤ 2, turrets ≤ 21 | 10/10 | 1 | 2 | 5 | 1 | lost |
| m08 | boss ≤ 56 s, core ≥ 18 | 10/10 | 1 | 3 | 5 | 2 | lost |
| m09 | core ≥ 4, time ≤ 181 s | 6/10 | 2 | 2 | 4 | 2 | lost |

The pinned table (`PINNED_STARS`) guards against silent drift: any sim or data change that moves a shipped-seed star
count fails the test and must be re-measured here.

**Mission 9 decision: `padLimit 0` ships.** The fortress-only finale reaches its band without the fallback (6/10
wins, 2 three-star seeds, goals met on 2 and 4 seeds), so the `padLimit 4` fallback of CAMPAIGN §1.3 was not needed.

## 12. Veinfall (docs/tech/CAMPAIGN.md §3.3 / §7.2, package D)

Waves are Twin Maw's shapes re-scaled (`VEINFALL_KNOBS` in `src/sim/data/waves/veinfall.ts`): `hp 1.25` map-wide,
`late 1.04` on waves 15–19, `l10 1.4` on the wave-10 Leviathan (without it the Veteran cell and the fortress `rush`
guard won at Core 20 once the Leviathan died), `boss 2.4` on the wave-20 Colossus (moved to lane B). Vein mechanic:
six pads, `reserve 500` each, `bonus 1.0` (a kill whose last hit came from a vein-pad turret pays its bounty again,
capped by the reserve). The greedy bot uses a reference `botPlan` heavy on lances and mortars for the wave 19–20
armoured walkers.

**Siege · Veteran** (seeds 1–10, `tests/balance/maps3-d.test.ts`): wins 6/10 (L20 W7 W7 W11 W5 L20 W3 L20 W9 L20),
median Core 7. Mechanic off: 0/10 (all L20), so the veins are worth the map. Vein Solite paid: mean 2929 of 3000
(2705–3000); fullest vein left at the end: mean 14 %. All six new matrix cells (Recruit, Veteran, Scorched, build-only,
skirmish) sit in their bands. Skirmish · Scorched needed the standard `SKIRMISH_SCORCHED` override row, as on the
other two-lane maps. Fortress (`fortress.test.ts`): endless Veteran falls at 34–40, Recruit at 37–42; `rush` is never
better than greedy.

**Budgets.** Initial chunk +3.0 KB gzip for package D (budget 5 KB). Static scene on `mobile-low`: 26 draw calls
(Scar 16, delta 10 ≤ 14). Six veins paying at once under swarms: 54 draw calls, 182 particles. Theme loudness:
calm −21.1 LUFS, combat lift +2.3 LU.

## 13. Mirror Flats with the fortress (1.3.0 integration)

Packages C and D were built side by side, so the fortress guards first met Mirror Flats at integration. `rush`
Siege · Veteran won seed 5 at Core 20 (band: no rush win above 80 % of the start Core). Fix, data only and in the
MAPS2 tuning order: the wave-10 Leviathan on Mirror Flats got `l10: 1.1` (`MIRROR_KNOBS`, was 1.0), the same lever
Veinfall uses. Measured after it (seeds 1–5): greedy (`fortress: 'off'`) 4/5, `rush` 3/5 at Core 3–15. The default
`surplus` bot wins 9/10 Siege · Veteran seeds (Core 2–13). All Mirror Flats matrix cells, the `maps3-c` impact checks
(passive 0/10, 43 beam moves a run, beam 11 % of damage) and the fortress endless bands stay inside their bands.
