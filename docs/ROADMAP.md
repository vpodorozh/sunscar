# SUNSCAR — Producer's Roadmap

Date: 2027-01-01. Audience: the technical lead who splits this into work packages, and the owner.
Scope: what SUNSCAR needs, beyond the current build, to become a web game people finish, come back to and pass on.

Hard constraints on everything in sections 4–7:

- Static hosting only (GitHub Pages, `base: './'`). No backend, no accounts, no payments, no paid services.
- Procedural geometry and synthesised audio only. No purchased or downloaded assets.
- Implementable by coding agents in this repo, verifiable by `npm test`, `npm run test:e2e` and the bot harness.
- Anything that needs a human or a business decision lives in section 8, not in a phase.

---

## 1. Where we are

| Area | State today |
|---|---|
| Content | 1 map ("The Scar": 2 ground lanes, 2 air lanes, 22 pads), 6 turrets × 3 tiers × 2 branches, 8 enemies incl. Leviathan boss, 20 waves + endless generator, 3 player abilities |
| Feel | Full juice spec (trauma shake, hit-stop, debris, damage numbers, combo callouts), fully synthesised audio and music |
| Tech | Three.js + TypeScript + Vite. Pure deterministic sim in `src/sim` (seeded RNG, fixed 1/60 step, command API, bot). 206 unit tests, Playwright smoke + mobile specs |
| Size | One JS chunk, 791 KB raw / about 212 KB gzip, plus 25 KB CSS. No external requests |
| Mobile | Touch gestures, both orientations, device quality tiers, manifest + icons (in progress, `docs/MOBILE.md`). No service worker by decision |
| Persistence | None. `localStorage` holds one flag (rotate-hint dismissed). Nothing survives a tab close: no best score, no settings, no progress |
| Session | One mode. 20 waves take 18–25 min at 1x (about 8 min for the bot calling every wave early). Losing sends you back to wave 1 of the same map |
| Distribution | GitHub Pages URL only. No share feature, no page metadata, no portal build |

What this means as a product: the first ten minutes are strong and the tenth hour does not exist. A player who wins
once has seen everything, and a player who closes the tab leaves no trace. The roadmap fixes that in the order
**keep them → bring them back → give them more → let them spread it**.

Three assets we already own and should exploit, because competitors usually do not have them:

1. **Determinism.** Same seed + same commands = same run. That gives us daily challenges, "beat my run" links and
   verifiable scores with no server.
2. **Tiny download.** About 0.24 MB gzip against portal targets of 5–8 MB (Poki) and 50 MB (CrazyGames). We can spend
   a little of this on content and still load faster than nearly everything on a portal.
3. **A bot and a balance harness.** Every new map, enemy and difficulty can be balance-gated in CI instead of by feel.

---

## 2. What the research says

Sources are listed in section 10. Confidence notes are inline; several widely repeated claims could not be traced to
primary data and are marked as such.

| Finding | Source quality | What we do with it |
|---|---|---|
| Web players behave like feed scrollers: no install cost, so the first seconds decide. Poki's own rule of thumb is a couple of percent of players lost per extra megabyte before play, and a loading time over 10 s loses them | Poki developer blog and requirements (primary) | Keep the bundle budget as a CI gate. First wave must be firing within seconds of the first click |
| Portals want players in gameplay immediately: CrazyGames allows at most one click before gameplay; Poki asks for minimal menus, skippable intros and visual rather than text tutorials | CrazyGames and Poki docs (primary) | Onboarding-by-play, no tutorial screens, start button stays the only gate |
| "Give power first": start strong for about ten seconds, then let the player earn it back | Poki blog interview (one practitioner's advice) | First-run opening wave is a pre-armed power fantasy (item 1.4) |
| Poki requires portrait to work; CrazyGames checks legibility at 800 × 450 and a list of 16:9 iframe sizes, and asks games to avoid `Escape` and to map keys by physical layout (AZERTY) | Portal docs (primary) | Portrait already supported. Add iframe-size e2e checks and `KeyboardEvent.code` mapping (items 1.3, 1.6) |
| Progress must be saved, or the player told it is not; `localStorage` wrapped in try/catch so incognito works | Poki requirements (primary) | Profile service (item 1.1) |
| Portals judge games on playtime, conversion-to-gameplay and retention from their own dashboards. No portal publishes target numbers | CrazyGames docs; Playgama FAQ (secondary) | We set our own targets (section 3) and treat them as hypotheses |
| Loose retention reference from mobile apps: median D1 about 22%, top decile about 40%; median D7 about 4%, top decile 11–12% | GameAnalytics 2025/2026 benchmark summaries (secondary, mobile installs, not web) | Used only as an order-of-magnitude anchor |
| Tower defense players stay longer per session than most casual genres, and the genre absorbs cheap meta features well: daily challenges, randomised waves, gradual tower releases, small regular content drops | GameAnalytics genre article (no figures published outside the paid report) | Phases 2 and 3 |
| Bloons TD 6 replay structure: many maps × difficulty medals per map, a daily challenge, a large tree of small permanent upgrades, streak achievements. Steam achievement data shows a long tail: about 23% of players earn a full-medal map, about 6% a perfect week of dailies | Bloons wiki, Steam global stats (community data) | Medals per map × difficulty (2.2), daily with streak (2.6), a small perk tree (2.3). Dailies serve a minority, so they must be cheap to build |
| Rogue Tower's replay comes from a map that changes each run plus a draft of upgrades plus small permanent boosts; players also complain when draft randomness decides the run | Store page and reviews (secondary; design rationale inferred) | Boon draft in endless with 1-of-3 choice and no dead picks (3.5). Seeded map generator only as a late stretch (4.7) |
| Wordle's share grid spread because it was spoiler-free, needed no login, was one tap, and everyone played the same puzzle that day. The feature was copied from what players were already doing by hand | Wardle interview via Game Developer | One shared daily seed, one-tap share of a text block that brags without spoiling (2.7) |
| itch.io discovery rewards a playable web build, a strong cover image, screenshots and correct tags; jams are reported as the main organic driver | Forum posts and a third-party guide (anecdotal) | Automated capture of cover, screenshots and a clip (4.4); submission itself is an owner action |

Not found: any published D1/D7 figures for browser portals, and any primary design write-up of Kingdom Rush's
star/heroic/iron structure (the existing `docs/DESIGN.md` already cites its level-design article). Kingdom Rush's
three-stars-plus-two-challenge-modes-per-level structure is used below from general knowledge of the game, not from a
source fetched for this document.

---

## 3. What success means

### 3.1 Identity guardrails (a feature that breaks one of these is cut)

1. **Instant action.** One click from page load to the countdown. No mandatory screen between defeat and retry.
2. **No lore.** No story text, characters, dialogue or codex. Names and callouts only. Original desert-planet setting:
   no names, factions, vehicles or designs from any existing franchise (`docs/DESIGN.md` §14 stays in force for all
   new content).
3. **Visceral destruction.** New content is judged first on how it dies or how it kills. Meta systems never add a
   screen the player must read before shooting.
4. **Meta adds variety, not grind.** All six current turrets are available in run one. Permanent power is capped
   (section 5, item 2.3) so a new player's run and a veteran's run are the same game.

### 3.2 Targets

Three tiers, because with no backend we cannot see live players until the owner switches on a portal dashboard or an
analytics service (section 8).

**A. Gates agents can verify in this repo (must pass at the end of every phase)**

| Metric | Target | How it is measured |
|---|---|---|
| Initial download (JS + CSS, gzip) | ≤ 400 KB by end of roadmap; hard fail at 600 KB | build script prints sizes; unit test on the manifest |
| Click-to-first-shot | ≤ 12 s after pressing Start on a first visit | e2e timing via `window.__game` |
| External network requests | 0 | e2e request listener |
| Frame rate | 60 fps desktop tier, ≥ 30 fps `mobile-low` in wave 20 | existing `perf()` hook in e2e |
| Console errors across a full bot run on every map and difficulty | 0 | e2e + `__game.errors` |
| Legible at 800 × 450 and 640 × 360, both orientations on phone sizes | no clipped or overlapping HUD | e2e screenshots at portal iframe sizes |
| Balance envelope per map × difficulty | greedy bot win rate inside the band defined in item 3.6 | `tests/unit/balance.test.ts` |
| Save integrity | profile survives reload, corrupt data, blocked storage and version migration | unit tests |

**B. Design proxies (measured with the bot and the local telemetry of item 1.7)**

| Proxy | Target |
|---|---|
| Length of a standard run, human pacing | 10–14 min (down from 18–25) via the Skirmish/Siege split in item 2.2 |
| Time from defeat screen to shooting again | ≤ 5 s, one input |
| Distinct goals visible to a player who has just won once | ≥ 10 (medals, feats, daily, unlocks) |
| Hours of non-repeating goals for a completionist | ≥ 10 h by end of phase 3 |

**C. Live targets (hypotheses; measurable only after an owner action in section 8)**

| Metric | Target | Basis |
|---|---|---|
| Conversion to gameplay (loads that reach the first wave) | ≥ 80% | portals rank on it; we are one click and a quarter megabyte |
| Median first session | ≥ 8 min | TD sessions run long; one Skirmish run |
| Players starting a second run in the same session | ≥ 40% | measures the retry loop |
| D1 return | ≥ 15% on the open web, ≥ 20% on a portal | between mobile median (about 22%) and the weaker pull of a bookmark-less web game |
| D7 return | ≥ 4% | mobile median |
| Daily challenge participation among returning players | ≥ 30% | it is the main reason to return |
| Share actions per 100 completed runs | ≥ 3 | no reference figure found; our own guess |
| Portal outcome | accepted for basic launch on CrazyGames and listed on itch.io; passes Poki's technical requirements | section 8 |

---

## 4. Phase overview

| Phase | Name | Goal | Items | Depends on |
|---|---|---|---|---|
| 1 | **Hold** | Nothing is lost when the tab closes; a first-time player is shooting in seconds; the build is portal-clean | 7 | mobile work landing |
| 2 | **Return** | A reason to play tomorrow and a reason to replay today | 7 | 1.1, 1.2 |
| 3 | **Expand** | Three times the content, balance-gated | 6 | 2.1 |
| 4 | **Spread** | The game can be installed, embedded, shared and verified | 7 | 1–3 |

27 items. Size: **S** = one agent, one focused package, few files. **M** = one agent, several files plus tests.
**L** = cross-cutting; split into two or three packages. Priority: **P0** = the phase fails without it, **P1** =
strongly wanted, **P2** = cut first if the session runs long.

Rule for parallel work, carried over from `docs/MOBILE.md`: packages in the same wave must not share files. The
"Touches" column exists so the lead can check that. Files that many items want (`src/main.ts`, `src/ui/menus.ts`,
`src/ui/styles.css`, `src/sim/types.ts`) are the contention points; section 7 proposes a split.

---

## 5. Phases

### Phase 1 — Hold

Goal: fix the leaks in the existing game before adding anything to it.

| # | Item | Pri | Size | Why it matters | Touches |
|---|---|---|---|---|---|
| 1.1 | **Profile and save service.** One versioned JSON document in `localStorage` (`sunscar.profile.v1`): settings, bests, unlocks, medals, feats, daily history, counters. Every access in try/catch with an in-memory fallback; schema migration function; corrupt data resets cleanly; "Reset progress" in settings. Export/import as a copy-paste text code (the only cross-device path without accounts) | P0 | M | Everything in phase 2 stores data here. Poki requires saved progress and incognito safety. Safari clears storage aggressively, so export matters | new `src/app/profile.ts`, new `tests/unit/profile.test.ts`; `src/main.ts` (wiring); move the rotate-hint flag out of `src/ui/menus.ts` |
| 1.2 | **Score and run summary.** A single deterministic score computed in the sim (waves cleared, core left, speed of early calls, best combo, difficulty multiplier). End screen shows score, a letter grade, "NEW BEST" against the profile, and the deltas versus the previous best. Retry stays the primary button | P0 | S | A run needs one number to beat; it is the base for bests, dailies, sharing and medals | `src/sim/types.ts`, new `src/sim/score.ts`, `src/sim/snapshot.ts`, `src/ui/menus.ts`, `src/ui/styles.css`, unit tests |
| 1.3 | **Settings and accessibility.** Pause-menu panel: master/music/SFX volume, screen-shake intensity (0–100%), flash reduction, hit-stop on/off, damage numbers on/off, quality tier override, default game speed. Honour `prefers-reduced-motion` on first run. Colour-independent cues: enemy-type glyphs in the wave preview, shape-coded pad and range states. Keys mapped by `KeyboardEvent.code` so WASD works on AZERTY; `P` documented as the pause key with `Esc` kept only as a secondary | P0 | M | The juice that defines the game is exactly what some players cannot tolerate; without a dial they leave. Portal guidelines ask for physical key mapping and warn against `Escape` | new `src/ui/settings.ts`; `src/fx/shake.ts`, `src/fx/hitstop.ts`, `src/fx/juice.ts`, `src/fx/damageNumbers.ts` (read multipliers); `src/audio/index.ts`, `src/audio/engine.ts` (buses); `src/app/input.ts`, `src/app/quality.ts`; `src/ui/wavePreview.ts`, `src/ui/styles.css` |
| 1.4 | **Onboarding by play.** First run only (profile flag): the countdown is cut to 3 s and the player starts with two pre-built turrets already firing at a dense opening swarm, plus a pulsing ring on the ground that says "HOLD TO FIRE". Then three contextual ghost prompts, each shown once and dismissed by doing the action: build on a glowing pad, upgrade when affordable, use Orbital when it first comes off cooldown on a cluster. No modal, no text block, fully skippable by ignoring it. Start-screen control legend shrinks to a single line | P0 | M | First seconds decide whether a web player stays. Portals require visual, skippable onboarding. "Power first" puts the catharsis before the learning | new `src/ui/coach.ts`; `src/sim/state.ts` and `src/sim/types.ts` (optional `GameConfig.opening` preset, default unchanged so determinism tests stay green); `src/app/game.ts`; `src/ui/menus.ts`, `src/ui/styles.css`; e2e |
| 1.5 | **Autosave and resume.** At every wave-clear the run is snapshotted into the profile (full `GameState` between waves is small and plain data). On load with a live snapshot the start screen offers CONTINUE WAVE N above START. Cleared on win or loss | P1 | M | Mobile browsers kill background tabs; a 12-minute run lost to a phone call is a lost player | new `src/sim/serialize.ts` + round-trip determinism test; `src/app/game.ts`, `src/app/profile.ts`, `src/ui/menus.ts` |
| 1.6 | **Boot and portal hygiene.** Inline critical CSS and a first-paint title so something is visible before JS parses; lazy-create audio graph and post-processing after first input; bundle-size report in `npm run build` with the gates from 3.2-A; `window.__game` kept for tests but write-capable methods gated behind `?debug` or a build flag; no context-menu, selection or scroll leakage when embedded in an iframe; e2e screenshots at 640 × 360, 800 × 450, 836 × 470, 1031 × 580 and the existing phone sizes; pause on `visibilitychange` and on iframe blur | P0 | M | Load speed is the cheapest retention lever. Poki asks for debug code removed and no scroll leakage; CrazyGames checks those iframe sizes | `index.html`, `vite.config.ts`, `src/main.ts`, `src/app/debugHook.ts`, `src/app/loop.ts`, `src/render/renderer.ts`, new `scripts/size-report.mjs`, `tests/e2e/*`, `playwright.config.ts` |
| 1.7 | **Telemetry-lite.** A typed event bus (`run_start`, `first_shot`, `wave_clear`, `run_end`, `retry`, `share`, `setting_changed`, …) with two sinks: counters in the profile (runs, wins, time played, days played, last-played date, funnel step reached) and a no-op external sink interface that a portal SDK or analytics script can implement later. A `?stats` overlay shows the local numbers | P1 | S | We cannot improve what we cannot see, and we may not send data anywhere. Local counters also feed feats (2.4) and the returning-player logic for dailies. The sink interface is what makes section 8's analytics a one-file change | new `src/app/telemetry.ts`; `src/app/game.ts` (emit), `src/app/profile.ts`; unit tests |

Exit criteria: a player can close the tab mid-run and continue; a first-time player fires the cannon inside 12 s;
shake at 0% and reduced motion both produce a playable, readable game; all tier-A gates pass.

---

### Phase 2 — Return

Goal: after the first win there are at least ten visible things left to do, and one of them is new every day.

| # | Item | Pri | Size | Why it matters | Touches |
|---|---|---|---|---|---|
| 2.1 | **Map as data.** Today lanes, pads, gate, core, fortress box and play bounds are module constants imported by twelve files. Introduce `MapDef` (lanes, air lanes, pads, gate/core, bounds, terrain seed, palette, storm rule, wave table id) carried in `GameConfig` and `GameState`; sim and render read it from state. "The Scar" becomes `maps/scar.ts` with byte-identical behaviour (existing determinism tests are the proof). Terrain, props and fortress placement are generated from the `MapDef` | P0 | L | Blocks every new map, the daily rotation and the generator. Pure refactor, so it should land alone and first | `src/sim/data/map.ts` → `src/sim/data/maps/*`; `src/sim/types.ts`, `constants.ts`, `state.ts`, `enemies.ts`, `targeting.ts`, `turrets.ts`, `bot.ts`, `waves.ts`; `src/render/terrain.ts`, `props.ts`, `fortress.ts`, `enemyViews.ts`, `overlays.ts`, `camera.ts`; `src/ui/hud.ts`, `wavePreview.ts`; all map-dependent tests |
| 2.2 | **Modes, difficulty and medals.** Two run lengths: **Skirmish** (10 waves ending on the first Leviathan, about 8–10 min, the new default) and **Siege** (the current 20). Three difficulties as data multipliers on enemy HP, bounty, core integrity and early-call bonus: Recruit, Veteran (today's tuning), Scorched. Each map × length × difficulty awards a medal; a flawless run (no leaks) upgrades it. A compact select strip on the start screen: map, length, difficulty, then START. The last choice is remembered so returning players still press one button | P0 | M | Shorter default run fits web sessions; difficulty tiers let both casual and expert players find the fight; medals turn one map into 6–12 goals (the Bloons/Kingdom Rush structure) | new `src/sim/data/modes.ts`; `src/sim/types.ts`, `state.ts`, `waves.ts`, `economy.ts`, `step.ts` (win condition); `src/ui/menus.ts`, new `src/ui/select.ts`; `src/app/profile.ts`; balance tests |
| 2.3 | **Arsenal: capped meta-progression.** Runs pay **Cores** (from score, medals, feats, daily). Cores buy from a flat list, not a deep tree: (a) about 12 small perks, each ≤ 5% and total permanent power capped near +15% (start Solite, cannon cooldown, sell refund, orbital radius…); (b) unlocks for the new turrets, maps and mutators from phase 3; (c) cosmetic trail/explosion palettes. All six current turrets stay free. Scorched difficulty and the daily ignore perks so scores stay comparable | P0 | M | The most-cited reason TD players return. Capping power keeps the balance harness valid and respects guardrail 4. Cosmetics give late spenders a sink without inflating power | new `src/sim/data/perks.ts`, `src/sim/perks.ts` (applied through `GameConfig`, so the sim stays pure); new `src/ui/arsenal.ts`; `src/app/profile.ts`; `src/render/palette.ts`, `src/fx/particles.ts` (cosmetic palettes); unit tests |
| 2.4 | **Feats.** About 30 achievements driven by the event bus: skill (win with core untouched, ×40 combo, kill a Leviathan during one surfacing), style (win with one turret type, no cannon shots, all early calls), volume (10 000 kills, 50 runs), discovery (build every branch). Toast on unlock using the existing callout style, a grid in the Arsenal screen, each pays Cores | P1 | M | Cheap goals that point players at parts of the game they have not tried; they multiply the value of existing content | new `src/app/feats.ts`, `src/sim/data/feats.ts` (pure predicates over events and stats); `src/ui/flyers.ts` or new `src/ui/toasts.ts`; `src/ui/arsenal.ts`; unit tests |
| 2.5 | **Mutators.** 10–12 run modifiers as data: Swarm (double count, half HP), Glass Core (integrity 5, ×2 score), Blackout (permanent storm), Ironclad (+armor), No Bastion, Rich Veins, Fast Forward (timer halved), Air Raid, Twin Worms, Budget (10 pads), Overclock (overcharge permanent, cooldowns doubled). Each has a score multiplier. Selectable in a custom run once unlocked; consumed by the daily and weekly rotations | P1 | M | Each mutator is a new game for the price of a few lines of data; they are the raw material for daily variety | new `src/sim/data/mutators.ts`; hooks in `src/sim/waves.ts`, `state.ts`, `abilities.ts`, `economy.ts`; `src/ui/select.ts`; `src/sim/bot.ts` (must cope); unit tests |
| 2.6 | **Daily Strike.** UTC date → seed, map, length and two mutators, identical for every player. One scored attempt per day (practice retries allowed, flagged unscored), streak counter with a one-day grace, a calendar strip of the last 14 days, a Core bonus and a countdown to the next one. Fixed loadout rules so perks do not affect the score. Entry is one button on the start screen that shows today's mutator icons | P0 | M | The only system here that gives a reason to come back on a specific day, and it costs no content. Same seed for everyone is what makes results comparable and worth sharing | new `src/app/daily.ts` (pure date → config, unit-tested against fixed dates); `src/ui/menus.ts`, new `src/ui/daily.ts`; `src/app/profile.ts`, `src/app/params.ts` (`?daily=YYYY-MM-DD` for tests) |
| 2.7 | **Share.** End screen button → Web Share API with clipboard fallback. Payload is a short text block: title, mode or daily number, score and grade, a row of twenty wave glyphs (clean, leaked, boss killed, fell here), streak, and a link. The link carries the run configuration (`?c=` compact code: map, length, difficulty, mutators, seed) so the recipient plays the same run and sees "BEAT 48 210". Optional image card rendered from the game canvas plus an overlay for platforms that take files | P0 | M | The only zero-cost acquisition channel we have. Spoiler-free, login-free, one tap, and the link drops the friend straight into the same fight | new `src/app/share.ts`, `src/app/runCode.ts` (encode/decode + unit tests); `src/app/params.ts`; `src/ui/menus.ts`; `src/sim/stats` additions in `types.ts` (per-wave outcome log) |

Exit criteria: profile shows medals for at least 6 map-mode-difficulty cells on The Scar; daily is reproducible from
a date in tests; a shared link opened in a fresh browser starts the same seeded run in one click; bot wins Veteran and
loses Scorched without perks at the rates set in 3.6.

---

### Phase 3 — Expand

Goal: triple the content while every addition is judged on how it looks dying or killing, and gated by the bot.

| # | Item | Pri | Size | Why it matters | Touches |
|---|---|---|---|---|---|
| 3.1 | **Two new maps (three total).** Each changes the question the player answers, not just the lane drawing. **Glasspan**: one very long switchback lane across a fused-glass flat, 14 pads, air lanes cross it at right angles; rewards range and splash, punishes over-building early. **Twin Maw**: two lanes that never merge and hit the fortress from opposite flanks (two gates), 24 pads split evenly, storms alternate sides; forces splitting the budget. Own palette, sky tint, prop set and wave table for each; all procedural | P0 | L (one package per map, after 2.1) | Map count is the strongest replay multiplier in the genre and multiplies medals, dailies and feats. Three distinct maps beat ten similar ones | new `src/sim/data/maps/glasspan.ts`, `twinmaw.ts`, matching wave tables in `src/sim/data/waves/`; `src/render/terrain.ts`, `props.ts`, `sky.ts`, `palette.ts`, `weather.ts`; `src/sim/enemies.ts` (multi-gate leak), `src/render/fortress.ts`; balance tests per map |
| 3.2 | **Two new turrets (eight total), each with two branches.** Chosen to fill real gaps rather than overlap. **Rail Driver**: slow, pierces the whole lane in a line; value depends entirely on pad alignment with straight segments (branches: Skewer = more pierce and armor pierce; Shockline = leaves a short burning trail). **Mine Layer**: seeds the lane within range during quiet moments, mines detonate on contact with a chain-reaction bonus; rewards early calls and gives scuttler swarms a spectacular answer (branches: Cluster Field; Tremor Charge, which forces a burrowed Leviathan to surface). Unlocked through the Arsenal after a few runs | P0 | L (one package per turret) | New verbs for the build decision, new kill spectacles, and the first content the Arsenal hands out | `src/sim/data/turrets.ts`, `src/sim/types.ts`, `turrets.ts`, `projectiles.ts`, `damage.ts`, `boss.ts`; `src/render/turretViews.ts`, `projectileViews.ts`, `geometry/builders.ts`; `src/fx/beams.ts`, `juice.ts`; `src/audio/sfx.ts`, `synth.ts`; `src/ui/hud.ts`, `icons.ts`, `turretPanel.ts` (8 cards must fit phone layouts); `src/sim/bot.ts` |
| 3.3 | **Four new enemies (twelve total).** Each breaks one habit. **Splitter**: bursts into four scuttlers on death (punishes pure single-target). **Jammer**: aura cuts turret range nearby, priority target (makes target modes matter). **Burrower**: tunnels under the first third of the lane, surfacing mid-map (punishes front-loading). **Bulwark**: slow frontal energy wall that absorbs hits for enemies behind it until flanked or broken by splash (rewards pad placement past bends). Distinct silhouette, death effect and audio signature for each | P0 | L (two packages of two) | Enemy variety is what stops one build from solving every wave; each death is a new piece of spectacle | `src/sim/data/enemies.ts`, `types.ts`, `enemies.ts`, `damage.ts`, `targeting.ts`, `waves.ts` (endless weights); `src/render/enemyViews.ts`, `geometry/builders.ts`; `src/fx/debris.ts`, `particles.ts`, `juice.ts`; `src/audio/sfx.ts`; `src/ui/wavePreview.ts`, `icons.ts` |
| 3.4 | **Second boss: the Sand Colossus (id `colossus`).** A towering walker-fortress for Glasspan and Twin Maw finales: three armour plates that must be shot off (each breaks with hit-stop and debris) before the core is exposed, and it periodically launches scuttler pods that land mid-lane. No burrowing, so it plays opposite to the Leviathan: always visible, a damage race | P1 | M | A map's finale is what players remember and share; one boss across three maps would flatten that | `src/sim/boss.ts` (generalise to a boss behaviour table), `data/enemies.ts`, `enemies.ts`; `src/render/enemyViews.ts`; `src/fx/juice.ts`, `hitstop.ts`; `src/audio/sfx.ts`, `music.ts` |
| 3.5 | **Endless with boon draft ("Gauntlet").** After each boss wave in endless (every 5 waves) time slows and three boon cards slide in; pick one, one tap, no reading beyond a line: chain lightning on cannon shots, turrets explode when sold, overcharge lasts until the wave ends, mortars fire twice, kills during storm pay double… About 24 boons, stackable, designed so no pick is dead. Own leaderboard row in the profile (best wave, best score) per map | P1 | M | This is the long-session mode: builds diverge run to run, and it is where the destruction escalates past what the fixed waves allow. Limiting drafts to boss waves keeps the no-pause action flow | new `src/sim/data/boons.ts`, `src/sim/boons.ts`; hooks in `damage.ts`, `turrets.ts`, `abilities.ts`, `economy.ts`; new `src/ui/draft.ts`; `src/sim/commands.ts` (`chooseBoon`), `bot.ts`; unit + determinism tests |
| 3.6 | **Balance harness v2.** Matrix run of the bot over every map × length × difficulty on seeds 1–10, with target bands written down and enforced: Recruit greedy bot wins 10/10 with core ≥ 12; Veteran wins ≥ 6/10 with core 1–16; Scorched greedy bot loses between 60% and 95% of the run; build-only bot loses every Veteran Siege. Bot learns the new turrets, mutators and boon choice. Results table appended to `docs/BALANCE.md`. Also a performance sweep: worst-case wave on each map under `mobile-low` | P0 | M | The only thing standing between a content drop and a broken difficulty curve when no human playtests between packages | `src/sim/bot.ts`, `tests/unit/balance.test.ts`, `tests/unit/helpers.ts`, new `scripts/balance-matrix.mjs`, `docs/BALANCE.md`, `tests/e2e/*` (perf) |

Exit criteria: 3 maps × 2 lengths × 3 difficulties = 18 medal cells, all inside their balance bands; 8 turrets and
12 enemies with unique silhouettes and death effects; wave-20 frame-rate gates hold on all three maps; bundle still
under the size gate.

---

### Phase 4 — Spread

Goal: the game can be installed, embedded on a portal, verified between friends and found by a search engine.

| # | Item | Pri | Size | Why it matters | Touches |
|---|---|---|---|---|---|
| 4.1 | **Portal adapter.** One interface (`init`, `gameplayStart`, `gameplayStop`, `happyMoment`, `muteChanged`, `openLink`) with three implementations selected by build flag: `none` (default, Pages), `crazygames`, `poki`. Fires start on first input and stop on pause, menu and run end, never twice in a row; mutes audio when the host asks; hides share links and the install hint in portal builds; separate `dist-<portal>/` outputs and zip script. Telemetry sink from 1.7 forwards to it. The portal SDK script is loaded only in that portal's build | P0 | M | Portals are where web-game audiences are. This makes submission a packaging step instead of a code project. It is code-only; creating accounts and submitting is section 8 | new `src/app/portal/*.ts`; `vite.config.ts` (modes), `package.json` scripts, new `scripts/package-portal.sh`; `src/main.ts`, `src/audio/index.ts`, `src/app/telemetry.ts`; unit tests with a fake SDK |
| 4.2 | **Offline PWA with safe updates.** Service worker, registered only in the Pages build: precache the hashed assets, network-first for `index.html`, a version stamp, and an in-game "UPDATE READY — tap to reload" chip shown only on the start screen. Kill-switch file so a bad worker can be retired. Install hint chip after the second session. This deliberately revisits `docs/MOBILE.md` decision 5; the network-first HTML and kill switch answer the stale-cache risk named there | P1 | M | Home-screen icon plus offline play is the closest a static site gets to an app's return rate, and the whole game is a quarter megabyte | new `public/sw.js` (or generated), `src/app/pwa.ts`, `index.html`, `public/manifest.webmanifest` (screenshots, shortcuts to Daily), `scripts/deploy.sh` (version stamp), e2e offline test |
| 4.3 | **Verified runs: replay codes and a rivals board.** Record the command log of a run (tick + command); with the seed it reproduces the run exactly. Compress and encode it into the share link's hash. Opening such a link verifies the claimed score by re-simulating headlessly at high speed, then offers WATCH (fast playback with the real renderer) or BEAT IT. Verified results from friends are stored in a local **Rivals** board per daily and per map. Cannon shots dominate the log, so encode them compactly and cap link length with a fallback to the unverified short code from 2.7 | P1 | L | This is the honest answer to "leaderboards without a backend": no global ranking, but scores between friends that cannot be faked, and a watchable replay, which is itself shareable content | new `src/sim/replay.ts` (record/playback, unit + determinism tests), `src/app/runCode.ts`, `src/app/game.ts` (record hook, playback mode), new `src/ui/rivals.ts`, `src/app/profile.ts`, `src/app/params.ts` |
| 4.4 | **Discoverability pack.** Page metadata: description, Open Graph and Twitter card tags, canonical URL, `VideoGame` JSON-LD, a static fallback paragraph inside `<noscript>`. A Playwright capture script that drives the bot to the most spectacular moments and writes the cover image, five screenshots per orientation and a short looping clip into `docs/media/` (also used for the manifest and the README). README rewritten as a landing page with the clip at the top | P0 | S–M | A link preview with an explosion in it is the difference between a click and a scroll. Every portal and itch.io page needs exactly these assets, and regenerating them by script keeps them current after each content drop | `index.html`, new `scripts/capture-media.ts`, `playwright.config.ts`, `README.md`, `public/` (og image), `docs/media/` |
| 4.5 | **Rotating Operations (content calendar with no server).** A weekly operation derived from the ISO week number: a fixed map + three mutators + a special rule, with its own medal and a Core reward; a monthly "Scorched Month" badge for clearing all four. Past weeks stay replayable for reduced reward. The calendar is pure code, so the game keeps serving new combinations for years without a deploy | P1 | S | Gives the cadence of live operations at zero running cost, and a second return rhythm (weekly) for players who miss dailies | `src/app/daily.ts` (generalise to `rotation.ts`), `src/ui/daily.ts`, `src/app/profile.ts`, unit tests pinned to fixed dates |
| 4.6 | **Localisation scaffold.** All UI strings moved to a table keyed by id; locale picked from `navigator.language` (or the portal SDK) with an override in settings. Ship English plus Spanish, Portuguese, German, French, Ukrainian, Polish, Turkish, Japanese; number formatting through `Intl`. The game has very little text by design, which makes this cheap. Layout tests for the longest strings on phone sizes | P2 | M | Portal audiences are largely non-English; CrazyGames requires English and asks that any other language be accurate. Low text volume makes the cost small | new `src/ui/i18n.ts`, `src/ui/locales/*.ts`; every file under `src/ui/`; `src/sim/constants.ts` (callouts become ids); e2e layout checks |
| 4.7 | **Stretch — "Shifting Sands" generated maps.** A seeded generator producing a valid `MapDef` (one to three lanes with a minimum length and bend count, pads scored for coverage, air lanes, palette), validated by the bot before it is offered. Used for a weekly "Uncharted" operation and as an endless-variety mode | P2 | L | Unlimited maps and a fresh daily layout, the Rogue Tower effect. It is last because a bad generated map is worse than no map; the three handcrafted ones carry the game without it | new `src/sim/mapgen.ts` + property tests; `src/render/terrain.ts`, `props.ts`; `src/app/rotation.ts`; `scripts/balance-matrix.mjs` |
| 4.8 | **Maps 2: three green maps with a trick each.** Mirage Hollow (grove pads grow their turrets, fords slow), Drowned Wadi (flash floods, low pads go under), Nightbloom (a player-toggled sand gate; the rested branch blooms). A shared map-mechanic layer in the sim, a replay opcode `mapAction` with a versioned payload, bot support, instanced flora and water, HUD chip and gate button, strings in all 9 locales. Done; see `docs/tech/MAPS2.md` §12 | P1 | L | New content with a new decision per map, and greenery gives the desert game visual range | `src/sim/mechanics/`, `src/sim/data/maps/`, `src/render/flora.ts`, `water.ts`, `mapFx/`, `src/ui/mechHud.ts` |
| 4.9 | **Fortress Works: Oasite forge and fortress upgrades.** A late-run sink: FORGE turns surplus Solite into Oasite; five cards (ARRAY, BATTERY wall guns, BASTION, PLATING, the GREEN FLASH) grow the fortress model. Replay opcodes `forge` / `fortify` / `fireFlash`, bot `surplus` / `rush`, fortress bands on all six hand-made maps. Shipped in 1.1.0 with Maps 2; see `docs/tech/FORTRESS.md` §13 | P1 | L | Late runs had nothing to buy, and Solite piled up; the sink keeps every wave's income meaningful | `src/sim/fortress.ts`, `src/sim/bot/fort.ts`, `src/render/fortressWorks.ts`, `src/fx/fortressFx.ts`, `src/ui/fortressPanel.ts`, `src/app/features/fortress.ts` |

Exit criteria: `npm run build:crazygames` and `build:poki` produce zips that pass an automated checklist (size, no
external requests except the SDK, events in the right order against a fake SDK); the Pages build works offline after
one visit and updates cleanly; a replay link verifies and plays back; link previews show the generated card.

---

## 6. Things we are deliberately not doing

| Not doing | Reason |
|---|---|
| Story, campaign cutscenes, characters, codex | Identity. Pure action |
| Global online leaderboards, accounts, cloud saves | Needs a backend. Replaced by daily seeds, verified replay links and export codes |
| Multiplayer or co-op | Backend and scope |
| Ads, in-app purchases, premium currency | Monetisation is an owner decision (section 8). The Arsenal is designed with no purchasable currency so nothing has to be unpicked |
| Energy timers, login-reward calendars, push notifications | They trade goodwill for short-term returns and contradict "instant action". The daily is the only appointment mechanic |
| Hero units, deck building, gacha | Genre drift; each is a game in itself |
| Ten-plus maps | Three distinct maps plus mutators and rotations beat many similar ones at our scope |
| WebGPU renderer | WebGL reaches everyone; Poki reports WebGPU at roughly two thirds of its players. No player-visible gain for the cost |

---

## 7. Notes for the technical lead

**Order inside phases.** Items are listed by dependency, then impact.

- Phase 1: 1.1 first (small, unblocks the rest). Then in parallel: {1.2}, {1.3}, {1.6}, {1.7}. Then {1.4}, {1.5},
  which both touch `src/app/game.ts` and `src/ui/menus.ts` and should be sequential or given to one agent.
- Phase 2: 2.1 alone (it touches most of `src/sim` and `src/render`). Then {2.2 + 2.5 together, they share the
  select UI and sim hooks} in parallel with {2.3 + 2.4, they share the Arsenal screen}. Then {2.6}, then {2.7}.
- Phase 3: 3.6's harness skeleton first so every content package lands with its band test. Then {3.1 Glasspan},
  {3.1 Twin Maw}, {3.2 Rail Driver}, {3.2 Mine Layer}, {3.3 pair A}, {3.3 pair B} can run as six packages **if**
  the shared tables are appended through one integration step: `src/sim/types.ts` unions, `data/turrets.ts`,
  `data/enemies.ts`, `render/geometry/builders.ts`, `audio/sfx.ts`, `ui/icons.ts` are all edited by several
  packages. Either split those into per-entity files first (recommended: a half-size prep package) or serialise
  the merges. Then 3.4, 3.5, and a final 3.6 tuning pass.
- Phase 4: {4.1}, {4.2}, {4.4}, {4.5} are independent. 4.3 after 2.7. 4.6 last among P0–P2 because it touches
  every UI file. 4.7 only if everything else is green.

**Contention files.** `src/main.ts`, `src/ui/menus.ts`, `src/ui/styles.css`, `src/sim/types.ts`,
`src/app/game.ts`, `src/app/profile.ts`. Suggested mitigations: split `menus.ts` into one file per screen during
1.2; give each new UI module its own CSS file imported from `styles.css`; keep `profile.ts` as a generic store where
each feature registers its own slice, so features do not edit the same schema block.

**Invariants every package must keep.**

1. `src/sim/**` stays pure (no DOM, no `Math.random`, no wall clock); `purity.test.ts` and `determinism.test.ts`
   stay green. Dates, perks, mutators and maps enter the sim only through `GameConfig`.
2. A default `GameConfig` on The Scar, Siege, Veteran reproduces today's runs exactly until a deliberate balance
   change says otherwise.
3. Every persisted shape has a version and a migration test.
4. Every new screen is reachable and dismissible by touch, mouse and keyboard, and never sits between defeat and
   retry.
5. New art is built from `render/geometry/builders.ts` primitives and new sound from `audio/synth.ts`; no binary
   assets other than generated icons and captured media.
6. The size, request, frame-rate and error gates in 3.2-A run in CI at the end of each phase.

**Cut line if the session runs short.** Keep all P0 (16 items). Drop in this order: 4.7, 4.6, 3.4, 4.3, 4.5, 3.5,
2.4, 1.5, 4.2, 2.5, 1.7.

**Open design numbers the lead should fix before dispatch:** the score formula (1.2), the perk list and Core prices
(2.3), difficulty multipliers (2.2), and the balance bands (3.6). Each is a table that should be written into
`docs/DESIGN.md` by the planner before implementers start, as was done for the M5 balance pass.

---

## 8. Owner actions (non-code)

Recommendations only. None of these is required for the phases to be built and tested.

| When | Action | Why | Notes |
|---|---|---|---|
| After phase 1 | Play five full sessions on a real iPhone and a mid-range Android phone; note every moment of confusion | Emulation cannot judge feel, heat or thumb reach | Feed findings back as issues before phase 2 |
| After phase 1 | Decide on analytics. Options: none (portal dashboards only), or a privacy-friendly, cookieless page and event counter | Tier-C targets in 3.2 cannot be read otherwise | Any third-party script needs a short privacy note on the page; item 1.7 leaves a single sink to implement |
| After phase 2 | Create an itch.io page (HTML5 upload, "play in browser", fullscreen button, mobile-friendly flag, tags such as tower-defense, 3d, action, strategy, singleplayer) | Lowest barrier, real players within days | Use the media from 4.4; post a devlog at each content drop; consider entering a jam-adjacent update to gain visibility |
| After phase 2 | Recruit 10–20 outside players (friends, a subreddit feedback thread, a Discord playtest channel) and watch recordings | The first-minute funnel is the thing most worth watching a stranger use | Ask only: where did you stop, and why |
| After phase 3 | Submit to CrazyGames for basic launch (no SDK needed), then the full launch with the adapter build if selected | Their dashboard reports players, playtime, conversion and retention, which is the measurement we lack | Requirements to re-check on the day: file limits, PEGI 12, no external links, English |
| After phase 4 | Apply to Poki with the portal build; run it through the Poki Inspector and their play-testing tool | Largest curated web audience; strict on load time, portrait and onboarding, all of which this roadmap targets | Poki is selective and may ask for exclusivity terms; read the agreement before accepting |
| After phase 4 | Consider other aggregators (GameDistribution, Playgama, GameSnacks, YouTube Playables) | Wider reach from the same adapter pattern | Each has its own SDK and terms; one extra adapter each |
| Any time | Monetisation decision: none, portal revenue share from portal-served ads, or a tip link on itch.io | Portals forbid external ads and purchase UI; the design here needs no monetisation to work | If rewarded ads are ever added on a portal, they must be optional and never gate progress |
| Any time | Name and originality check: search for existing games or marks named "Sunscar", and have someone unfamiliar with the project confirm the worm and flyers do not read as another franchise | Portals require original names and assets; a rename is cheap now and costly later | `docs/DESIGN.md` §14 lists the in-repo guardrails |
| Any time | A custom domain | Stable origin means saves survive a hosting move, and the link looks better when shared | `localStorage` is per-origin: moving domains later loses every player's profile unless they use the export code from 1.1 |
| Ongoing | A cadence: one visible change every two to four weeks (a mutator pack, a map, a turret), announced where the players are | Regular small drops are the standard TD retention practice | 4.5 keeps the game fresh between drops |
| Ongoing | A community home (Discord or itch.io comments) once there are returning players | Dailies and replay links need somewhere to be posted | Not before there is an audience to fill it |

---

## 9. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| The map refactor (2.1) breaks determinism or balance in subtle ways | Medium | Land it alone; require byte-identical bot outcomes on seeds 1–30 before anything builds on it |
| Meta systems add screens and slow the path to action | Medium | Guardrail 1 is an e2e test: page load → one click → countdown; defeat → one input → countdown |
| Content packages collide in shared tables | High | Per-entity file split before phase 3 (section 7) |
| Eight turrets do not fit the phone build bar | Medium | 3.2 includes the phone layout; fall back to a two-row or scrolling bar, tested at 360 × 740 |
| New enemies and boons push the particle and draw-call budget on `mobile-low` | Medium | 3.6 performance sweep; existing quality step-down ladder |
| Replay links too long to share | Medium | 4.3 caps length and falls back to the unverified short code |
| Service worker serves a stale build | Low–medium | Network-first HTML, version stamp, kill switch, Pages-only registration |
| `localStorage` wiped (Safari, private mode, portal iframes) | High on iOS | Export/import code (1.1); portal builds get the host's storage sync; game stays fully playable with no profile |
| Daily seed differs across time zones or devices | Low | UTC date, integer-only derivation, unit tests pinned to dates; floating-point paths in the sim are already covered by determinism tests but cross-browser equality should be spot-checked in 4.3 |
| Scope exceeds the session | Medium | Cut line in section 7; every phase ends in a shippable state |

---

## 10. Sources

Portal requirements and web-game practice
- Poki, "Building web games in 2026" (developer interview): https://poki.com/blog/building-web-browser-games-2026
- Poki for Developers, requirements and quality guide: https://developers.poki.com/guide/requirements-quality
- Poki for Developers, web game engines guide: https://developers.poki.com/guide/web-game-engines
- CrazyGames requirements overview: https://docs.crazygames.com/requirements/intro/
- CrazyGames technical requirements: https://docs.crazygames.com/requirements/technical/
- CrazyGames gameplay requirements: https://docs.crazygames.com/requirements/gameplay/
- CrazyGames quality guidelines: https://docs.crazygames.com/requirements/quality/
- Playgama, retention benchmarks on web portals (secondary): https://playgama.com/blog/business-faqs/what-player-retention-benchmarks-define-success-on-web-game/

Benchmarks (mobile and PC, used as loose anchors only)
- GameAnalytics 2026 benchmarks summary: https://gamedevreports.substack.com/p/gameanalytics-mobile-and-pc-game
- GameAnalytics 2025 mobile benchmarks summary: https://gamedevreports.substack.com/p/gameanalytics-mobile-gaming-benchmarks
- GameAnalytics, lessons on retention: https://www.gameanalytics.com/blog/key-lessons-boost-game-retention

Tower defense design and replay structure
- GameAnalytics, metrics behind successful tower defense games: https://gameanalytics.com/blog/metrics-behind-successful-tower-defense-games/
- Bloons TD 6 Daily Challenge: https://www.bloonswiki.com/Daily_Challenge_(BTD6)
- Bloons TD 6 Monkey Knowledge: https://bloons.fandom.com/wiki/Monkey_Knowledge_(BTD6)
- Bloons TD 6 achievements and global completion rates: https://www.bloonswiki.com/List_of_achievements_in_BTD6 ; https://steamcommunity.com/stats/960090/achievements
- Rogue Tower store page: https://store.steampowered.com/app/1843760/Rogue_Tower ; overview: https://nichegamer.com/niche-spotlight-rogue-tower
- Siege of Centauri dev journal, what makes a good tower defense: https://forums.deadmansdrawgame.com/495008/siege-of-centauri-dev-journal-what-makes-a-good-tower-defense-game
- Earlier sources already used for the core design: `docs/DESIGN.md` §15

Sharing and discovery
- Josh Wardle on Wordle's growth and the share grid: https://www.gamedeveloper.com/marketing/josh-wardle-reflects-on-the-the-unconventional-road-to-wordle-s-success
- itch.io launch advice: https://itch.io/blog/12786/how-to-maximize-your-launch-on-itchio ; https://itch.io/t/6381925/general-itchio-tips
- Third-party itch.io guide (anecdotal): https://app.cinevva.com/guides/get-more-plays-itch-io
