<a href="docs/media/clip.webm"><img src="docs/media/cover.png" alt="SUNSCAR: turrets, the Bastion Cannon and an orbital strike holding a desert fortress against the Leviathan (click for a 6-second clip)" width="100%"></a>

# SUNSCAR: desert fortress defense

**[▶ Play free in your browser](https://vpodorozh.github.io/sunscar/)** (desktop and phones, no install; works offline after the first visit)

**Player guide:** [every feature and icon](https://vpodorozh.github.io/sunscar/guide.html) · [text version](docs/PLAYER_GUIDE.md) (regenerate with `npm run guide`)

A 3D tower defense set on a desert at dusk. Build and upgrade turrets on the dunes, fire the Bastion Cannon by hand, call
down an Orbital Lance, and hold the fortress against the burrowing Leviathan, flyers and the Sand Colossus. One click from the page to
the first wave.

<p>
  <img src="steam/store/screenshots/01-nightbloom-sand-colossus.jpg" alt="The Sand Colossus in the Nightbloom garden, with an upgraded fortress" width="49%">
  <img src="steam/store/screenshots/03-mirage-hollow-sand-colossus.jpg" alt="Turrets around the oasis on Mirage Hollow" width="49%">
</p>

## Features

- **Campaign**: ten fixed-seed missions (nine in a line plus a side mission) with two goals each and up to three stars,
  described by icons and numbers only. Winning the last mission unlocks three reward maps.
- **Nine hand-made maps plus generated ones**: The Scar, Glasspan and Twin Maw, and six with a mechanic of their own:
  **Mirage Hollow** (grove pads grow stronger as the oasis grows), **Drowned Wadi** (flash floods sweep enemies back
  and knock low pads offline), **Nightbloom** (a sand gate switches the route), and the campaign rewards **Mirror
  Flats** (a sun beam you swing between lane zones), **Emerald Terraces** (hot springs erupt from nearby kills) and
  **Veinfall** (vein pads pay double bounty until spent). **Uncharted** generates a map from a seed.
- **Fortress Works**: forge surplus Solite into Oasite and upgrade the fortress itself: wall guns, turret damage, a
  stronger cannon, plating, and the Green Flash shockwave. The fortress model grows with each purchase.
- **Hands-on defense**: eight turret types with upgrade branches and target modes, plus the Bastion Cannon you aim
  yourself, the Orbital Lance and Overcharge.
- **Modes**: Skirmish (10 waves) or Siege (20) on Recruit, Veteran or Scorched, eleven optional score-multiplying
  mutators, and endless play after every victory with a Gauntlet of boons. MENU on the pause and result screens goes
  back to the start screen (an unfinished run is kept as CONTINUE · WAVE N).
- **Daily Strike and weekly Operations**: one seeded run per UTC day with fixed mutators (the first attempt counts
  toward a streak), and a weekly run with a special rule.
- **Share and verify runs**: SHARE copies your result with a replay code. Open the link, or paste the text or code into
  RIVALS (the desktop build has no links to open), and the run re-simulates and verifies; then WATCH it or BEAT IT.
- **Adaptive soundtrack**: fully synthesised, a theme per map plus the menu, with layers that follow the pressure,
  boss layers, and victory and defeat cues. No audio files.
- **Progress without an account**: medals per map, length and difficulty; Cores buy maps, perks, mutators and palettes
  in the Arsenal; feats track achievements. Everything saves on your device, with an export code to move it.
- **Install it**: add it to your home screen (Safari: Share → Add to Home Screen; Chrome: Install app). It plays
  offline, and updates only when you tap UPDATE READY on the start screen, never in the middle of a run.

## Controls

**Keyboard and mouse:** `1–6` pick a turret, then click a glowing pad · click a turret to upgrade / branch / sell ·
`Space` calls the next wave early (bonus) · click or hold on the ground to fire the **Bastion Cannon** · `Q` then click:
Orbital Lance · `E` Overcharge · `U` upgrade, `Z`/`C` branch, `X` sell, `T` cycles the selected turret's target mode (shown briefly; no panel row) · `F` speed · `P` or `Esc` pause ·
`M` mute · `B` Fortress Works, `R` fires a held Green Flash, `G` switches the Nightbloom gate · `WASD` / drag / wheel
moves the camera, `Home` resets it. Keys follow the physical layout (AZERTY `A` pans like QWERTY `A`), and every key
except `Esc` can be rebound in **Settings → CONTROLS** (a key already in use swaps; RESET TO DEFAULTS restores them).

**Phone:** tap a glowing pad, then a turret card (or the card first, then the pad) · tap a turret for upgrade / branch /
sell (target mode keeps each turret's default) · hold the ground to fire the Bastion Cannon and drag to aim · drag to pan, pinch to zoom, twist to rotate,
the crosshair button recentres · tap Orbital, then drag and release. Both orientations work; landscape shows more.

**Gamepad** (standard mapping, Xbox or PlayStation glyphs): left stick moves the cursor, d-pad jumps pad to pad, right
stick pans (with `LT`: rotate / zoom) · `LB` / `RB` pick a turret card, `A` builds or opens the turret panel, `X`
upgrades there, `Y` cycles the target mode, `B` backs out · `RT` fires the Bastion Cannon · `X` Orbital Lance, `Y`
Overcharge · `LT` + `Y` Fortress Works, `LT` + `X` Green Flash, `LT` + `A` Nightbloom gate · `View` calls the next
wave, `Menu` pauses, `R3` speed, `L3` recentres. Menus are fully navigable with the d-pad, `A` and `B`. The pad layout
is fixed (keyboard rebinding does not change it).

**Settings** (start and pause screens): volumes, screen shake (0 % also stops the cannon kick), reduce flashes,
hit-stop, damage numbers, start speed, quality, language (English by default; the other eight are marked as machine
drafts), CONTROLS. Quality and language apply on closing Settings at the start screen, or after the current run.
`prefers-reduced-motion` starts with shake off and flashes reduced. The run autosaves at every wave clear
(**CONTINUE · WAVE N** on the start screen after closing the tab). **Settings → PROFILE**: **EXPORT** gives a profile
code for another device (**IMPORT** applies one); **RESET** asks first (CANCEL is focused) and then needs HOLD TO ERASE.
The first visit plays a short guided opening; the start screen keeps the extra options behind **MORE OPTIONS** until
the first run is over.

## Steam build

The desktop build for Steam (Electron shell) is separate from the web game:

- `npm run desktop:dev` runs it locally with the test AppID 480.
- `npm run package:steam` writes unpacked Windows, macOS and Linux builds to `release/` (macOS only on a Mac);
  `npm run steam:checklist` checks them and `npm run steam:upload` sends them through SteamPipe.
- `npm run steam:achievements` regenerates the 35 achievement rows and icons; `npm run capture:steam` regenerates the
  store assets in `steam/store/` from the real game (needs a GPU and ffmpeg).

Release steps: [docs/STEAM_RELEASE.md](docs/STEAM_RELEASE.md). Technical plan: [docs/tech/STEAM.md](docs/tech/STEAM.md).

## Development

```bash
npm install
npm run dev        # open the printed URL, press Start
```

- `npm test` (unit) · `npm run test:e2e` (`npm run e2e:mobile` for phones; `E2E_PORT=4201` moves the e2e preview server).
- URL parameters: `?seed=1&speed=2&wave=8&money=5000&autoplay&god`, `?map=scar&len=siege&diff=scorched&mut=swarm,glass`,
  `?daily=YYYY-MM-DD` (another day is practice only, except with `?test`/`?debug`), `?stats` (local counters and event
  log), `?go=daily` (starts today's Daily Strike: the install shortcut), `?sw=1` (registers the service worker on
  localhost; it registers by itself only over https and never in portal builds).
- `npm run build` stamps `dist/sw.js` with the precache list and a build version (`scripts/vite-sw.ts`) and ends with a
  bundle size report: the initial download (what `index.html` loads, one locale) warns above 400 KB gzip; on-demand
  chunks (music, replay worker) are listed apart; either total above 600 KB fails. `npm run size` reprints it. `npm run deploy`
  publishes `dist/` to GitHub Pages.
- Service worker: network-first HTML, cache-first hashed assets, updates applied only between runs on the player's tap.
  To retire a bad worker, deploy `public/sw-kill.json` as `{ "kill": true }`: every client drops its `sunscar-*`
  caches and unregisters on its next visit.
- `node scripts/capture-media.ts` (add `--build` to rebuild first) lets the autoplay bot fight boss waves on three
  maps and rewrites the link-preview card (`public/og.png`), the screenshots and the clip in [`docs/media/`](docs/media/)
  plus the manifest screenshots in `public/screenshots/`. Converting the clip to a GIF is left to a human.
- `npm run icons` re-renders the app icons from the procedural mark in `scripts/make-icons.mjs`.
- Portal iframe checks are the `portal-sizes` Playwright project; `npm run shots` refreshes `docs/screenshots/phase1/`.
- Docs: [design](docs/DESIGN.md) · [plan](docs/PLAN.md) · [roadmap](docs/ROADMAP.md) · [balance](docs/BALANCE.md) ·
  [screenshots](docs/screenshots/).
