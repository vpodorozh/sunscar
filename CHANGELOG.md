# Changelog

All notable changes to SUNSCAR. Versions follow [Semantic Versioning](https://semver.org/).

## 1.1.0 — 2027-01-03

Two content updates merged into one release: three new maps with their own mechanics (Maps 2) and Fortress Works, a
late-game sink that turns surplus Solite into fortress upgrades.

### New maps

- **Mirage Hollow** (free): an oasis with grove pads; turrets on them grow stronger as the grove grows each wave.
- **Drowned Wadi** (Arsenal): a flash flood runs down the riverbed on marked waves, sweeps enemies back and knocks the
  low pads offline until the bed drains. A FLOOD chip counts it down; the wave preview tags flood waves.
- **Nightbloom** (Arsenal): a night garden with a two-way sand gate. Switch it with the GATE button, G, a click or tap
  on the doors, or LT + A on a controller; turrets on the open branch get a bonus.
- Turret panel: a text-only row for the pad's map bonus (grove stage, bloom bonus, low ground).
- Daily Strike from 2027-01-05 and weekly Operations from 2027-W03 include the new maps. Earlier days and weeks are
  unchanged.

### Fortress Works

- FORGE turns Solite into Oasite crystals (each one costs more). Oasite buys five fortress cards: ARRAY (turret
  damage), BATTERY (up to four wall guns), BASTION (cannon damage), PLATING (absorbs leaks) and the GREEN FLASH, a
  one-shot shockwave that hits every enemy on the map.
- Open it with the FORT chip, B, a click on the fortress, or LT + Y on a controller. LT + X or R fires a held flash.
  On phones it opens as a docked sheet.
- The fortress model grows with each purchase: wall guns, a mast, barrel sleeves, armour plates, crystals.
- Runs that never forge play exactly as before. Existing replays and run codes still verify.

### Controller and Steam Deck

- The Nightbloom gate moved from LT + Y to LT + A, so LT + Y and LT + X can open Fortress Works and fire the flash.
  A on the doors also switches the gate.
- Chord legends in ability buttons (LT + A, LT + X, LT + Y) are stacked and no longer cover the icon. The LT / RT
  glyph is wider, so its label reads clearly on the Deck.
- When the ability row is wide (Nightbloom plus Fortress Works), the build bar anchors left and scrolls instead of
  running under it. This applies to desktop, Deck and phone landscape.

### Technical

- Replay link opcodes appended: `mapAction` 14, `forge` 15, `fortify` 16, `fireFlash` 17. Older builds reject links
  that use them, and older links decode unchanged. A committed Nightbloom replay that uses both families is pinned by
  a unit test.
- Only the active language loads at startup; the other eight catalogues are separate chunks. Initial download drops
  from 436 KB to 396 KB gzip.
- Fortress Works draws in 5 calls (the barrel parts are one merged mesh), down from 7.
- Balance: the Drowned Wadi's final-wave young Leviathan has 25% more HP. With Fortress Works, the reference bots
  (surplus and rush) otherwise finished some Veteran runs with a full Core. Results with the fortress off are
  unchanged. The fortress bands now cover all six hand-made maps.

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
