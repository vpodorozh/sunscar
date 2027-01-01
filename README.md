<a href="docs/media/clip.webm"><img src="docs/media/cover.png" alt="SUNSCAR: turrets, the Bastion Cannon and an orbital strike holding a desert fortress against a sandworm (click for a 6-second clip)" width="100%"></a>

# SUNSCAR: desert fortress defense

**[▶ Play free in your browser](https://vpodorozh.github.io/sunscar/)** (desktop and phones, no install; works offline after the first visit)

A 3D tower defense set on a desert at dusk. Build and upgrade turrets on the dunes, fire the Bastion Cannon by hand, call
down an Orbital Lance, and hold the fortress against sandworms, flyers and the Sand Colossus. One click from the page to
the first wave.

<p>
  <img src="docs/media/landscape-2.png" alt="An orbital strike and turret fire on Glasspan" width="49%">
  <img src="docs/media/landscape-3.png" alt="The Sand Colossus on Twin Maw" width="49%">
</p>

## Features

- **Three maps**: The Scar, Glasspan and Twin Maw, each with its own lanes, air routes and boss.
- **Hands-on defense**: eight turret types with upgrade branches and target modes, plus the Bastion Cannon you aim
  yourself, the Orbital Lance and Overcharge.
- **Modes**: Skirmish (10 waves) or Siege (20) on Recruit, Veteran or Scorched, optional score-multiplying mutators,
  and endless play after every victory with a Gauntlet of boons.
- **Daily Strike**: one seeded run per UTC day with fixed mutators; the first attempt counts toward a streak.
- **Share a run**: the SHARE button copies your result with a link that replays the same seed and options for a friend.
- **Progress without an account**: medals per map, length and difficulty; Cores buy perks, mutators and palettes in the
  Arsenal; feats track achievements. Everything saves on your device, with an export code to move it.
- **Install it**: add it to your home screen (Safari: Share → Add to Home Screen; Chrome: Install app). It plays
  offline, and updates only when you tap UPDATE READY on the start screen, never in the middle of a run.

## Controls

**Keyboard and mouse:** `1–6` pick a turret, then click a glowing pad · click a turret to upgrade / branch / sell ·
`Space` calls the next wave early (bonus) · click or hold on the ground to fire the **Bastion Cannon** · `Q` then click:
Orbital Lance · `E` Overcharge · `U` upgrade, `Z`/`C` branch, `X` sell, `T` cycles the selected turret's target mode (shown briefly; no panel row) · `F` speed · `P` or `Esc` pause ·
`M` mute · `WASD` / drag / wheel moves the camera, `Home` resets it. Keys follow the physical layout (AZERTY `A` pans
like QWERTY `A`).

**Phone:** tap a glowing pad, then a turret card (or the card first, then the pad) · tap a turret for upgrade / branch /
sell (target mode keeps each turret's default) · hold the ground to fire the Bastion Cannon and drag to aim · drag to pan, pinch to zoom, twist to rotate,
the crosshair button recentres · tap Orbital, then drag and release. Both orientations work; landscape shows more.

**Gamepad** (standard mapping, Xbox or PlayStation glyphs): left stick moves the cursor, d-pad jumps pad to pad, right
stick pans (with `LT`: rotate / zoom) · `LB` / `RB` pick a turret card, `A` builds or opens the turret panel, `X`
upgrades there, `Y` cycles the target mode, `B` backs out · `RT` fires the Bastion Cannon · `X` Orbital Lance, `Y`
Overcharge · `View` calls the next wave, `Menu` pauses, `R3` speed, `L3` recentres. Menus are fully navigable with the
d-pad, `A` and `B`.

**Settings** (start and pause screens): volumes, screen shake (0 % also stops the cannon kick), reduce flashes,
hit-stop, damage numbers, start speed, quality. `prefers-reduced-motion` starts with shake off and flashes reduced.
The run autosaves at every wave clear (**CONTINUE · WAVE N** on the start screen after closing the tab). Pause →
**EXPORT** gives a profile code for another device (**IMPORT**); **RESET** wipes it. The first visit plays a short
guided opening.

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
  bundle size report (warns above 400 KB gzip, fails above 600 KB; `npm run size` reprints it). `npm run deploy`
  publishes `dist/` to GitHub Pages.
- Service worker: network-first HTML, cache-first hashed assets, updates applied only between runs on the player's tap.
  To retire a bad worker, deploy `public/sw-kill.json` as `{ "kill": true }`: every client drops its `sunscar-*`
  caches and unregisters on its next visit.
- `node scripts/capture-media.ts` (add `--build` to rebuild first) lets the autoplay bot fight boss waves on all three
  maps and rewrites the link-preview card (`public/og.png`), the screenshots and the clip in [`docs/media/`](docs/media/)
  plus the manifest screenshots in `public/screenshots/`. Converting the clip to a GIF is left to a human.
- `npm run icons` re-renders the app icons from the procedural mark in `scripts/make-icons.mjs`.
- Portal iframe checks are the `portal-sizes` Playwright project; `npm run shots` refreshes `docs/screenshots/phase1/`.
- Docs: [design](docs/DESIGN.md) · [plan](docs/PLAN.md) · [roadmap](docs/ROADMAP.md) · [balance](docs/BALANCE.md) ·
  [screenshots](docs/screenshots/).
