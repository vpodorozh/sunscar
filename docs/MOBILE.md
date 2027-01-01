# SUNSCAR — Mobile plan

Goal: the GitHub Pages build (static, `base: './'`) plays well on iPhone Safari and Android Chrome,
fully client-side, without regressing desktop. Two packages, implemented in parallel, **zero file overlap**.

## 0. Decisions (not up for debate during implementation)

1. **Both orientations are supported; neither is blocked.** Landscape is the recommended view (the map is
   ~120 × 80 u, wide). Portrait is made playable by *rotating the camera*, not by squeezing the map:
   default yaw puts the camera behind the fortress so enemies advance top → bottom and the fortress sits
   near the thumbs. A one-time dismissible "rotate for a wider view" chip appears on the start screen in
   portrait. No full-screen rotate wall.
2. **Pan vs. hold-to-fire is resolved by "what happens first"**: finger moves > 10 px before 250 ms → pan;
   finger stays put for 250 ms → fire-and-aim. See A1.
3. **Touch acts on release, mouse acts on press.** Desktop behaviour and the existing smoke tests are unchanged.
4. **Layout is driven by CSS media queries only** (`pointer: coarse`, `orientation`, width/height). B never
   waits on a JS class from A. A's `<html>` attributes are informational extras.
5. **No service worker** in this pass (stale-cache risk on Pages outweighs offline play). Manifest + icons only.
   *Superseded 2027-01-01 (Phase 4, P4-B):* the Pages build now registers a hand-written service worker with
   network-first HTML, a build-stamped precache, player-confirmed updates between runs and a kill switch
   (`public/sw-kill.json`). The stale-cache risk named here is answered in `docs/tech/PHASE4.md` § P4-B; portal builds
   still ship without a worker.
6. **Mobile e2e runs on Chromium with device emulation** (SwiftShader WebGL, same as today). Real WebKit is a
   manual device check, not CI.
7. Sim (`src/sim/**`) is untouched by both packages. Determinism and unit tests stay green.

## 1. Shared contract (the only coupling between A and B)

| # | Contract | Producer | Consumer |
|---|---|---|---|
| C1 | `<html data-input="touch\|mouse">` — last pointer type seen (starts from `pointer: coarse`). `<html data-quality="desktop\|mobile-high\|mobile-low">`. Set before first frame. | A (`main.ts`) | B may style on it; must work without it |
| C2 | Inset probe: `<div id="hud-insets">` in `index.html`, `position:fixed; visibility:hidden; pointer-events:none`, whose **padding** = area covered by HUD chrome incl. safe-area (top/right/bottom/left, per orientation breakpoint). | B | A reads `getComputedStyle(probe).padding*` on resize to get the unobstructed rect. Missing probe → zeros |
| C3 | `window` CustomEvent `sunscar:camera-reset` (no detail). | B (recenter button) | A calls `rig.reset()` |
| C4 | `window` CustomEvent `sunscar:layout` (no detail), fired when HUD chrome changes size (bottom sheet open/close, orientation). | B | A re-reads C2 and refits only if the camera is still at its default framing |
| C5 | Touches that start on a HUD element never reach the canvas. A listens **only on `canvas#game`**; B keeps HUD as siblings above it with `pointer-events:auto`. | both | — |
| C6 | Cancel for armed build / orbital targeting: B's button writes `game.ui.armed = null; game.ui.targeting = null` (Hud already holds `game`). No event needed. | B | — |
| C7 | Debug hook additions on `window.__game`: `device: { touch: boolean; tier: string }`, `camera(): { yaw; distance; focusX; focusZ }`. Existing `padScreenPos`, `ready`, `perf()` keep their shape. | A (`debugHook.ts`) | B's e2e |
| C8 | URL params `?q=desktop\|high\|low` (force tier) and `?touch=1` (force touch input path). | A (`params.ts`) | B's e2e, manual QA |
| C9 | All existing `data-testid`s stay. New ones from B: `hint-cancel`, `camera-reset`, `rotate-hint`. | B | tests |

Merge order: A first, then B (B's integration tests in §3.7 need A's framing and gestures).

---

## 2. Package A (Opus) — input, camera, rendering/perf, audio, lifecycle

**Owns (nobody else edits):** `src/main.ts`, `src/app/input.ts`, `src/app/quality.ts`, `src/app/params.ts`,
`src/app/debugHook.ts`, `src/app/loop.ts`, `src/app/game.ts`, `src/render/**`, `src/fx/**`, `src/audio/**`,
`tests/unit/**`; new files `src/app/device.ts`, `src/app/gestures.ts`.
**Must not touch:** `index.html`, `src/ui/**`, `public/**`, `tests/e2e/**`, `playwright.config.ts`,
`package.json`, `vite.config.ts`, `README.md`.

### A1. Gesture map (`gestures.ts` = pure recognizer, `input.ts` = wiring)

Mouse/pen path (`pointerType !== 'touch'`) stays exactly as it is today. Touch path:

| Gesture | Recognition | Action |
|---|---|---|
| Tap | 1 finger, moved ≤ 10 px, released < 250 ms | Orbital targeting → cast at point. Else pad under finger → place armed turret / select. Else ground → deselect + one cannon shot |
| Pan | 1 finger, moved > 10 px **before** 250 ms | Pan camera so the ground point stays under the finger (ground-anchored, not pixel-scaled). No selection change, no shot |
| Hold-fire | 1 finger, still for 250 ms, started on open ground, not targeting/armed | Enter fire mode: `firing = true`, aim follows the finger; dragging now aims instead of panning. Ends on release |
| Pinch | 2 fingers, distance change | Zoom (`targetDistance *= d0/d1`, clamped) |
| Twist | 2 fingers, angle change, 6° dead zone | Rotate yaw |
| Two-finger drag | 2 fingers, centroid moves | Pan |
| Orbital aim | While `ui.targeting`, finger down | Reticle follows the finger; cast on release. Never pans |

Rules: a second finger landing cancels a pending tap and stops hold-fire; leaving 2-finger mode requires all
fingers up before a new tap counts (no accidental shot at the end of a pinch). Pinch/twist/pan apply
simultaneously from one two-finger transform. Track pointers by `pointerId` in a map; always
`setPointerCapture`; `pointercancel` resets everything.

Touch specifics:
- **Pad picking** on touch uses screen space: nearest pad within `max(PAD_PICK_RADIUS projected, 28 CSS px)`.
  Implemented in `input.ts` with `rig.worldToScreen`; `PAD_PICK_RADIUS` itself is not changed.
- **No sticky hover.** On touch release set `ui.hoverPad = null` and `InputState.ground = null`, and skip the
  per-frame `screenToGround` refresh while no pointer is down, so the cannon reticle and pad ghost do not
  linger where the finger was. While armed with no finger down, the ghost shows on `selectedPad` (already
  supported in `main.ts`).
- After a touch placement the turret type is disarmed (same as an unshifted click).
- `canvas.style.cursor` writes are skipped when `data-input="touch"`.

### A2. Browser-gesture suppression (all in JS, so B's CSS is not needed)

- `canvas.style.touchAction = 'none'`; non-passive `touchmove` → `preventDefault` on the canvas.
- `gesturestart` / `gesturechange` / `gestureend` → `preventDefault` on `document` (iOS page pinch).
- `contextmenu` → `preventDefault` on `document` when the last pointer was touch (long-press menu).
- `dblclick` → `preventDefault` on the canvas. `selectstart` → `preventDefault` on `document`.

### A3. Camera framing (`camera.ts`)

- Replace fixed `DEFAULT_DIST`/yaw with `rig.frame(viewW, viewH, insets)`: fit the play box (lane extents
  plus fortress — derive from `src/sim/data/map.ts` and `FORTRESS_MIN/MAX`; roughly x −58…64, z −34…34)
  inside the unobstructed rect from C2. Solve distance by projecting the 4 ground corners (bisection on
  distance is fine); then shift `focus` so the box is centred in the unobstructed rect, not the full screen.
- Orientation default: aspect ≥ 1 → yaw 0 (today's view). Aspect < 1 → camera behind the fortress
  (yaw ±π/2; pick the sign that puts the fortress at the bottom of the screen) so the long map axis is vertical.
- Zoom clamp becomes `[35, fitDistance × 1.15]` (today's 120 max is too close for portrait).
  Pan clamps unchanged. `reset()` returns to the fitted framing for the current orientation.
- Refit on `resize`, `orientationchange`, `visualViewport.resize`, and C4 — but only when the player has not
  moved the camera since the last fit (dirty flag set by pan/zoom/rotate, cleared by `reset()`). An
  orientation flip always refits.
- Scale `FogExp2` density by `DEFAULT_DIST / distance` (clamped 0.5…1) so the far lane is not washed out when
  the camera pulls back in portrait.
- `renderer.resize` keeps using `window.innerWidth/innerHeight`; also call it on `visualViewport.resize`
  (iOS URL bar collapse) and debounce to one call per frame.

### A4. Device tier + quality (`device.ts`, `quality.ts`, `renderer.ts`, `world.ts`, `fx/*`)

Detection (once, at boot; `?q=` overrides):
- `touch` = `matchMedia('(pointer: coarse)')` or `navigator.maxTouchPoints > 1` (covers iPadOS "Macintosh" UA).
- `mobile-low` if touch and any of: `deviceMemory ≤ 4`, `hardwareConcurrency ≤ 4`, or
  `WEBGL_debug_renderer_info` matches `Adreno \(TM\) [3-5]\d\d|Adreno \(TM\) 6[0-2]\d|Mali-[T4]|Mali-G[5][0-9]|Mali-G7[0-2]|PowerVR`.
- `mobile-high` = any other touch device (all supported iPhones land here). Else `desktop`.

| Setting | desktop (today) | mobile-high | mobile-low |
|---|---|---|---|
| Start DPR | min(dpr, 2) | min(dpr, 2) | min(dpr, 1.5) |
| Shadows / map size | on / 2048 | on / 1024 | off |
| Bloom (half-res) | on | on | off |
| Additive particles / smoke cap | 4096 / 1536 | 1536 / 512 | 768 / 256 |
| Debris / burning wrecks | 512 / 24 | 192 / 8 | 96 / 4 |
| Flash point lights | 8 | 4 | 2 |
| Damage numbers pool | 48 | 24 | 16 |
| Film grain / chroma in final pass | on | on | off |
| Ladder threshold (2 s avg) | 18 ms | 20 ms | 22 ms |

- Caps use the existing `limit` fields (`Particles.limit`, `Debris.limit`); pool sizes via constructor args.
  `Juice` takes a `budget` object instead of branching on `nofx` alone (nofx keeps its current values).
- Ladder steps become: DPR 1.5 → DPR 1.25 → DPR 1 → shadows off → bloom off → particle caps ×0.5. Still
  one-way per session; skips steps the preset already applied. DPR never goes below 1.
- `powerPreference: 'high-performance'` stays. `antialias` stays tied to `nofx`.
- Ladder must not sample during the first 3 s, while hidden, or while paused (already true — keep it).

### A5. Audio (`src/audio/index.ts`, `engine.ts`, unlock wiring in `main.ts`)

- iOS only counts `touchend` / `pointerup` / `click` / `keydown` as activation. Register the unlock on all
  four (capture, on `window`) and keep it registered until `ctx.state === 'running'` has been observed.
- On unlock, play a 1-sample silent buffer before `resume()` (older iOS).
- Set `navigator.audioSession.type = 'playback'` when the API exists, so the hardware silent switch does not
  mute the game (the in-game mute button is the control).
- Handle `ctx.onstatechange`: state `interrupted`/`suspended` while visible → retry `resume()` on the next gesture.
- Hidden page → `ctx.suspend()`; visible → `resume()` (subject to mute).

### A6. Lifecycle (`main.ts`, `loop.ts`)

- `visibilitychange` (hidden) and `pagehide` → `game.pause(true)`, clear `firing` and all tracked pointers,
  suspend audio. Returning **stays paused** (the pause screen with RESUME is already there). Not applied in
  `menu` / game-over phases, and not when `?autoplay` is set (keeps soak tests running).
- Reset the `last` frame timestamp on return so the first frame has no catch-up spike.
- `webglcontextlost` → `preventDefault` + pause; `webglcontextrestored` → resume rendering.

### A7. Tests (A's own)

Unit tests in `tests/unit/`: gesture recognizer (tap / pan / hold-fire thresholds, second-finger cancel,
pinch + twist maths, no tap after pinch), tier detection table, ladder step order per preset, `rig.frame`
keeps all four play-box corners inside the unobstructed rect for 390×844, 844×390, 412×915, 1280×720.

---

## 3. Package B (Sonnet) — HUD, CSS, HTML, PWA, mobile e2e

**Owns:** `index.html`, `src/ui/**` (`hud.ts`, `styles.css`, `turretPanel.ts`, `menus.ts`, `wavePreview.ts`,
`flyers.ts`, `dom.ts`, `icons.ts`), `public/**` (new), `playwright.config.ts`, `tests/e2e/**`,
`package.json`, `vite.config.ts`, `README.md`.
**Must not touch:** anything in A's list. Before starting, run the `npx ui-skills` flow from the user's
global instructions and load the smallest relevant skill.

### B1. Document shell (`index.html`, base rules in `styles.css`)

- Viewport: `width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover`.
- `theme-color` `#150f0b`; `apple-mobile-web-app-capable`, `mobile-web-app-capable`,
  `apple-mobile-web-app-status-bar-style=black-translucent`, `apple-mobile-web-app-title=SUNSCAR`.
- Manifest link, real favicon, `apple-touch-icon` — all relative URLs (`./…`) for Pages subpaths.
- Add the C2 probe `<div id="hud-insets">`.
- Global CSS: `html, body { height: 100dvh; overscroll-behavior: none; touch-action: manipulation;
  -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent }`; `#hud, #overlay` sized with
  `100dvh`. Safe-area vars `--sa-t/r/b/l: env(safe-area-inset-*)` used by every edge-anchored block.
- `:hover` styles wrapped in `@media (hover: hover)` so buttons do not stay lit after a tap.

### B2. Breakpoints

| Name | Query | Layout |
|---|---|---|
| Desktop | default | unchanged |
| Phone landscape | `(pointer: coarse) and (orientation: landscape) and (max-height: 520px)` | §B3 |
| Phone portrait | `(pointer: coarse) and (orientation: portrait) and (max-width: 520px)` | §B4 |
| Tablet | coarse pointer, larger than both | desktop layout + 44 px targets + safe-area + no `kbd` |

Common to all coarse-pointer layouts: every tappable target ≥ 44 × 44 CSS px (incl. panel close `×`, target
mode buttons, speed/pause/mute); ≥ 6 px gap between targets; `kbd` hints hidden; no text below 10 px.

### B3. Phone landscape (reference 844 × 390, also 667 × 375)

- **Top bar, one row, ≤ 48 px tall:** left = core number + 20 pips (shrunk) + Solite; centre = wave, ring
  timer, CALL button; right = speed, pause, mute, recenter. Wave preview collapses to icons-only under centre.
- **Bottom-left:** build bar, 6 cards 56 × 56 (icon + cost; name hidden).
- **Bottom-right (right thumb):** Orbital, Overcharge, Bastion upgrade, 56 × 56 each.
- **Turret panel:** right-docked sheet, full height between top bar and bottom edge, 260 px wide, scrolls
  internally; abilities stay visible to its left or are overlapped only by the sheet's own actions — the
  ability buttons must remain tappable (shift them left by the sheet width while it is open).
- Combo/callout font sizes clamp down; hint chip sits above the build bar.

### B4. Phone portrait (reference 390 × 844, also 360 × 740)

- **Top, two rows:** row 1 = core + pips, Solite, speed/pause/mute/recenter; row 2 = wave, timer, CALL,
  compact preview.
- **Bottom:** build bar full width, 6 equal cards (≥ 56 px tall), padded by `--sa-b`.
- **Right edge above the build bar:** vertical stack of Orbital, Overcharge, Bastion (56 × 56).
- **Turret panel:** bottom sheet, full width, max-height 46 dvh, covers the build bar while a turret is
  selected; the ability stack lifts above the sheet so it stays reachable. Slide-up 160 ms; reduced-motion → none.

### B5. Turret panel as a sheet (`turretPanel.ts`, `styles.css`)

- On phone breakpoints skip the inline `translate3d` anchoring (use `matchMedia`; re-evaluate on change)
  and let CSS dock the panel. Desktop/tablet anchoring is unchanged.
- Sheet content order: header (name, level, close) → **Upgrade / Choose branch** (full width, 48 px) →
  branch A/B cards when prompted → target-mode segmented row (5 × ≥ 44 px) → stats → **Sell**. All four
  keyboard actions (U, Z/C, X, T) therefore have a button; the `T target` text hint is removed on touch.
- Sell sits apart from Upgrade (opposite end, ≥ 12 px gap) to avoid mis-taps. No confirm dialog.
- Fire C4 (`sunscar:layout`) when the sheet opens or closes, and toggle `#hud.has-sheet` for CSS.
- Tapping an empty pad then a build card already builds (`Hud.onCard`) — keep it; it is the primary touch flow.

### B6. HUD additions (`hud.ts`, `menus.ts`)

- **Hint chip becomes interactive** (move it out of `.passive`): touch copy `TAP A PAD TO BUILD` /
  `DRAG TO AIM · RELEASE TO FIRE`, plus a `✕` cancel button (`hint-cancel`, C6). Desktop copy unchanged.
- **Recenter button** (`camera-reset`) in the top-right group → dispatches C3.
- **Start screen:** hide keyboard glyph legend on coarse pointers; show a 3-line touch legend (tap build /
  hold to fire / pinch & twist camera). Buttons ≥ 48 px tall. `h1` clamp lowered so SUNSCAR fits 360 px.
- **Rotate hint** (`rotate-hint`): portrait only, on the start screen, dismissible, remembered in
  `localStorage`. Never blocks play.
- Pause and game-over screens: stacked full-width buttons in portrait, scroll if stats overflow.
- Keep the C2 probe padding in sync with each breakpoint's chrome (top bar height, bottom bar height, side
  stacks, plus safe-area); fire C4 on `orientationchange`.

### B7. PWA (`public/`, `index.html`)

- `public/manifest.webmanifest`: `name`/`short_name` SUNSCAR, `start_url: "./"`, `scope: "./"`,
  `display: "standalone"`, `orientation: "any"`, `background_color` and `theme_color` `#150f0b`.
- Icons (square, opaque background, Solite-orange mark): `icon-192.png`, `icon-512.png`,
  `icon-maskable-512.png` (`purpose: "maskable"`, mark inside the central 80 %), `apple-touch-icon.png`
  (180), `favicon.svg`. Author one SVG; rasterise once with a throwaway Playwright-Chromium screenshot
  script (not committed as a build step); commit the PNGs.
- Verify `dist/` serves them with relative paths under a subdirectory (`vite preview --base` smoke check).

### B8. Mobile e2e (`playwright.config.ts`, `tests/e2e/mobile.spec.ts`)

Projects, all Chromium with the existing SwiftShader launch args: `chromium` (unchanged, runs
`smoke.spec.ts`), `iphone-15`, `iphone-15-landscape`, `pixel-7`, `pixel-7-landscape` — spread the Playwright
device descriptors, override `browserName`/`defaultBrowserType` to chromium, `testMatch: mobile.spec.ts`.
All tests boot with `?seed=1&mute&nofx`.

1. **Boot:** `__game.ready`, no console/page errors, `__game.device.touch === true`.
2. **No overflow:** `scrollWidth ≤ innerWidth` and `scrollHeight ≤ innerHeight` on `documentElement`, on the
   start screen, in play, and with the turret sheet open.
3. **HUD in viewport:** bounding boxes of `hud-core`, `hud-money`, `hud-wave`, `call-wave`, `speed-button`,
   `pause-button`, `mute-button`, all six `build-*`, `ability-orbital`, `ability-overcharge`,
   `cannon-upgrade` lie fully inside the viewport and no two of them intersect.
4. **Touch targets:** every visible `button` in `#hud` is ≥ 44 × 44.
5. **Tap-to-build:** tap `start-button`, tap `build-pulse`, `page.touchscreen.tap` at `padScreenPos(17)` →
   one pulse turret on pad 17, money 150.
6. **Pad reachable:** `padScreenPos` of every pad is inside the viewport and `elementFromPoint` there is the
   canvas (needs A's framing — integration).
7. **Sheet flow:** tap a built turret → `turret-panel` visible and inside the viewport → upgrade ×2 → choose
   branch A → change target mode → sell; state matches after each step.
8. **Cancel:** arm a build, tap `hint-cancel` → `ui.armed` cleared (assert via the build card losing `.armed`).
9. **Manifest:** `GET ./manifest.webmanifest` is 200 and parses; every icon URL is 200.

Tests 1–4, 8, 9 must pass on B's branch alone; 5–7 are integration and must pass after merging onto A.
Add `e2e:mobile` script to `package.json`; document phone controls and "Add to Home Screen" in `README.md`.

---

## 4. Acceptance criteria

Functional (real iPhone Safari + Android Chrome, both orientations):
- Full run playable with touch only: start, build, upgrade, branch, sell, target mode, orbital, overcharge,
  cannon upgrade, call wave, speed, pause, mute, recenter, retry.
- Whole fortress and every lane entrance visible at default framing; nothing essential under HUD chrome or
  the notch / home indicator.
- Pan, pinch, twist work together; no page zoom, scroll, rubber-band, text selection, callout or context menu
  anywhere. A pinch never fires the cannon. Hold-fire starts within 250–300 ms and never pans.
- Audio starts on the first tap on iOS, including with the silent switch on; survives app switch and lock.
- Backgrounding pauses the game; returning shows the pause screen with no time skipped.
- Installed from the home screen it launches standalone with the correct icon and no browser chrome.
- Desktop: existing `npm test` and `chromium` e2e pass unchanged; mouse/keyboard behaviour identical.

Performance:
| Target | Budget |
|---|---|
| Mid-range phone emulation (Chrome DevTools, 4× CPU throttle, 412 × 915, `?q=low&seed=1&autoplay`, wave 10) | ≥ 45 fps average, frame p95 ≤ 28 ms |
| iPhone 12 or newer / Pixel 6a or newer, wave 15 storm | ≥ 50 fps average on the starting preset |
| Device pixel ratio | never above 2; `mobile-low` never above 1.5 |
| Ladder | settles within 15 s; at most one visible quality pop per 2 s |
| Tap latency | command issued in the frame of `pointerup`; no 300 ms click delay on HUD buttons |
| Memory | no growth over a 10-minute autoplay soak (pools only; no per-frame allocation in gesture code) |
| Load | no new runtime dependencies; JS bundle growth ≤ 15 KB gzip |

## 5. Out of scope

Service worker / offline (done later in Phase 4, P4-B), haptics, gamepad, forced orientation lock, GitHub Pages deploy workflow,
any sim or balance change.
