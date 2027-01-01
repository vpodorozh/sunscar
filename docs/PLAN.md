# SUNSCAR — Implementation Plan

Companion to `docs/DESIGN.md` (the spec for all numbers and behaviour; section references below are `D§n`).
Audience: the implementing agent (game code) and the testing agent (Vitest + Playwright).

## 0. Ground rules

1. **Stack (fixed):** Vite + TypeScript (strict) + Three.js, latest stable of each; Vitest for unit tests; Playwright (Chromium) for e2e.
   Versions seen on npm on 2027-01-01: three 0.188, vite 8.4, typescript 7.1, vitest 5.1, @playwright/test 1.66. Pin exact versions in `package.json`.
2. **No asset files.** Geometry is procedural, sound is synthesised, fonts are system fonts (`ui-sans-serif, system-ui`; numbers use `font-variant-numeric: tabular-nums`).
3. **Sim purity.** Everything under `src/sim/` is pure TypeScript: no `three`, no DOM, no `window`, no `Math.random`, no `Date`/`performance`. All randomness comes from the seeded RNG in the game state. Same seed + same command sequence = identical state.
4. **One-way data flow.** Input → commands → sim. Sim → state + event queue → render / fx / audio / UI. Presentation never mutates sim state directly.
5. **Renderer:** `WebGLRenderer` + `EffectComposer` from `three/addons/postprocessing/*` (RenderPass, UnrealBloomPass, ShaderPass, OutputPass). Verify these import paths against the installed version before use; do not switch to WebGPURenderer.
6. **UI:** plain DOM + CSS overlay, no framework. The repo owner's global instructions require running `npx ui-skills start` (then `categories` / `list` / `get`) before any UI work — do that at the start of M4.
7. Balance values live only in `src/sim/data/*`. Tests of mechanics use explicit fixtures or read from the data tables; they never hardcode balance numbers that M5 may retune (exceptions are listed in the test plan).

## 1. Repository layout

```
index.html                    canvas#game, div#hud, div#overlay
package.json  tsconfig.json  vite.config.ts  vitest.config.ts  playwright.config.ts
src/
  main.ts                     bootstrap: parse params → create sim → create presentation → install debug hook → start loop
  app/
    params.ts                 parseParams(search: string): Params           (pure, tested)
    loop.ts                   fixed-timestep accumulator, speed, pause, hit-stop/slow-mo gate
    input.ts                  mouse/keyboard → picking → commands
    debugHook.ts              window.__game
    quality.ts                adaptive quality ladder (D§13)
  sim/                        PURE — see ground rule 3
    types.ts  constants.ts  rng.ts  math.ts
    data/map.ts  data/turrets.ts  data/enemies.ts  data/waves.ts  data/abilities.ts
    path.ts                   polyline length, pointAt(dist), normalAt(dist)
    state.ts                  createGame(config)
    step.ts                   step(state, dt) — orchestrates systems in fixed order
    waves.ts                  wave scheduler, spawner, endless generator, hpMult
    enemies.ts                movement, statuses, shield regen, leak
    boss.ts                   leviathan burrow/surface cycle, turret stun
    targeting.ts              candidate filtering + target modes
    damage.ts                 applyDamage, splashFalloff, applySplash, knockback
    turrets.ts                cooldowns, firing per turret kind, auras
    projectiles.ts            mortar shells, flak shells, missiles, cannon shells
    abilities.ts              cannon, orbital, overcharge
    economy.ts                costs, refunds, bounties, wave bonus, early-call bonus
    combo.ts                  combo counter and tiers
    commands.ts               player commands (validated, return Result)
    events.ts                 GameEvent union + emit helper
    snapshot.ts               toSnapshot(state) — JSON-safe summary for the debug hook and HUD
    bot.ts                    deterministic greedy autoplayer (balance tests, ?autoplay)
  render/
    renderer.ts               WebGLRenderer, composer, resize, DPR
    post/finalPass.ts         chroma / flash / vignette / desaturate / haze / grain shader
    scene.ts  sky.ts  terrain.ts  fortress.ts  pads.ts  weather.ts
    camera.ts                 orbit rig + shake/kick offsets
    geometry/builders.ts      merged-primitive builders for turrets, enemies, props
    turretViews.ts  enemyViews.ts  wormView.ts  projectileViews.ts  rangeRing.ts
  fx/
    shake.ts                  trauma model            (pure math, tested)
    hitstop.ts                freeze scheduler        (pure, tested)
    juice.ts                  GameEvent → fx/audio/UI dispatch table
    particles.ts  debris.ts  tracers.ts  beams.ts  flashes.ts  decals.ts  damageNumbers.ts  motes.ts
  audio/
    engine.ts                 context, buses, compressor, reverb, noise buffers, voice limiter
    synth.ts                  one function per recipe in D§11
    sfx.ts                    event → sound mapping, pan, pitch jitter, combo pitch
    ambience.ts  music.ts
  ui/
    hud.ts  buildBar.ts  turretPanel.ts  wavePreview.ts  abilities.ts  callouts.ts  menus.ts  styles.css
tests/
  unit/*.test.ts
  e2e/smoke.spec.ts
```

`tests/unit/purity.test.ts` enforces ground rule 3 by scanning `src/sim/**/*.ts` for forbidden imports and identifiers.

## 2. Key types (`src/sim/types.ts`) — the contract

```ts
export type TurretType = 'pulse' | 'mortar' | 'arc' | 'lance' | 'flak' | 'stasis';
export type Branch = 'A' | 'B';
export type EnemyType = 'scuttler' | 'raider' | 'shieldbearer' | 'crawler' | 'flitwing' | 'gunship' | 'walker' | 'leviathan';
export type LaneId = 'A' | 'B' | 'N' | 'S';
export type TargetMode = 'first' | 'last' | 'strongest' | 'weakest' | 'closest';
export type Phase = 'menu' | 'countdown' | 'playing' | 'won' | 'lost';   // pause is a loop concern, not a sim phase

export interface Vec2 { x: number; z: number }

export interface TurretLevelStats {
  cost: number;                       // cost to reach this level from the previous one
  damage: number; rate: number; range: number; minRange?: number;
  splash?: number; knockback?: number; stun?: number;
  armorPierce?: number; shieldMult?: number; airMult?: number;
  chains?: number; chainFalloff?: number;
  slow?: number; resonance?: boolean; cryoPulse?: { interval: number; stun: number; bossStun: number };
  spinUp?: number; ramp?: { perHit: number; max: number }; pierceLine?: boolean;
  bomblets?: { count: number; scatter: number }; salvo?: number; overload?: { pct: number; cap: number; radius: number };
}
export interface TurretDef {
  type: TurretType; hotkey: number; canHitAir: boolean; canHitGround: boolean; airFirst: boolean;
  defaultMode: TargetMode; delivery: 'hitscan' | 'lob' | 'homing' | 'chain' | 'beam' | 'aura';
  levels: [TurretLevelStats, TurretLevelStats, TurretLevelStats];
  branches: { A: TurretLevelStats; B: TurretLevelStats };
}
export interface EnemyDef {
  type: EnemyType; hp: number; shield: number; armor: number; speed: number;
  mass: number;                       // Infinity = knockback immune
  bounty: number; leak: number; flying: boolean; boss: boolean; radius: number;
}
export interface WaveGroup { type: EnemyType; count: number; interval: number; delay: number;
  lanes: LaneId[];                    // spawn i uses lanes[i % lanes.length]
  hpScale?: number }                  // 1.6 for the elder
export interface WaveDef { groups: WaveGroup[]; storm: boolean }

export interface Enemy {
  id: number; type: EnemyType; wave: number; lane: LaneId;
  dist: number; offset: number; x: number; z: number;      // x,z derived each step
  hp: number; maxHp: number; shield: number; maxShield: number;
  slow: number; stunT: number; resonance: boolean; sinceHit: number;
  burrowed: boolean; cycleT: number;                       // boss only
  lastHitBy: number;                                       // turret id, -1 = player
}
export interface Turret {
  id: number; padId: number; type: TurretType; level: 1 | 2 | 3 | 4; branch: Branch | null;
  mode: TargetMode; cooldown: number; stunT: number; spent: number;
  targetId: number; rampHits: number; spin: number; idleT: number; pulseT: number; aim: number; // aim = yaw for views
}
export interface Projectile {
  id: number; kind: 'mortar' | 'bomblet' | 'flak' | 'missile' | 'cannon';
  ownerId: number; x: number; z: number; tx: number; tz: number; targetId: number;
  t: number; flightTime: number; speed: number; stats: TurretLevelStats;
}
export interface GameState {
  seed: number; rngState: number; time: number; tick: number; phase: Phase; endless: boolean;
  money: number; coreHp: number; wave: number;             // wave = last wave started (0 before the first)
  countdown: number;                                       // seconds until the next wave starts; <0 = no timer running
  spawners: ActiveSpawner[]; waveRemaining: Record<number, number>; storm: boolean;
  enemies: Enemy[]; turrets: Turret[]; projectiles: Projectile[]; pads: Pad[];
  abilities: { cannon: { level: 1 | 2 | 3; cd: number }; orbital: { cd: number; pending: { x: number; z: number; t: number } | null };
               overcharge: { cd: number; activeT: number } };
  combo: { count: number; timer: number; best: number };
  stats: { kills: number; leaks: number; spawned: number; damageDealt: number; earned: number };
  nextId: number; events: GameEvent[]; config: GameConfig;
}
export interface GameConfig { seed: number; startWave?: number; startMoney?: number; god?: boolean }
export type Result = { ok: true } | { ok: false; reason: 'phase' | 'money' | 'occupied' | 'empty' | 'maxLevel' | 'needBranch' | 'cooldown' | 'invalid' };
```

Events (`src/sim/events.ts`) — the only channel from sim to presentation; the loop drains `state.events` after each frame's steps:

```ts
export type GameEvent =
  | { t: 'waveStart'; wave: number; storm: boolean; boss: boolean } | { t: 'waveClear'; wave: number; bonus: number }
  | { t: 'spawn'; id: number; type: EnemyType; lane: LaneId }
  | { t: 'fire'; turretId: number; type: TurretType; branch: Branch | null; x: number; z: number; tx: number; tz: number; targetIds: number[] }
  | { t: 'hit'; id: number; x: number; z: number; dmg: number; shield: boolean; armored: boolean; src: TurretType | 'cannon' | 'orbital' | 'overload' }
  | { t: 'shieldBreak'; id: number; x: number; z: number }
  | { t: 'explode'; x: number; z: number; r: number; kind: 'mortar' | 'bomblet' | 'flak' | 'missile' | 'cannon' | 'overload' | 'orbital'; kills: number }
  | { t: 'death'; id: number; type: EnemyType; x: number; z: number; flying: boolean; overkill: boolean; bounty: number; combo: number; src: string }
  | { t: 'leak'; id: number; type: EnemyType; dmg: number; coreHp: number }
  | { t: 'knockback'; id: number; amount: number }
  | { t: 'build' | 'upgrade' | 'sell'; turretId: number; padId: number; type: TurretType; level: number; branch: Branch | null; amount: number }
  | { t: 'turretStun'; turretId: number; duration: number }
  | { t: 'bossSurface' | 'bossBurrow'; id: number; x: number; z: number }
  | { t: 'cannonFire'; tx: number; tz: number } | { t: 'orbitalCast'; x: number; z: number; delay: number } | { t: 'overcharge'; on: boolean }
  | { t: 'combo'; count: number; tier: number; callout: string | null }
  | { t: 'earlyCall'; bonus: number } | { t: 'money'; delta: number; total: number } | { t: 'gameOver'; won: boolean };
```

Public sim API (all in `src/sim/`):

```ts
createGame(config: GameConfig): GameState
step(state: GameState, dt: number): void                   // dt is always FIXED_DT = 1/60
// commands.ts — each validates, mutates, emits events, returns Result
startGame(s) · placeTurret(s, padId, type) · upgradeTurret(s, turretId) · chooseBranch(s, turretId, branch)
sellTurret(s, turretId) · setTargetMode(s, turretId, mode) · callNextWave(s) · upgradeCannon(s)
fireCannon(s, x, z) · castOrbital(s, x, z) · castOvercharge(s) · continueEndless(s)
// queries
turretStats(t: Turret): TurretLevelStats · effectiveRange(s, t) · upgradeCost(t) · sellValue(t) · toSnapshot(s): Snapshot
```

`step` order (fixed, documented in `step.ts`): 1 timers/countdown → wave start · 2 spawners · 3 boss cycle · 4 clear per-step
aura flags, apply stasis auras · 5 enemy movement + leaks · 6 turret targeting + firing · 7 projectiles · 8 abilities (orbital pending, overcharge timer)
· 9 deaths (bounty, combo, overload chain, wave-clear check) · 10 win/lose check · 11 `time += dt; tick++`.

Sim details that must not be improvised:
- `rng.ts`: mulberry32 over `state.rngState`; helpers `rand(s)`, `randRange(s,a,b)`, `randInt(s,a,b)`.
- Hitscan turrets (`pulse`, `lance`, `arc`) deal damage on the firing step. `mortar`, `flak`, cannon create projectiles.
- Mortar aim point = target position at `dist + speedNow × flightTime` on its lane (clamped to lane length), including its lateral offset.
- A turret fires when `cooldown ≤ 0` and a valid target exists; then `cooldown += 1 / (rate × overchargeMult × spinMult)`. Cooldown does not go below 0 while idle.
- Wave w clears when `waveRemaining[w] === 0` and its spawners are exhausted. Victory when wave 20 clears and not `endless`.
- `god` config: leaks do not reduce `coreHp`.
- Enemy cap 350: spawners pause (do not skip) while at cap.

## 3. Debug and test hook

### 3.1 URL parameters (`app/params.ts`)

| Param | Values | Effect |
|---|---|---|
| `seed` | int | RNG seed. Default: random 32-bit int (shown in the pause menu) |
| `autostart` | flag | skip the start screen; begin the countdown immediately |
| `speed` | 1–16 | initial game speed multiplier (sim steps per frame scale; UI only offers 1x/2x) |
| `wave` | 1–99 | start at this wave with `startMoney = 250 + Σ(bounty + clear bonus)` of earlier waves unless `money` is given |
| `money` | int | starting Solite |
| `god` | flag | core cannot lose integrity |
| `mute` | flag | audio off, AudioContext never created |
| `nofx` | flag | no post-processing, shake, hit-stop, slow-mo, particles capped at 256 |
| `autoplay` | flag | `sim/bot.ts` issues commands |
| `debug` | flag | overlay: fps, frame ms, sim ms, draw calls, triangles, enemies, particles |

### 3.2 `window.__game` (always installed; it is a personal-use game)

```ts
interface DebugHook {
  ready: boolean;                       // true after the first rendered frame
  errors: string[];                     // window.onerror + unhandledrejection messages
  getState(): Snapshot;
  start(): Result; pause(on: boolean): void; setSpeed(n: number): void;
  advance(seconds: number): Snapshot;   // run floor(seconds*60) sim steps synchronously, no hit-stop, no rendering
  placeTurret(padId: number, type: TurretType): Result;
  upgradeTurret(turretId: number): Result; chooseBranch(turretId: number, b: Branch): Result;
  sellTurret(turretId: number): Result; setTargetMode(turretId: number, m: TargetMode): Result;
  callNextWave(): Result; upgradeCannon(): Result;
  fireCannon(x: number, z: number): Result; castOrbital(x: number, z: number): Result; castOvercharge(): Result;
  padScreenPos(padId: number): { x: number; y: number };        // CSS px, for real mouse clicks
  worldToScreen(x: number, z: number): { x: number; y: number };
  perf(): { fps: number; frameMs: number; simMs: number; drawCalls: number; triangles: number; particles: number };
}
interface Snapshot {
  phase: Phase; paused: boolean; speed: number; seed: number; time: number; tick: number;
  wave: number; countdown: number; storm: boolean; endless: boolean;
  money: number; coreHp: number; enemiesAlive: number;
  stats: { kills: number; leaks: number; spawned: number; damageDealt: number; earned: number };
  combo: { count: number; best: number };
  turrets: { id: number; padId: number; type: TurretType; level: number; branch: Branch | null; mode: TargetMode; stunned: boolean }[];
  pads: { id: number; x: number; z: number; turretId: number | null }[];
  abilities: { cannon: { level: number; cd: number }; orbital: { cd: number }; overcharge: { cd: number; active: boolean } };
}
```

DOM test ids (`data-testid`): `start-button`, `hud-money`, `hud-core`, `hud-wave`, `call-wave`, `build-pulse` … `build-stasis`,
`turret-panel`, `upgrade-button`, `sell-button`, `ability-orbital`, `ability-overcharge`, `cannon-upgrade`, `gameover`, `retry-button`.

## 4. Milestones

Each milestone ends with `npm run build`, `npm run test` and `npm run e2e` green, and a commit.
Scripts: `dev`, `build` (`tsc --noEmit && vite build`), `preview`, `test` (vitest run), `e2e` (playwright test; its `webServer` runs `vite preview --port 4173` after a build).

### M1 — Playable skeleton

Tasks
1. Scaffold: package.json, configs, `index.html`, strict tsconfig, Playwright config (Chromium, launch args `--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`).
2. Sim core: `rng`, `math`, `path`, `data/map` (lanes + 22 pads), `state`, `step`, minimal `waves` (wave 1–3), `enemies` (raider only: move, leak), `economy`, `commands` (`startGame`, `placeTurret`, `sellTurret`), Pulse Cannon L1 (hitscan), `damage` (full formula from D§4.3 already), `snapshot`, events.
3. Loop: fixed-timestep accumulator (max 5 steps per frame × speed), pause, speed.
4. Render: renderer without post, flat sand plane + lane strip, box fortress, pad markers, orbit camera with pan/zoom/rotate, enemies as one InstancedMesh of boxes, turrets as simple box+cylinder with yaw toward target, a line tracer per shot.
5. Input: pad picking (raycast against the ground plane, nearest pad within 3.5 u), key `1` builds Pulse on the hovered pad.
6. Minimal HUD: money, core, wave, start button. `params.ts`, `debugHook.ts` complete per §3.

Acceptance
- `/?autostart&seed=1` boots with no console errors; `__game.ready` becomes true within 5 s.
- `placeTurret(17,'pulse')` returns ok and money drops 250 → 150; a second call on pad 17 returns `{ok:false, reason:'occupied'}`.
- With one Pulse on pad 17 and `advance(60)`: `stats.spawned ≥ 10`, `stats.kills ≥ 1`, money > 150.
- With no turrets and no `god`, `advance(600)` ends with `phase === 'lost'` and `coreHp === 0`.
- Two runs with the same seed and command script produce deep-equal snapshots.
- Purity test passes.

### M2 — Full simulation: turrets, enemies, waves

Tasks
1. All six turrets with L1–L3 and both branches (`data/turrets.ts` per D§4.1); `upgradeTurret`, `chooseBranch`, `setTargetMode`.
2. `targeting.ts` (5 modes, air/ground filters, air-first, min range, burrowed exclusion, storm range).
3. `projectiles.ts`: mortar lob with prediction, bomblets, flak homing, seeker salvo. Splash with falloff, knockback, stun.
4. Arc chains, Lance line pierce, Prism ramp, Gatling spin-up, Overload chain explosions, Stasis aura / Cryo pulse / Resonance.
5. All eight enemies (`data/enemies.ts`), shields + regen + break stagger, flyers on air lanes, `hpMult`.
6. `boss.ts`: burrow/surface cycle, turret stun, elder scale.
7. `data/waves.ts` waves 1–20, overlapping-wave timer, wave clear bonus, early call, storm flag, victory, `continueEndless` + endless generator.
8. `combo.ts`, `abilities.ts` (cannon + upgrades, orbital with 0.6 s delay, overcharge).
9. `bot.ts`: every 0.5 s sim time, in order — cast orbital on the densest cluster if ready and ≥ 6 enemies alive; upgrade the cheapest upgradable turret if affordable (branch A); else build from a fixed priority list of `(padId, type)`; always call waves early.
10. Placeholder views for every new entity (distinct colour/shape per type, simple spheres for explosions) so everything is visible.

Acceptance
- Every unit test in §5.1 groups A–I passes.
- `/?autostart&autoplay&seed=1&speed=8&nofx&mute`: the bot reaches wave ≥ 8 with no errors; flyers, shields, the wave-10 boss burrowing and turret stuns are all observable.
- Headless (Vitest) bot run with seed 1 reaches `wave ≥ 8` in under 5 s of wall time; sim step stays under 2 ms average at 350 enemies (bench test, lenient 4 ms threshold in CI).

### M3 — Juice and audio (the milestone that matters most)

Tasks
1. Real look: terrain dunes, sky, fog, sun + shadows, fortress, final procedural turret and enemy geometry, worm view, weather streaks (D§12).
2. Post chain: bloom + FinalPass + OutputPass; `nofx` bypass.
3. `fx/shake.ts` trauma model + camera kick; `fx/hitstop.ts` + slow-mo in the loop (D§10.1–10.2).
4. Pools: particles, debris, tracers, beams, flashes/lights, decals, motes, damage numbers.
5. `fx/juice.ts`: one handler per `GameEvent` implementing every row of D§10.3, with the listed counts and durations.
6. Audio engine, every recipe in D§11, event mapping with voice limits, pan, pitch jitter, combo pitch; wind ambience; drone/drum music tied to intensity; storm crossfade.
7. Turret recoil/squash, enemy hit flash/squash, shield shell, walker leg bob, flitwing flap, leviathan segments following the lane, ripple + plume when burrowed.
8. `app/quality.ts` adaptive ladder; `?debug` overlay.

Acceptance
- A checklist review of D§10 tables: every row has a visible/audible implementation (the implementer ticks each row in the PR/commit description).
- `/?autostart&autoplay&seed=1&wave=12&debug`: `perf().fps ≥ 55` average over 30 s on the dev MacBook with ≥ 150 enemies on screen; draw calls ≤ 150.
- Hit-stop never exceeds the 160 ms / 2 s budget (unit test on the scheduler) and is inactive at speed > 2.
- No audio node leak: after 5 minutes of autoplay, live voice count returns to ≤ loops + 2 when idle.
- `?nofx&mute` still runs the complete game; e2e stays green.

### M4 — UI, upgrades, abilities

Tasks (run `npx ui-skills start` first, see ground rule 6)
1. Full HUD per D§9: core pips, animated Solite counter, wave ring timer with early-call bonus, next-wave preview icons (inline SVG or CSS shapes), speed/pause/mute.
2. Build bar with hotkeys, affordability states, armed build mode with ghost turret + range ring on hovered pad.
3. Turret panel: stats with next-level deltas, upgrade, branch choice (two cards with one-line stat summary), sell, target mode; range ring on select/hover.
4. Ability buttons with radial cooldowns; orbital targeting cursor (ground reticle radius 7); cannon reticle showing splash radius and cooldown arc at the cursor; hold-to-fire.
5. In-world lane-entrance holograms for the next wave; boss wave warning.
6. Start, pause, victory (CONTINUE → endless), defeat screens; RETRY restarts without a page reload (new seed unless `seed` param given).
7. All UI juice from D§10.4; callouts; all test ids from §3.2.
8. Full control map from D§9.

Acceptance
- Entire game is playable with mouse + keyboard only, from START to the victory/defeat screen and RETRY, with no text instructions needed beyond the control glyph row.
- Clicking a pad then a build card places a turret; U upgrades; at level 3 the branch choice appears; X sells for the displayed value.
- Every e2e scenario in §5.2 passes.
- HUD updates cost < 0.5 ms per frame (no layout thrash: text nodes updated only on change).

### M5 — Polish and balance

Tasks
1. Balance pass using the headless bot plus manual play. Targets: with seed 1–5 the bot (branch-A greedy) wins wave 20 with `coreHp` between 1 and 16 in at least 3 of 5 seeds; a no-upgrade bot (build only) loses between waves 9 and 15; a no-turret run loses by wave 3; boss wave 10 takes 45–90 s.
2. Tune only `src/sim/data/*`; update the tables in `DESIGN.md` to match.
3. Feel pass: play each turret in isolation and adjust fx intensity so the cheapest turret already feels good; check audio mix for fatigue over a 20-minute run.
4. Endless mode sanity to wave 40 (no crash, enemy cap respected, frame time within budget).
5. Settings in the pause menu: master volume, shake 0–150%, fx on/off; persisted in `localStorage` along with best wave and best combo.
6. README: how to run, controls, URL params.

Acceptance
- Balance targets above are met by an automated Vitest suite (`tests/unit/balance.test.ts`, allowed up to 60 s).
- 20-minute manual run at 1x: stable 60 fps, no memory growth beyond 50 MB after the first 2 minutes, no stuck enemies, no stuck audio voices.
- All tests green.

## 5. Test plan (for the testing agent)

Conventions: Vitest, `tests/unit/<module>.test.ts`, import only from `src/sim/**`, `src/fx/shake.ts`, `src/fx/hitstop.ts`,
`src/app/params.ts`. Build states with `createGame({seed: 1})`; add a small `tests/unit/helpers.ts` with `spawnEnemy(state, type, lane, dist, overrides)`,
`addTurret(state, padId, type, level, branch?)` and `run(state, seconds)` (loops `step` at 1/60). Read balance values from the data tables
instead of hardcoding them, except where marked **[spec]** (structural facts that must not change).

### 5.1 Unit tests

**A. rng / math / path**
- mulberry32: same seed → same sequence; different seeds differ; output in [0,1).
- `pointAt`: dist 0 = first waypoint; dist = length = last waypoint; midpoint of a known segment; clamps beyond ends.
- Lane lengths: A = 194, B = 188 **[spec]**; N and S ≈ 111.46.
- Lanes A and B share identical final waypoints from (8,0) to (46,0) **[spec]**.
- Point-segment distance helper: known cases incl. beyond endpoints.

**B. map**
- 22 pads with unique ids 0–21 **[spec]**; each 5.5–9 u from the nearest ground-lane segment; pairwise distance ≥ 6 u; none inside the fortress footprint.

**C. economy / commands**
- Start money 250, core 20 (from constants).
- `placeTurret`: deducts L1 cost; fails with `money`, `occupied`, `invalid` (bad pad / type), `phase` (menu, lost); state unchanged on failure.
- `upgradeTurret`: 1→2→3 deducts the right costs; at level 3 returns `needBranch`; `chooseBranch` only at level 3, sets level 4; afterwards `maxLevel`.
- `sellTurret`: refund = floor(0.7 × spent) for each level incl. branch; pad becomes free; `empty`/`invalid` on a bad id.
- Wave clear bonus = `40 + 6w`, paid exactly once, and only after the last enemy of that wave is dead or leaked.
- Early call: bonus = `3 × floor(remaining)`; reduces ability cooldowns by `0.5 × remaining`; fails with `phase` when no timer is running.
- Money never goes negative under any command sequence (small property test: 500 random commands with a seeded RNG).
- Each `money`-changing action emits a `money` event whose `total` equals `state.money`.

**D. damage**
- No shield, no armor: hp reduced by exactly `base`.
- Armor: `max(1, d − armor × (1 − AP))`; AP 1 ignores armor; minimum 1.
- Shield absorbs first; `shieldMult` scales shield damage; overflow is converted back by `/shieldMult` and then reduced by armor; exact depletion deals 0 HP damage; `shieldBreak` emitted once and sets stagger.
- `airMult` applies only to flying targets; resonance multiplies by 1.3 and does not stack.
- Splash falloff: 1.0 at centre and at half radius, 0.5 at the edge, nothing outside.
- Shield regen starts after 3 s without damage at 20% max/s, capped at max; damage resets the timer.
- Overkill flag true iff the killing HP damage ≥ 50% of max HP.
- Knockback = amount / mass, clamped at dist 0; flyers and bosses unaffected.

**E. targeting**
- Each mode picks the expected enemy from a hand-built set; ties resolve to the lowest id.
- Out-of-range enemies ignored; range uses XZ distance including lateral offset.
- Mortar ignores flyers and targets inside min range; Flak prefers a flyer over a closer/further-along ground enemy, falls back to ground.
- Burrowed boss is never returned; dead enemies never returned.
- Storm multiplies effective range by 0.85.

**F. turrets**
- Fire cadence: over 10 s against an unkillable dummy, shots fired = `rate × 10 ± 1` for each turret L1.
- No target → no fire, cooldown does not accumulate negative debt (first shot is immediate when a target appears, no burst).
- Arc: hits at most `chains` distinct enemies, each within jump range of the previous, damage × falloff^n; Storm branch has no falloff.
- Lance: damages every enemy within 1.5 u of the beam line up to range, none beyond; ignores armor.
- Prism: damage ramps by 8% per consecutive hit, caps at +120%, resets on target change.
- Gatling: effective rate starts at 50% and reaches 100% after 1.5 s of continuous fire; resets after 1 s idle.
- Mortar: shell lands `flightTime` after firing at the predicted point; a constant-speed enemy on a straight segment is within 0.5 u of the impact centre.
- Cluster: exactly 5 bomblet explosions, all within 5 u of the aim point, deterministic per seed.
- Seeker Pods: 4 missiles choose 4 distinct targets when ≥ 4 are in range.
- Overload: a kill by that turret damages neighbours by `min(0.3 × maxHp, 400)` in radius 4; chain reaction terminates.
- Stasis: enemies inside move at `speed × (1 − slow)`, outside at full speed; two emitters do not stack; boss gets half; Cryo pulse stuns on its interval.
- Stunned turret does not fire; stun expires after its duration.
- Overcharge doubles shots fired in its window; does not affect Stasis.

**G. enemies / waves**
- An enemy with speed v advances v × t along its lane; reaching the end emits `leak`, reduces `coreHp` by its leak value, is removed, pays no bounty.
- `coreHp ≤ 0` → phase `lost`, `gameOver` event once; `god` prevents the loss.
- `hpMult(1) = 1`; monotonic increasing; formula values at w = 10 and 20 match D§5; endless continues ×1.10 per wave.
- Spawner: wave 1 spawns exactly the table's count with the table's interval; `AB` groups alternate lanes; `delay` respected.
- Data integrity: all 20 waves reference valid enemy types and lanes; flying types only on N/S, ground types only on A/B; waves 10 and 20 contain a leviathan; storm waves are 7, 13, 18 **[spec]**.
- Next-wave timer starts when the last spawn of the wave is emitted, lasts the configured duration, and starts the next wave even with enemies alive.
- Victory: wave 20 cleared → phase `won`; `continueEndless` → `playing`, `endless = true`, wave 21 generates.
- Endless generator: deterministic per seed; total bounty within ±15% of `budget(w)` (before boss additions); counts within [1,120]; bosses on every 5th wave.
- Enemy cap: never more than 350 alive; deferred spawns still appear later.

**H. boss**
- Spawns burrowed; surfaces after 6 s, burrows after 10 s more, repeating.
- Burrowed: takes no damage from turrets, splash, cannon or orbital; speed 3.2; surfaced: speed 1.6.
- Surfacing stuns exactly the turrets within 12 u for 2.5 s and emits `bossSurface` + `turretStun`.
- Immune to knockback; slow halved; stun capped at 0.3 s.
- Elder has 1.6× HP of a normal leviathan of the same wave.

**I. abilities / combo**
- Cannon: respects cooldown (`cooldown` result while recharging); shell lands after 0.45 s; splash damages ground and air; upgrade costs and levels; `maxLevel` at 3.
- Orbital: damage applied 0.6 s after cast, not before; falloff; cooldown 40 s; cannot cast while on cooldown.
- Overcharge: active for 6 s, cooldown 60 s from cast.
- Combo: kills within 1.5 s increment, a gap resets to 1; tiers at 10/20/40; bounty bonus = `floor(bounty × 0.1 × tier)`; callout events fire exactly at 5, 10, 20, 40; `best` tracks the max.

**J. determinism / snapshot / purity**
- Same seed + same scripted commands for 120 s → `toSnapshot` deep-equal, and identical `rngState`.
- Different seeds → lateral offsets differ.
- `toSnapshot` output survives `JSON.parse(JSON.stringify(x))` unchanged (no Infinity/NaN/undefined).
- Purity: no file in `src/sim` imports `three` or references `window`, `document`, `Math.random`, `Date.now`, `performance`.
- Invariant fuzz: 3 seeds × 180 s with the bot — no NaN in enemy positions, `0 ≤ dist ≤ laneLength`, hp ≤ maxHp, money ≥ 0, ids unique.

**K. fx math and params**
- Trauma: add clamps to 1; decays linearly at 1.2/s to 0; shake = trauma²; offsets bounded by the configured maxima; zero trauma → zero offset.
- Hit-stop scheduler: longer request replaces shorter; shorter is ignored; 250 ms gap enforced except for boss priority; ≤ 160 ms total per 2 s window; disabled when speed > 2 or `nofx`.
- `parseParams`: defaults; each flag; clamping of `speed` (1–16) and `wave` (1–99); garbage values fall back to defaults.

**L. balance (added in M5, slow suite)** — the targets listed under M5.

### 5.2 End-to-end (Playwright, `tests/e2e/smoke.spec.ts`)

Shared setup: collect `console` errors and `pageerror`; every test asserts none occurred and `__game.errors` is empty.
Base URL params for all tests unless stated: `?seed=1&mute&nofx`. Prefer `__game.advance()` over wall-clock waits; use `expect.poll` otherwise.

1. **Boot:** open `/?seed=1&mute&nofx`; `canvas#game` visible with non-zero size; `start-button` visible; `__game.ready` true within 10 s; phase `menu`.
2. **Start via UI:** click `start-button` → phase becomes `countdown` then `playing`; `hud-money` shows 250; `hud-wave` shows wave 1 after the countdown.
3. **Place a turret with real input:** after start, click the `build-pulse` card, then `page.mouse.click` at `__game.padScreenPos(17)` → snapshot has one turret on pad 17 of type `pulse`; `hud-money` shows 150.
4. **Enemies spawn and die, money changes:** `/?seed=1&mute&nofx&autostart`; `placeTurret(17,'pulse')` and `placeTurret(15,'pulse')`; `advance(60)` → `stats.spawned ≥ 10`, `stats.kills ≥ 5`, `money > 50`; HUD money text equals snapshot money.
5. **Upgrade and sell:** `/?autostart&money=2000…`; place Pulse on pad 17; click its screen position to select → `turret-panel` visible; click `upgrade-button` twice → level 3; choose branch A → level 4; click `sell-button` → turret gone, money increased by the displayed refund.
6. **Leak and defeat:** `/?autostart…` with no turrets; `advance(600)` → phase `lost`; `gameover` visible; click `retry-button` → phase `menu` or `countdown`, money 250, core 20, no turrets.
7. **Abilities:** `/?autostart&wave=5…`; `advance(15)`; `castOrbital` at the position of the enemy cluster (use the lane A midpoint) → result ok, a second immediate call returns `cooldown`; after `advance(2)` `stats.kills` increased; `castOvercharge()` ok and snapshot shows it active. In a fresh page load: pressing `Q` then clicking the canvas takes `abilities.orbital.cd` from 0 to > 0.
8. **Early call:** after wave 1's spawns finish (`advance` until `countdown > 0`), click `call-wave` → money increases by `3 × floor(countdown)` and `wave` becomes 2.
9. **Autoplay soak:** `/?seed=1&mute&nofx&autostart&autoplay&speed=8`; poll until `wave ≥ 6` (timeout 90 s); no errors; `enemiesAlive ≤ 350`.
10. **FX path smoke (no `nofx`):** `/?seed=1&mute&autostart&autoplay&speed=4`; run 15 s wall-clock; no console errors or WebGL warnings about shader compilation; `perf().drawCalls > 0`. (No fps assertion — CI uses software GL.)
11. **Pause and speed:** press `P` → `paused` true and `time` stops advancing across 500 ms; press `P` again → resumes; press `F` → `speed` 2.

## 6. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Juice drowns readability at 300+ enemies | per-event budgets in the dispatcher (max N spark bursts per frame), aggregated damage numbers, voice caps |
| Hit-stop annoys at high frequency | strict scheduler budget, boss-class events only for long freezes, off at speed > 2 |
| Headless Chromium WebGL flakiness | SwiftShader launch args, `nofx` in most e2e tests, no fps assertions in CI |
| Balance values break tests | tests read data tables; only **[spec]** structural facts hardcoded |
| Instance-colour flash cost | one `instanceColor` buffer update per type per frame, flagged dirty only when something flashed |
| Post-processing addon path drift in new three releases | verify imports at M3 start; FinalPass is our own shader, bloom is the only external pass |
