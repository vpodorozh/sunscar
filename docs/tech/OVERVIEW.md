# SUNSCAR — Technical plan: overview

Author: technical lead. Date: 2027-01-01. Input: `docs/ROADMAP.md` (producer), `docs/DESIGN.md`, `docs/PLAN.md`,
`docs/MOBILE.md`, and the code at commit `8d48d4a`.
Audience: the integrator (who dispatches packages and merges them) and the implementing agents.

Phase files: [PHASE1.md](PHASE1.md) (detailed, ready to dispatch), [PHASE2.md](PHASE2.md), [PHASE3.md](PHASE3.md),
[PHASE4.md](PHASE4.md) (medium detail, refine right before dispatch, because code will have moved).

---

## 1. Where the code is today (what the plan builds on)

| Area | Fact that shapes the plan |
|---|---|
| Sim | Pure, deterministic, ~2 k lines in `src/sim`. `createGame(config)` → `step(s, 1/60)`; commands in `commands.ts`; events drained per frame. `purity.test.ts` bans `three`, `window`, `document`, `Math.random`, `Date`, `performance` in `src/sim/**` |
| Map | Module constants. `src/sim/data/map.ts` (`LANES`, `LANE_POINTS`, `PAD_POSITIONS`, `GROUND_LANES`…) and `src/sim/constants.ts` (`GATE`, `CORE`, `FORTRESS_MIN/MAX`, `CANNON_MUZZLE`, `PLAY_MIN/MAX`, `FINAL_WAVE`) are imported by 12 files in sim, render and ui. `bot.ts` hardcodes Scar pad ids in `BOT_BUILD_ORDER`. `render/camera.ts` hardcodes `PLAY_BOX` / `PLAY_HULL` |
| Entities | Closed unions in `sim/types.ts` and `Record<TurretType, …>` tables. Turret firing dispatches through a `switch (t.type)` in `sim/turrets.ts`; boss logic is Leviathan-only |
| App | `src/main.ts` (308 lines) wires everything by hand, including the pad colour sync. `src/app/game.ts` owns state, loop, bot and `UiState`; all commands go through `Game.wrap()` |
| UI | Plain DOM. `Hud` constructs everything, including `Menus` (start / pause / over in one file). One `styles.css` (434 lines) with commented sections |
| Persistence | `localStorage` key `sunscar.rotate-hint` only (in `menus.ts`) |
| Tests | 19 unit files incl. `balance.test.ts` (bot ~1 s per full run), `determinism.test.ts`, `purity.test.ts`. e2e: `smoke.spec.ts` (project `chromium`, `testMatch` is that one file) and `mobile.spec.ts` (4 phone projects). All e2e drive the game through `window.__game` write methods |
| Build | Single chunk, 791 KB raw, ~212 KB gzip JS + 25 KB CSS. `scripts/deploy.sh` pushes `dist/` to `gh-pages` |
| Already shipped by the mobile work | Pause on `visibilitychange` / `pagehide`, lazy `AudioContext` (created on first gesture), device tiers, manifest and icons |

---

## 2. Architecture changes across all phases

Every arrow below is a one-way dependency. Nothing in `src/sim` imports from `src/app`, `src/ui`, `src/render`.

```
                 ┌────────────── src/app ──────────────────────────────────────────────┐
  URL params ──▶ │ params.ts ─▶ runConfig (map, length, difficulty, mutators, perks,   │
                 │              seed, opening, daily) ─▶ Game.setNextRunConfig()        │
                 │ storage.ts (safe localStorage) ◀── profile.ts (versioned slices)     │
                 │ bus.ts (typed AppEvent bus) ─▶ telemetry sinks, feats, portal, share │
                 │ features/*.ts (auto-registered via import.meta.glob)                 │
                 └───────────────┬──────────────────────────────────────────────────────┘
                                 │ GameConfig (plain data)       ▲ GameEvent[] + GameState
                 ┌───────────────▼─────────── src/sim (pure) ────┴──────────────────────┐
                 │ createGame(config) → s.mods (RunMods, plain data) + mapOf(s) (MapDef) │
                 │ registries: maps/, turret kinds/, enemy kinds/, bosses/, boons/       │
                 │ score.ts · serialize.ts · replay.ts · mapgen.ts                       │
                 └──────────────────────────────────────────────────────────────────────┘
```

### 2.1 New modules and when they arrive

| Module | Phase / package | Purpose |
|---|---|---|
| `src/app/storage.ts` | P1-0 | `safeGet/safeSet/safeRemove`, try/catch around every call, in-memory fallback map, `storageAvailable` flag |
| `src/app/profile.ts` | P1-0 | One JSON doc `sunscar.profile.v1`. **Slice registry**: `defineSlice({ key, version, defaults, migrate })` returns a typed handle with `get()`, `update(fn)`, `subscribe(fn)`. Each feature owns its slice, so no two packages edit one schema block. Debounced save, corrupt-doc reset, export/import code, reset-all |
| `src/app/bus.ts` | P1-0 | Typed app event bus (`AppEvent` union). The telemetry stream of item 1.7 *is* this bus; feats, portal adapter, share and counters subscribe to it |
| `src/app/settings.ts` | P1-0 (shape), P1-C (UI + wiring) | Settings slice and a `SettingsStore` with change subscription |
| `src/app/features.ts` + `src/app/features/*.ts` | P1-0 | Feature registry. Every feature file default-exports `{ id, order, init(ctx) }` and is picked up by `import.meta.glob('./features/*.ts', { eager: true })`. **Packages add features without touching `main.ts`** |
| `src/ui/screens/{start,pause,over}.ts` | P1-0 | `menus.ts` split per screen, each exposing named **slots** (`screens.start.slot('resume')`) that features mount into |
| `src/render/padStates.ts` | P1-0 | `syncPads` moved out of `main.ts`; adds `setHint(padId)` for onboarding |
| `src/sim/score.ts`, `src/sim/data/score.ts` | P1-A | Deterministic score + grade |
| `src/sim/serialize.ts` | P1-A | `serialize(s)` / `deserialize(json)` with version; round-trip determinism test |
| `src/sim/data/opening.ts` | P1-B | First-run opening preset, entered only via `GameConfig.opening` |
| `src/app/telemetry.ts` | P1-D | Counter sink (profile slice) + `ExternalSink` interface (no-op default) |
| `src/sim/data/maps/*.ts`, `src/sim/map.ts` | P2-A | `MapDef` as data; `mapOf(s)` resolves from `s.config.map` with cached compiled paths |
| `src/sim/mods.ts` | P2-A (identity), P2-B/P2-C (fill) | `RunMods`: one plain-data object in `GameState` built from difficulty + length + mutators + perks (and later boons). Every rule multiplier the sim reads lives here |
| `src/sim/data/{modes,mutators,perks,feats}.ts` | P2-B, P2-C | Data tables |
| `src/app/rotation.ts` | P2-D (daily), P4-D (weekly) | Pure UTC date → run config |
| `src/app/runCode.ts`, `src/app/share.ts` | P2-D | `?c=` compact run code; Web Share / clipboard |
| registries `src/sim/data/{turrets,enemies,waves}/*`, `src/sim/kinds/{turrets,enemies,projectiles}/*`, `src/sim/bosses/*`, `src/render/models/*`, `src/fx/kinds/*`, `src/audio/kinds/*`, `src/ui/icons/*` | P3-0 | One file per entity so content packages do not share tables |
| `src/sim/boons.ts` | P3-D | Boon draft; writes into `s.mods` |
| `src/app/portal/*` | P4-0 (types), P4-A | Portal adapter (`none` / `crazygames` / `poki`) selected by Vite mode |
| `public/sw.js`, `src/app/pwa.ts` | P4-B | Service worker, Pages build only |
| `src/sim/replay.ts` | P4-C | Command log record / playback / verify |
| `src/ui/i18n.ts`, `src/ui/locales/*` | P4-E | String tables |
| `src/sim/mapgen.ts` | P4-F (stretch) | Seeded `MapDef` generator |

### 2.2 Shared contracts introduced early (so later work does not collide)

These are fixed now. A package that needs to change one stops and reports instead of editing.

**C-1 Feature registry (P1-0).**

```ts
// src/app/features.ts
export interface AppContext {
  game: Game; bus: AppBus; profile: Profile; settings: SettingsStore; params: Params; device: DeviceInfo;
  audio: AudioSystem; juice: Juice; trauma: Trauma; hitstop: HitStop; gfx: Gfx; rig: CameraRig; pads: PadStates;
  screens: Screens; hud: Hud; hudRoot: HTMLElement; overlay: HTMLElement;
  onFrame(cb: (realDt: number) => void): void;                              // after hud.update
  onSimEvents(cb: (events: readonly GameEvent[], s: GameState) => void): void; // once per frame, after juice/hud
}
export interface Feature { id: string; order?: number; init(ctx: AppContext): void }
```

`main.ts` calls `initFeatures(ctx)` exactly once, after the `Hud` is built and before `requestAnimationFrame(frame)`.
A feature file is `src/app/features/<id>.ts` with `export default { id, init } satisfies Feature`. No list file.

**C-2 Screens and slots (P1-0).** Slot ids are fixed for the whole roadmap:

| Screen | Slots, top to bottom | Filled by |
|---|---|---|
| start | `resume` (above START), `modes` (below title), `daily`, `meta` (Arsenal / settings buttons), `footer` | P1-A, P2-B, P2-D, P2-C + P1-C, P4-B |
| pause | `settings`, `footer` | P1-C, P1-0 (profile export/import/reset) |
| over | `score` (above stats), `rewards` (medal, Cores, feats), `share` (next to RETRY, never before it) | P1-A, P2-B + P2-C, P2-D |

Empty slots collapse (CSS `:empty { display:none }`). RETRY stays the first focusable button on the over screen
(guardrail 1).

**C-3 Profile slices (P1-0).** Keys are reserved now so nobody invents overlapping ones:
`flags` (P1-0), `settings` (P1-0/C), `bests` (P1-A), `run` (P1-A autosave), `counters` (P1-D),
`coach` (P1-B), `medals` (P2-B), `lastRun` (P2-B, remembered select strip), `arsenal`, `feats` (P2-C),
`daily` (P2-D), `rivals` (P4-C), `rotation` (P4-D), `pwa` (P4-B), `locale` (P4-E).
Each slice carries its own `version` and `migrate(old, fromVersion)`, unit-tested.

**C-4 App bus events (P1-0, appended only by each phase's step 0).**

```ts
export type AppEvent =
  | { e: 'app_boot'; firstVisit: boolean }
  | { e: 'run_start'; config: GameConfig; resumed: boolean }
  | { e: 'first_shot' }                       // first 'fire' or 'cannonFire' sim event of a run
  | { e: 'wave_clear'; wave: number }
  | { e: 'run_end'; won: boolean; state: Readonly<GameState> } // consumers compute score themselves
  | { e: 'retry' }
  | { e: 'setting_changed'; key: string }
  | { e: 'share'; via: 'native' | 'clipboard' }
  | { e: 'screen'; id: string };
// P2-A appends: medal_awarded, feat_unlocked, cores_changed, daily_complete, unlock
// P4-0 appends: gameplay_start, gameplay_stop, happy_moment (portal-facing)
```

**C-5 Run configuration enters the sim only through `GameConfig` (all phases).** Fields arrive in step-0 packages:
P1-0 adds `opening?: 'firstRun'`; P2-A adds `map?`, `length?`, `difficulty?`, `mutators?`, `perks?`. Defaults
(`scar`, `siege`, `veteran`, none, none) reproduce today's game byte-for-byte. The UI default run (Skirmish) is an
app-layer choice, not a sim default.

**C-6 `RunMods` (P2-A).** Every rule number that difficulty, mutators, perks or boons can change is read from
`s.mods` at a hook point that P2-A installs with identity values. Later packages fill the *builders*
(`applyDifficulty`, `applyMutators`, `applyPerks`, `applyBoon`), never the hook sites. Field list: PHASE2.md §A.3.

**C-7 Entity registries (P3-0).** New turrets, enemies, bosses and maps are added as new files plus one line in a
registry index that the step-0 package pre-fills with the new ids (stubbed, `available: false`). Content packages flip
their own stub. As built (PHASE3 §P3-0 deviations): sim data in `src/sim/data/{turrets,enemies,waves}/<id>.ts`, sim
behaviour in `src/sim/kinds/{turrets,enemies,projectiles}/<id>.ts` and `src/sim/bosses/<id>.ts`; presentation in
`src/render/models/*`, `src/fx/kinds/*`, `src/audio/kinds/*`, `src/ui/icons/*` (override-first). The second boss is the
Sand Colossus, id `colossus`.

**C-8 Debug hook split (P1-0).** `window.__game` read methods (`ready`, `errors`, `getState`, `perf`,
`padScreenPos`, `worldToScreen`, `device`, `camera`, new `telemetry()`, new `profile()`) are always present.
Write methods (`start`, `advance`, `placeTurret`, …) exist only with `?test` or `?debug` (portal hygiene, item 1.6).
All e2e boot URLs carry `&test`.

### 2.3 Cross-cutting technical decisions

1. **Time and dates stay in `src/app`.** The sim receives integers (seed, date-derived indexes) via `GameConfig`.
2. **Wall-clock data in the profile** (`savedAt`, `lastPlayed`) uses `Date.now()` in `src/app` only.
3. **No new runtime dependencies.** Compression for run codes and replays uses `CompressionStream('deflate-raw')`
   (Safari 16.4+, Chrome 80+, Node 18+) with an uncompressed fallback prefix. Hashing uses a hand-written FNV-1a.
4. **CSS per module.** A new UI module imports its own stylesheet (`import './css/settings.css'`) next to the TS file.
   `src/ui/styles.css` is edited only in the sections a phase file assigns to a package.
5. **Strings.** Every new UI module keeps its user-facing strings in a top-of-file `const S = { … } as const`. 4.6
   later moves these into locale tables mechanically.
6. **Bundle budget.** `scripts/size-report.mjs` (P1-D) runs after `vite build`; the target is the initial download
   (index.html assets + static imports + one locale); on-demand chunks (music, replay worker) are listed apart. Fails above 600 KB gzip (JS+CSS),
   warns above 400 KB. Current (1.2.0): ~373 KB initial, ~39 KB on demand.
7. **Balance runs outside `npm test` from phase 3.** `npm test` keeps a fast subset (seeds 1–3, Veteran, every map);
   `npm run balance` runs the full matrix (PHASE3.md).
8. **Golden run fixture.** P1-0 records `tests/unit/fixtures/golden-scar.json` (greedy bot, seeds 1–30: phase, wave,
   coreHp, money, kills, leaks, tick, rngState) on today's `main`. `golden.test.ts` runs seeds 1–10 by default and all
   30 with `GOLDEN_ALL=1`. It must stay green until a package explicitly re-baselines it (balance passes only) with the
   reason in the commit message.

---

## 3. Conventions for every package

**Worktrees and branches.** Integrator runs, per package:
`git worktree add ../sunscar-wt/p<N>-<x> -b p<N>/<x>-<slug> main` (after the phase's step 0 is merged into `main`).
Agents work only inside their worktree, commit there, and do not push or merge. The integrator merges in the order
listed in the phase file with `git merge --no-ff`.

**File ownership.** Each package lists files it OWNS (create/modify freely) and files it may TOUCH (exact, tiny,
prescribed edits only). Anything else is read-only. If a package needs to change a file it does not own, it writes
the need into its final report instead of editing.

**Tests every package must add.**
- Unit tests for every new pure module (`tests/unit/<module>.test.ts`). Persisted shapes: migration from every older
  version, corrupt input, blocked storage.
- e2e in a **new** spec file named after the package (`tests/e2e/p1-a-resume.spec.ts`), using the shared `boot()`
  helper from `tests/e2e/helpers.ts` (P1-0) which always adds `&mute&nofx&test`. Existing spec files are edited only by
  their owning package.
- **No balance numbers in tests.** Read values from `src/sim/data/*` or assert relations (monotonic, greater than,
  within the band table). Band tables live in one file (`tests/balance/bands.ts` from phase 3; `balance.test.ts`
  before that).
- Sim changes: `determinism.test.ts`, `purity.test.ts` and `golden.test.ts` stay green.

**Definition of done for a package (agent runs all of these in its worktree):**
`npm run typecheck` · `npm test` · `npm run build` · `npx playwright test <own spec> smoke.spec.ts` and, if it touched
UI, `npx playwright test mobile.spec.ts`. Then a final report: what changed, files touched outside OWNS (should be
none), new `data-testid`s, anything left undone.

**UI work.** Per the owner's global instructions, any package with UI tasks runs `npx ui-skills start`,
`npx ui-skills categories`, then `list`/`get` the smallest relevant skill before editing UI code.

**Guardrails checked at review.** One click from load to countdown; one input from defeat to countdown; every new
screen reachable and dismissible by touch, mouse and keyboard; no new screen between defeat and RETRY; no lore text.

**Models.** `opus` for sim architecture, refactors, rendering, determinism-sensitive work; `sonnet` for UI, data
content, tests, tooling. Stated per package.

---

## 4. Phase sequence

```
P1  [P1-0 Foundations] ─▶ { P1-A Score+Resume | P1-B Onboarding | P1-C Settings+A11y | P1-D Boot+Telemetry } ─▶ verify+deploy
P2  [P2-A Map-as-data + contracts] ─▶ { P2-B Modes+Mutators+Medals | P2-C Arsenal+Feats | P2-D Daily+Share } ─▶ verify+deploy
P3  [P3-0 Registries + harness skeleton] ─▶ { P3-A Maps | P3-B Turrets | P3-C Enemies | P3-D Gauntlet }
        ─▶ [P3-E Sand Colossus] ─▶ [P3-F Balance matrix + perf sweep] ─▶ verify+deploy
P4  [P4-0 Portal contract, 1 h] ─▶ { P4-A Portal | P4-B PWA+Discoverability | P4-C Replays+Rivals | P4-D Operations }
        ─▶ [P4-E Localisation] ─▶ [P4-F Shifting Sands, stretch] ─▶ verify+deploy
```

Bracketed steps are sequential, braces run in parallel. Each phase ends shippable and deployed.

---

## 5. Changes to the roadmap (technical), with rationale

Producer's intent is kept in every case.

| # | Change | Kind | Rationale |
|---|---|---|---|
| 1 | **1.1 Profile lands whole inside P1-0**, together with the app bus (the core of 1.7), the feature registry, the `menus.ts` split with slots, `padStates.ts`, the `?test` gate and the golden fixture | reorder | Every other Phase 1 item writes to the profile, mounts UI on the start/over screens or needs `main.ts`. Doing these first is what lets four packages run in parallel with almost no shared files |
| 2 | **1.6 "lazy-create post-processing after first input" is cut** | cut | The start screen renders the live scene behind it, so post-processing is needed from frame one; deferring it causes a visible pop and the shader compile cost is paid either way. Audio is already lazy (mobile work) |
| 3 | **1.6 "pause on visibilitychange" is already done** (MOBILE §A6). Only iframe-blur pause remains | scope trim | Avoid duplicate work |
| 4 | **1.6 debug gating is done as `?test`/`?debug`** rather than a build flag | decision | e2e runs against the production build; a URL gate keeps one artefact |
| 5 | **2.1 carries all phase 2 sim contracts** (`GameConfig` fields, `RunMods` with identity hook sites, per-wave outcome log, id unions for difficulties/mutators/perks) | reorder | 2.2, 2.3, 2.5, 2.6, 2.7 then run in parallel without editing the same sim files. The golden fixture proves the refactor is behaviour-neutral |
| 6 | **2.2 + 2.5 one package; 2.3 + 2.4 one package; 2.6 + 2.7 one package** | merge | Matches the producer's pairing; 2.6 and 2.7 share `runCode`, params and the over screen |
| 7 | **2.6 is built as `src/app/rotation.ts` with epoch-versioned rules** | decision | 4.5 extends it instead of renaming; adding maps in phase 3 must not change the config of past dailies (pinned tests per epoch) |
| 8 | **2.7 image card deferred** to 4.4 as optional | defer | Needs a render-to-blob path that fights the quality ladder on mobile; the text block and link carry the feature |
| 9 | **Phase 3 gets a prep package (P3-0)**: per-entity registries, hook points for enemy/turret/boss behaviours, bot split with per-map plans and per-turret roles, build bar that fits 8 cards, balance harness v2 skeleton | reorder | The producer's "recommended" half-size prep. Without it six content packages collide in `types.ts`, `turrets.ts`, `bot.ts`, `builders.ts`, `sfx.ts`, `icons.ts`, `hud.ts` |
| 10 | **Phase 3 content runs as four packages**: both maps in one, both turrets in one, all four enemies in one, Gauntlet (3.5) in parallel with them | merge | Keeps to four concurrent agents; each pair shares its render/audio modules anyway. 3.5 can run alongside because boons act through `RunMods` and the hook sites P3-0 installs |
| 11 | **3.4 Sand Colossus after the content wave**, then the **3.6 matrix and tuning last** | reorder | The Colossus is the finale of maps that do not exist until P3-A lands; tuning must see every new entity |
| 12 | **Balance matrix moves out of `npm test`** into `npm run balance` (~180 bot runs) | decision | Keeps the unit suite under a minute; the integrator runs the matrix at each phase gate |
| 13 | **3.6 "Scorched greedy bot loses between 60% and 95% of the run"** interpreted as: on Scorched, the greedy bot loses in ≥ 8/10 seeds and its defeat wave lies between 60% and 95% of the run length | clarification | The sentence is ambiguous; this reading keeps Scorched hard but not hopeless |
| 14 | **4.3 verification is same-engine exact; cross-engine mismatch shows "UNVERIFIED", never "FAKE"** | decision | `Math.sin/cos/atan2/pow` may differ in the last bit between V8 and JavaScriptCore; P4-C adds a WebKit spot check and, if it diverges, a contingency to route sim trig through deterministic polynomials in `sim/math.ts` |
| 15 | **4.6 is prepared from phase 1** (per-module `S` string constants) | reorder-lite | Makes the final extraction mechanical |
| 16 | **No other cuts.** The producer's cut line (4.7, 4.6, 3.4, 4.3, 4.5, 3.5, 2.4, 1.5, 4.2, 2.5, 1.7) stands. 1.7's bus is no longer cuttable (it is infrastructure in P1-0); its sinks and `?stats` overlay are | — | — |

### 5.1 Open design numbers — where they are fixed

| Number set | Fixed in | Copied into `docs/DESIGN.md` by |
|---|---|---|
| Score formula and grades (1.2) | PHASE1.md §A.2 | P1-A (new §16) |
| Difficulty multipliers, Skirmish length (2.2), mutator effects (2.5) | PHASE2.md §B.2 | P2-B (§17) |
| Perk list, Core prices and earn rates (2.3) | PHASE2.md §C.2 | P2-C (§18) |
| Balance bands (3.6) | PHASE3.md §F.2 | P3-F (`docs/BALANCE.md` §8) |

Numbers are starting values; packages may tune them only to satisfy the band tests, and must update the DESIGN table
in the same commit.

---

## 6. Per-phase integration and verification (template; each phase file adds specifics)

Run by the integrator on `main` after the last merge of the phase:

1. `npm ci` · `npm run typecheck` · `npm test` (includes golden seeds 1–10) · `GOLDEN_ALL=1 npx vitest run tests/unit/golden.test.ts`.
2. `npm run build` — size report must pass (≤ 600 KB gzip hard, target ≤ 400 KB).
3. `npx playwright test` — all projects: `chromium`, `portal-sizes` (from P1-D), four phone projects.
4. Balance: phase 1–2 `npx vitest run tests/unit/balance.test.ts`; phase 3+ `npm run balance` and paste the table
   into `docs/BALANCE.md`.
5. Screenshot review: `npx playwright test --project=portal-sizes --grep @shots` writes
   `docs/screenshots/phase<N>/*.png`; the integrator opens them and checks for clipped or overlapping HUD at 640×360,
   800×450 and phones in both orientations.
6. Manual smoke in `npm run preview`: first visit (cleared storage) → one click → countdown → shoot; lose → RETRY in one input.
7. `npm run deploy`. Tag `phase-<N>` locally (no push unless the owner asks).
