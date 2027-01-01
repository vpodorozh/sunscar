# Phase 2 — Return: technical plan

Roadmap items: 2.1 Map as data, 2.2 Modes/difficulty/medals, 2.3 Arsenal, 2.4 Feats, 2.5 Mutators, 2.6 Daily Strike,
2.7 Share. Medium detail: **refine against the post-phase-1 code before dispatch** (file names of phase 1 modules,
actual slot ids, actual `Game` API).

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

---

## P2-B — Modes, difficulty, medals, mutators (opus)

**Roadmap items.** 2.2, 2.5.

### B.1 OWNS

`src/sim/data/modes.ts`, `src/sim/data/mutators.ts` (new), `src/sim/difficulty.ts`, `src/sim/mutators.ts` (fill stubs),
`src/sim/bot.ts` (mutator coping only: respect `padLimit` failures, skip cannon when disabled),
`src/app/runConfig.ts` (new: params + `lastRun` slice → `GameConfig` patch), `src/app/features/select.ts`,
`src/app/features/medals.ts`, `src/ui/select.ts` + `src/ui/css/select.css`, `src/ui/medals.ts`,
`tests/unit/{modes,mutators,medals,runConfig}.test.ts`, `tests/unit/balance.test.ts` (add difficulty cases),
`tests/e2e/p2-b-select.spec.ts`, `docs/DESIGN.md` §17.

### B.2 Numbers (starting values; tune only to satisfy bands)

| Difficulty | enemyHpMult | bountyMult | startCore | earlyCallMult | scoreMult | perks |
|---|---|---|---|---|---|---|
| Recruit | 0.75 | 1.10 | 30 | 1.0 | 0.75 | yes |
| Veteran | 1 | 1 | 20 | 1 | 1.0 | yes |
| Scorched | 1.35 | 0.90 | 10 | 1.5 | 1.6 | ignored |

Lengths: Skirmish `finalWave = 10` (ends on the first Leviathan); Siege 20. Both keep endless continuation.

| Mutator | Effect on `RunMods` / waves | Score × |
|---|---|---|
| swarm | countMult 2, hpMult × 0.5 | 1.10 |
| glass | startCore = 5 | 2.00 |
| blackout | stormAlways | 1.20 |
| ironclad | armorAdd + `IRONCLAD_ARMOR` (data, 6) | 1.25 |
| nobastion | cannonEnabled false | 1.30 |
| richveins | startMoneyMult 2, bountyMult × 0.8 | 0.80 |
| fastforward | nextWaveTimerMult 0.5 | 1.15 |
| airraid | `transformWave`: every 3rd wave adds a flyer group worth 50% of the wave's bounty | 1.20 |
| twinworms | extraBoss: each boss group duplicated on the other ground lane, 10 s later | 1.30 |
| budget | padLimit 10 | 1.25 |
| overclock | overchargePermanent, abilityCdMult 2 | 1.10 |

Mutator score multipliers multiply together and with difficulty. Medals are awarded only for runs without mutators.

### B.3 Tasks

1. Fill `applyLength`, `applyDifficulty`, `applyMutators`, `transformWave` (pure, deterministic; `transformWave` must not
   consume `s.rngState` — derive from `mixSeed(seed, wave)` like the endless generator).
2. Bot copes: treat `placeTurret` failure `invalid` as "stop building", no cannon when disabled. No other bot changes.
3. `runConfig.ts`: URL params override the remembered `lastRun` (slice `{ v:1, map, length, difficulty, mutators }`,
   default `scar/skirmish/veteran/[]`); calls `game.setNextRunConfig()` at boot and on every select change.
4. Select strip (start `modes` slot): three compact segmented rows MAP · LENGTH · DIFFICULTY, then the existing START.
   Medal glyph per cell. A MUTATORS disclosure (collapsed by default) lists unlocked mutators as toggles with their
   score multiplier; unlock check through `isUnlocked(id)` exported by `src/app/unlocks.ts` — **P2-B creates this
   file returning `true` for everything; P2-C replaces its body**. Keyboard: arrows move within a row, Tab between
   rows, Space/Enter = START stays.
5. Medals (`medals` slice `{ v:1, cells: { [map:length:difficulty]: 'win' | 'flawless' } }`): on `run_end` won with no
   mutators → upgrade cell; emit `medal_awarded`; show a medal stamp in the over `rewards` slot.
6. Over screen and HUD read `s.mods.finalWave` (P2-A already switched them off the constant).

### B.4 Tests

Unit: each difficulty/length/mutator maps to the documented `RunMods` fields (read expectations from the data tables,
not literals); `transformWave` deterministic and never mutates the table; veteran+siege+no mutators `toEqual`
`identityMods()`; medal upgrade rules; runConfig precedence. Balance (seeds 1–5, Scar): Recruit bot wins 5/5;
Veteran unchanged test; Scorched bot loses ≥ 4/5 with defeat wave in 60–95% of `finalWave`; Skirmish Veteran bot wins
≥ 3/5. e2e: select Scorched + Siege, START → `getState()` reflects config (`mods` exposed via snapshot field
`mods.finalWave`, `mods.startCore` — add `mods` summary to snapshot in this package's `snapshot.ts` edit, the only
`snapshot.ts` edit in phase 2); remembered on reload; one click still starts.

---

## P2-C — Arsenal, perks, feats, cosmetics (opus)

**Roadmap items.** 2.3, 2.4.

### C.1 OWNS

`src/sim/data/perks.ts`, `src/sim/perks.ts` (fill), `src/sim/data/feats.ts` (pure predicates),
`src/app/arsenal.ts` (Cores ledger, purchase, equip), `src/app/feats.ts` (evaluator), `src/app/unlocks.ts` (replace
body), `src/app/features/arsenal.ts`, `src/app/features/feats.ts`, `src/ui/arsenal.ts` + css, `src/ui/toasts.ts` + css,
`src/render/palette.ts` (cosmetic variants), `src/fx/particles.ts` (palette hook only), `src/fx/juice.ts` (read active
cosmetic palette for explosion/trail presets only), tests, `docs/DESIGN.md` §18.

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
| tooling | upgradeCostMult × 0.96 | 120 |
| optics | turretRangeMult × 1.03 | 120 |

Slots: slot 1 free, slot 2 = 150, slot 3 = 300. Earn: run end `min(20, floor(score / 2500))`; first medal per cell win
15 / flawless +15; feats 5 / 10 / 20 by tier; daily 20 + 2 × min(streak, 7) (paid by P2-D via `cores_changed` request —
P2-C exports `grantCores(delta, reason)`). Cosmetics: 6 palettes (explosion + cannon trail) at 50–100. Phase 3 adds
unlock entries (turrets 200, maps 150) to `unlocks.ts` data. Mutators unlock at 40 each (all 11 locked at start except
swarm and blackout).

Feats: ~30 in four groups (skill, style, volume, discovery) as `{ id, tier, group, test(ctx) }` where `ctx` exposes the
run's events (streamed) and final `GameState` plus profile counters. Examples fixed in data: untouched core win; ×40
combo; Leviathan killed within one surfacing; win with one turret type; win without cannon shots; all early calls;
10 000 kills; 50 runs; every branch built (lifetime).

### C.3 Tasks

1. `applyPerks` and data; `features/arsenal.ts` sets `game.setNextRunConfig({ perks: equipped })` at boot and on
   change (daily feature overrides with `perks: []`).
2. Arsenal screen: full-screen overlay from start `meta` slot (button `ARSENAL`, `data-testid="arsenal-open"`), tabs
   PERKS · FEATS · MEDALS · STYLE. Never reachable from the over screen before RETRY.
3. Feats evaluator listens via `ctx.onSimEvents` (per-run accumulators) and `run_end`; unlocks emit `feat_unlocked`,
   show a toast in the callout style (queue, max 1 visible), pay Cores.
4. Cosmetics: palette ids in `render/palette.ts`; particles/juice read `activePalette` at spawn.

### C.4 Tests

Perks: each id changes only its field (expectations from data); scorched ignores perks (sim-level, via `buildMods`);
3-slot cap. Arsenal ledger: purchase deducts, insufficient Cores fails, equip/unequip, migration v1. Feats: each
predicate against synthetic event streams. e2e: grant Cores via `__game` (test-only `__game.grantCores` added by
this package's feature under `?test`), buy + equip a perk, next run `getState().mods` reflects it; toast shown on a
feat unlocked via a fast scripted run.

---

## P2-D — Daily Strike and Share (sonnet)

**Roadmap items.** 2.6, 2.7 (image card deferred, OVERVIEW §5 #8).

### D.1 OWNS

`src/app/rotation.ts`, `src/app/runCode.ts`, `src/app/share.ts`, `src/app/features/daily.ts`,
`src/app/features/share.ts`, `src/app/features/challenge.ts` (`?c=` entry), `src/ui/daily.ts` + css,
`src/ui/shareCard.ts` + css, tests.

### D.2 Specs

- `rotation.ts`: `dailyConfig(day: string /* YYYY-MM-DD UTC */): GameConfig` — `seed = fnv1a('daily:' + day)`; epoch
  rules `DAILY_EPOCHS = [{ from: '2027-01-01', maps: ['scar'], lengths: ['skirmish'], mutatorPool: MUTATOR_IDS minus glass }]`;
  picks map, length and two distinct mutators with a mulberry32 seeded from the seed; `difficulty: 'veteran'`,
  `perks: []`, `daily: dayIndex`. Append-only epochs; tests pin dates per epoch. `todayUTC(now)` and
  `msToNextDay(now)` helpers. Integer-only derivation.
- `daily` slice: `{ v:1, history: { [day]: { score, grade, scored: boolean, code } }, streak, best, lastScored }`.
  One scored attempt per day (the first run started from the daily button that reaches `run_end`); later attempts are
  practice (`scored:false`). Streak +1 on consecutive scored days, **one-day grace** (a single missed day keeps the
  streak once per 7 days).
- `runCode.ts`: `encode({ map, length, difficulty, mutators, seed, target? }) → string` — byte layout v1:
  `[ver=1][mapIdx][len<<2|diff][mutatorMask u16][seed u32][target u32?]`, base64url; `decode` validates and returns
  `null` on any error. Indices come from the ordered id lists (append-only).
- Share text (Web Share API `navigator.share({ text, url })`, fallback `navigator.clipboard.writeText`, fallback select
  a `<textarea>`):

```
SUNSCAR · DAILY #12        (or: SKIRMISH · VETERAN)
48 210 · A
🟩🟩🟩🟧🟩🟩🟩🟩🟩🟥       ← waveLog: 🟩 clean, 🟧 leaked, 🟥 boss killed, ⬛ fell here
streak 4
https://…/?c=XXXX
```

- `?c=` opened: `challenge.ts` sets the next run config from the code and shows a chip `BEAT 48 210` in the start
  `daily` slot; START plays it (still one click) with `perks: []` so the score is comparable. `?daily=YYYY-MM-DD` forces a day (tests).

### D.3 Tasks

1. Pure modules + tests. 2. Daily entry in start `daily` slot: button with today's mutator glyphs, streak,
14-day calendar strip, countdown to next daily; `data-testid`s `daily-start`, `daily-streak`, `daily-calendar`.
3. On daily `run_end`: record, `grantCores` (from P2-C; until C merges, guard with optional import of `app/arsenal`),
emit `daily_complete`. 4. Share button in over `share` slot (after RETRY in tab order); emits `bus share`.

### D.4 Tests

`rotation.test.ts` (pinned: `2027-01-01`, `2027-03-15`, leap day `2028-02-29` → fixed configs; same day same config;
every config valid), `runCode.test.ts` (round trip over all mutator subsets of size ≤ 3, rejects tampering/short/
unknown version), `share.test.ts` (text builder, glyph mapping), streak/grace tests with injected dates. e2e
`p2-d-daily.spec.ts`: `?daily=2027-01-01` start → config matches `dailyConfig`; finish via `advance` → practice flag
on second attempt; share → clipboard text contains score and `?c=`; open that URL in a **new context** → chip shows
`BEAT`, START produces the same `seed` and `mods`.

---

## Phase 2 — Integration and verification

1. Merge P2-A alone; run the full gate including `GOLDEN_ALL=1` before cutting worktrees.
2. Worktrees `p2/b-modes`, `p2/c-arsenal`, `p2/d-daily-share`; dispatch B (opus), C (opus), D (sonnet).
3. Merge order **B → C → D**. Expected conflicts: `src/app/unlocks.ts` (B creates stub, C replaces body — take C's);
   nothing else.
4. Gate (OVERVIEW §6) plus: balance difficulty cases; exit checks — 6 medal cells achievable on Scar (scripted e2e with
   `&god` for win cells is not valid for medals: medals ignore god runs; use bot-driven `advance` with Recruit for 2
   cells and unit-level award logic for the rest); daily pinned tests; share-link e2e in a fresh context.
5. Screenshots `docs/screenshots/phase2/` (start with select strip and daily, arsenal tabs, over screen with medal +
   share) at portal sizes and phones.
6. Update README (modes, daily, share). `npm run deploy`; tag `phase-2`.
