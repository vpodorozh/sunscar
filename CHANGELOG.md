# Changelog

All notable changes to SUNSCAR. Versions follow [Semantic Versioning](https://semver.org/).

## 1.0.0 — 2027-01-01

First complete release: the free web game (GitHub Pages, CrazyGames and Poki builds) and the Steam desktop build
(Windows, macOS, Linux / SteamOS). Steam store claims that depend on hardware are listed in
[docs/STEAM_RELEASE.md](docs/STEAM_RELEASE.md) as "verify before publishing".

### Game (all builds)

- 3D tower defense on a desert fortress at dusk (three.js, fixed-step deterministic simulation).
- Three hand-made maps (Scar; Glasspan and Twin Maw unlock as you play) and generated "Uncharted" maps from a seed.
- Eight turrets (Pulse, Mortar, Arc Coil, Sun Lance, Flak, Stasis, Rail Driver, Mine Layer), each with two upgrade
  branches and target modes.
- Hand-aimed Bastion Cannon, Orbital Lance and Overcharge abilities; call waves early for a bonus.
- Enemies on the ground, in the air and under the sand; bosses: burrowing Leviathans and the armoured Sand Colossus.
- Modes: 10-wave Skirmish, 20-wave Siege, three difficulties, eleven score-scaling mutators, endless Gauntlet with a
  boon draft after each boss wave, the Daily Strike (one seeded run per day) and weekly Operations.
- Progression: score and medals, Arsenal unlocks, perks, cosmetics (palettes) and 35 feats.
- Autosave and resume; onboarding by play; settings for audio, screen shake, reduced flashes, hit-stop, damage numbers,
  speed, quality, language (English plus eight machine-drafted catalogues).
- Verified replays and run codes with rivals (web build), share cards.
- Phones and tablets: touch controls and layouts for portrait and landscape.
- Offline PWA with update prompt (GitHub Pages build).

### Controller (all builds)

- Gamepad play through the Web Gamepad API (standard mapping): ground cursor with snap and aim assist, d-pad pad-to-pad
  jumps, camera on the right stick, LB / RB build cards, abilities on X / Y, RT to fire the cannon.
- Controller-only menu navigation: focus scopes for every screen, overlay and the turret panel, with a visible focus
  ring, focus memory and B to go back.
- Xbox and PlayStation button glyphs that follow the last used device; pad settings (dead zone, cursor speed, invert Y,
  vibration).

### Steam desktop build

- Electron shell serving the game from `app://`, borderless fullscreen by default (simple fullscreen on macOS),
  windowed sizes, remembered bounds, Alt+Enter / F11, QUIT TO DESKTOP.
- Steam services through `steamworks-ffi-node`: 35 achievements mapped from feats (with an offline retry queue),
  Steam Cloud through Auto-Cloud of the save file, overlay pause; Windows XInput fallback for pads Chromium cannot see.
- Steam Deck: detection, UI scale (150 % by default on Deck), render scale, legibility pass (no text below 14 screen
  px at 1280×800 / 1280×720), pad glyph lock.
- Packaging for Windows x64, macOS universal and Linux x64 from one Mac, release checklist, SteamPipe VDF templates
  and upload script, store assets, screenshots and trailer captured from the game.

### Web build

- Gamepad support as above. No desktop-shell or Steam code is shipped (the build fails if the Electron bridge leaks
  into a web or portal bundle).
