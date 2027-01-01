# Phase 3 — Expand: technical plan

Roadmap items: 3.1 Two maps, 3.2 Two turrets, 3.3 Four enemies, 3.4 Dune Strider, 3.5 Gauntlet (boon draft),
3.6 Balance harness v2. Medium detail: **refine against post-phase-2 code before dispatch.**

Exit criteria (roadmap): 3 maps × 2 lengths × 3 difficulties = 18 medal cells inside their balance bands; 8 turrets and
12 enemies with unique silhouettes and death effects; wave-20 frame-rate gates on all three maps; bundle under the gate.

```
P3-0 Registries, hooks, bot split, 8-card bar, harness skeleton (opus, sequential) ──▶ main
   ├─ P3-A Maps: Glasspan + Twin Maw          (opus)   merge 1st
   ├─ P3-B Turrets: Rail Driver + Mine Layer  (opus)   merge 2nd
   ├─ P3-C Enemies: Splitter, Jammer, Burrower, Bulwark (opus)  merge 3rd
   └─ P3-D Gauntlet boon draft                (opus)   merge 4th
P3-E Dune Strider (opus, sequential, after the four) ──▶ P3-F Balance matrix + perf sweep + tuning (opus) ──▶ verify + deploy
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
   'burrower' | 'bulwark' | 'strider'`; `Projectile.kind += 'rail' | 'mine'`; `MapId` already has all three. Each new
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

---

## P3-A — Maps: Glasspan and Twin Maw (opus)

**OWNS:** `src/sim/data/maps/glasspan.ts`, `twinmaw.ts`, `src/sim/data/waves/glasspan.ts`, `twinmaw.ts`, map register
lines in `maps/index.ts` and `waves/index.ts`; `src/render/looks/glass.ts`, `looks/maw.ts` (terrain shading params,
prop set builders, sky tint, weather tint); `src/render/fortress.ts` (two-gate variant: fortress centred with gates on
opposite flanks, `yaw` from `MapDef`); `src/sim/waves.ts` **only** the `storm: 'alternate'` rule (storm side alternates
— expose `s.stormSide` used by weather); band rows for the two maps; unlock flip for maps; `rotation.ts` new epoch
(`from` = deploy date of phase 3) adding the maps to the daily pool.

Specs: Glasspan — one long switchback ground lane (`A`), 14 pads, air lanes `N`/`S` crossing perpendicular; Twin Maw —
ground `A` and `B` ending at two gates on opposite sides of the fortress, 24 pads split 12/12, storms alternate sides.
Each map: `opening` pads, `botPlan`, camera hull, palette/sky/prop set, wave table (20 waves, boss on 10 and 20 — the
Strider replaces the Leviathan on wave 20 after P3-E; until then Leviathan). Procedural only.

Tests: map validity (every lane ends at a gate, pads ≥ laneWidth from lanes and from each other, all inside bounds,
`botPlan` pads exist), bot band rows (fast subset), e2e map switch from the select strip renders without errors and
fits the camera (`camera().distance` within the zoom clamp), screenshots per map.

---

## P3-B — Turrets: Rail Driver and Mine Layer (opus)

**OWNS:** `src/sim/kinds/turrets/rail.ts`, `mine.ts`; `src/sim/kinds/projectiles/rail.ts`, `mine.ts`;
`src/render/models/turrets/rail.ts`, `mine.ts`; `src/render/models/projectiles/*` for both; `src/fx/kinds/rail.ts`,
`mine.ts` (beam/trail/detonation presets registered into juice via a registry P3-0 adds); `src/audio/kinds/rail.ts`,
`mine.ts`; `src/ui/icons/rail.ts`, `mine.ts`; turret panel branch copy for both (data-driven); unlock flip; bot roles.

Specs: Rail Driver — slow, hitscan line through the whole lane segment in its facing (pierces all ground enemies on the
line within range); Skewer (+pierce count, +armor pierce), Shockline (leaves a 3 s burning strip applying DoT).
Mine Layer — when no target is in range for 1 s, seeds mines on lane points within range (cap per turret); contact
detonation with chain bonus when another mine is within chain radius; Cluster Field (more, smaller mines), Tremor
Charge (detonation calls `forceSurface` on a burrowed boss in radius). All numbers in the def files; DESIGN §4 rows
added.

Tests: mechanics with fixtures (line pierce hits only enemies on the line; burning strip DoT; mine seeding only when
idle; chain detonation; Tremor forces surface via the boss hook); determinism with both turrets; bot uses them when
unlocked (`available`); e2e build both from the 8-card bar on desktop and `iphone-15`.

---

## P3-C — Enemies: Splitter, Jammer, Burrower, Bulwark (opus)

**OWNS:** `src/sim/kinds/enemies/splitter.ts`, `jammer.ts`, `burrower.ts`, `bulwark.ts`; `src/render/models/enemies/*`
for the four; `src/fx/kinds/*` death styles; `src/audio/kinds/*`; `src/ui/icons/*`; endless weights entries (in each
enemy's def file, aggregated by the registry); wave-table insertions **only** in `src/sim/data/waves/scar.ts` (P3-A
owns the new maps' tables and adds these enemies there itself, reading availability from the registry).

Specs: Splitter bursts into 4 scuttlers on death (`onDeath`; children inherit wave id and count toward wave
remaining); Jammer aura `rangeAura { radius, mult < 1 }` and a high target priority under `strongest`/`first`
ties; Burrower untargetable and invisible for the first third of its lane (`isTargetable`), surfaces with a debris
burst; Bulwark projects a frontal wall that absorbs hits for enemies within a cone behind it (`interceptDamage`) until
its wall HP is broken or it is hit from the side/splash. Distinct silhouette, death effect and sound for each.

Tests: hooks with fixtures (splitter children count and wave accounting; jammer reduces `effectiveRange` only inside
radius; burrower not targetable before the threshold; bulwark absorbs for enemies behind and not for those in front;
splash bypass); purity; determinism; wave-preview shows the new glyphs; e2e spawn each via `?test` helper and kill it
without console errors.

---

## P3-D — Gauntlet: endless boon draft (opus)

**OWNS:** `src/sim/data/boons.ts`, `src/sim/boons.ts`, `src/sim/bot/boons.ts`, `src/sim/commands.ts`
(`chooseBoon` only), the `// mods:` hook sites in `damage.ts`, `turrets.ts`, `abilities.ts`, `economy.ts`, `commands.ts`
(the only package allowed to add hook sites in phase 3), `src/ui/draft.ts` + css, `src/app/features/gauntlet.ts`,
`bests` slice extension (per-map Gauntlet row: best wave, best score; slice version bump + migration).

Specs: After each boss wave in endless (every 5 waves), the sim enters a draft state (`s.draft = { options: BoonId[3] }`,
`phase` stays `playing`; the app loop applies slow-mo 0.2 while a draft is open — app-layer only, sim just waits for
`chooseBoon` with the countdown frozen). Options drawn with `mixSeed(seed, wave)` (no game-rng consumption), never a
boon already at its stack cap, never a dead pick (filter by predicates: e.g. mortar boon only if a mortar exists or is
affordable). ~24 boons as data writing into `s.mods` fields (extend `RunMods` with boon fields — `types.ts` edit
allowed for `RunMods` only) plus a few event hooks (cannon chain lightning, explode on sell, overcharge until wave end,
mortar double fire, storm kills ×2 bounty). One tap or keys 1/2/3. Bot picks by a fixed priority list.

Tests: draft appears only on boss waves in endless; options deterministic per seed and wave; no dead picks (property
test over 200 random states); each boon changes its target mechanic (fixtures); determinism with drafts; e2e draft
overlay pick by tap and by key, no pause screen shown, Gauntlet best saved.

---

## P3-E — Dune Strider (opus, after the four packages merge)

**OWNS:** `src/sim/kinds/enemies/strider.ts`, `src/sim/bosses/strider.ts`, `src/render/models/enemies/strider.ts`,
fx/audio kinds, `src/audio/music.ts` (boss stinger variant), wave 10/20 boss entries in the Glasspan and Twin Maw tables.

Specs: always visible walker-fortress; three armour plates with their own HP (damage to the core is reduced to a small
fraction until all plates are gone); each plate break triggers hit-stop, debris and a callout; every N seconds launches
scuttler pods that land mid-lane (spawns at a lane distance, not at the start). Stun capped like the Leviathan.

Tests: plate order/HP accounting, core damage gating, pod spawns land on-lane and count toward the wave, determinism,
e2e boss wave on Glasspan via `?map=glasspan&wave=10&test&god` runs 60 s without errors.

---

## P3-F — Balance matrix, perf sweep, tuning (opus, last)

### F.1 Scope

Teach the bot the new turrets (roles), mutators and boon choice; run the full matrix; tune **data files only** until
every cell is inside its band; performance sweep on `mobile-low` for each map's worst wave; append results to
`docs/BALANCE.md` §8 and re-baseline the golden fixture only if Scar Veteran numbers changed (reason in commit).

### F.2 Bands (data in `tests/balance/bands.ts`, seeds 1–10)

| Cell | Greedy bot |
|---|---|
| Recruit (any map, length) | wins 10/10 with core ≥ 60% of `startCore` |
| Veteran | wins ≥ 6/10, winning core between 1 and 80% of `startCore` |
| Scorched | loses ≥ 8/10; defeat wave between 60% and 95% of `finalWave` (OVERVIEW §5 #13) |
| Veteran Siege, build-only bot | loses 10/10 |

(Percentages replace the roadmap's "core ≥ 12 / 1–16" so the bands stay valid across difficulties with different
`startCore`; at Veteran's 20 they are the same numbers.)

### F.3 Acceptance

`npm run balance` green on 18 cells; perf spec green on all maps; `docs/BALANCE.md` table committed.

---

## Phase 3 — Integration and verification

1. P3-0 merged alone with full gate. Worktrees `p3/a-maps`, `p3/b-turrets`, `p3/c-enemies`, `p3/d-gauntlet`.
2. Merge order **A → B → C → D**, full unit suite after each. Expected conflicts: registry `index.ts` lines (each adds
   its own ids — resolve by keeping all), `unlocks.ts` data lines.
3. P3-E, then P3-F, each in its own worktree from updated `main`.
4. Gate (OVERVIEW §6) plus `npm run balance` (18 cells) and `npx playwright test perf.spec.ts`. Bundle: confirm still
   ≤ 400 KB target (content adds code, not assets).
5. Screenshots `docs/screenshots/phase3/` per map × orientation, 8-card bar on phones, each new enemy death frame.
6. `npm run deploy`; tag `phase-3`.
