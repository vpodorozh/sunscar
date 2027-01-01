# Phase 1 — Hold: technical plan

Roadmap items: 1.1 Profile, 1.2 Score, 1.3 Settings/accessibility, 1.4 Onboarding, 1.5 Autosave/resume,
1.6 Boot/portal hygiene, 1.7 Telemetry-lite. Conventions, contracts C-1…C-8 and roadmap changes: [OVERVIEW.md](OVERVIEW.md).

Exit criteria (roadmap): close the tab mid-run and continue; a first-time player fires inside 12 s; shake 0% and
reduced motion give a playable, readable game; all tier-A gates pass.

```
P1-0 Foundations (opus, sequential) ──merge──▶ main
   ├─ P1-D Boot, hygiene, telemetry   (sonnet)  merge 1st
   ├─ P1-C Settings + accessibility   (sonnet)  merge 2nd
   ├─ P1-A Score + autosave/resume    (opus)    merge 3rd
   └─ P1-B Onboarding by play         (opus)    merge 4th
                                              ──▶ Integration & verification ──▶ npm run deploy
```

Why this order: D changes build/config files everybody rebases onto trivially; C changes input and fx that the
onboarding e2e relies on; A adds the CONTINUE slot and the score the onboarding flow ends on; B goes last so its
first-run e2e runs against the final start screen.

---

## P1-0 — Foundations (opus, sequential, must merge before anything else)

**Goal.** Land the profile service (all of 1.1), the app bus (core of 1.7), the feature registry, the screen split with
slots, the `?test` gate, the golden fixture, and the Phase 1 sim type reservations. After this, packages A–D touch
almost no shared file.

**Roadmap items.** 1.1 (complete), 1.7 (bus only), parts of 1.6 (debug gating).

### OWNS

| File | Action |
|---|---|
| `src/app/storage.ts` | new |
| `src/app/profile.ts` | new |
| `src/app/bus.ts` | new |
| `src/app/settings.ts` | new (slice shape, defaults, store; no UI, no wiring into fx/audio) |
| `src/app/features.ts` | new |
| `src/app/features/profile-io.ts` | new (export/import/reset UI inside the pause screen `footer` slot — minimal buttons) |
| `src/ui/screens/start.ts`, `pause.ts`, `over.ts`, `index.ts` | new (content moved from `menus.ts`) |
| `src/ui/screens/legend.ts` | new: the `CONTROLS` table and `legends()` render function moved out of `menus.ts` (P1-C later edits the table, P1-B the start-screen rendering) |
| `src/ui/menus.ts` | reduce to `export { Screens as Menus } from './screens'` re-export, or delete and fix the one import in `hud.ts` |
| `src/ui/css/screens.css` | new: slot layout rules (`.slot:empty{display:none}` etc.) |
| `src/render/padStates.ts` | new (moved `syncPads` from `main.ts`, plus `setHint(padId \| null)`) |
| `src/app/game.ts` | modify (see tasks) |
| `src/app/debugHook.ts` | modify (read/write split, `telemetry()`, `profile()`) |
| `src/app/params.ts` | modify (add `test: boolean`) |
| `src/main.ts` | modify (see tasks) |
| `src/sim/types.ts` | modify: `GameConfig.opening?: 'firstRun'`; `GameStats` add `earlyBonus: number`, `wavesCleared: number` |
| `src/sim/state.ts` | modify: zero-init the two new stats |
| `src/sim/commands.ts` | modify: `callNextWave` adds the bonus to `s.stats.earlyBonus` |
| `src/sim/waves.ts` | modify: `checkWaveClears` increments `s.stats.wavesCleared` |
| `tests/e2e/helpers.ts` | new: shared `boot(page, query)` that appends `&mute&nofx&test` and collects errors |
| `tests/e2e/smoke.spec.ts`, `tests/e2e/mobile.spec.ts` | modify: use `helpers.ts` boot (adds `&test`) |
| `playwright.config.ts` | modify: `chromium` project `testMatch: /^(?!mobile|portal).*\.spec\.ts$/` |
| `tests/unit/profile.test.ts`, `storage.test.ts`, `bus.test.ts`, `settings.test.ts`, `golden.test.ts`, `serializeStats.test.ts` (stats fields) | new |
| `tests/unit/fixtures/golden-scar.json` | new (generated on current `main` **before** any sim edit) |
| `tests/unit/params.test.ts` | modify (add `test`) |

### Interfaces provided

```ts
// storage.ts
export const storageAvailable: boolean;
export function safeGet(key: string): string | null;
export function safeSet(key: string, value: string): boolean;   // false when blocked/quota; value kept in memory
export function safeRemove(key: string): void;

// profile.ts
export const PROFILE_KEY = 'sunscar.profile.v1';
export interface SliceDef<T> { key: SliceKey; version: number; defaults: () => T; migrate?: (old: unknown, from: number) => T }
export interface Slice<T> { get(): Readonly<T>; update(fn: (draft: T) => void): void; replace(v: T): void; subscribe(fn: (v: Readonly<T>) => void): () => void }
export type SliceKey = 'flags' | 'settings' | 'bests' | 'run' | 'counters' | 'coach' | 'medals' | 'lastRun'
  | 'arsenal' | 'feats' | 'daily' | 'rivals' | 'rotation' | 'pwa' | 'locale';
export interface Profile {
  defineSlice<T>(def: SliceDef<T>): Slice<T>;
  exportCode(): string;                 // 'SSC1.' + base64url(JSON) + '.' + fnv1a checksum (hex)
  importCode(code: string): { ok: true } | { ok: false; reason: 'format' | 'checksum' | 'version' };
  resetAll(): void;                     // keeps nothing; reloads slices from defaults and notifies subscribers
  readonly persistent: boolean;         // false → UI shows "progress is not saved on this device"
  flush(): void;                        // synchronous save (called on pagehide)
}
export const profile: Profile;          // module singleton
// Document shape on disk: { v: 1, slices: { [key]: { v: number, d: unknown } } }
// Unknown slice keys are preserved untouched (forward compatibility when an older build loads a newer doc).

// flags slice (owned by P1-0)
interface Flags { firstVisit: boolean; firstRunDone: boolean; rotateHintSeen: boolean }
// migration: on first load, if legacy key 'sunscar.rotate-hint' === '1' → rotateHintSeen = true, then remove legacy key

// bus.ts
export type AppEvent = /* OVERVIEW C-4 */;
export interface AppBus { emit(e: AppEvent): void; on<K extends AppEvent['e']>(k: K | '*', fn: (e: Extract<AppEvent, { e: K }>) => void): () => void; recent(): readonly AppEvent[] /* ring buffer 200 */ }
export const bus: AppBus;

// settings.ts
export interface Settings {
  master: number; music: number; sfx: number;        // 0..1
  shake: number;                                      // 0..1
  flash: 'full' | 'reduced';
  hitstop: boolean; damageNumbers: boolean;
  quality: 'auto' | 'desktop' | 'mobile-high' | 'mobile-low';   // applied on next load
  speed: 1 | 2;                                       // default game speed at run start
}
export interface SettingsStore { get(): Readonly<Settings>; set<K extends keyof Settings>(k: K, v: Settings[K]): void; subscribe(fn: (s: Readonly<Settings>, key: keyof Settings | null) => void): () => void }
export function createSettings(profile: Profile, prefersReducedMotion: boolean): SettingsStore;
// defaults: all volumes 1, shake 1, flash full, hitstop true, numbers true, quality auto, speed 1.
// When the slice is created for the first time and prefersReducedMotion: shake 0, flash 'reduced', hitstop false.

// game.ts additions
class Game {
  setNextRunConfig(patch: Partial<GameConfig>): void;   // merged into configFor() on the next restart()/newRun()
  newRun(patch?: Partial<GameConfig>, autoStart?: boolean): void;   // restart with a config patch; emits 'retry' only from restart()
  replaceState(s: GameState): void;                     // resume path; resets loop, ui, calls onRestart, emits run_start{resumed:true}
}
// Game emits on the bus: run_start (in start()), first_shot (in frame(), once per run), wave_clear (from events),
// run_end (on 'gameOver' event), retry (in restart()).

// padStates.ts
export class PadStates { constructor(world: World, game: Game); sync(time: number): void; setHint(padId: number | null): void }

// screens
export interface ScreenHandle { root: HTMLElement; slot(id: string): HTMLElement }
export interface Screens { start: ScreenHandle; pause: ScreenHandle; over: ScreenHandle; update(): void }
```

### Tasks

1. **Golden fixture first.** On untouched `main`, write `tests/unit/golden.test.ts` with a `record` mode
   (`GOLDEN_RECORD=1`) that runs `runBot({ seed })` for seeds 1–30 and writes
   `{ seed, phase, wave, coreHp, money, kills, leaks, tick, rngState }[]` to `fixtures/golden-scar.json`. Record, commit
   the fixture in the package's first commit. Default mode compares seeds 1–10; `GOLDEN_ALL=1` all 30.
2. `storage.ts`, `profile.ts` as specified. Debounce saves 250 ms; `flush()` on `pagehide` and `visibilitychange`
   hidden. Corrupt JSON or wrong top-level shape → keep a copy under `sunscar.profile.corrupt` (single slot), start
   fresh, set `bus` event `{ e: 'screen', id: 'profile-reset' }` (no UI beyond a console.warn). Per-slice migrate
   errors reset only that slice.
3. `bus.ts` and `settings.ts` as specified (settings store is a thin typed wrapper on the `settings` slice).
4. `features.ts`: `initFeatures(ctx)` loads `import.meta.glob('./features/*.ts', { eager: true })`, sorts by
   `order ?? 100` then id, calls `init(ctx)` inside try/catch (a broken feature logs to `__game.errors`, never kills
   boot). Exposes `ctx.onFrame` / `ctx.onSimEvents` lists. Vitest: the glob works under Vite's transform; test with a
   fixture directory is not required — test `initFeatures` ordering with an injected module map
   (`initFeatures(ctx, modules?)`).
5. Split `menus.ts` into `src/ui/screens/*` with identical DOM, classes and `data-testid`s (the existing e2e is the
   proof). Add slot containers per OVERVIEW C-2 (`<div class="slot" data-slot="resume">`). The rotate hint reads and
   writes `flags.rotateHintSeen` instead of raw `localStorage`.
6. Move `syncPads` and its module state from `main.ts` into `PadStates`. `setHint(id)` makes that pad's rim pulse cyan
   at 2 Hz regardless of armed state (used by P1-B).
7. `Game` changes above. `first_shot` fires on the first `fire` or `cannonFire` event after `run_start`.
   `run_end` fires once per run when a `gameOver` event passes through `frame()` **or** `advance()`
   (e2e uses `advance`) — record a flag on the Game, not in sim state.
8. `params.ts`: `test` flag. `debugHook.ts`: always install read methods; attach write methods only if
   `params.test || params.debug`. Add `telemetry(): AppEvent[]` (bus.recent) and `profile(): unknown`
   (parsed doc, read-only copy). Keep `window.__quality` / `__rig` only under the same gate.
9. `main.ts` edits, all in this package:
   - after `const params = …`: `const settings = createSettings(profile, matchMedia('(prefers-reduced-motion: reduce)').matches);`
   - device detection: `quality: params.quality ?? (settings.get().quality === 'auto' ? null : settings.get().quality)`
   - replace `syncPads(time)` and its helpers with `const pads = new PadStates(world, game)` / `pads.sync(time)`
   - after `game.onRestart = …` block: build `ctx` and call `initFeatures(ctx)`; in `frame()` call the
     `onSimEvents` list right after `audio.handle(...)` and the `onFrame` list right after `hud.update(...)`.
   - Mark these three places with `// ── features: <name> ──` comments. **No other package edits `main.ts` in phase 1.**
10. `features/profile-io.ts` (order 900): in the pause `footer` slot, three small ghost buttons EXPORT / IMPORT / RESET
    (`data-testid`: `profile-export`, `profile-import`, `profile-reset`). Export copies the code to the clipboard and
    shows it in a read-only `<textarea>`; Import opens a `<textarea>` + APPLY; Reset asks for a second tap within 3 s.
    Shows "Progress is not saved on this device" when `!profile.persistent`.
11. Sim: the two stats fields and their increments. Determinism and golden stay green (stats are not in the golden).
12. e2e plumbing: `tests/e2e/helpers.ts`, convert both existing specs, widen the `chromium` `testMatch`.

### Tests

- `storage.test.ts`: works with a throwing `localStorage` stub (memory fallback, `storageAvailable=false`).
- `profile.test.ts`: round trip; slice isolation; slice migrate from v1→v2 fixture; unknown slice preserved; corrupt
  JSON → fresh doc and corrupt copy; legacy rotate-hint migration; export → import equality; bad checksum rejected;
  `resetAll` notifies subscribers.
- `bus.test.ts`: typed `on`, `'*'`, unsubscribe, ring buffer cap.
- `settings.test.ts`: defaults; reduced-motion defaults only on first creation; subscription fires with key.
- `golden.test.ts` as above. `params.test.ts`: `test` flag.
- e2e: existing smoke + mobile pass unchanged apart from the helper. New `tests/e2e/p1-0-profile.spec.ts`: write
  methods absent without `&test` (`window.__game.placeTurret === undefined`); export → reset → import restores
  `rotateHintSeen`.

### Acceptance

All existing tests green; golden identical; `main.ts` contains the three feature markers; `menus.ts` content now lives
in `screens/`; no `localStorage` access outside `storage.ts` (grep check added to `purity.test.ts`-style test
`tests/unit/storage-usage.test.ts` scanning `src/**` except `storage.ts`).

### P1-0 deviations (as landed — parallel packages read this)

Everything above is implemented. The golden fixture was committed on its own first (untouched sim). Where the code
differs from or adds to the spec:

1. **Slot placement.** Start: kicker, title, `modes`, rule, `resume`, START, `daily`, `meta`, legends, rotate hint,
   `footer`. Pause: title, rule, RESUME/RESTART, `settings`, legends, seed, `footer`. Over: kicker, title, rule,
   `score`, stats grid, button row [CONTINUE·ENDLESS, RETRY, `share`], `rewards` — `rewards` sits *below* the row so no
   slot content precedes RETRY in focus order. Slot nodes: `<div class="slot" data-screen="start" data-slot="resume">`.
2. **Screens API.** `menus.ts` is deleted; `Hud` exposes `readonly screens: Screens` (`ctx.screens`). Each handle is
   typed: `screens.start.slot('resume' | 'modes' | 'daily' | 'meta' | 'footer')`, `screens.pause.slot('settings' |
   'footer')`, `screens.over.slot('score' | 'rewards' | 'share')`; an unknown id throws. Over-screen stats grid is
   `OverScreen.renderStats()` (P1-A's block). Slot CSS: `src/ui/css/screens.css` (imported by `screens/index.ts`).
3. **Profile additions.** `createProfile(opts?)` factory (tests), `profile.snapshot()` (deep copy, used by
   `__game.profile()`), `defineFlags(p)`; the app singletons are `profile` and `flags` exported from `profile.ts`.
   `defineSlice` throws if a key is defined twice (define each slice once, inside your feature's `init`). A slice that
   is new or reset is written back on definition. A stored slice with a *newer* version than the code resets to
   defaults (unknown *keys* are still preserved). Checksum = FNV-1a of the base64url body, 8 hex chars.
4. **Settings.** Reduced-motion defaults are implemented as the slice's `defaults()`, so they apply on first creation
   and again after RESET; stored values always win. `subscribe` passes `key = null` on import/reset.
   `sanitizeSettings` fills invalid/missing fields.
5. **`AppContext.errors: string[]`** added (same array as `__game.errors`). `createFeatureHooks`, `collectFeatures`
   are exported. Feature modules must do nothing at module evaluation (unit tests import every feature in Node);
   a callback that throws is reported and unregistered.
6. **Game.** `new Game(params, bus = appBus)`. `setNextRunConfig(patch)` is **one-shot**: consumed by the next run
   creation; if the current run is still on the start screen it rebuilds that menu state immediately (same seed), so a
   patch set in a feature's `init` applies to the first START. A patch key set to `undefined` removes the field.
   `advance()` now passes every sim event to the bus (wave_clear / run_end fire under e2e `advance`). `run_start` is
   also emitted when the bot (`?autoplay`) starts a run. `run_end` is once per run: continuing into endless after a
   victory does **not** emit a second `run_end`. `replaceState` counts the run as already having fired (no
   `first_shot`).
7. **Debug hook.** Types split into `DebugReadHook` / `DebugWriteHook`; `window.__game` is declared as both for e2e
   convenience but the write half exists only with `?test`/`?debug`. `telemetry()` strips `run_end.state`.
   `app_boot` is emitted by `main.ts` right after `initFeatures`, then `flags.firstVisit` is cleared.
8. **Playwright.** The spec's `testMatch: /^(?!mobile|portal).*\.spec\.ts$/` never excludes anything (Playwright matches
   the absolute path); landed as `/(?:^|\/)(?!mobile|portal)[^/]*\.spec\.ts$/`.
9. **Profile IO UI.** Styles in `screens.css`. Its `<textarea>` stops keydown/keyup propagation because
   `input.ts` only ignores `HTMLInputElement` targets — **P1-C**: make the keyboard handler also skip `textarea`,
   `select` and contenteditable targets (settings panel controls).
10. **Extra test files.** `tests/unit/fakeStorage.ts` (MemoryStorage / ThrowingStorage for storage-backed tests),
    `features.test.ts`, `appBusGame.test.ts`. Node ≥ 25 prints a harmless `--localstorage-file` warning in vitest.

---

## P1-D — Boot, portal hygiene, telemetry (sonnet)

**Goal.** Something visible before JS parses, a size gate in the build, iframe-safe behaviour, portal iframe size
checks, and the telemetry sinks with a `?stats` overlay.

**Roadmap items.** 1.6 (minus the parts moved to P1-0 and the cut lazy post-processing — OVERVIEW §5 #2–4), 1.7 (sinks,
counters, overlay).

### OWNS

`index.html`, `vite.config.ts`, `package.json` (`scripts` only), `scripts/size-report.mjs` (new),
`src/app/telemetry.ts` (new), `src/app/features/telemetry.ts` (new), `src/app/features/embed.ts` (new),
`src/ui/statsOverlay.ts` + `src/ui/css/stats.css` (new), `playwright.config.ts` (add project), `tests/e2e/portal.spec.ts`
(new), `tests/unit/telemetry.test.ts`, `tests/unit/size-report.test.ts` (new), `README.md` (dev section only).

### TOUCHES

- `src/app/params.ts`: add `stats: boolean` (`?stats`) — one field + one line in `parseParams`, plus its test line in
  `tests/unit/params.test.ts`. Coordinate: P1-C touches nothing in `params.ts`; P1-A, P1-B add nothing.

### Interfaces

```ts
// telemetry.ts
export interface ExternalSink { name: string; send(e: AppEvent): void }   // portal SDK / analytics implement later (4.1)
export function addSink(s: ExternalSink): void;                          // default: none registered
export interface Counters {
  runs: number; wins: number; retries: number; secondsPlayed: number; daysPlayed: number;
  lastPlayedDay: string | null;   // 'YYYY-MM-DD' UTC, set in app layer
  firstShotMs: number[];          // last 10 click-to-first-shot durations
  funnel: 'boot' | 'start' | 'first_shot' | 'wave_clear' | 'run_end' | 'retry';   // furthest step ever reached
}
export function createCounterSink(profile: Profile, now: () => number): ExternalSink & { counters(): Readonly<Counters> };
```

### Tasks

1. `index.html`: inline critical CSS in `<head>` (background `#150f0b`, centred `SUNSCAR` wordmark + "loading" micro
   text in a `<div id="boot">` that `main.ts`'s first frame hides — do it from `features/embed.ts` via `ctx.onFrame`
   once, not in `main.ts`). `<noscript>` one-line fallback. `html, body { overscroll-behavior: none; }`. Do **not**
   add OG/meta tags (4.4 owns them).
2. `scripts/size-report.mjs`: after build, gzip every `dist/assets/*.{js,css}` with `node:zlib`, print a table, exit 1
   above 600 KB total gzip, warn above 400 KB. Export a pure `summarize(files)` for the unit test.
   `package.json`: `"build": "tsc --noEmit && vite build && node scripts/size-report.mjs"`, add `"size": "node scripts/size-report.mjs"`.
3. `vite.config.ts`: `build.modulePreload: { polyfill: false }`; keep `base: './'`; `define: { __BUILD_ID__: JSON.stringify(<git short sha or Date>) }`
   for later phases (declare it in `src/vite-env.d.ts`, create that file).
4. `features/embed.ts`: detect `window.self !== window.top`; when embedded: pause on `window` `blur` (same rule as
   `pauseForBackground` — only in `playing`/`countdown`, not with `?autoplay`), `preventDefault` on `keydown` for
   Space and arrow keys **only when the event target is not an input** (stops host-page scroll), `preventDefault` on
   `wheel` over `#overlay`. Always: hide `#boot` on first frame.
5. `telemetry.ts` + `features/telemetry.ts`: subscribe `bus.on('*')`, forward to the counter sink and to registered
   external sinks. `secondsPlayed` accumulates `realDt` while a run is in `playing`/`countdown` and not paused
   (`ctx.onFrame`). `daysPlayed` increments when the UTC day differs from `lastPlayedDay`.
6. `?stats` overlay (`statsOverlay.ts`): fixed top-left panel (below HUD, `pointer-events:none`) listing counters and
   the last 20 bus events; `data-testid="stats-overlay"`.
7. `playwright.config.ts`: new project `portal-sizes` (`testMatch: 'portal.spec.ts'`, Desktop Chrome, SwiftShader
   launch options) and a `@shots` tag convention.
8. `tests/e2e/portal.spec.ts`: for viewports 640×360, 800×450, 836×470, 1031×580: boot, start, no document overflow,
   every `#hud button:visible` fully inside the viewport and non-overlapping with the other top-bar blocks
   (bounding-box intersection check), screenshot tagged `@shots` to `docs/screenshots/phase1/`. Also: zero non-local
   network requests during boot + 30 s of `advance` (`page.on('request')`); click-to-first-shot ≤ 12 s measured by
   clicking START then firing the cannon via a real mouse click on open ground, reading `first_shot` from
   `__game.telemetry()`. An iframe test: `page.setContent('<iframe src="/?test&mute&nofx" …>')`, press Space/arrow
   inside, host `scrollY` stays 0.

### Tests

`telemetry.test.ts` (counter updates per event, day rollover with injected `now`, funnel monotonic, external sink
receives everything); `size-report.test.ts` (`summarize` thresholds); portal e2e above.

### Acceptance

`npm run build` prints the size table and passes; portal project green; `?stats` shows counters that survive reload;
no scroll leakage in the iframe test.

---

## P1-C — Settings and accessibility (sonnet)

**Goal.** A settings panel from the pause screen (and start screen), settings applied live to fx, audio and input;
colour-independent cues; physical-key mapping.

**Roadmap item.** 1.3.

### OWNS

`src/ui/settings.ts` + `src/ui/css/settings.css` (new), `src/app/features/settings.ts` (new),
`src/app/input.ts` (keyboard section only: the `keydown`/`keyup` handlers and `updateInput` key polling),
`src/fx/damageNumbers.ts`, `src/fx/juice.ts` (only: `setFlashScale(k)`, `numbers.enabled` passthrough),
`src/fx/shake.ts` (no change expected; `scale` exists), `src/fx/hitstop.ts` (no change expected; `enabled` exists),
`src/audio/index.ts` + `src/audio/engine.ts` (bus volume API), `src/render/padStates.ts` (shape coding, after P1-0),
`src/render/overlays.ts` (range ring shape coding), `src/ui/wavePreview.ts`, `src/ui/icons.ts` (enemy glyphs only),
`src/ui/styles.css` sections `/* lane-entrance holograms */` and the wave-preview rules inside `/* top-centre: wave */`,
`src/ui/screens/legend.ts` **`CONTROLS` table only** (`P` documented as pause, `Esc` secondary).
Tests: `tests/unit/settings-apply.test.ts`, `tests/unit/keymap.test.ts`, `tests/e2e/p1-c-settings.spec.ts`.

### TOUCHES

- `src/ui/screens/pause.ts`: nothing — mount into the `settings` slot.
- `src/ui/screens/start.ts`: **do not edit.** The legend text (`CONTROLS` array) lives in `src/ui/screens/legend.ts`
  after P1-0; P1-C edits only the `CONTROLS` entries (`P` pause, `Esc` secondary); P1-B replaces how the legend is
  rendered on the start screen. Different lines of different files — no overlap.

### Interfaces

```ts
// audio: AudioSystem gains
setVolumes(v: { master: number; music: number; sfx: number }): void;   // sfx scales sfx+sfxDry+ui buses; stored before ctx exists
// juice: Juice gains
setFlashScale(k: number): void;   // scales post flash + point-light flash intensity; 'reduced' = 0.35
// damageNumbers: enabled flag; disabled → add() is a no-op and existing numbers are hidden
// input.ts: export function keyAction(code: string, key: string): KeyAction | null   (pure, tested)
```

### Tasks

1. `ui/settings.ts`: panel component (sliders for three volumes and shake 0–100%, toggles for flash reduction,
   hit-stop, damage numbers, segmented control for quality (AUTO / HIGH / MEDIUM / LOW → `auto|desktop|mobile-high|mobile-low`,
   note "applies on reload"), default speed 1×/2×). All controls keyboard-operable, ≥ 44 px touch targets on coarse
   pointers, `data-testid`s: `settings-open`, `settings-panel`, `set-master`, `set-music`, `set-sfx`, `set-shake`,
   `set-flash`, `set-hitstop`, `set-numbers`, `set-quality`, `set-speed`, `settings-close`.
2. `features/settings.ts`: mounts a SETTINGS button into pause `settings` slot and start `meta` slot; opens the
   panel as an overlay layer over the current screen; subscribes to the store and applies: `trauma.scale = shake`;
   `hitstop.enabled = hitstop && !params.nofx`; `juice.numbers.enabled`; `juice.setFlashScale`; `audio.setVolumes`;
   on `run_start` → `game.setSpeed(settings.speed)` unless `params.speed` was given. Emits
   `bus.emit({ e: 'setting_changed', key })`.
3. Keyboard: build a pure `keyAction(code, key)` table keyed by `KeyboardEvent.code` (`KeyW/A/S/D`, `Digit1–6`,
   `Numpad1–6`, `KeyU/Z/C/X/T/Q/E/F/P/M`, `Space`, `Escape`, `Home`, arrows). Movement polling uses codes. Keep
   `Escape` as a secondary pause/cancel. Digits fall back to `e.key` when `code` is empty (some mobile keyboards).
4. Colour-independent cues:
   - wave preview: each enemy entry shows its glyph from `ENEMY_ICON` plus the count; flyer entries get a small
     chevron; boss entries a frame. No colour-only distinctions.
   - pads (`padStates.ts`): empty = 4 corner ticks on the rim (instanced), selected = double rim (second instanced
     ring scaled 1.15), armed-and-valid = ticks pulse in scale as well as colour, occupied = no ticks.
   - range ring (`overlays.ts`): min-range annulus drawn dashed; range preview of an unaffordable build drawn dashed.
5. `prefers-reduced-motion` defaults already come from P1-0; add an e2e with `page.emulateMedia({ reducedMotion: 'reduce' })`.

### Tests

- `keymap.test.ts`: AZERTY case (`code: 'KeyW', key: 'z'` → pan forward, not branch); digits via `Numpad`.
- `settings-apply.test.ts`: with fakes for trauma/hitstop/juice/audio, each setting maps to the right call; `nofx`
  keeps hit-stop off.
- e2e `p1-c-settings.spec.ts`: open from pause, move shake to 0, reload → `__game.profile().slices.settings.d.shake === 0`; reduced-motion first visit → shake 0; settings
  reachable by keyboard only (Tab/Enter); AZERTY: dispatch `keydown` with `code:'KeyA', key:'q'` → camera moves
  (`__game.camera().focusX` changes) and orbital is **not** armed.

### Acceptance

Shake 0% produces zero camera offset (unit-level: `trauma.sample` returns zeros); flash reduced lowers post flash;
volumes persist and apply before the first sound; mobile e2e still green (settings panel fits 360×740 and
640×360 without overflow).

---

## P1-A — Score and autosave/resume (opus)

**Goal.** One deterministic score per run with a grade, NEW BEST and deltas on the over screen; runs snapshot between
waves and can be continued after the tab dies.

**Roadmap items.** 1.2, 1.5.

### A.1 OWNS

`src/sim/score.ts`, `src/sim/data/score.ts`, `src/sim/serialize.ts` (new), `src/sim/snapshot.ts` (add `score` field),
`src/sim/types.ts` (**only** the `Snapshot` interface: add `score: number`), `src/app/features/bests.ts`,
`src/app/features/resume.ts` (new), `src/ui/scoreCard.ts` + `src/ui/css/score.css` (new),
`src/ui/screens/over.ts` (the stats grid block only — the grid moves under the `score` slot card), `docs/DESIGN.md`
(new §16 only). Tests: `tests/unit/score.test.ts`, `tests/unit/serialize.test.ts`, `tests/e2e/p1-a-resume.spec.ts`.

### A.2 Score formula (fixed; starting values in `src/sim/data/score.ts`)

```
wavesCleared = s.stats.wavesCleared
core         = s.phase === 'lost' ? 0 : s.coreHp
base = W_WAVE·wavesCleared + W_CORE·core + W_EARLY·s.stats.earlyBonus + W_COMBO·s.combo.best + (won ? W_WIN : 0)
score = round(base · scoreMult)        // scoreMult = 1 in phase 1; phase 2 reads s.mods.scoreMult
W_WAVE = 1000, W_CORE = 250, W_EARLY = 2, W_COMBO = 25, W_WIN = 5000

grade (ratios, never raw balance numbers):
  S  won and s.stats.leaks === 0
  A  won and core ≥ 0.75 · startCore
  B  won
  C  lost and wavesCleared ≥ 0.5 · finalWave
  D  otherwise
finalWave = FINAL_WAVE (phase 1), s.mods.finalWave (phase 2). Endless continues to add W_WAVE per wave; grade frozen at
the moment of victory.
```

`computeScore(s): { score: number; grade: 'S'|'A'|'B'|'C'|'D'; parts: { waves; core; early; combo; win } }` — pure.

### A.3 Bests and resume — profile slices

```ts
// 'bests' v1 — keyed by run key; phase 1 uses 'scar:siege:veteran' (built by runKey(config) in bests.ts)
interface Bests { [runKey: string]: { score: number; grade: string; wave: number; at: number } }
// 'run' v1 — autosave
interface RunSave { v: 1; savedAt: number; wave: number; runKey: string; state: string /* serialize(s) */ }
```

### A.4 Tasks

1. `score.ts` + data; add `score` to `toSnapshot` (`computeScore(s).score`).
2. `serialize.ts`: `serialize(s): string` — `JSON.stringify` of the full `GameState` with `events` emptied, version
   prefix `{"sv":1,...}`; reject if any enemy/projectile contains non-finite numbers (turn `Infinity` into a marker —
   audit shows `EnemyDef.mass` is in data only, but guard generically). `deserialize(str): GameState | null`
   (version check, shape sanity). No references to module singletons in state (projectile `stats` objects are plain
   copies — verify and copy on serialize if they alias `TURRETS` entries).
3. `features/resume.ts`:
   - On `wave_clear`: if `s.phase === 'playing'`, `s.enemies.length === 0`, `s.spawners.length === 0`,
     `s.countdown >= 0`, not `params.autoplay`, not `params.test` unless `?resume=1` (add nothing to params; read
     `location.search` locally) → save `run` slice.
   - On `run_end` or `retry`: clear `run`.
   - Start screen `resume` slot: when a valid save exists, a primary button `CONTINUE · WAVE N`
     (`data-testid="continue-run"`) above START; START stays and becomes secondary visually but remains the
     `Space` action (keyboard behaviour unchanged). Click → `deserialize` → `game.replaceState(s)` → countdown resumes.
   - A stale save (deserialize fails) is dropped silently.
4. `features/bests.ts`: on `run_end` compute score, compare to `bests[runKey]`, store if higher, and fill the over
   screen `score` slot via `scoreCard.ts`: big score (count-up 0.6 s, instant with reduced motion), grade letter,
   `NEW BEST` stamp or `BEST 48 210` with delta `+1 250` / `−3 400`. RETRY remains the first focusable button.
5. DESIGN.md §16 "Score" with the table above.

### A.5 Tests

- `score.test.ts`: score equals weighted sum of parts (weights read from data); strictly increases with each part;
  lost run has `core` part 0; grade rules with synthetic states; `scoreMult` path (set `(s as any).mods` absent →
  treated as 1).
- `serialize.test.ts`: **round-trip determinism** — run the bot to the inter-wave gap after wave 4 (seed 3), serialize,
  deserialize into a second state, run both 120 s with the same bot → `toEqual` on full state and on events; version
  mismatch → null; garbage → null.
- e2e `p1-a-resume.spec.ts` (`&test&resume=1`): build via API, `advance` until `wavesCleared ≥ 2` and gap, reload,
  `continue-run` visible with the wave number, click → `getState().wave` and `money` equal to pre-reload values; lose
  a run → over screen shows score and grade, `NEW BEST` on first loss; retry clears the save.

### A.6 Acceptance

Close-and-continue works on desktop and phone projects; score identical for identical seeds+commands; over screen fits
640×360.

---

## P1-B — Onboarding by play (opus)

**Goal.** First run only: 3 s countdown, two pre-built turrets firing into a dense opening swarm, a "HOLD TO FIRE"
ground ring, then three one-time contextual prompts. No modal, no text block, skippable by ignoring.

**Roadmap item.** 1.4.

### OWNS

`src/sim/data/opening.ts` (new), `src/sim/state.ts` (the opening branch in `createGame`), `src/sim/waves.ts`
(`getWaveDef` accepts an optional override: wave 1 when `config.opening`), `src/ui/coach.ts` + `src/ui/css/coach.css`
(new), `src/app/features/coach.ts` (new), `src/ui/screens/start.ts` (legend rendering: single line),
`src/ui/screens/legend.ts` (render function only; `CONTROLS` entries belong to P1-C). Tests:
`tests/unit/opening.test.ts`, `tests/e2e/p1-b-onboarding.spec.ts`.

### Interfaces

```ts
// sim/data/opening.ts
export const OPENING = {
  countdown: 3,
  turrets: [[17, 'pulse'], [15, 'pulse']] as [number, TurretType][],   // pads on The Scar; phase 2 moves to MapDef.opening
  wave1: { groups: [/* dense scuttler swarm on A and B, ~24 enemies over 6 s */], storm: false } as WaveDef,
};
// createGame: if (config.opening === 'firstRun') { countdown = OPENING.countdown; place turrets free (spent 0, no money event); }
// getWaveDef(seed, w, config?): if config?.opening === 'firstRun' && w === 1 → OPENING.wave1
```

`getWaveDef`'s extra parameter must default so every existing caller and the golden stay identical. `startWave > 1`
ignores the opening.

### Tasks

1. Sim opening as above (pre-placed turrets emit no `build` events; they are normal turrets afterwards and sell for 0).
2. `features/coach.ts` (reads/writes `coach` slice `{ v:1, done: { hold: boolean; build: boolean; upgrade: boolean; orbital: boolean } }`
   and `flags.firstRunDone`):
   - First visit (`!flags.firstRunDone` and no `run` save): `game.setNextRunConfig({ opening: 'firstRun' })` before the
     first START. Set `firstRunDone` on `run_end` or after wave 3 clears, whichever first.
   - **Hold ring**: during countdown + wave 1 of the first run, a pulsing DOM ring projected onto open ground in front
     of the first lane (projected each frame with `ctx.rig.project`), label `HOLD TO FIRE` (touch) / `CLICK TO FIRE`
     (mouse, by `html[data-input]`). Dismissed by the first `cannonFire` event.
   - **Build prompt**: after wave 1 clears, if money ≥ cheapest turret cost and `!done.build`: `pads.setHint(id)` on
     the best empty pad (first pad of `BOT_BUILD_ORDER` that is empty) plus a small ghost arrow; done on the first
     `build` event.
   - **Upgrade prompt**: when any turret's upgrade becomes affordable and `!done.upgrade`: ghost chevron over that
     turret; done on first `upgrade` event.
   - **Orbital prompt**: first time orbital is ready **and** ≥ 6 enemies within its radius of one point (use
     `densestCluster` from `sim/bot.ts`): pulse the Orbital button and draw a reticle ghost at the cluster; done on first
     `orbitalCast`. Each prompt auto-hides after 8 s and may reappear once later.
   - All prompts `pointer-events:none`, hidden under reduced motion only by replacing pulses with static outlines.
3. Start screen: legend collapses to one line (`LMB fire · 1–6 build · SPACE next wave · P pause` on mouse; the touch
   line on touch), full legend stays on the pause screen.

### Tests

- `opening.test.ts`: default config → `getWaveDef(seed,1)` is the table wave (identity with golden); opening config →
  countdown from data, two turrets on the data pads, wave 1 from data, money unchanged; determinism for an opening
  run (same seed twice equal).
- e2e `p1-b-onboarding.spec.ts` with a fresh context (empty storage): START → countdown ≤ `OPENING.countdown` +0.1;
  two turrets present; hold ring visible (`data-testid="coach-hold"`); real mouse click on ground → `first_shot` in
  telemetry within 12 s of START and ring gone; reload → second visit has normal countdown and no ring; mobile projects:
  ring label is HOLD.

### Acceptance

First-run e2e passes on desktop and all phone projects; second run identical to today's game (golden unchanged);
no prompt blocks input (clicking through a prompt hits the pad/ground).

---

## Phase 1 — Integration and verification (integrator)

1. Merge P1-0; create the four worktrees from the new `main`:
   `git worktree add ../sunscar-wt/p1-a -b p1/a-score-resume main` (same for `p1-b-onboarding`, `p1-c-settings`,
   `p1-d-boot-telemetry`). Dispatch A (opus), B (opus), C (sonnet), D (sonnet) in parallel.
2. Merge order **D → C → A → B**. After each merge: `npm run typecheck && npm test`. Expected conflicts: none in code;
   `tests/unit/params.test.ts` only if D's `stats` line meets nothing else (C/A/B do not touch it).
3. Full gate (OVERVIEW §6): typecheck · `npm test` · `GOLDEN_ALL=1` golden · `npm run build` with size report ·
   `npx playwright test` (chromium, portal-sizes, 4 phones) · `npx vitest run tests/unit/balance.test.ts`.
4. Exit-criteria checks:
   - Close mid-run and continue: `p1-a-resume.spec.ts` on desktop and `iphone-15`.
   - First-time player fires inside 12 s: `p1-b-onboarding.spec.ts` + `portal.spec.ts` timing.
   - Shake 0% + reduced motion playable: `p1-c-settings.spec.ts`; manual look at `docs/screenshots/phase1/`.
   - Tier-A gates: size table, zero external requests, zero console errors, 640×360 / 800×450 layouts.
5. Screenshot review of `docs/screenshots/phase1/` (start, pause+settings, over with score, first-run ring).
6. Update `README.md` controls (P pause, Esc secondary; settings; export code). Commit.
7. `npm run deploy`; tag `phase-1`.

### Integration notes (as landed)

Merged D → C → A → B on `main`; cross-package loose ends fixed in the integration commit:

- **Returning players skip the opening.** P1-A exposes read accessors: `hasResumableRun(ctx)` (`features/resume.ts`)
  and `hasAnyBest(ctx)` (`features/bests.ts`); `defineRun` / `defineBests` are idempotent per profile (WeakMap), so
  any feature may read those slices in any order. `coach.ts` uses `isReturningPlayer()` instead of poking the raw
  profile snapshot; a returning player gets `flags.firstRunDone = true` and no opening.
- **Shake 0 % is motionless.** `CameraRig.motionScale` (set with `Trauma.scale` by `applySettings`) scales the cannon
  kick spring and the FOV punch. Reduced flashes also scale chromatic aberration and the edge glow.
- **Opening swarm.** `WaveGroup.startDist` (per lane, optional; absent = lane start, so the golden is unchanged):
  the opening scuttlers surface mid-lane (A 90, B 66) with a sand burst, ~3 s from the free turrets' range instead of
  ~15 s. The wave preview passes `s.config` to `getWaveDef`, so it shows the 24 scuttlers during the opening.
- **UI.** Start-screen SETTINGS is `settings-open-start` (pause keeps `settings-open`; test ids are unique). Start,
  pause and over screens fade the HUD and hide the lane holograms (`body.in-screen`); on phones the HUD overlapped
  the titles and the over-screen kicker.
- **Icons.** `npm run icons` (`scripts/make-icons.mjs`) renders the SUNSCAR mark (striped dusk sun, dune ridge,
  fortress) to `assets/icon.svg`, `public/favicon.svg` and the PNGs.
- Review screenshots: `docs/screenshots/phase1/integration/`.
