# Phase 2 — Return: technical plan

Roadmap items: 2.1 Map as data, 2.2 Modes/difficulty/medals, 2.3 Arsenal, 2.4 Feats, 2.5 Mutators, 2.6 Daily Strike,
2.7 Share. **Status: P2-A merged on `main`.** Sections P2-B/C/D below were refined against the P2-A code (exact files,
function names, insertion points) and are ready to dispatch in parallel worktrees. Where this file and the code
disagree, the code and the "P2-A deviations" list (§A.6) win.

Exit criteria (roadmap): medals for ≥ 6 map × length × difficulty cells on The Scar; daily reproducible from a date in
tests; a shared link in a fresh browser starts the same seeded run in one click; bot wins Veteran and loses Scorched
without perks at the agreed rates.

```
P2-A Map as data + phase-2 contracts (opus, sequential) ──merge──▶ main
   ├─ P2-B Modes, difficulty, medals, mutators (opus)    merge 1st
   ├─ P2-C Arsenal, perks, feats, cosmetics   (opus)     merge 2nd
   └─ P2-D Daily Strike + Share               (sonnet)   merge 3rd
                                                       ──▶ Integration & verification ──▶ npm run deploy
```

---

## P2-A — Map as data + phase-2 contracts (opus, alone)

**Goal.** Behaviour-neutral refactor: `MapDef` carried by config, read by sim, render and UI through one accessor; plus
every sim-level contract the three parallel packages need, installed with identity values.

**Roadmap items.** 2.1, and the contract parts of 2.2/2.3/2.5/2.7 (OVERVIEW §5 #5).

### A.1 OWNS (only package editing these in phase 2 unless listed later)

Sim: `src/sim/data/map.ts` → `src/sim/data/maps/index.ts` + `scar.ts`; new `src/sim/map.ts`; `src/sim/types.ts`;
`constants.ts` (remove map constants; keep rule constants); `state.ts`, `enemies.ts`, `targeting.ts`, `turrets.ts`,
`bot.ts`, `waves.ts`, `commands.ts`, `abilities.ts`, `economy.ts`, `step.ts`, `data/opening.ts`; new `src/sim/mods.ts`,
`src/sim/ids.ts`, stub builders `src/sim/difficulty.ts`, `src/sim/mutators.ts`, `src/sim/perks.ts` (identity).
Render: `terrain.ts`, `props.ts`, `fortress.ts`, `world.ts`, `enemyViews.ts`, `overlays.ts`, `camera.ts`,
`projectileViews.ts`. UI: `hud.ts`, `wavePreview.ts`, `screens/over.ts` (final-wave text). App: `main.ts`, `game.ts`,
`params.ts`, `bus.ts`. Tests: every map-dependent unit test, `helpers.ts`.

### A.2 `MapDef`

```ts
export type MapId = 'scar' | 'glasspan' | 'twinmaw';        // phase 3 ids reserved now; only 'scar' registered
export interface MapDef {
  id: MapId; name: string;
  lanes: Partial<Record<LaneId, Vec2[]>>; groundLanes: LaneId[]; airLanes: LaneId[]; laneWidth: number;
  pads: Vec2[];
  gates: Vec2[]; core: Vec2;                                 // scar: one gate
  fortress: { min: Vec2; max: Vec2; yaw: number };           // yaw 0 = today's orientation
  cannonMuzzle: { x: number; y: number; z: number };
  bounds: { min: Vec2; max: Vec2 };                          // was PLAY_MIN/MAX
  cameraHull: [number, number][];                            // was camera PLAY_HULL; PLAY_BOX derived
  look: 'scar' | 'glass' | 'maw';                            // render palette/props/sky variant id
  terrainSeed: number;
  waves: 'scar' | 'glasspan' | 'twinmaw';                    // wave table id
  storm: 'table' | 'alternate';
  opening: [number, TurretType][];                           // P1-B preset pads move here
  botPlan: [number, TurretType][];                           // was BOT_BUILD_ORDER
}
// sim/map.ts
export function mapOf(s: GameState): CompiledMap;            // MAPS[s.config.map ?? 'scar'], paths compiled once per id (module cache, pure)
export interface CompiledMap extends MapDef { paths: Partial<Record<LaneId, Path>> }
```

Render entry points take the map: `buildWorld(map, opts)`, `buildTerrain(map)`, `buildProps(map)`, `buildPads(map)`,
`buildFortress(map)`, `CameraRig.setMap(map)`. `World.dispose()` frees geometry/materials. `main.ts` rebuilds the world
when a new run's map differs from the current one (`game.onRestart` checks `mapOf(game.state).id`).

### A.3 Phase-2 contracts (identity values; later packages fill builders only)

```ts
// GameConfig additions
map?: MapId; length?: 'skirmish' | 'siege'; difficulty?: 'recruit' | 'veteran' | 'scorched';
mutators?: MutatorId[]; perks?: PerkId[]; daily?: number;   // daily = day index, informational (perks dropped by app)

// sim/ids.ts — unions and ordered lists (ordering is part of the run-code format; append only)
export const MUTATOR_IDS = ['swarm','glass','blackout','ironclad','nobastion','richveins','fastforward','airraid','twinworms','budget','overclock'] as const;
export const PERK_IDS = ['veins','breech','salvage','widelance','capacitor','longburn','bounty','walls','signal','tooling','optics','prefab'] as const;
export const DIFFICULTY_IDS = ['recruit','veteran','scorched'] as const;
export const LENGTH_IDS = ['skirmish','siege'] as const;

// GameState addition: s.mods: RunMods (plain data, serialised with the state)
export interface RunMods {
  finalWave: number;               // 20
  enemyHpMult: number;             // 1
  enemyCountMult: number;          // 1   (spawner count = max(1, round(count × m)))
  enemyArmorAdd: number;           // 0   (ground, non-boss)
  bountyMult: number;              // 1   (applied before combo bonus, rounded)
  startCore: number;               // START_CORE
  startMoneyMult: number;          // 1
  earlyCallMult: number;           // 1
  nextWaveTimerMult: number;       // 1
  stormAlways: boolean;            // false
  extraBoss: boolean;              // false
  airRaid: boolean;                // false
  padLimit: number | null;         // null (max live turrets)
  cannonEnabled: boolean;          // true
  overchargePermanent: boolean;    // false
  abilityCdMult: number;           // 1 (cannon + orbital cooldowns)
  sellRefund: number;              // SELL_REFUND
  cannonCdMult: number; orbitalRadiusMult: number; orbitalCdMult: number; overchargeDurMult: number;   // 1
  turretRangeMult: number; upgradeCostMult: number; buildCostMult: number;                            // 1
  scoreMult: number;               // 1
}
// sim/mods.ts
export function buildMods(c: GameConfig): RunMods {
  const m = identityMods();
  applyLength(m, c.length);  applyDifficulty(m, c.difficulty);  applyMutators(m, c.mutators ?? []);
  if (c.difficulty !== 'scorched') applyPerks(m, c.perks ?? []);
  return m;
}
// Hook sites installed by P2-A, each reading s.mods (grep marker `// mods:`):
// state.ts (core, money) · waves.ts (finalWave, countMult, hpMult, storm, transformWave(def, s) hook) ·
// enemies.ts (armorAdd via effective armor fn) · step.ts (finalWave win check) · economy.ts (bounty, sell refund,
// early call, upgrade/build cost) · commands.ts (padLimit, cannonEnabled) · abilities.ts (cd mults, radius, overcharge) ·
// turrets.ts (range mult) · waves.ts NEXT_WAVE_TIMER × nextWaveTimerMult
// Integer rule: every multiplied money/HP/count value is rounded exactly once at the hook site (Math.round), so
// identity multipliers reproduce today's integers and the golden stays identical.

// Per-wave outcome log (2.7): GameStats.waveLog: number[]   // index w-1: 0 clean, 1 leaked, 2 boss killed, 3 fell here
```

Bus additions: `medal_awarded {cell, medal}`, `feat_unlocked {id}`, `cores_changed {delta, total, reason}`,
`daily_complete {day, score}`, `unlock {id}`.
Params additions (parse only, consumers come later): `map`, `len`, `diff`, `mut` (comma list), `daily` (`YYYY-MM-DD`),
`c` (run code).

### A.4 Tasks (order)

1. Create `maps/scar.ts` with byte-identical numbers; `mapOf`; migrate every importer (61 references across sim,
   render, ui). Run golden after each subsystem.
2. Move `BOT_BUILD_ORDER` → `scar.botPlan`, `OPENING.turrets` → `scar.opening`.
3. Render: parameterise builders by `MapDef`; camera hull and pan clamps from map; world dispose/rebuild path.
4. Contracts of A.3, identity builders, hook sites, `waveLog` recording (in `checkWaveClears` and leak/boss-death paths).
5. Tests: `map.test.ts` (compiled paths equal old `LANES`), `mods.test.ts` (identity → every hook unchanged),
   golden all 30 seeds, determinism, a render smoke e2e switching map id `scar`→`scar` (rebuild path runs, no leaks:
   `renderer.info.memory.geometries` back to baseline ±2).

### A.5 Acceptance

`GOLDEN_ALL=1` green with **no fixture change**; no import of `data/map` or removed constants remains; all e2e green.

### A.6 P2-A as built — contract index and deviations

**Contract index** (everything P2-B/C/D call; signatures are frozen for phase 2 — a package that needs a change stops
and reports):

| Area | File | Exports |
|---|---|---|
| Ids | `src/sim/ids.ts` | `MAP_IDS`, `LENGTH_IDS`, `DIFFICULTY_IDS`, `MUTATOR_IDS`, `PERK_IDS` (append-only, run-code order), types `MapId` `LengthId` `DifficultyId` `MutatorId` `PerkId`, guards `isMapId` `isLengthId` `isDifficultyId` `isMutatorId` `isPerkId` |
| Types | `src/sim/types.ts` | `MapDef`, `RunMods`, `GameConfig.{map,length,difficulty,mutators,perks,daily}`, `GameState.mods`, `GameStats.waveLog`, `Snapshot.mods` (full copy), `FailReason` + `'limit'` + `'disabled'` |
| Maps | `src/sim/data/maps/{index,scar}.ts`, `src/sim/map.ts` | `MAPS`, `SCAR`, `DEFAULT_MAP`; `getMap(id?)`, `mapOf(s)`, `mapOfConfig(c)`, `laneOf(s, lane)`, `isMapRegistered(id)`, `registeredMaps()`, `playBoxOf(m)`, `CAMERA_PAN_INSET`, `CompiledMap` (`paths`, `laneIds`) |
| Mods | `src/sim/mods.ts` | `identityMods()`, `buildMods(config)` (length → difficulty → mutators → perks, perks skipped on Scorched), `modsOf(s)` |
| Builders (stubs) | `src/sim/difficulty.ts` | `applyLength(m, length \| undefined)`, `applyDifficulty(m, difficulty \| undefined)` — **P2-B** |
| | `src/sim/mutators.ts` | `applyMutators(m, ids)`, `transformWave(def, s, w): WaveDef` — **P2-B** |
| | `src/sim/perks.ts` | `applyPerks(m, ids)` — **P2-C** |
| Hook helpers | `src/sim/waves.ts` | `waveDefFor(s, w)` (table/opening/endless → `transformWave`), `nextWaveTimer(s)`, `scaledCount(s, count)` |
| | `src/sim/economy.ts` | `buildCost(s, type)`, `upgradeCost(s, t)`, `branchCost(s, t, b)`, `sellValue(s, t)`, `earlyCallBonus(s, remaining)`, `killBounty(s, base)` |
| | `src/sim/abilities.ts` | `cannonCooldown(s)`, `orbitalCooldown(s)`, `orbitalRadius(s)`, `overchargeCooldown(s)`, `overchargeDuration(s)`, `overchargeActive(s)` |
| | `src/sim/enemies.ts` / `turrets.ts` | `enemyArmor(s, e)`; `effectiveRange(s, t)` (× `turretRangeMult`) |
| Wave log | `src/sim/waveLog.ts` | `WAVE_CLEAN 0`, `WAVE_LEAKED 1`, `WAVE_BOSS 2`, `WAVE_FELL 3`, `logWave(s, w, code)` (highest code wins) |
| Misc sim | `bot.ts`, `state.ts`, `score.ts` | `botPlan(s)` (was `BOT_BUILD_ORDER`), `gateAim(s, x, z)`, `finalWaveOf(s)` |
| Bus | `src/app/bus.ts` | events `medal_awarded {cell, medal}`, `feat_unlocked {id}`, `cores_changed {delta, total, reason}`, `daily_complete {day, score}`, `unlock {id}`; types `MedalCell` (`` `${map}:${length}:${difficulty}` ``), `Medal` (`'win' \| 'flawless'`), `CoresReason` (`'run' \| 'medal' \| 'feat' \| 'daily' \| 'purchase' \| 'test'`) |
| Params | `src/app/params.ts` | `params.map`, `.length` (`?len`), `.difficulty` (`?diff`), `.mutators` (`?mut`, known ids, MUTATOR_IDS order), `.daily` (`?daily=YYYY-MM-DD`, validated), `.code` (`?c`, raw base64url 4–64 chars); `validDay(s)` |
| Run config | `src/app/game.ts` | `CONFIG_LAYERS = ['modes','perks','challenge']`, `game.setConfigLayer(id, patch \| null)`, `game.configLayer(id)`; a layer `seed` pins the seed of every run while set |
| Slices | `src/app/slices/*.ts` | memoised accessors `medalsSlice(profile)` + `medalCell()`, `lastRunSlice` + `DEFAULT_LAST_RUN`, `arsenalSlice` + `grantCores(profile, bus, delta, reason)`, `featsSlice`, `dailySlice`; helper `sharedSlice(def)` in `define.ts` |
| Unlocks | `src/app/unlocks.ts` | `isUnlocked(id, profile?)` — stub `true`; **P2-C** replaces the body |
| Render | `src/render/*` | `buildWorld(map, opts)` → `World.{setMap(map), dispose(), mapId}`; `buildTerrain(map)`, `buildProps(map)`, `buildPads(map)`, `padRimGeometry()`, `buildFortress(map)`, `placeFortress(f, map)`, `CameraRig.setMap(map)`, `fitFraming(…, hull)`, `projectPlayHull(…, hull)`, `PadStates.onMapChanged()`, `projectileHeight(pr, muzzleY)`; `main.ts` `rebuildWorld()` runs from `game.onRestart` when `mapOf(game.state).id !== world.mapId`; test hook `window.__world` (`rebuild`, `geometries`, `mapId`) under `?test`/`?debug` |
| HUD | `src/ui/hud.ts` | already mods-aware: core pips = `mods.startCore` (cap 30), low-core at 25 %, ring timers via `pregameCountdown`/`nextWaveTimer`, ability sweeps via the ability helpers, build-card prices via `buildCost`, `limit`/`disabled` deny feedback, cannon button disabled when `!cannonEnabled`; `wave / N` via `finalWaveOf` (HUD, over screen, wave preview); wave preview uses `waveDefFor` + `scaledCount` + `stormAlways` |

Hook sites are marked `// mods:` in the code (`grep -rn "// mods:" src`).

**Deviations from §A.2–A.5** (decided by P2-A; packages follow these):

1. `transformWave(def, s, w)` takes the wave number (previews look ahead, so `s.wave` is not the wave asked for).
   Called only through `waveDefFor(s, w)` — for wave start, the bot's boss look-ahead and the HUD preview.
2. New fail reasons: `placeTurret` → `'limit'` when `padLimit` is reached (not `'invalid'`); `fireCannon` /
   `upgradeCannon` → `'disabled'` when `!cannonEnabled`. P2-B's bot treats `'limit'` as "stop building".
3. Economy helpers take the state first (`upgradeCost(s, t)` etc.); every caller (UI, coach, bot, tests) migrated.
   `upgradeCostMult` scales turret upgrades and branches, **not** Bastion Cannon upgrades (`CANNON_LEVELS` costs).
4. `enemyHpMult` is not rounded (HP and shield are fractional already); money and counts are rounded once, and an
   identity multiplier skips the multiply entirely (`m === 1 ? base : Math.round(base × m)`).
5. `FINAL_WAVE` stays in `constants.ts` as the identity of `RunMods.finalWave`; nothing outside `mods.ts`/`score.ts`
   reads it. The endless budget baseline uses `WAVES.length` (so Skirmish endless still plays table waves 11–20).
6. **Config layers** replace `setNextRunConfig` for phase-2 options: `setNextRunConfig` is one-shot (consumed by the
   next run), so a mode chosen in the select strip would vanish on RETRY. P2-B → layer `'modes'`, P2-C → `'perks'`,
   P2-D → `'challenge'` (with `seed`, `perks: []`). The coach's first-run opening stays a one-shot patch.
7. Slices: P2-A created all five phase-2 slice modules (`src/app/slices/`) with v1 shape + defaults and memoised
   accessors, because `profile.defineSlice` throws on a second definition and medals / arsenal / daily are read by
   two packages. No inner `v` field (the profile versions every slice). Owners add `migrate` in their own file.
8. `src/app/unlocks.ts` (stub) and `grantCores` (in `src/app/slices/arsenal.ts`) were created by P2-A, removing the
   planned B/C merge conflict and P2-D's optional import.
9. `Snapshot.mods` (full `RunMods` copy) and `Snapshot.stats.waveLog` were added by P2-A, so **no phase-2 package
   edits `snapshot.ts` or `types.ts`**.
10. World rebuild is in place: `World.setMap(map)` disposes and rebuilds terrain, props and pads in one group, and
    moves the map-independent fortress model with `placeFortress` (Juice and PadStates keep their references). The
    pad rim geometry is shared and never disposed.
11. `terrainSeed` seeds the decorative prop scatter only (terrain dunes are hash-noise, unseeded). Ruin spots, rock
    field size and `OPENING.wave1.startDist` remain Scar-tuned (phase 3 revisits per map). Chevrons stop at the
    first vertex a lane shares with an earlier ground lane (Scar: lane B at (8, 0), 66 before its end — unchanged).
12. `deserialize` rebuilds `mods` from the config and `waveLog` as zeros for phase-1 autosaves (same `SERIAL_VERSION`),
    and rejects an unknown `config.map` or a pad count that does not match the map.
13. `coachMode` treats `?c`, `?daily`, `?map`, `?len`, `?diff`, `?mut` as "tuned" (no first-run opening).
14. Juice: leak FX anchor at `mapOf(s).gates[0]`, orbital explosion uses the event radius, telegraph uses
    `orbitalRadius(s)`.
15. Tests added: `map.test.ts`, `mods.test.ts`, `modsHooks.test.ts` (injects mods through a mocked `applyLength` and
    spies on `transformWave`/`applyPerks` — stays valid after B/C fill the builders), `gameLayers.test.ts`,
    `slices2.test.ts`, params cases, e2e `p2-a-map.spec.ts`. Golden: all 30 seeds identical, **no fixture change**.

---

## Parallel work rules (P2-B, P2-C, P2-D)

- Worktrees cut from `main` after P2-A. No package edits a file owned by another, nor any P2-A contract file
  (`src/sim/{types,ids,map,mods,waves,economy,abilities,enemies,turrets,state,step,commands,serialize,snapshot,score,waveLog}.ts`,
  `src/sim/data/maps/*`, `src/app/{game,bus,params,profile,features}.ts`, `src/main.ts`, `src/render/*` except
  P2-C's `palette.ts`, `src/ui/hud.ts`, `src/ui/screens/*`). Need a change there → stop and report.
- Features are new files in `src/app/features/` (auto-registered, OVERVIEW C-1); UI mounts into screen slots via
  `ctx.screens.start.slot('modes' | 'daily' | 'meta')` and `ctx.screens.over.slot('rewards' | 'share')`.
  Empty slots collapse; RETRY stays the first focusable button of the over screen.
- Run options go through `ctx.game.setConfigLayer(<own layer>, patch)` only. Never call `setNextRunConfig` for
  phase-2 options (it is one-shot; the coach uses it for the opening).
- Shared slices only through `src/app/slices/*` accessors (`medalsSlice(ctx.profile)` etc.), never `defineSlice`
  for a phase-2 key. A package may only write the slices it owns; readers use `get()`/`subscribe()`.
- Unit tests: new files only, except the ones a section lists. `golden.test.ts`, `mods.test.ts`,
  `modsHooks.test.ts`, `determinism.test.ts`, `purity.test.ts` must stay green untouched (absent config fields =
  identity).
- e2e: own spec file; boot URLs through `boot()` (`&mute&nofx&test`).

---

## P2-B — Modes, difficulty, medals, mutators (opus)

**Roadmap items.** 2.2, 2.5.

### B.1 OWNS

- Sim: `src/sim/data/modes.ts` (new: `LENGTHS`, `DIFFICULTIES` tables keyed by id), `src/sim/data/mutators.ts`
  (new: `MUTATORS` table with effect + `scoreMult` + display name/glyph, `IRONCLAD_ARMOR = 6`),
  `src/sim/difficulty.ts` (fill `applyLength`, `applyDifficulty`), `src/sim/mutators.ts` (fill `applyMutators`,
  `transformWave`).
- `src/sim/bot.ts` — **only** two edits inside `botTick`: step "2 Bastion Cannon" guarded by `s.mods.cannonEnabled`
  (also skip cannon upgrades in step 4: `o.cannon && s.mods.cannonEnabled`), and in step "5 build next" stop
  building for the rest of the run when `placeTurret` returns `{ ok: false, reason: 'limit' }` (or simply skip the
  build step while `s.mods.padLimit !== null && s.turrets.length >= s.mods.padLimit`). Nothing else in the bot.
- App: `src/app/runConfig.ts` (new, pure: `resolveRunOptions(params, lastRun) → LastRunData`, `toConfigPatch(opts)`),
  `src/app/features/select.ts`, `src/app/features/medals.ts`, `src/app/slices/medals.ts`, `src/app/slices/lastRun.ts`
  (may add `migrate`, bump version).
- UI: `src/ui/select.ts` + `src/ui/css/select.css`, `src/ui/medals.ts` + `src/ui/css/medals.css`.
- Tests: `tests/unit/{modes,mutators,medals,runConfig}.test.ts`; `tests/unit/balance.test.ts` (append difficulty
  cases, keep existing ones); `tests/e2e/p2-b-select.spec.ts`. Docs: `docs/DESIGN.md` §17.

### B.2 Numbers (starting values; tune only to satisfy bands)

| Difficulty | enemyHpMult | bountyMult | startCore | earlyCallMult | scoreMult | perks |
|---|---|---|---|---|---|---|
| Recruit | 0.75 | 1.10 | 30 | 1.0 | 0.75 | yes |
| Veteran | 1 | 1 | 20 | 1 | 1.0 | yes |
| Scorched | 1.35 | 0.90 | 10 | 1.5 | 1.6 | ignored (`buildMods` already skips `applyPerks`) |

Lengths: Skirmish `finalWave = 10` (ends on the first Leviathan); Siege 20 (identity). Both keep endless continuation.
`applyDifficulty(m, undefined)` and `applyDifficulty(m, 'veteran')` must leave `m` untouched; same for
`applyLength(m, undefined | 'siege')` — `mods.test.ts` pins this.

| Mutator | Effect on `RunMods` / waves | Score × |
|---|---|---|
| swarm | countMult × 2, hpMult × 0.5 | 1.10 |
| glass | startCore = 5 | 2.00 |
| blackout | stormAlways | 1.20 |
| ironclad | enemyArmorAdd + `IRONCLAD_ARMOR` (6) | 1.25 |
| nobastion | cannonEnabled false | 1.30 |
| richveins | startMoneyMult × 2, bountyMult × 0.8 | 0.80 |
| fastforward | nextWaveTimerMult × 0.5 | 1.15 |
| airraid | airRaid true; `transformWave`: every 3rd wave adds a flyer group worth 50 % of the wave's bounty | 1.20 |
| twinworms | extraBoss true; `transformWave`: each boss group duplicated on the other ground lane, +10 s delay | 1.30 |
| budget | padLimit 10 | 1.25 |
| overclock | overchargePermanent, abilityCdMult × 2 | 1.10 |

Mutator score multipliers multiply together and with difficulty (`m.scoreMult *= …`). Apply in `MUTATOR_IDS` order
(not input order) so equal sets give equal mods. Medals only for runs without mutators.

### B.3 Tasks

1. Fill the builders (pure; unknown ids ignored). `transformWave(def, s, w)`: never mutate `def` (table entries are
   shared), never touch `s.rngState` (derive from `mixSeed(s.seed, w)` in `sim/rng.ts`), return `def` itself when
   neither `s.mods.airRaid` nor `s.mods.extraBoss` applies, memoise per (seed, w, flags) like
   `generateEndlessWave`. Ground lanes for twinworms: `mapOf(s).groundLanes`; flyer lanes: `mapOf(s).airLanes`.
2. Bot copes (B.1). Balance first, then UI.
3. `runConfig.ts` + `features/select.ts`: at `init`, `opts = resolveRunOptions(ctx.params, lastRunSlice(ctx.profile).get())`
   (URL `?map/len/diff/mut` override the remembered slice; unregistered map → `'scar'`, i.e. check
   `isMapRegistered`), then `ctx.game.setConfigLayer('modes', toConfigPatch(opts))`. On every select change: update
   the `lastRun` slice, set the layer again, **and clear the challenge layer** (`ctx.game.setConfigLayer('challenge',
   null)`) — picking a mode leaves a daily/challenge. URL options are not written to `lastRun` unless the player
   changes the strip.
4. Select strip (start slot `modes`): three compact segmented rows MAP · LENGTH · DIFFICULTY (MAP lists
   `registeredMaps()`), then a MUTATORS disclosure (collapsed) with toggles for `MUTATOR_IDS` where
   `isUnlocked(id, ctx.profile)` (from `src/app/unlocks.ts`; do not edit it), each showing its score ×. Medal glyph
   per cell from `medalsSlice`. START stays one click (the existing start button; nothing is inserted between the
   title and START except this strip). Keyboard: arrows within a row, Tab between rows, Space/Enter = START.
   `data-testid`s: `select-map-<id>`, `select-length-<id>`, `select-difficulty-<id>`, `select-mutators` (disclosure),
   `mutator-<id>`, `medal-<map>-<length>-<difficulty>`.
5. Medals (`features/medals.ts`): on bus `run_end` with `won`, no mutators, not `config.god`,
   `config.startWave`/`startMoney` undefined, `config.daily` undefined → cell
   `medalCell(config.map ?? 'scar', config.length ?? 'siege', config.difficulty ?? 'veteran')`; `'flawless'` when
   `state.stats.leaks === 0`, else `'win'`; upgrade only (`win` → `flawless`); emit
   `{ e: 'medal_awarded', cell, medal }` only when the cell improved (P2-C pays Cores on it); stamp in over slot
   `rewards` (`data-testid="medal-stamp"`).
6. HUD / over / preview already read `s.mods` (P2-A) — no edits there.

### B.4 Tests

Unit: each difficulty/length/mutator maps to its `RunMods` fields (expectations computed from the data tables);
`transformWave` deterministic, does not mutate `WAVES`, does not change `s.rngState`, returns `def` when inactive;
medal upgrade rules and exclusions; `resolveRunOptions` precedence. Balance (seeds 1–5, Scar, bot): Recruit wins 5/5;
Veteran unchanged; Scorched loses ≥ 4/5 with defeat wave in 60–95 % of `finalWave`; Skirmish Veteran wins ≥ 3/5;
nobastion and budget runs complete without errors. e2e `p2-b-select.spec.ts`: pick Scorched + Siege, START →
`getState().mods` has `finalWave 20`, `startCore` from data, `getState().coreHp` equals it; reload → remembered;
RETRY keeps it; one click still starts.

---

## P2-C — Arsenal, perks, feats, cosmetics (opus)

**Roadmap items.** 2.3, 2.4.

### C.1 OWNS

- Sim: `src/sim/data/perks.ts` (new: `PERKS` table id → field/op/value/price), `src/sim/perks.ts` (fill
  `applyPerks`: each id once, in `PERK_IDS` order, max 3 applied — the slot cap is app-level but the sim clamps too),
  `src/sim/data/feats.ts` (new: pure predicates).
- App: `src/app/arsenal.ts` (new: prices, `buyPerk`, `buySlot`, `equip`, `unequip`, `buyUnlock`; uses
  `arsenalSlice` + `grantCores` from `src/app/slices/arsenal.ts`), `src/app/slices/arsenal.ts` and
  `src/app/slices/feats.ts` (may extend shape / add `migrate`; keep `grantCores`'s signature — P2-D calls it),
  `src/app/unlocks.ts` (replace the body of `isUnlocked`, keep the signature), `src/app/feats.ts` (evaluator),
  `src/app/features/arsenal.ts`, `src/app/features/feats.ts`.
- UI: `src/ui/arsenal.ts` + `src/ui/css/arsenal.css`, `src/ui/toasts.ts` + `src/ui/css/toasts.css`.
- Presentation: `src/render/palette.ts` (cosmetic palette variants + `activePalette`), `src/fx/particles.ts`
  (palette hook only), `src/fx/juice.ts` (read `activePalette` for explosion / cannon-trail colours only; do not touch
  the P2-A leak / orbital lines).
- Tests: `tests/unit/{perks,arsenal,feats,unlocks}.test.ts`, `tests/e2e/p2-c-arsenal.spec.ts`. Docs: `docs/DESIGN.md` §18.

### C.2 Numbers

Perks (each single rank; **3 equip slots** → permanent power ≤ ~15%):

| id | Effect (`RunMods`) | Price (Cores) |
|---|---|---|
| veins | startMoneyMult × 1.05 | 60 |
| salvage | sellRefund + 0.05 | 60 |
| walls | startCore + 1 | 60 |
| signal | earlyCallMult × 1.05 | 60 |
| breech | cannonCdMult × 0.95 | 90 |
| longburn | overchargeDurMult × 1.05 | 90 |
| bounty | bountyMult × 1.03 | 90 |
| prefab | buildCostMult × 0.97 | 90 |
| widelance | orbitalRadiusMult × 1.05 | 120 |
| capacitor | orbitalCdMult × 0.95 | 120 |
| tooling | upgradeCostMult × 0.96 (turret upgrades + branches; not cannon levels) | 120 |
| optics | turretRangeMult × 1.03 | 120 |

Slots: slot 1 free, slot 2 = 150, slot 3 = 300. Earn: run end `min(20, floor(score / 2500))` (`reason 'run'`;
skip god / debug-config runs); first medal per cell: on `medal_awarded` pay 15 for `win`, +15 for `flawless`
(`'medal'`); feats 5 / 10 / 20 by tier (`'feat'`); daily 20 + 2 × min(streak, 7) is paid **by P2-D** through
`grantCores(profile, bus, n, 'daily')`. Cosmetics: 6 palettes (explosion + cannon trail) at 50–100. Mutators unlock
at 40 each (all 11 locked at start except swarm and blackout) → `isUnlocked(mutatorId)` reads
`arsenalSlice.get().unlocked`; perks / palettes likewise. Phase 3 adds unlock entries (turrets 200, maps 150).

Feats: ~30 in four groups (skill, style, volume, discovery) as `{ id, tier, group, test(ctx) }`; `ctx` exposes the
run's events (streamed), the final `GameState` and profile counters (`src/app/telemetry.ts` counters slice, read
only). Examples: untouched core win; ×40 combo; Leviathan killed within one surfacing; win with one turret type; win
without cannon shots; all early calls; 10 000 kills; 50 runs; every branch built (lifetime → `featsSlice.progress`).

### C.3 Tasks

1. `applyPerks` + data. `features/arsenal.ts`: at init and on every equip change
   `ctx.game.setConfigLayer('perks', { perks: equipped })` (the `'challenge'` layer of P2-D overrides with
   `perks: []`; Scorched ignores perks inside `buildMods`).
2. Arsenal overlay from start slot `meta` (button `ARSENAL`, `data-testid="arsenal-open"`), tabs PERKS · FEATS ·
   MEDALS (reads `medalsSlice`, written by P2-B — render an empty grid until it has data) · STYLE. Never reachable
   from the over screen before RETRY. Dismiss by touch, mouse and Esc.
3. Feats evaluator: `ctx.onSimEvents` accumulators per run, reset on bus `run_start`; evaluate on `run_end`; unlock
   → `featsSlice` + `{ e: 'feat_unlocked', id }` + toast (callout style, queue, max 1 visible) + Cores.
4. Cosmetics: palette ids in `render/palette.ts`; particles / juice read `activePalette` at spawn.
5. Test hook: in `features/arsenal.ts`, when `ctx.params.test`, attach
   `(window.__game as any).grantCores = (n) => grantCores(ctx.profile, ctx.bus, n, 'test')` (no edit to
   `debugHook.ts`).

### C.4 Tests

Perks: each id changes only its field (expectations from data); Scorched ignores perks (`buildMods`); 3-perk clamp;
duplicates once. Arsenal: purchase deducts, insufficient Cores fails, slot purchase, equip/unequip within slots,
`isUnlocked` defaults (swarm, blackout true; glass false). Feats: each predicate against synthetic event streams.
e2e: `__game.grantCores(500)`, buy + equip a perk, START → `getState().mods` reflects it (e.g. `startMoneyMult`);
a feat toast after a scripted run.

---

## P2-D — Daily Strike and Share (sonnet)

**Roadmap items.** 2.6, 2.7 (image card deferred, OVERVIEW §5 #8).

### D.1 OWNS

- App: `src/app/rotation.ts`, `src/app/runCode.ts`, `src/app/share.ts` (all pure, no DOM in rotation/runCode),
  `src/app/streak.ts` (pure streak/grace rules), `src/app/features/daily.ts`, `src/app/features/share.ts`,
  `src/app/features/challenge.ts`, `src/app/slices/daily.ts` (may extend / add `migrate`).
- UI: `src/ui/daily.ts` + `src/ui/css/daily.css`, `src/ui/shareCard.ts` + `src/ui/css/share.css`.
- Tests: `tests/unit/{rotation,runCode,share,streak}.test.ts`, `tests/e2e/p2-d-daily.spec.ts`.

### D.2 Specs

- `rotation.ts`: `dailyConfig(day: string /* YYYY-MM-DD UTC */): GameConfig` — `seed = fnv1a32('daily:' + day)`
  (reuse `fnv1a` from `src/app/profile.ts` — it returns 8 hex chars, `parseInt(h, 16) | 0`); epoch rules
  `DAILY_EPOCHS = [{ from: '2027-01-01', maps: ['scar'], lengths: ['skirmish'], mutatorPool: MUTATOR_IDS minus glass }]`;
  picks map, length and two distinct mutators with `mulberry32` (`src/sim/rng.ts`) seeded from the seed;
  `difficulty: 'veteran'`, `perks: []`, `daily: dayIndex` (days since 2027-01-01). Append-only epochs; pinned tests
  per epoch. `todayUTC(now: number)`, `msToNextDay(now)`, `dayIndex(day)` helpers; integer-only date math (no
  `Date` parsing of local time). Validate input days with `validDay` from `src/app/params.ts`.
- `daily` slice (`src/app/slices/daily.ts`, shape fixed by P2-A): `history[day] = { score, grade, scored, code }`,
  `streak`, `best`, `lastScored`, `graceUsed`. One scored attempt per day (the first daily run that reaches
  `run_end`); later attempts `scored: false`. Streak +1 on consecutive scored days; one missed day keeps the streak
  once per 7 days (`graceUsed`).
- `runCode.ts`: `encode({ map, length, difficulty, mutators, seed, target? }) → string` — bytes v1
  `[ver=1][mapIdx][len<<2|diff][mutatorMask u16 LE][seed u32 LE][target u32 LE?]`, base64url; indices from
  `MAP_IDS` / `LENGTH_IDS` / `DIFFICULTY_IDS`, mask bit i = `MUTATOR_IDS[i]`; `decode` returns `null` on any error
  (length, version, index out of range, unregistered map via `isMapRegistered`). Matches `params.code` charset.
- Share text (Web Share API `navigator.share({ text, url })`, fallback `navigator.clipboard.writeText`, fallback a
  selected `<textarea>`), grid from `state.stats.waveLog` with the codes in `src/sim/waveLog.ts`:

```
SUNSCAR · DAILY #12        (or: SKIRMISH · VETERAN)
48 210 · A
🟩🟩🟩🟧🟩🟩🟩🟩🟩🟥       ← WAVE_CLEAN 🟩, WAVE_LEAKED 🟧, WAVE_BOSS 🟥, WAVE_FELL ⬛
streak 4
https://…/?c=XXXX
```

- `?c=` (`ctx.params.code`) → `features/challenge.ts`: `decode`; on success
  `ctx.game.setConfigLayer('challenge', { map, length, difficulty, mutators, perks: [], seed })` and a chip
  `BEAT 48 210` in start slot `daily` (`data-testid="challenge-chip"`); START plays it (one click). Invalid code →
  ignore silently. `?daily=YYYY-MM-DD` (`ctx.params.daily`) forces the day (tests).
- Daily button: `ctx.game.setConfigLayer('challenge', { ...dailyConfig(day) })` then
  `ctx.game.newRun({ opening: undefined })` (the patch cancels a pending first-run opening). Leaving: the select
  strip (P2-B) clears the layer; `features/daily.ts` hides its "active" state when
  `ctx.game.configLayer('challenge')` becomes null (check in `ctx.onFrame`).

### D.3 Tasks

1. Pure modules + tests. 2. Daily entry in start slot `daily`: button with today's mutator glyphs, streak, 14-day
calendar strip, countdown to the next daily; `data-testid`s `daily-start`, `daily-streak`, `daily-calendar`.
3. On daily `run_end` (config.daily defined): record in `dailySlice`; if scored, `grantCores(ctx.profile, ctx.bus,
20 + 2 * Math.min(streak, 7), 'daily')` (import from `src/app/slices/arsenal.ts` — exists on `main`, no optional
import); emit `{ e: 'daily_complete', day, score }`. 4. Share button in over slot `share` (after RETRY in tab order,
`data-testid="share-button"`); emits `{ e: 'share', via }`.

### D.4 Tests

`rotation.test.ts` (pinned: `2027-01-01`, `2027-03-15`, leap day `2028-02-29` → fixed configs; same day same config;
every config valid: registered map, 2 distinct mutators, no glass), `runCode.test.ts` (round trip over all mutator
subsets of size ≤ 3 and seeds 0 / 2^31−1 / −1, rejects tampering / short / unknown version / unregistered map),
`share.test.ts` (text builder, glyph mapping), `streak.test.ts` (grace rules with injected days). e2e
`p2-d-daily.spec.ts`: `?daily=2027-01-01` → DAILY → `getState().seed` and `.mods` match `dailyConfig` (compute in
page via a test-only export or hard-code the pinned values); finish via `advance` → second attempt is practice;
share → clipboard text (grant `clipboard-read`/`clipboard-write` permissions) contains the score and `?c=`; open
that URL in a **new context** → `challenge-chip` shows `BEAT`, START produces the same `seed` and `mods`.

---

## Phase 2 — Integration and verification

1. Merge P2-A alone; run the full gate including `GOLDEN_ALL=1` before cutting worktrees.
2. Worktrees `p2/b-modes`, `p2/c-arsenal`, `p2/d-daily-share`; dispatch B (opus), C (opus), D (sonnet).
3. Merge order **B → C → D**. Expected conflicts: none (P2-A pre-created `unlocks.ts`, `grantCores`, every phase-2
   slice module, `Snapshot.mods`). `tests/unit/balance.test.ts` is appended by P2-B only. If two packages touched
   the same file anyway, that is a report item, not a merge choice.
4. Gate (OVERVIEW §6) plus: balance difficulty cases; exit checks — 6 medal cells achievable on Scar (scripted e2e with
   `&god` for win cells is not valid for medals: medals ignore god runs; use bot-driven `advance` with Recruit for 2
   cells and unit-level award logic for the rest); daily pinned tests; share-link e2e in a fresh context.
5. Screenshots `docs/screenshots/phase2/` (start with select strip and daily, arsenal tabs, over screen with medal +
   share) at portal sizes and phones.
6. Update README (modes, daily, share). `npm run deploy`; tag `phase-2`.

### Integration notes (as merged B → C → D)

- **Cross-package test fixes.** P2-B's mutator e2e toggled `budget`, which P2-C made a paid unlock (now uses free `swarm`);
  P2-D's share e2e expected the pre-P2-B default (Siege) — the app default is Skirmish.
- **DOM safety.** `el(tag, attrs, text)` now sets `textContent`; trusted static markup (glyphs, icons, kbd hints) goes
  through `elHtml()` and interpolated values through `esc()`. Remaining `innerHTML` writes interpolate only sim numbers
  and constants (hud, turret panel, wave preview, over stats).
- **Profile validation.** `SliceDef.sanitize` runs on every stored / imported value (after migrate). All phase-2 slices and
  `bests` have sanitizers (`src/app/slices/sanitize.ts`): finite clamped integers, known enums (grade, perk, mutator, map,
  medal, palette), real calendar day keys, bounded code strings.
- **Daily integrity.** A `?daily=` day scores only when it is today's UTC day (any day under `?test` / `?debug`); a run of
  a day after today never scores; records and `lastScored` after today are dropped on boot and before recording
  (`dropFuture`), and `currentStreak` ignores a future `lastScored`.
- **One-shot run patch.** `Game.setNextRunConfig` now survives menu rebuilds (layer changes) and is dropped at run start,
  so the first-run opening is no longer lost when the player changes mode, equips a perk or leaves a daily before START.
- **Start screen** kicker shows the wave count of the run START plays; a single-option map row is hidden on phones; short
  landscape compacts START / daily / Arsenal; the Arsenal header and tabs share one row there.
