# Phase 4 — Spread: technical plan

Roadmap items: 4.1 Portal adapter, 4.2 Offline PWA, 4.3 Verified replays + rivals, 4.4 Discoverability pack,
4.5 Rotating Operations, 4.6 Localisation, 4.7 Shifting Sands (stretch). P4-0 is on `main`; P4-A–D are refined against
the code as of P4-0 and ready to dispatch.

Exit criteria (roadmap): `npm run build:crazygames` and `build:poki` produce zips that pass an automated checklist;
the Pages build works offline after one visit and updates cleanly; a replay link verifies and plays back; link previews
show the generated card.

```
P4-0 Portal contract (sonnet, ~1 h, sequential) ──▶ main
   ├─ P4-A Portal adapter + portal builds     (sonnet)  merge 1st
   ├─ P4-B PWA + discoverability pack         (opus)    merge 2nd
   ├─ P4-C Verified replays + rivals          (opus)    merge 3rd
   └─ P4-D Rotating Operations                (sonnet)  merge 4th
P4-E Localisation (sonnet, alone) ──▶ P4-F Shifting Sands (opus, stretch, only if everything is green) ──▶ verify + deploy
```

Merge rationale: A defines build modes that B's service-worker registration and C/D's UI checks depend on; B before C
because C's replay links are added to the share flow and B regenerates media/README that reference it last; D is
independent and lowest risk. E touches every UI file, so it runs alone after all UI work.

---

## P4-0 — Portal contract (done)

`src/app/portal/types.ts` (`PortalAdapter`), `src/app/portal/index.ts` (`portal`, the `'none'` adapter), bus events
`gameplay_start`, `gameplay_stop`, `happy_moment` (no producer yet), `tests/unit/portal.test.ts`.

**P4-0 deviations**
- The `'none'` adapter lives in `portal/index.ts`; there is no `none.ts` yet (P4-A may move it).
- Share reads the capability in one place: `features/share.ts` returns early when `portal.capabilities.share` is false
  (nothing mounted, no listeners).
- The install hint does not exist yet; P4-B reads `portal.capabilities.installHint` when it builds it.
- `externalLinks` / `openLink` have no consumer: the UI has no external links today.

---

## Rules for the parallel packages (A–D)

- One worktree and branch each (`p4/a-portal`, `p4/b-pwa-media`, `p4/c-replay`, `p4/d-operations`); run `npm install`
  there first.
- **Speed rule: package agents run typecheck, vitest, build and only the desktop Playwright project
  (`--project=chromium`); full mobile e2e and screenshot review happen at integration.**
- **Own e2e port** (the config reuses a running server, so a shared port silently tests another worktree's build):
  `E2E_PORT=4201` (A), `4202` (B), `4203` (C), `4204` (D). Kill servers when done.
- Edit only the files listed under OWNS and the named insertion points. `src/main.ts`, `src/app/profile.ts`
  (`rivals`, `rotation`, `pwa` slice keys are already reserved), `src/app/slices/sanitize.ts`, `styles.css` and
  `README.md` (B excepted) need no edit: new features go in `src/app/features/<id>.ts` (auto-registered), new slices
  in `src/app/slices/<id>.ts` with their own sanitizer (pattern: `sharedSlice` in `slices/define.ts`), CSS in a new
  `src/ui/css/<id>.css`.
- New e2e specs are `tests/e2e/p4-<x>-*.spec.ts` (matched by the `chromium` project); boot through `helpers.ts`.

Shared-file map (everything not listed has one owner):

| File | A | B | C | D |
|---|---|---|---|---|
| `vite.config.ts` | mode function + SDK plugin | appends one plugin | | |
| `package.json` scripts | yes | no | no | no |
| `playwright.config.ts` | no | no | `webkit` project | no |
| `src/app/features/share.ts`, `src/app/share.ts` | | | yes | one branch, after rebase on C |
| `src/app/features/arsenal.ts` | | | `replaying` guards | `S.reasons` entry |
| `src/app/bus.ts` | | | | `CoresReason` only |
| `src/sim/types.ts` (`GameConfig`) | | | | two fields |

Feature `order` values: `portal` 50, `replay` 108, `operations` 107, `pwa` 210 (existing: telemetry 10, default 100,
share 101, challenge 105, daily 106, resume/feats 110, medals/gauntlet 120, select 150, coach 200).

---

## P4-A — Portal adapter and portal builds (sonnet, merge 1st)

**OWNS:** `src/app/portal/{index,none,crazygames,poki}.ts`, `src/app/features/portal.ts`, `vite.config.ts`,
`scripts/vite-portal.ts`, `scripts/package-portal.sh`, `scripts/portal-checklist.mjs`, `scripts/size-report.mjs`,
`package.json` scripts, `.gitignore` (`dist-*`), `tests/unit/portal*.test.ts`, `tests/e2e/p4-a-portal.spec.ts`.
`types.ts` may gain members but existing ones do not change (B reads `portal.name` and `capabilities`).

**Build.** `vite.config.ts` becomes `defineConfig(({ mode }) => ({ …existing…, plugins: [portalPlugin(mode)] }))`.
For modes `crazygames` / `poki`: `build.outDir = dist-<portal>`, `define['import.meta.env.VITE_PORTAL']`, and the
plugin's `transformIndexHtml` injects the SDK `<script>` **and strips every
`<!-- pages-only:start -->…<!-- pages-only:end -->` block** (P4-B wraps canonical / OG / JSON-LD in these markers).
Default mode output must be unchanged. Scripts: `build:crazygames`, `build:poki`, `package:portals`.
`size-report.mjs` takes an optional dist dir argument (keep `summarize` exported; it has a unit test).
`package-portal.sh` removes `sw.js` and `sw-kill.json` from the portal dist (Vite copies all of `public/`), zips, and
runs the checklist.

**Selection** in `portal/index.ts`: `portal` stays a synchronous const chosen by `import.meta.env.VITE_PORTAL`
(unset → `none`). Adapters touch the SDK global only inside methods; a missing or throwing SDK behaves like `none`
(but `capabilities` stay the portal's: `share`, `installHint`, `externalLinks` all false). Check SDK script URLs and
method names against the portals' current docs, not memory.

**`features/portal.ts` (order 50)** needs no edit to `game.ts` or `main.ts`:
- `await portal.init()` (non-blocking).
- Gameplay state, evaluated in `ctx.onFrame` and on `run_end`: `active = phase ∈ {countdown, playing} &&
  !game.loop.paused && !game.state.draft && inputSeen`. Transitions call `portal.gameplayStart/Stop` and emit the bus
  event; the state machine is a pure exported function so "never twice in a row" is unit-tested. `inputSeen` resets
  on `run_start` and is set by the next capture-phase `pointerdown` / `keydown` (START's own pointerdown precedes
  `run_start`, so it does not count).
- Happy moments (at most one per run end): `run_end` with `won`; `medal_awarded`; new best, computed as
  `computeScore(e.state).score > defineBests(ctx).get()[runKey(e.state.config)]?.score` (order 50 runs before
  `bests` stores the new value; import from `features/bests.ts`, no edit there).
- Mute: poll `game.ui.muted` per frame → `portal.muteChanged`. `onHostMute` sets `game.ui.muted` and
  `ctx.audio.setMuted`, restoring the player's own choice when the host unmutes. `onHostPause(true)` →
  `game.pause(true)`; `false` resumes only if the host caused the pause.
- `addSink` (`app/telemetry.ts`) is optional; only use it if a portal wants raw events.

**Checklist** (`portal-checklist.mjs`): zip size; no `sw.js`; `index.html` uses relative paths only; no external URLs
in HTML `src` / `href` except the SDK host; JS scanned for `https://` with an explicit allowlist (w3.org namespaces,
doc links inside three.js error strings). `__game` write methods without `?test` are checked in the e2e, not
statically.

**e2e**: the spec runs `npm run build:poki` in `beforeAll` and serves `dist-poki` with `page.route` (no
`playwright.config.ts` change), abort the real SDK request, inject a fake `PokiSDK` via `addInitScript`, assert call
order for start → input → pause → resume → lose → retry, no share button, no `__game.placeTurret` without `?test`;
one case with no fake SDK (offline) boots without errors.

---

## P4-B — Offline PWA and discoverability pack (opus, merge 2nd)

**OWNS:** `public/sw.js` (hand-written, no Workbox), `public/sw-kill.json`, `scripts/vite-sw.ts`, `src/app/pwa.ts`,
`src/app/features/pwa.ts`, `src/app/slices/pwa.ts`, `src/ui/pwa.ts`, `src/ui/css/pwa.css`, `index.html`,
`public/manifest.webmanifest`, `public/og.png`, `scripts/capture-media.ts` (a plain Playwright library script run
with `node`, not a test, no config change), `docs/media/**`, `README.md`, `docs/MOBILE.md`, tests.
Shared: in `vite.config.ts` append `swPrecache()` to `plugins` (rebase on A: keep A's function form).
`scripts/deploy.sh` needs no change (it runs `npm run build`, where the plugin stamps the worker).

**Reverses `docs/MOBILE.md` decision 5** ("no service worker"); add a dated note there pointing here.

**Paths.** Production is `https://vpodorozh.github.io/sunscar/`, Vite `base: './'`. Register `'./sw.js'` (scope
`/sunscar/`), all precache URLs relative, never a leading `/`. The origin is shared with other Pages projects: caches
are named `sunscar-<version>` and only `sunscar-*` is ever deleted.

**Registration** (`features/pwa.ts`): only when `portal.name === 'none'` and (`https:`, or localhost with `?sw=1`, so
other e2e are unaffected). `register('./sw.js', { updateViaCache: 'none' })`.

**Safe updates: a deploy must never strand a player.**
- The build plugin (`closeBundle`) replaces tokens in `dist/sw.js` with the precache list (`index.html`, manifest,
  icons, every file in `assets/` including P4-C's worker chunk; not `sw*.{js,json}`, `og.png` or screenshots) and a
  version = build id + hash of that list, so the worker's bytes change with every changed build.
- Install: fetch all with `cache: 'reload'` (GitHub Pages sends `max-age=600`), atomic `addAll`. No automatic
  `skipWaiting`.
- Navigations: network-first with `cache: 'no-cache'`; offline falls back to this version's precached `index.html`
  (ignore the query string: `?c=`, `?daily=`). Never write a newer network HTML into the current cache: it would name
  assets that are not cached and break offline boot.
- `assets/*`: cache-first, network on miss (a newer HTML under an older worker loads straight from the network).
- The force-pushed `gh-pages` deletes old hashed files, so an old cache is removed only on `activate`.
- Check for updates with `registration.update()` on boot and on `visibilitychange` → visible.
- Waiting worker: ask it for its version. Same build as the running `__BUILD_ID__` (page already new via
  network-first) → `skipWaiting` silently, no reload. Otherwise show `UPDATE READY — TAP TO RELOAD` in
  `ctx.screens.start.slot('footer')` only; never during a run. Tap → `postMessage('skipWaiting')` → reload once on
  `controllerchange` (only the tab that asked reloads itself).
- Kill switch: on activate and each navigation fetch `./sw-kill.json` with `cache: 'no-store'`; `{"kill":true}` →
  delete `sunscar-*`, unregister, pass requests through. A failed fetch (offline) changes nothing.

**Install hint** (same footer slot): from the second session (`pwa` slice counts sessions and remembers dismissal),
only if `portal.capabilities.installHint` and not `display-mode: standalone`; use `beforeinstallprompt` where present,
the Share → Add to Home Screen text on iOS. Start screen only.

**4.4.** `index.html`: description, canonical, OG/Twitter, JSON-LD, all inside `<!-- pages-only:start/end -->`, with
absolute URLs (`https://vpodorozh.github.io/sunscar/og.png`). Manifest: screenshots and a Daily shortcut (`./?daily=`
needs a date, so use `./?go=daily` and handle it in `features/pwa.ts` by clicking `[data-testid=daily-start]`).
`capture-media.ts` drives `?autoplay&seed=…&speed=…&test` to boss death, orbital strike and combo per map: cover
1200×630 (`public/og.png`, `docs/media/cover.png`), 5 screenshots per orientation, ~6 s `.webm` (GIF is an owner
action). README becomes a landing page (cover linking to the clip, play link, features, controls, dev section last,
keeping today's URL-parameter notes).

**Tests:** `p4-b-offline.spec.ts`: wait for an active worker, `setOffline(true)`, reload, game boots and starts. The
update and kill cases copy `dist/` to a temp dir under a `/sunscar/` subpath and serve it with a small static server
in the spec (worker script requests cannot be routed by Playwright): rewrite the version to simulate a deploy →
chip on start, not during a run, tap loads the new build; kill file → unregistered and caches gone. Unit:
precache-list generator, update and install-hint rules.

---

## P4-C — Verified replays and Rivals (opus, merge 3rd)

**OWNS:** `src/sim/replay.ts` (pure: command union, validate, apply, headless run), `src/app/replayCode.ts` (binary
codec, compression, base64url), `src/app/replayWorker.ts`, `src/app/game.ts`, `src/app/features/replay.ts`,
`src/app/slices/rivals.ts`, `src/ui/rivals.ts`, `src/ui/watch.ts` + css, `src/app/features/share.ts`,
`src/app/share.ts`, the guards listed below, `playwright.config.ts` (`webkit` project), `src/sim/bot/**` if needed,
tests.

**Recording** (`game.ts`). `wrap(action, r)` does not see arguments: each command method records
`{ tick: state.tick (before the call), cmd, args }` when `r.ok` (`start, placeTurret, upgradeTurret, chooseBranch,
sellTurret, setTargetMode, cycleTargetMode, callNextWave, upgradeCannon, fireCannon, castOrbital, castOvercharge,
continueEndless`). Add `Game.chooseBoon(id)` and use it in `features/gauntlet.ts` (today it calls
`cmd.chooseBoon(game.state, …)` directly) and in `app/debugHook.ts`. **`fireCannon` / `castOrbital` quantise x/z to
0.25 u before calling the sim**, so the live run and the replay see identical numbers. Log resets in
`resetForNewState`; a resumed run (`replaceState`), `?wave`/`?money`/`?god` or `?autoplay` is not recordable.

**Header.** Run code v1 cannot rebuild a run (no perks, opening, daily flag). Store a validated whitelist of
`GameConfig` fields (`seed, map, length, difficulty, mutators, perks, opening, daily`), a `SIM_VERSION` constant (bump
when balance or sim changes; older replays show UNVERIFIED · OLDER VERSION) and the claim `{ tick, score, rngState }`.

**Playback/verify.** Apply all commands whose `tick === state.tick`, then `step`; drain `s.events`; stop at the claim
tick once the log is exhausted (`step` does not advance `tick` in `menu` / `won` / `lost`, so `start` and
`continueEndless` apply at an unchanged tick; guard against a non-advancing loop). Fire ticks delta-varint, x/z int16.
Compress with `CompressionStream('deflate-raw')`. Link: `…/?c=<code>#r=<base64url>`, cap `REPLAY_CAP = 2000` chars,
over it or without `CompressionStream` → plain `?c=` link. The hash is untrusted input: cap decompressed bytes and
command count, validate every field. `shareUrl` currently strips the hash: extend it. Verify in the Worker
(`new Worker(new URL('../replayWorker.ts', import.meta.url), { type: 'module' })`), compare score and `rngState`
→ **VERIFIED** / **UNVERIFIED** (never "fake", OVERVIEW §5 #14), then WATCH (4×) or BEAT IT.

**Playback must not touch the profile.** `Game.startPlayback(replay)` sets `game.replaying`; `stepOnce` feeds the log;
player commands return `{ ok: false, reason: 'phase' }` (input.ts needs no edit); `pause` / `setSpeed` work;
`observe` emits no bus events; `restart()` while replaying leaves playback **without** emitting `retry` (resume would
clear the autosave). Several features read sim events or state directly, so add `if (game.replaying) return` to the
`onSimEvents` / `onFrame` handlers of `resume.ts`, `bests.ts`, `feats.ts`, `arsenal.ts`, `coach.ts` and the Gauntlet
row in `gauntlet.ts`. Hide the over screen's `share` / `rewards` slots and CONTINUE by CSS while replaying. Entry
point for RIVALS is a button in start `meta` slot; verified results per daily and per map in `rivals` (cap 50).

**Cross-engine.** Math calls in the sim that may differ: `Math.hypot/atan2/cos/sin/pow` (turrets, projectiles, path,
state, waves, data/enemies, kinds/*). Commit a Chromium-recorded replay fixture; `p4-c-replay.spec.ts` verifies it in
both projects. The `webkit` project (`testMatch: 'p4-c-replay.spec.ts'`, no SwiftShader args) runs at integration. If
it fails there: route those calls through deterministic versions in `sim/math.ts`, re-baseline the golden, confirm the
balance matrix, repeat.

**Tests:** record → playback `toEqual` final state for scripted runs on all three maps, including a Gauntlet boon pick
and a bot-driven run; codec round trip and size of a full Siege run against `REPLAY_CAP`; tamper and oversize
rejection; e2e open a link in a fresh context → VERIFIED → WATCH reaches game over, profile unchanged.

**P4-C deviations / TODO**
- Daily binding: a replay with `config.daily` verifies only if its config equals `dailyConfig(dayOfIndex(daily))`
  (seed, map, length, difficulty, mutators), with no perks, no `opening`, and a day ≤ today (UTC)
  (`replayCode.checkDaily`). Otherwise the card shows `UNVERIFIED · NOT THAT DAY'S DAILY`, drops the daily label, and
  stores nothing. Non-daily runs show their perks in the card and in the Rivals row.
- **Done at integration (was TODO P4-D):** `operation` and `rule` are in `REPLAY_CONFIG_KEYS` / `validateConfig`
  (shape: week index 0–100 000, rule in `OP_RULE_IDS`); codec flags bit 3 (`operation` varint) and bit 4 (rule index
  u8) after `mapSeed`, `FORMAT` unchanged (old links never set them). `replayCode.checkOperation` mirrors `checkDaily`:
  a week ≤ the current ISO week (UTC) and seed / map / `mapSeed` / length / mutators / rule equal to
  `weeklyOperation(week)`, difficulty Veteran or Scorched, no perks / opening / daily; a rule without an operation is
  a mismatch. Otherwise the card shows `UNVERIFIED · NOT THAT WEEK'S OPERATION`, no operation label, nothing stored.
  A bound replay is labelled `OPERATION <week>`, lands in Rivals under `op:<weekIndex>`, and BEAT IT (card or board)
  plays that week's operation itself. Operation shares are the bare page URL plus `#r=` (`share.pageUrl`), never `?c=`.
- Playback guard also added to `features/telemetry.ts` (play-time counter), which is not in the list above.
- The fixture `tests/e2e/fixtures/replay-scar.json` was recorded in Node (V8, the same engine as Chromium). A unit test
  re-verifies it, so a sim change without a `SIM_VERSION` bump fails fast.
- The WATCH bar mounts in `#overlay` above the screens, so EXIT stays reachable on the over screen.

---

## P4-D — Rotating Operations (sonnet, merge 4th)

**OWNS:** `src/app/rotation.ts` (append `isoWeek`, `weeklyOperation(week)`, `OPERATION_EPOCHS`, month helpers),
`src/sim/data/operations.ts`, `src/app/features/operations.ts`, `src/app/slices/rotation.ts`, `src/ui/operations.ts` +
css, `tests/unit/operations.test.ts`, `tests/e2e/p4-d-operations.spec.ts`. `src/ui/daily.ts` is **not** renamed (it
also holds the challenge chip): the weekly card is a second block appended to start `daily` slot (order 107).

**Special rule needs a small sim hook** (mods come only from config): add `operation?: number; rule?: OpRuleId` to
`GameConfig` (`sim/types.ts`), `OP_RULES` (`ModOp[]` + `scoreMult` + name, existing `RunMods` fields only) in
`sim/data/operations.ts`, and one call in `buildMods` (`sim/mods.ts`) using `applyOp`. No rule → identical mods
(golden unchanged). Applies on Scorched too.

**Run:** `game.setConfigLayer('challenge', { operation, rule, map, length, difficulty, mutators, perks: [], seed })`
then `game.newRun({ opening: undefined })`, as `features/daily.ts` does. Difficulty is a Veteran / Scorched toggle on
the card. ISO week in UTC, seed `fnv1a('op:YYYY-Www')`, first week is **2026-W53** (2027-01-01 falls in it).
Epoch lists are literal and append-only like `DAILY_EPOCHS`. Reward on a ranked win (`isRankedConfig`, not autoplay):
own medal in the `rotation` slice, `grantCores(…, 'operation')` once per week and difficulty, half for past weeks
(add `'operation'` to `CoresReason` and to `S.reasons` in `features/arsenal.ts`). "Scorched Month" badge: every
operation whose week's Thursday falls in the month, cleared on Scorched.

**After rebasing on C:** add `operation`, `rule` to the replay header whitelist; in `features/share.ts` an operation
run shares text headed `OPERATION <week>` with the bare page URL or the replay hash, never a plain `?c=` code (run
code v1 drops the rule).

**Tests:** pinned weeks incl. 2026-W53, 2032-W53 and year boundaries; rule mods; reward rules; e2e weekly card visible
and starts the right config.

**P4-E deviations**
- `src/sim` is untouched (P4-F was running in parallel): combo callouts are translated in the HUD by their English
  word (`callout.<WORD>`), and data names by id (`td()` falls back to the data text for ids not catalogued, e.g. new
  maps). `tests/unit/i18n.test.ts` keeps `locales/en.ts` equal to the data.
- The language setting applies by reload (at once on the start screen, otherwise on the next load).
- The portal locale (CrazyGames `SDK.user.systemInfo.locale`) arrives after the UI is built, so it is stored and used
  from the next load. Poki documents no locale call.
- Catalogues are bundled, not lazy-loaded. Static `index.html` text, `?stats` / `?debug` panels and key caps stay English.
- All non-English catalogues are machine drafts (`// review`).

---

## P4-E — Localisation (sonnet, alone, after A–D merge)

**OWNS:** `src/ui/i18n.ts`, `src/ui/locales/*.ts` (`en,es,pt,de,fr,uk,pl,tr,ja`), every file with user-facing strings
(`src/ui/**`; the `S` objects in `ui/{arsenal,draft,medals,scoreCard,select,statsOverlay,toasts}.ts` and
`app/features/{arsenal,feats,profile-io,resume}.ts`; `ui/screens/legend.ts`; the new P4 UI), display names in
`sim/data/**` (look up by id in presentation; sim files keep ids), `COMBO_CALLOUTS` in `sim/constants.ts` /
`sim/combo.ts` (event carries the tier; also read by `ui/hud.ts`, `fx/juice.ts`, `audio/sfx.ts`), `locale` slice +
settings control, `tests/e2e/p4-e-i18n.spec.ts`. Share text stays English.

`t(id, params?)`, `Intl.NumberFormat`, locale: settings → portal SDK (add `locale?(): string` to the adapter) →
`navigator.language` → `en`. Machine drafts marked `// review`. Layout e2e: `de` and `uk` at 360×740 and 640×360.

## P4-F — Shifting Sands generated maps (opus, stretch)

**OWNS:** `src/sim/mapgen.ts`, `src/sim/data/maps/index.ts`, `src/render/looks/gen.ts`, `rotation.ts` (weekly
"Uncharted" operation), `scripts/balance-matrix.mjs` + `tests/balance/**`, tests. Note before starting: `MapId` is a
closed, append-only union (`sim/ids.ts`) used by run codes, medals and sanitizers, so add a single `'gen'` id with the
map seed in `GameConfig`, not `gen:<seed>` ids. Validated seeds are precomputed (`genSeeds.ts`); the client never runs
the bot. Property tests over 500 seeds.

**P4-F as built / deviations**
- `sim/mapgen.ts`: `generateMap(seed)` (uint32, pure, never throws: retries up to 64 sub-seeds, then `fallbackMap`)
  and `validateMap(def)` (the constraint set: lane lengths / bends, axis-aligned legs, lane clearance 11, pad lane
  distance 5.5–11, pad spacing 8, ≥ 60 % ground coverage at Pulse range, ≥ 2 pads near the gate, opening). Layout
  grammar: The Scar's fortress / gate / bounds; either one switchback lane or two flank lanes merging on a trunk
  (optional notch); spawns on the west edge or a flank edge; air lanes N and S always (every wave table uses both).
  **Deviation:** one or two ground lanes, not three: `LaneId` has two ground ids, and a third would touch every
  `Record<LaneId, …>`, the wave DSL and the replay format.
- Registry: `'gen'` appended to `MAP_IDS`; `GameConfig.mapSeed` (absent = `DEFAULT_GEN_SEED`). `getMap(id, seed?)`
  caches `gen:<seed>` (bounded); `CompiledMap.key` / `mapKey(def)` / `compiledOf(def)` let render and UI tell two
  generated maps apart (`world.mapKey`, wave-preview holos, `main.ts` rebuild check). Sim readers use `mapOf(s)` /
  `mapOfConfig(c)`. `registeredMaps()` stays handcrafted-only (matrix, daily, perf), `isMapRegistered('gen')` is true.
  `Game.configFor` drops `mapSeed` unless `map === 'gen'`.
- Waves: two-lane maps play The Scar's table; one-lane maps a new `'uncharted'` table (`data/waves/uncharted.ts`,
  Glasspan's waves at HP ×1.17 instead of ×1.5 — with Glasspan's own table no one-lane candidate passed the bot).
- Fairness: `tests/balance/bands.ts genVerdict` (Siege Veteran greedy wins ≥ 2/3 fast seeds with core in band,
  build-only loses, Siege Scorched falls in its wave band, Skirmish Recruit won in band). `node
  scripts/balance-matrix.mjs --gen-scan <n>` appends passing seeds to `data/maps/genSeeds.ts`; `npm run balance`
  re-judges every published seed. About one candidate in four passes.
- Carriers: replay config whitelist + codec flag bit 4 (`mapSeed` u32 after `daily`; old links unchanged, `FORMAT`
  not bumped); run code **version 2** (v1 + `mapSeed`, only for `gen`); resume validates `mapSeed`; daily binding
  compares `mapSeed`. Dailies are unchanged (no `gen` in `DAILY_EPOCHS`).
- Modes: `UNCHARTED` entry on the select strip (no Arsenal lock) plays a random published seed; a won run rolls the
  next one, a loss keeps the map for the retry; `?map=gen&mapseed=<n>` pins one. Weekly **Uncharted operation**: new
  `OPERATION_EPOCHS` entry from `2027-W02` with `gen` in the map list (about every other week) and `genPool: 24`
  (literal count into `GEN_SEEDS`). Weeks before 2027-W02 are unchanged; the pinned 2028-W01 became an Uncharted
  week (inline snapshot updated).
- Render: `render/looks/gen.ts` (ash-and-ochre dusk, strata, mesas, ruins; no fixed ridges). Props, terrain and
  pads already read the MapDef.
- **i18n (P4-E):** the only new UI string is `GEN_LABEL = 'UNCHARTED'` in `sim/mapgen.ts` (marked block); map names
  are `UNCHARTED <4-char code>`.

---

## Phase 4 — Integration and verification

1. Merge order **A → B → C → D**; each later branch rebases first. Expected conflicts: `vite.config.ts` (A/B),
   `features/share.ts` and `features/arsenal.ts` (C/D).
2. P4-E alone; P4-F only if the gate is green and time remains.
3. Gate (OVERVIEW §6) with the full Playwright run (all projects including `webkit`; `npx playwright install webkit`
   if missing) plus: `npm run package:portals`; offline e2e; media regenerated (`node scripts/capture-media.ts`) and
   reviewed by eye; screenshot review of the start screen on phones (A–D add footer, meta and daily content); link
   preview checked against the absolute Pages URL (owner may supply a domain later).
4. `npm run deploy`; tag `phase-4`. Hand the owner the section 8 checklist with the portal zips and media paths.

### Integration record (P4-A–F, 2027-01-01)

- **P4-F merge:** conflicts with P4-E's extraction resolved keeping both. The UI no longer shows sim `GEN_LABEL`:
  `ui/names.ts mapName(id, seed?, short?)` maps `'gen'` to catalog keys `map.gen` / `map.gen.short` /
  `map.gen.code` ("UNCHARTED {code}"), translated in all 9 locales; the sim name stays as the English fallback.
- **Operation replays** (the P4-C/P4-D TODO) done: see P4-C deviations above. Rivals run codes now keep `mapSeed`.
- **Gauntlet e2e deflake:** `p3-d-gauntlet` no longer measures sim progress over a fixed wait; it asserts the loop
  state via the new read-only `__game.loopInfo()` (effective `timeScale`, speed, pause) and polls for sim progress.
- **Cross-engine (WebKit 27.2 via `npx playwright install webkit`):** the V8 fixture verifies (VERIFIED) and WATCH
  reaches the exact claim tick and score; a V8-recorded Uncharted operation replay (generated map + rule) verifies;
  spoofed daily / operation links show UNVERIFIED. No `sim/math.ts` needed. The live-share tests stay Chromium-only
  (clipboard permissions; requested per engine so WebKit contexts open).
- **Portal builds:** the strip regex missed the annotated `pages-only:start (…)` marker, so zips kept the Pages
  canonical / OG block and failed the checklist; fixed, both zips pass.
- **Gate:** typecheck, vitest (849), balance (22 + 1 skipped), build, full Playwright (136 passed across chromium,
  webkit, portal-sizes, iPhone 15 / Pixel 7 portrait + landscape; 38 skipped = SHOTS-only and Chromium-only cases),
  offline e2e, `package:portals`, media regenerated (`node scripts/capture-media.ts`) and reviewed.
- **Screenshots:** `tests/e2e/p4-shots.spec.ts` (`SHOTS=1`) → `docs/screenshots/phase4/` (curated), each scene also
  runs the overflow check. Fix from review: on 641–900 px tall desktops the title scales with height so the update
  chip is on screen without scrolling. Phones scroll the start screen by design (daily + operation cards).
- **Security pass (Phase 4 inputs):** `innerHTML` / `elHtml` only receive static markup, catalog text and numbers;
  replay / rivals / operation labels render via `textContent`. `#r=` is shape-checked and length-capped, decompression
  and command count bounded, every header field validated (new: operation ≤ 100 000, rule ∈ `OP_RULE_IDS`, then bound
  to the week). `?c=` is `[A-Za-z0-9_-]{4,64}`, canonical base64url, ids checked; `?mapseed` uint32; no URL parameter
  selects an operation or a locale (locale comes from settings / `matchLocale` whitelist, portal locale likewise).
  Portal SDK values are coerced (`!!muteAudio`, locale whitelisted). The worker reply is shape-checked
  (`cleanResult`); the service worker's version reply is now length-bounded. Residual: the Pages origin is shared,
  so another same-origin page could post `skipWaiting` to a waiting worker (it only activates an already-fetched
  deploy); accepted.
- **Known, not fixed:** on 360 px portrait a 5-digit Solite count (god/debug money) runs under the speed button
  (`docs/media/portrait-3.png`); normal runs stay at 4 digits.

