# Phase 4 — Spread: technical plan

Roadmap items: 4.1 Portal adapter, 4.2 Offline PWA, 4.3 Verified replays + rivals, 4.4 Discoverability pack,
4.5 Rotating Operations, 4.6 Localisation, 4.7 Shifting Sands (stretch). Medium detail: **refine against post-phase-3
code before dispatch.**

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

## P4-0 — Portal contract (sonnet, tiny)

Create `src/app/portal/types.ts` and `src/app/portal/index.ts` exporting:

```ts
export interface PortalAdapter {
  name: 'none' | 'crazygames' | 'poki';
  init(): Promise<void>;
  gameplayStart(): void; gameplayStop(): void; happyMoment(): void;
  muteChanged(muted: boolean): void;
  openLink(url: string): void;
  capabilities: { share: boolean; installHint: boolean; externalLinks: boolean };
  onHostMute(cb: (muted: boolean) => void): void;
  onHostPause(cb: (paused: boolean) => void): void;
}
export const portal: PortalAdapter;   // 'none' implementation: capabilities all true, everything else no-op
```

Append bus events `gameplay_start`, `gameplay_stop`, `happy_moment`. Share (2.7) and the install hint read
`portal.capabilities` from here. No other change.

---

## P4-A — Portal adapter and portal builds (sonnet)

**OWNS:** `src/app/portal/{none,crazygames,poki}.ts`, `src/app/portal/index.ts` (selection by
`import.meta.env.VITE_PORTAL`), `src/app/features/portal.ts`, `vite.config.ts` (modes `crazygames`, `poki` →
`outDir: dist-<portal>`, inject the SDK `<script>` only in that mode via a small Vite plugin), `package.json` scripts
(`build:crazygames`, `build:poki`, `package:portals`), `scripts/package-portal.sh` (zip + checklist),
`scripts/portal-checklist.mjs`, tests.

Tasks: event mapping — `gameplay_start` on first input of a run and on resume, `gameplay_stop` on pause, menu, draft
overlay and run end, **never twice in a row** (state machine in `features/portal.ts`, unit-tested); `happy_moment` on
victory, medal and new best; host mute → `audio.setMuted`; host pause → `game.pause`. Telemetry sink forwards to the
adapter. Portal builds hide share and install hint via capabilities and route links through `openLink`. Adapters load
the SDK lazily and fall back to `none` behaviour if the SDK global is absent (offline test).

Checklist script (run by `package-portal.sh`): zip size, no external URLs in built JS/HTML except the SDK host, no
`__game` write methods without `?test`, `index.html` relative paths. e2e `p4-a-portal.spec.ts` serves `dist-poki` with
a fake SDK global injected by `page.addInitScript` and asserts the event order for start → pause → resume → lose →
retry.

---

## P4-B — Offline PWA and discoverability pack (opus)

**OWNS:** `public/sw.js` (hand-written, no Workbox), `public/sw-kill.json`, `src/app/pwa.ts`,
`src/app/features/pwa.ts`, `index.html` (meta, OG/Twitter tags, canonical, JSON-LD, `<noscript>`), `public/manifest.webmanifest`
(screenshots, Daily shortcut), `public/og.png` (generated), `scripts/deploy.sh` (version stamp + precache list),
`scripts/capture-media.ts` (Playwright script, not a test), `playwright.config.ts` (a `media` project excluded from
the default run), `docs/media/**`, `README.md` (landing rewrite), tests.

4.2 specs: registration only when `import.meta.env.VITE_PORTAL` is unset and `location.protocol === 'https:'` or
localhost with `?sw=1`. Precache list = hashed `dist/assets/*` written into `sw.js` by the build (Vite plugin or
`deploy.sh` step replacing a `__PRECACHE__` token) with `__BUILD_ID__`. `index.html`: network-first with cache
fallback; assets: cache-first. On a new worker waiting → `UPDATE READY — TAP TO RELOAD` chip in start `footer` slot
only (never mid-run) → `postMessage('skipWaiting')` + reload. Kill switch: the worker fetches `sw-kill.json`
(network-only) on activate and on each navigation; `{ "kill": true }` → unregister + clear caches. Install hint chip
after the second session (`pwa` slice counts sessions), dismissible, hidden in portal builds and when already
`display-mode: standalone`. `docs/MOBILE.md` decision 5 gets a dated note pointing here.

4.4 specs: metadata in `index.html`; `capture-media.ts` drives `?autoplay&seed=…&speed=…` to scripted moments (boss
death, orbital strike, combo callout) per map, writes cover 1200×630 (`public/og.png` + `docs/media/cover.png`),
5 screenshots per orientation, and a ~6 s clip (Playwright video → keep as `.webm`; GIF conversion is an owner action
if wanted). Optional image card from 2.7 deferred here: only if trivial after capture works. README becomes a landing
page (clip at top, play link, features, controls, dev section at the bottom).

Tests: e2e `p4-b-offline.spec.ts` — load, wait for SW active, `context.setOffline(true)`, reload, game boots and
starts; update flow with two builds (change `__BUILD_ID__`) shows the chip on the start screen and not during a run;
kill switch unregisters. Unit: precache-list generator, install-hint rules.

---

## P4-C — Verified replays and Rivals (opus)

**OWNS:** `src/sim/replay.ts`, `src/app/game.ts` (record hook in `wrap()`, playback mode), `src/app/runCode.ts`
(replay payload in the hash), `src/app/features/replay.ts`, `src/ui/rivals.ts` + css, `src/ui/watch.ts` (playback
controls), `rivals` slice, tests. May touch `src/app/share.ts` to append the replay hash (one function).

Specs: record `{ tick, cmd, args }` for every successful command (cannon shots delta-encoded: tick delta varint +
quantised x/z to 0.25 u as int16); header = run code v1; compress with `CompressionStream('deflate-raw')`; link format
`…/?c=<code>#r=<base64url>`; cap 2 000 chars, else fall back to the 2.7 short code (unverified). Opening a replay link:
re-simulate headlessly in chunks on `requestIdleCallback` / a Worker (`src/app/replayWorker.ts`) at max speed,
compare final score and `rngState` with the claim → **VERIFIED** / **UNVERIFIED** (never "fake"; OVERVIEW §5 #14), then
WATCH (real renderer, speed 4×, input disabled) or BEAT IT. Verified friend results stored per daily and per map in
`rivals` (cap 50 rows).

Cross-engine check: a Playwright `webkit` project running `p4-c-replay.spec.ts` verifies a Chromium-recorded replay.
If it fails, implement the contingency: route `Math.sin/cos/atan2/pow/exp` in `src/sim` through `sim/math.ts`
polynomial/fdlibm-style implementations, re-baseline the golden (balance-neutral check via the matrix), and repeat.

Tests: record → playback `toEqual` final state for scripted and bot runs on all maps; codec round trip and size of a
full Siege run within the cap (assert against the cap constant); tamper detection; e2e open a replay link in a fresh
context → VERIFIED → WATCH reaches `gameOver`.

---

## P4-D — Rotating Operations (sonnet)

**OWNS:** `src/app/rotation.ts` (add `weeklyOperation(isoWeek)` and `monthlyBadge(month)`), `src/ui/daily.ts` →
`src/ui/operations.ts` (daily + weekly panel), `src/app/features/operations.ts`, `rotation` slice, tests.

Specs: ISO week (UTC) → fixed map + three mutators + one special rule from a whitelist of existing mods (no new sim
code), own medal, Core reward; "Scorched Month" badge for clearing all four or five operations of a calendar month on
Scorched; past weeks replayable at half reward. Epoch-versioned like the daily.

Tests: pinned ISO weeks incl. week 53 (2026-W53 / 2032-W53) and year boundaries; reward rules; e2e weekly card visible
and starts the right config.

---

## P4-E — Localisation (sonnet, alone)

**OWNS:** `src/ui/i18n.ts`, `src/ui/locales/{en,es,pt,de,fr,uk,pl,tr,ja}.ts`, every `src/ui/**` file (string
extraction from the `S` constants), `src/sim/constants.ts` + `src/sim/combo.ts` (callouts become ids; presentation maps
ids to strings), `locale` slice + settings control, `tests/e2e/p4-e-i18n.spec.ts`.

Specs: `t(id, params?)`, `Intl.NumberFormat` for numbers, locale from settings → portal SDK → `navigator.language` →
`en`. Translations are machine-drafted by the agent and marked `// review` for the owner (accuracy is a section 8
concern; CrazyGames requires English to be correct). Layout e2e renders the longest locale (`de`, then `uk`) on
360×740 and 640×360 with no overflow.

---

## P4-F — Shifting Sands generated maps (opus, stretch)

**OWNS:** `src/sim/mapgen.ts`, `src/sim/data/maps/index.ts` (resolve `gen:<seed>` ids), `src/render/looks/gen.ts`,
`rotation.ts` (weekly "Uncharted" operation), `scripts/balance-matrix.mjs` (generated-map sweep), tests.

Specs: seeded generator → `MapDef` with 1–3 ground lanes (min length, min bends), pads scored for coverage, air lanes,
palette; validation = structural checks + the bot must land inside the Veteran band on seeds 1–5 before the map is
offered (validated seeds list precomputed by the script into `src/sim/data/maps/genSeeds.ts`, so the client never runs
the bot). Property tests over 500 seeds (valid geometry, determinism).

---

## Phase 4 — Integration and verification

1. P4-0 merged; worktrees `p4/a-portal`, `p4/b-pwa-media`, `p4/c-replay`, `p4/d-operations`.
2. Merge order **A → B → C → D**; expected conflicts: `vite.config.ts` (A modes vs B precache plugin — B adds its
   plugin to the `plugins` array after A's; prescribe that B rebases on A before merge), `package.json` scripts.
3. P4-E alone; P4-F only if the gate is green and time remains.
4. Gate (OVERVIEW §6) plus: `npm run package:portals` checklist; offline e2e; WebKit replay check; media regenerated
   (`npx tsx scripts/capture-media.ts` or `node --experimental-strip-types`), reviewed by eye; link preview checked
   with the OG image path resolving under `base: './'` (absolute canonical URL required — owner supplies domain; use
   the Pages URL until then).
5. `npm run deploy`; tag `phase-4`. Hand the owner the section 8 checklist with the portal zips and media paths.
