# Phase 3 — Expand: technical plan

Roadmap items: 3.1 Two maps, 3.2 Two turrets, 3.3 Four enemies, 3.4 Sand Colossus, 3.5 Gauntlet (boon draft),
3.6 Balance harness v2. Refined against the post-P3-0 code: file ownership, function names and insertion points below are exact.

Exit criteria (roadmap): 3 maps × 2 lengths × 3 difficulties = 18 medal cells inside their balance bands; 8 turrets and
12 enemies with unique silhouettes and death effects; wave-20 frame-rate gates on all three maps; bundle under the gate.

```
P3-0 Registries, hooks, bot split, 8-card bar, harness skeleton (opus, sequential) ──▶ main
   ├─ P3-A Maps: Glasspan + Twin Maw          (opus)   merge 1st
   ├─ P3-B Turrets: Rail Driver + Mine Layer  (opus)   merge 2nd
   ├─ P3-C Enemies: Splitter, Jammer, Burrower, Bulwark (opus)  merge 3rd
   └─ P3-D Gauntlet boon draft                (opus)   merge 4th
P3-E Sand Colossus (opus, sequential, after the four) ──▶ P3-F Balance matrix + perf sweep + tuning (opus) ──▶ verify + deploy
```

Merge rationale: maps first (new wave tables and the map list the balance tests iterate); turrets before enemies
(enemy band tests benefit from the full arsenal); Gauntlet last because its boons touch the hook sites most broadly and
its determinism test should cover the new entities.

---

## P3-0 — Content registries and harness skeleton (opus, sequential)

**Goal.** Make every content package additive: one file per entity, hook points for behaviours, bot knowledge in data,
a build bar that fits eight cards, and the balance matrix runner.

### Scope

1. **Id reservation.** Extend unions now: `TurretType += 'rail' | 'mine'`; `EnemyType += 'splitter' | 'jammer' |
   'burrower' | 'bulwark' | 'colossus'`; `Projectile.kind += 'rail' | 'mine'`; `MapId` already has all three. Each new
   id gets a stub file flagged `available: false` (excluded from `TURRET_TYPES`, endless weights, wave tables, build
   bar, select strip). `Record<…>` tables become `registry` objects assembled in an `index.ts` per kind.
2. **Sim registries** (pure):
   - `src/sim/kinds/turrets/<type>.ts`: `{ def: TurretDef, fire(s, t, stats, target, range): void, botRole: 'dps'|'splash'|'air'|'control'|'line'|'area' }`.
     `turrets.ts` dispatches through the registry (the `switch` goes away). Existing six move verbatim; golden proves it.
   - `src/sim/kinds/enemies/<type>.ts`: `{ def: EnemyDef, hooks?: EnemyHooks }` with
     ```ts
     interface EnemyHooks {
       onSpawn?(s, e): void;
       onStep?(s, e, dt): void;                      // after movement, step 5
       isTargetable?(s, e): boolean;                 // AND-ed with today's rule (burrow, burrower)
       interceptDamage?(s, e, hit: HitInfo): number; // returns remaining damage (bulwark shield wall for enemies behind)
       rangeAura?: { radius: number; mult: number }; // turrets within radius of this enemy get range × mult (jammer)
       onDeath?(s, e): void;                         // step 9, before removal (splitter spawns children)
     }
     ```
   - `src/sim/kinds/projectiles/<kind>.ts`: `update(s, p, dt)`; `projectiles.ts` dispatches (mines are stationary
     projectiles with a trigger radius).
   - `src/sim/bosses/<id>.ts`: `BossBehavior { update(s, e, dt); onHit?; forceSurface?(s, e) }`; `boss.ts` becomes
     the table; Leviathan moves verbatim. `forceSurface` exists for the Mine Layer's Tremor Charge.
3. **Render / audio / UI registries.** `src/render/models/turrets/<type>.ts` and `models/enemies/<type>.ts` (builder +
   animation + death style id), `src/audio/kinds/<type>.ts` (fire/death sound recipes mapping to `synth.ts`),
   `src/ui/icons/<type>.ts` (SVG string), `src/fx/kinds/<type>.ts` (fire/impact/death presets that `juice.ts` looks up
   by entity id instead of its per-type branches). `turretViews.ts`, `enemyViews.ts`, `sfx.ts`, `icons.ts`, `juice.ts`
   read registries; existing entities move verbatim.
4. **Bot split.** `src/sim/bot/` (`index.ts`, `build.ts`, `abilities.ts`, `boons.ts` stub). Build choice = map
   `botPlan` when present, else pad scoring by lane coverage × `botRole` mix (needed for new maps without hand plans).
   Existing Scar behaviour unchanged (golden).
5. **Build bar for 8.** `hud.ts` builds cards from the registry (`available` only). CSS: desktop single row; phone
   portrait 2 rows × 4; phone landscape horizontally scrollable with snap. Tested at 360×740, 640×360 with 8 stub cards
   forced visible by `?test&allturrets`.
6. **Balance harness v2 skeleton.**
   - `tests/balance/bands.ts`: band table keyed `map:length:difficulty` (values of §F.2 as data).
   - `tests/balance/matrix.test.ts` (excluded from `npm test` via `vitest.config.ts` include) iterating
     registered maps × lengths × difficulties × seeds; `npm run balance` script (`vitest run --dir tests/balance`) and
     `scripts/balance-matrix.mjs` that prints a markdown table (win rate, median core, median defeat wave, sim time).
   - `npm test` keeps `tests/unit/balance.test.ts` as the fast subset: seeds 1–3, Veteran, every available map.
   - `tests/e2e/perf.spec.ts` template: `?q=low&map=<id>&wave=20&autoplay&speed=1` for each available map, assert
     `perf().fps ≥ 30` median over 20 s (SwiftShader numbers are indicative; threshold applies to the `mobile-low`
     preset's draw-call/particle counts: `drawCalls ≤ 180`, `particles ≤ cap`).
7. **Unlock data.** `src/app/unlocks.ts` data gets entries for the new ids (locked; prices from PHASE2 §C.2).

### Acceptance

Golden unchanged; all six turrets and eight enemies live in per-entity files; stubs invisible in a normal build; matrix
runner prints today's Scar rows; 8-card layout screenshots pass.

### P3-0 deviations (as built; the packages below follow these, not the scope text above)

1. **Data and behaviour are separate folders.** Defs live in `src/sim/data/turrets/<id>.ts`, `data/enemies/<id>.ts`,
   `data/waves/<map>.ts` (import types only); behaviour lives in `src/sim/kinds/turrets/<id>.ts` (`TurretKind`),
   `kinds/enemies/<id>.ts` (`EnemyHooks`), `kinds/projectiles/<kind>.ts` (`ProjectileKindDef`), `src/sim/bosses/<id>.ts`
   (`BossBehavior`). Contracts and their only call sites: `src/sim/kinds/types.ts`. Reason: one `{def, fire}` module per
   entity created ESM cycles (`turrets.ts` ↔ kinds ↔ `damage.ts`). `botRole` is a `TurretDef` field.
2. **`isTargetable` hook dropped.** `Enemy.burrowed` is now generic: untargetable and immune, set at spawn from
   `EnemyDef.spawnBurrowed`, moving at `EnemyDef.burrowSpeed`. A Burrower clears `e.burrowed` in its `onStep` and
   emits the reserved `surface` event. Targeting and damage stay single-rule (no per-hit hook cost).
3. **Presentation registries are override-first.** `builders.ts`, `juice.ts`, `sfx.ts`, `icons.ts`, `enemyViews.ts`
   consult `TURRET_MODELS`/`ENEMY_MODELS`/`PROJECTILE_MODELS`, `TURRET_FX`/`ENEMY_FX`/`PROJECTILE_FX`,
   `TURRET_SFX`/`ENEMY_SFX`/`PROJECTILE_SFX`, `TURRET_ICONS_P3`/`ENEMY_ICONS_P3` first; the original 14 entities keep
   their built-in branches (moving them gained nothing and risked visual drift). Model files import `Geo`, `P`,
   `BRANCH_ACCENT` from `src/render/geometry/geo.ts`, never from `builders.ts` (cycle).
4. **Reserved fields and events.** `types.ts`: `Enemy/Turret/Projectile.data?: Record<string, number>` (per-entity
   state for new kinds), `GameState.stormSide?`, `GameState.draft?`, the P3-B block in `TurretLevelStats`
   (`pierce`, `strip`, `mines`, `tremorRadius`), `TurretDef.branchBlurb?`. `events.ts`: `surface`, `split`,
   `wallHit`, `mineSeed`, `plateBreak`, `podLaunch`, `draftOpen`, `boonPick` (already routed to fx/sfx registries).
   Packages fill these; they do not add new `types.ts`/`events.ts` members except where their section says so.
5. **Ids.** Stubs: turrets `rail` (hotkey 7), `mine` (hotkey 8); enemies `splitter`, `jammer`, `burrower`, `bulwark`,
   `colossus` (name "Sand Colossus", `boss: true`; renamed from the earlier working title); projectile kinds `rail`,
   `mine`. `ENEMIES` key order is part of determinism (phase-3 ids appended). The boss callout text comes from
   `EnemyDef.name`.
6. **Availability.** `TURRET_TYPES` / `ENEMY_TYPES` / `endlessWeights()` list only `available: true`;
   `placeTurret` returns `invalid` for an unavailable type. Arsenal content unlocks (`CONTENT_UNLOCKS` in
   `src/app/arsenal.ts`: `rail`, `mine` 200 cores; `glasspan`, `twinmaw` 150) are listed only once their content is
   available / registered (`contentListed`). Locked turrets are hidden on the bar via `ui.lockedTurrets`
   (`src/app/features/turret-unlocks.ts`); locked maps are hidden on the select strip; an explicit `?map=` ignores
   the lock.
7. **Bot.** `src/sim/bot/build.ts`: `botPlan(s)` = the map's hand plan if non-empty, else `autoPlan(mapId, types)`
   (pad coverage × `BOT_ROLE_MIX`). `MapDef.botPlan` is optional. `botBoons` (stub) runs every tick.
8. **Endless generator is map-aware** (`generateEndlessWave(seed, w, mapId)`: lane options from the map's ground
   lanes; Scar order unchanged). `getWaveDef` resolves `waveTable(getMap(config.map).waves)`; an empty table falls
   back to Scar.
9. **Balance harness.** `npm run balance` = `vitest run --config vitest.balance.config.ts` (`tests/balance/`);
   `npm run balance:table` (`scripts/balance-matrix.mjs`) writes the markdown table. Bands are printed always and
   **enforced only with `BALANCE_ENFORCE=1`** until P3-F (today Scar Skirmish Veteran wins with full core and
   Skirmish Scorched never loses, both outside bands v2). `BALANCE_SEEDS=1,2,3` narrows seeds. The fast subset in
   `tests/unit/balance.test.ts` runs Siege Veteran on seeds 1–3 for every registered map (passes today).
10. **Perf spec** `tests/e2e/perf.spec.ts` gates draw calls ≤ 180 and live particles ≤ the `mobile-low` caps
    (1120); fps is logged only (SwiftShader). Scar wave 20: ~36 draw calls, ~260 particles.
11. **8-card layout tests** run inside the `chromium` project with emulated phone contexts
    (`tests/e2e/p3-0-registries.spec.ts`; `?allturrets` shows stubs). Layout CSS: `src/ui/css/buildbar.css`.
12. **Unlock data** lives in `src/app/arsenal.ts` (`UNLOCKS`), not `src/app/unlocks.ts`.

---

## Rules for the four parallel packages (A, B, C, D)

- **Speed rule:** package agents run typecheck, vitest, build and only the desktop Playwright project
  (`--project=chromium`); full mobile e2e and screenshot review happen at integration.
- Golden fixture must stay unchanged (no package touches Scar Veteran behaviour with the content off). New content is
  off until its own `available: true` flip, which happens in the same package.
- Shared files nobody edits in A–D: `src/sim/types.ts` (except the exceptions named below), `src/sim/events.ts`,
  `src/sim/ids.ts`, `src/sim/kinds/types.ts`, every registry `index.ts` except the lines named below, `hud.ts`,
  `builders.ts`, `juice.ts`, `sfx.ts`, `icons.ts`, `enemyViews.ts`, `turretViews.ts`, `projectileViews.ts`,
  `src/app/arsenal.ts`, `tests/balance/bands.ts` (except A's override rows). Need a new hook or field? Put it in
  `Enemy.data` / `Turret.data` / `Projectile.data`, or stop and report.
- Every registry index already imports every stub; a package replaces stub bodies, it does not add index lines.

---

## P3-A — Maps: Glasspan and Twin Maw (opus) — speed rule applies

**OWNS (exclusive):**
- `src/sim/data/maps/glasspan.ts`, `twinmaw.ts` (new) and the two `MAPS` lines + re-exports in
  `src/sim/data/maps/index.ts`.
- `src/sim/data/waves/glasspan.ts`, `twinmaw.ts` (stubs exist, already in `WAVE_TABLES`; fill `GLASSPAN_WAVES`,
  `TWINMAW_WAVES` with 20 waves using `g`/`w` from `dsl.ts`; boss `leviathan` on 10 and 20 until P3-E).
- `src/sim/waves.ts`: **only** `startNextWave` (set `s.stormSide` when `mapOf(s).storm === 'alternate'`, alternating
  between `groundLanes` per storm wave; leave it `undefined` for table storms) plus any helper it needs.
- Render: new `src/render/looks/{index,scar,glass,maw}.ts` (`Look` = terrain colours/noise params, prop set, sky and
  fog tint, weather tint, keyed by `MapDef.look`; `scar.ts` holds today's values verbatim), and the readers
  `src/render/world.ts` (`buildWorld`), `terrain.ts` (`buildTerrain`), `props.ts` (`buildProps`), `sky.ts`
  (`buildSky`), `weather.ts` (storm side from `snapshot`/`s.stormSide`), `fortress.ts` (`buildFortress` /
  `placeFortress`: gate per `map.gates` entry, `fortress.yaw`), `camera.ts` only if the hull needs it.
- `src/app/rotation.ts`: append a new epoch (`from` = phase-3 deploy date) whose map list adds both maps.
- `tests/balance/bands.ts`: `OVERRIDES` rows for the two maps only (with reasons), if needed.
- Tests: `tests/unit/maps-p3.test.ts`, `tests/e2e/p3-a-maps.spec.ts`.

Unlocks need no code: `CONTENT_UNLOCKS.maps` lists a map as soon as it is registered; the select strip hides it until
bought (`allowed` in `src/app/runConfig.ts`), `?map=glasspan` bypasses the lock for tests.

Specs: Glasspan — one long switchback ground lane (`A`), 14 pads, air lanes `N`/`S` crossing perpendicular; Twin Maw —
ground `A` and `B` ending at two gates on opposite sides of the fortress (`gates[0]`, `gates[1]`; `fortress.yaw`),
24 pads split 12/12, `storm: 'alternate'`. Each map: `opening` pads, `botPlan` (or rely on `autoPlan` — hand plan
preferred for band stability), `cameraHull`, `look`, `terrainSeed`, wave table (20 waves, boss on 10 and 20 — P3-E
swaps wave 20 to `colossus`). Add P3-C enemies to the new tables only after P3-C merges (integration step), or gate
the entries on `isEnemyAvailable` — never reference an unavailable type in a table (spawns would ignore it silently).
Procedural only.

Tests: map validity (every lane ends at a gate, pads ≥ laneWidth from lanes and from each other, all inside bounds,
`botPlan` pads exist), endless on each map (`generateEndlessWave(seed, w, id)` uses only that map's lanes), bot fast
subset appears automatically in `tests/unit/balance.test.ts` (iterates `registeredMaps()`), e2e map switch from the
select strip renders without errors and fits the camera (`camera().distance` within the zoom clamp), perf spec picks
the new maps up automatically.

---

## P3-B — Turrets: Rail Driver and Mine Layer (opus) — speed rule applies

**OWNS (exclusive):**
- Sim: `src/sim/data/turrets/rail.ts`, `mine.ts` (numbers, `available: true`, `botRole`, `branchBlurb`);
  `src/sim/kinds/turrets/rail.ts` (`fire`: hitscan line via `applyDamage`, strip via `Turret.data`/a `rail`
  projectile), `mine.ts` (`onIdle`: seed mines as `mine` projectiles, emit `mineSeed`; `fire` optional);
  `src/sim/kinds/projectiles/rail.ts` (burning strip DoT: `update` ticks, returns true on expiry), `mine.ts`
  (`update`: stationary, trigger radius, chain; `detonate`: splash, Tremor → `forceSurface(s, e)` from `sim/boss.ts`).
- `src/sim/types.ts`: **only** the reserved P3-B block of `TurretLevelStats` (may rename/extend those fields).
- Presentation: `src/render/models/turrets/rail.ts`, `mine.ts`; `src/render/models/projectiles/rail.ts`, `mine.ts`;
  `src/fx/kinds/rail.ts`, `mine.ts`; `src/audio/kinds/rail.ts`, `mine.ts`; `src/ui/icons/rail.ts`, `mine.ts`.
- `src/ui/turretPanel.ts`: only the P3-B stat rows (pierce/strip/mines/tremor) if the data-driven rows need polish.
- `src/sim/bot/build.ts`: only `BOT_ROLE_MIX` weights for `line`/`area`.
- Docs: `docs/DESIGN.md` §4 rows for both turrets. Tests: `tests/unit/turrets-p3.test.ts`, `tests/e2e/p3-b-turrets.spec.ts`.

Specs: Rail Driver — slow, hitscan line through the whole lane segment in its facing (pierces all ground enemies on the
line within range); Skewer (+pierce count, +armor pierce), Shockline (leaves a 3 s burning strip applying DoT).
Mine Layer — when no target is in range for 1 s (`t.idleT`), seeds mines on lane points within range (cap per turret);
contact detonation with chain bonus when another mine is within chain radius; Cluster Field (more, smaller mines),
Tremor Charge (detonation calls `forceSurface` on a burrowed boss in radius). All numbers in the def files.
The arsenal unlock (`CONTENT_UNLOCKS.turrets`) and the locked bar card light up automatically on `available: true`.

Tests: mechanics with fixtures (line pierce hits only enemies on the line; burning strip DoT; mine seeding only when
idle; chain detonation; Tremor forces surface via the boss hook); determinism with both turrets; bot uses them when
available; e2e build both from the 8-card bar on desktop (hotkeys 7/8, `?test` + arsenal unlock granted via
`__game`/profile seeding).

---

## P3-C — Enemies: Splitter, Jammer, Burrower, Bulwark (opus) — speed rule applies

**OWNS (exclusive):** for each of `splitter`, `jammer`, `burrower`, `bulwark`:
- `src/sim/data/enemies/<id>.ts` (numbers, `name`, `available: true`, `endlessWeight`; Burrower keeps
  `spawnBurrowed: true` + `burrowSpeed`);
- `src/sim/kinds/enemies/<id>.ts` (`EnemyHooks`): Splitter `onDeath` → `spawnEnemy(s, 'scuttler', e.lane, e.wave,
  1, e.dist)` ×4 + `split` event (children count toward `s.waveRemaining[e.wave]`); Jammer `rangeAura`; Burrower
  `onStep` clears `e.burrowed` past a third of its lane + `surface` event; Bulwark `interceptDamage` (wall HP in
  `e.data`, bypassed when `hit.splash` or from the side) + `wallHit` event;
- `src/render/models/enemies/<id>.ts`, `src/fx/kinds/<id>.ts`, `src/audio/kinds/<id>.ts`, `src/ui/icons/<id>.ts`;
- **no wave-table edits.** The golden replays the Scar table, so Scar insertions would change it: P3-C ships the
  four enemies into endless via `endlessWeight` (endless is outside the golden) and writes the proposed Scar
  insertions as a list in its merge notes; P3-F applies them with the golden re-baseline. P3-A adds them to the new
  maps' tables at integration.
- `src/sim/targeting.ts`: only a Jammer priority tie-break if needed. Tests: `tests/unit/enemies-p3.test.ts`,
  `tests/e2e/p3-c-enemies.spec.ts`.

Specs: Splitter bursts into 4 scuttlers on death; Jammer aura `rangeAura { radius, mult < 1 }` and a high target
priority under `strongest`/`first` ties; Burrower untargetable and invisible for the first third of its lane
(generic `burrowed`; `enemyViews` already hides burrowed enemies), surfaces with a debris burst; Bulwark projects a
frontal wall that absorbs hits for enemies within a cone behind it until its wall HP is broken or it is hit from the
side/splash. Distinct silhouette, death effect and sound for each.

Tests: hooks with fixtures (splitter children count and wave accounting; jammer reduces `effectiveRange` only inside
radius; burrower not targetable before the threshold; bulwark absorbs for enemies behind and not for those in front;
splash bypass); purity; determinism; wave-preview shows the new glyphs (`ORDER` already lists them); e2e spawn each
in endless (`?test&wave=21`) and kill it without console errors.

---

## P3-D — Gauntlet: endless boon draft (opus) — speed rule applies

**OWNS (exclusive):** `src/sim/data/boons.ts`, `src/sim/boons.ts` (new: `openDraft`, `drawOptions(s, wave)` with
`mixSeed`, `applyBoon`), `src/sim/bot/boons.ts` (`botBoons` body), `src/sim/commands.ts` (`chooseBoon` only), the
`// mods:` hook sites in `damage.ts`, `turrets.ts`, `abilities.ts`, `economy.ts`, `commands.ts`, plus the draft
gate in `src/sim/step.ts` (open the draft after a boss wave clears in endless; skip the countdown while `s.draft` is
set) and `src/sim/waves.ts` **only** `updateSpawners`/`checkWaveClears` (P3-A owns `startNextWave`) — P3-D is the only package allowed to add hook sites in phase 3;
`src/sim/types.ts` **only** `RunMods` boon fields (`GameState.draft` is already reserved) and `src/sim/mods.ts`
identity values; `src/ui/draft.ts` + `src/ui/css/draft.css`; `src/app/features/gauntlet.ts` (overlay, slow-mo 0.2
via the game's speed API while `snapshot.draft` is open, keys 1/2/3 — capture them before the build hotkeys); the
`bests` slice in `src/app/features/bests.ts` (per-map Gauntlet row, version bump + migrate); `src/app/debugHook.ts`
(`chooseBoon` write method); `Snapshot.draft` in `types.ts`/`snapshot.ts`. Tests: `tests/unit/boons.test.ts`,
`tests/e2e/p3-d-gauntlet.spec.ts`.

Specs: After each boss wave in endless (every 5 waves), the sim enters a draft state (`s.draft = { options, wave }`,
`phase` stays `playing`; emit `draftOpen`; sim waits for `chooseBoon` with the countdown frozen; emit `boonPick`).
Options drawn with `mixSeed(seed, wave)` (no game-rng consumption), never a boon at its stack cap, never a dead pick.
~24 boons as data writing into `s.mods` plus a few event hooks (cannon chain lightning, explode on sell, overcharge
until wave end, mortar double fire, storm kills ×2 bounty). One tap or keys 1/2/3. Bot picks by a fixed priority list.

Tests: draft appears only on boss waves in endless; options deterministic per seed and wave; no dead picks (property
test over 200 random states); each boon changes its target mechanic (fixtures); determinism with drafts; e2e draft
overlay pick by tap and by key, no pause screen shown, Gauntlet best saved.

---

## P3-E — Sand Colossus (opus, after the four packages merge)

**OWNS:** `src/sim/data/enemies/colossus.ts` (numbers, `available: true`), `src/sim/kinds/enemies/colossus.ts`,
`src/sim/bosses/colossus.ts` (`update`: cycle, pod launches via `spawnEnemy(..., dist)` + `podLaunch`; `onHit`:
plate HP in `e.data`, core damage gating, `plateBreak`), `src/render/models/enemies/colossus.ts` (`parts` for plates),
`src/fx/kinds/colossus.ts` (hit-stop via `FxApi`), `src/audio/kinds/colossus.ts`, `src/ui/icons/colossus.ts`,
`src/audio/music.ts` (boss stinger variant), the wave 10/20 boss entries in `data/waves/glasspan.ts` / `twinmaw.ts`,
and the `enemyViews.ts` boss branch (today `e.type === 'leviathan'`) if the Colossus needs one.

Specs: always visible walker-fortress; three armour plates with their own HP (damage to the core is reduced to a small
fraction until all plates are gone); each plate break triggers hit-stop, debris and a callout; every N seconds launches
scuttler pods that land mid-lane (spawns at a lane distance, not at the start). Stun capped like the Leviathan.
`forceSurface` is not implemented (never burrows).

Tests: plate order/HP accounting, core damage gating, pod spawns land on-lane and count toward the wave, determinism,
e2e boss wave on Glasspan via `?map=glasspan&wave=10&test&god` runs 60 s without errors.

### P3-E as built

1. **Numbers** in `src/sim/data/enemies/colossus.ts` (`COLOSSUS_CYCLE`); behaviour in `sim/bosses/colossus.ts`, state set
   up by the `onSpawn` hook (`e.data`: `p0..p2`, `pm`, `pod`, `fl`, `d*`/`l*`). Plates take the hit after armour; the
   core gets `coreLeak` of it (pre-compensated for the armour `applyDamage` subtracts next); overflow on a break is
   lost; plate damage counts in `stats.damageDealt`. Pods spawn on landing (`podFlight` after `podLaunch`), spread over
   the map's ground lanes (own lane first), so Twin Maw's volley hits both flanks.
2. **Waves**: wave 20 only (Glasspan ×1.6, Twin Maw ×2.85 replacing both Leviathans); the Leviathan keeps wave 10, so
   Skirmish (final wave 10) never meets the colossus. Not in endless (no `endlessWeight`; the endless boss stays the
   Leviathan).
3. **Outside the OWNS list** (small, additive): `FxApi.kick` (camera impulse) in `fx/kinds/types.ts` + `juice.ts`; HUD
   callouts for `plateBreak` / colossus death in `ui/hud.ts`; `ui/screens/index.ts` holds the victory screen while the
   collapse plays (`colossusFinaleHold`); `audio/index.ts` routes the arrival / fall stingers to `Music.stinger`;
   `sim/bot/abilities.ts` aims the orbital at an exposed core (`exposedColossus`); `enemyViews.ts` colossus branch (bar
   height, combined plate + core bar, soft hit flash, chest aim point).
4. Tests: `tests/unit/colossus.test.ts`, `tests/e2e/p3-e-colossus.spec.ts` (wave 20, `len=siege`: wave 10 is the
   Leviathan). Scar golden unchanged.

---

## P3-F — Balance matrix, perf sweep, tuning (opus, last)

### F.1 Scope

Teach the bot the new turrets (roles), mutators and boon choice; run the full matrix; tune **data files only**
(`src/sim/data/**`, `tests/balance/bands.ts` overrides with reasons) until every cell is inside its band; make
enforcement the default in `tests/balance/matrix.test.ts` (drop the `BALANCE_ENFORCE` gate); add the P3-C Scar
wave insertions; performance sweep on `mobile-low` for each map's worst wave (`tests/e2e/perf.spec.ts`); append results
to `docs/BALANCE.md` §8 and re-baseline the golden fixture only if Scar Veteran numbers changed (reason in commit).

### F.2 Bands (data in `tests/balance/bands.ts`, seeds 1–10)

| Cell | Greedy bot |
|---|---|
| Recruit (any map, length) | wins 10/10 with core ≥ 60% of `startCore` |
| Veteran | wins ≥ 6/10, winning core between 1 and 80% of `startCore` |
| Scorched | loses ≥ 8/10; defeat wave between 60% and 95% of `finalWave` (OVERVIEW §5 #13) |
| Veteran Siege, build-only bot | loses 10/10 |

(Percentages replace the roadmap's "core ≥ 12 / 1–16" so the bands stay valid across difficulties with different
`startCore`; at Veteran's 20 they are the same numbers.) Out of band at P3-0: `scar:skirmish:veteran` (core 20/20),
`scar:skirmish:scorched` (0 losses).

### F.3 Acceptance

`npm run balance` green on 18 cells; perf spec green on all maps; `docs/BALANCE.md` table committed.

### P3-F as built (integration pass; numbers and per-cell results in `docs/BALANCE.md` §8)

1. **All 18 cells + 3 build-only cells in band; enforcement is the default** (`matrix.test.ts`; `BALANCE_ENFORCE=0`
   prints only; `npm run balance:table` still prints without failing unless `--enforce`).
2. **Skirmish boss HP** (`LengthDef.bossHpMult` = 2 → new `RunMods.bossHpMult`, hook in `spawnEnemy`, bosses only).
   Outside "data files only", but no data lever could separate Skirmish from Siege: they share waves 1–10.
3. **Band override** for `*:skirmish:scorched` (`lossWaveFrac [0.6, 1]`), reason in `bands.ts`.
4. **Golden re-recorded** for the P3-C Scar insertions (the only Scar change; the storm and boss-HP hooks are identity
   on Scar Siege, verified by running the old fixture against them first).
5. **New enemies added to the Glasspan / Twin Maw tables**; both maps retuned around gunship / flitwing leaks (the bot
   loses core almost only to air on these maps); Glasspan bot plan builds its first flak on pad 12.
6. **Side-aware storms** on `storm: 'alternate'` maps: `CompiledMap.padLane` (nearest ground lane per pad) and
   `stormCoversPad(s, padId)` in `sim/map.ts`, used by `effectiveRange` and the build-preview range ring. Deterministic
   (compile-time geometry). Scar / Glasspan unchanged.
7. **Colossus on Twin Maw**: plate hit / failing flashes softened (sustained fire kept them white), and a per-look
   `Look.bossTint` (Twin Maw only) lifts boss instance colours out of the red canyon light.
8. **Perf**: a worst-case test (Twin Maw colossus + 12 Cluster Field mine layers + splitter swarms, mobile-low) joins
   the per-map wave-20 tests; `__game.spawn(type, count, lane?)` (`?test` only) feeds it.
9. **Screenshots**: `SHOTS=1 npx playwright test p3-shots.spec.ts --project=chromium` writes
   `docs/screenshots/phase3/` (desktop, iPhone 15, Pixel 7: each map mid-fight, the colossus on both maps, the boon
   draft, the Arsenal, the start-screen map strip).
10. **Daily rotation**: the phase-3 epoch (`from: '2027-02-01'`) is unchanged; set it to the deploy day (or later) at
    deploy time if Glasspan / Twin Maw should enter the Daily Strike sooner. Days before it keep Scar only.

---

## Phase 3 — Integration and verification

1. P3-0 merged alone with full gate. Worktrees `p3/a-maps`, `p3/b-turrets`, `p3/c-enemies`, `p3/d-gauntlet`.
2. Merge order **A → B → C → D**, full unit suite and the full Playwright matrix (all projects) after each. Expected
   conflicts are small: registry indexes are pre-filled, so only `tests/balance/bands.ts` overrides and docs rows.
3. P3-E, then P3-F, each in its own worktree from updated `main`.
4. Gate (OVERVIEW §6) plus `npm run balance` (18 cells) and `npx playwright test perf.spec.ts`. Bundle: confirm still
   ≤ 400 KB target (content adds code, not assets).
5. Screenshots `docs/screenshots/phase3/` per map × orientation, 8-card bar on phones, each new enemy death frame.
6. `npm run deploy`; tag `phase-3`.
