# Changelog

All notable changes to SUNSCAR. Versions follow [Semantic Versioning](https://semver.org/).

## 1.3.0 — 2027-01-02

### Campaign

- **CAMPAIGN** on the start screen (after your first run): ten missions on the six existing maps, nine in a line plus
  an optional side mission that opens after mission 5. Each mission is a fixed run: its own waves, turret set, rule
  and seed, no perks. Missions are shown with icons and numbers only.
- **Stars**: one for the win and one for each of the mission's two goals (leaks, Core, turret count, boss time, clear
  time or chain), 30 in all. The goals show as two chips under the wave counter during the run and turn green or red.
  The result screen stamps the stars in; **NEXT** starts the next open mission.
- Each new star pays 10 Cores (300 in all). Mission 9, LAST WALL, is the fortress alone: no turrets, wall guns and
  plating from the start. Missions never award medals; replay them as often as you like, the best result is kept.
- A mission run can be shared and verified like any other run; the link shows its stars. CONTINUE resumes an
  unfinished mission.
- Six new feats (Steam achievements): CAMPAIGN, DETOUR, FIFTEEN STARS, THIRTY STARS, UNBROKEN WALL, NEW GROUND.

### Three reward maps

Winning mission 9 unlocks three maps at once (never for sale), the **VERDANT** palette and 50 Cores; all 30 stars add
the **SOLSTICE** palette.

- **Mirror Flats**: a white salt pan at high noon. Swing a burning sun beam between four lane zones (G, LT + A, the
  BEAM button or a tap); turrets beside the lit zone are dazzled.
- **Emerald Terraces**: green hot-spring terraces. Kills near a spring build its pressure until it erupts, hurting,
  stunning and throwing back the column.
- **Veinfall**: a red canyon with two crossing lanes. Kills by a turret on one of the six vein pads pay double bounty
  until that vein runs dry.

Each has its own look, greenery and water, a theme, a Skirmish and Siege wave table and a wave-20 finale. From week
2027-W04 the weekly Operations visit them too, for everyone (Operations ignore locks); the Daily Strike does not.

### Player guide

- A complete player guide with every icon, turret, enemy, map, mode, mission and feat: **Settings → GUIDE** opens it
  in a new tab on the web and in your browser from the Steam build. It also works offline once the game is installed.

### Also

- The FORGE fix of 1.2.2 (below) is part of this release.

## 1.2.2 — 2027-01-02

- Fortress panel: tapping a card without enough Oasite no longer moves the FORGE button behind the cards.

## 1.2.1 — 2027-01-02

- Soundtrack: all themes play at the same loudness, and combat is about 3 LU louder than the build phase on every map.
- Feat toasts wait until no menu, result screen or draft is open; several arrive as one summary.
- `steam:checklist` fails a package whose version differs from `package.json`.

## 1.2.0 — 2027-01-02

Release review #1 fixes: a way back to the menu, replay codes that work in the desktop build, an adaptive soundtrack,
readable late waves, a start screen that fits 720p, key rebinding, and a store kit that matches the game.

### Menus and flow

- **MENU** on the pause screen and on the result screen (victory and defeat) returns to the start screen in every
  build, with mouse, keyboard, touch or pad. An unfinished run is autosaved as it stands (CONTINUE · WAVE N); a run
  that cannot be saved asks once, with KEEP PLAYING focused. Rewards are paid once: a resumed endless continuation no
  longer pays a second time.
- First run: the start screen shows START and SETTINGS (and QUIT TO DESKTOP on Steam); map, length, difficulty,
  mutators, Daily Strike, Operation, Arsenal and Rivals sit behind **MORE OPTIONS** until the first run is over.
- The Steam start screen fits 1280×720 and 1280×800 with no page scroll; scrollers use a thin scrollbar in the game's
  palette.
- The pause screen is shorter: RESUME, RESTART, MENU, SETTINGS (and QUIT TO DESKTOP on Steam). The profile tools moved
  to **Settings → PROFILE**; RESET asks first, focuses CANCEL and then needs HOLD TO ERASE.

### Settings and controls

- **CONTROLS** page in Settings: every keyboard action can be rebound, with conflict swapping and RESET TO DEFAULTS.
  HUD, legend and pause hints follow the bindings. Escape stays cancel; the pad layout is fixed.
- The game starts in **English**. The eight machine-translated languages stay selectable and are marked as drafts;
  an old AUTO setting becomes English.
- QUALITY and LANGUAGE apply on closing Settings at the start screen, or after the current run (the note says which);
  the desktop app rebuilds its page in place, with the profile flushed first.

### Sharing (desktop)

- SHARE in the Steam build copies a link to the public web build, never an `app://` address.
- RIVALS takes a pasted link, share text or raw replay / challenge code (IMPORT field and PASTE), so the desktop build
  can load, verify, watch and beat a friend's run.

### Soundtrack

- Adaptive synthesised music replaces the single drone: a theme for the menu and for every map (own root, mode,
  tempo and meter, four-chord progressions, instruments and motif; Uncharted varies with the map seed), layers that
  follow the wave pressure, a Colossus / Leviathan boss layer, victory and defeat cues in the map's key, and a
  limiter before the MUSIC slider. The pause screen ducks the music to its calm layers. No audio files.

### Readability

- Bloom and highlights are capped and ease off with the effects load, so late waves on Nightbloom and Glasspan no
  longer white out (Orbital Lance and Green Flash still do, on purpose).
- In storms, turrets, enemies, pads and lane chevrons cut through the fog with a rim light; HP bars and pad rims are
  never fogged. On Drowned Wadi the pad outlines, offline rings and chevrons draw above the flood water.
- HUD: lane tags stay clear of the HUD panels; LB / RB glyphs sit outside the build cards; the Nightbloom gate labels
  meet the 12 px floor on the Deck.

### Technical

- Initial download 373 KB gzip (web) and 374 KB (Steam). The soundtrack is a lazy chunk fetched when audio unlocks;
  the size report now measures the initial download (what `index.html` loads plus one locale) against the 400 KB
  target and lists on-demand chunks (music, replay worker) apart. Everything together must still stay under 600 KB.
- Portal builds (CrazyGames, Poki) no longer carry the public web URL added for desktop share links, so the portal
  checklist passes again.
- Test hook: `__game.bossAt()` (only with `?test` / `?debug`) lets the store capture frame the boss on any map.
- e2e: a pad-only first run with a rebound keyboard PAUSE key (MORE OPTIONS, START, pause → MENU) on the Deck layout.
- Store kit regenerated from this build: capsules and key art on Nightbloom with Fortress Works, ten screenshots (the
  three MAPS2 maps, the Fortress Works panel, a Drowned Wadi flood, Uncharted) and trailer clips including a Green
  Flash. Store copy and README describe six hand-made maps, Uncharted, Fortress Works, the soundtrack and replay codes.

## 1.1.0 — 2027-01-02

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
