# SUNSCAR: trailer plan

Status: plan, nothing built. Replaces the rough 42 s assembly of `npm run capture:steam -- --only=trailer`
(six 6–8 s clips concatenated, per-clip game audio, no captions, no title, no end card).

| Deliverable | File (under `steam/store/trailer/`, untracked) | Length | Format |
|---|---|---|---|
| Main trailer | `sunscar-main.mp4` | 83.1 s (36 bars) | 1920×1080, 60 fps, H.264 high, 12 Mbit/s, AAC 192k stereo |
| 30 s cut | `sunscar-30.mp4` | 30.0 s (13 bars) | same |
| Micro trailer | `sunscar-micro.mp4` | 6.0 s, loops | same, also exported muted |
| Vertical cut | `sunscar-vertical.mp4` | 36.9 s (16 bars) | 1080×1920, 60 fps |
| Contact sheet | `contact-sheet.jpg` | one frame per shot | review aid |

## 1. Rules

- **Only what the build does.** Every frame is the real game on the deterministic sim, stepped at 1/60 s. No footage,
  claim or caption that `steam/store/description.md` → "Hold until verified" forbids: the caption says **HANDHELD**,
  not "Steam Deck", until the Deck check passes; no "Verified", no frame-rate figures, no controller claim.
- **No lore, no story text, no franchise references** (DESIGN §14). Captions are verbs and names from the HUD.
- **Captions**: at most 4 words, upper case, English only (the other eight locales are unreviewed machine drafts).
  Readable muted: the trailer must make sense with the sound off. One caption per shot, on screen at least 1.1 s.
- **Gameplay from frame 0.** No studio logo, no black, no title before the first shot. The studio mark is the last
  2.3 s of the end card (a separate 2.5 s bumper exists for YouTube, see BRANDING.md).
- **One music bed**, rendered once from the game's own sequencer; shots contribute SFX only. The current clips each
  restart the music, which is why the rough cut sounds like six clips.
- **Cut on the grid.** The bed is the Scar theme (104 bpm, hijaz): beat 0.577 s, bar 2.308 s. Every cut, caption
  and scripted action (flash, orbital impact, turret placement) lands on a beat. Timecodes below are bar starts.
- **Two cameras.** *Play* = the player's camera with HUD (proves it is a game, shows the UI). *Cine* = a low scripted
  camera, HUD, HP bars and damage numbers hidden (the look of the capsule art). Roughly 40 % play, 60 % cine.
- The Green Flash whiteout appears twice (shot 01 and the finale). Full white is capped at 12 consecutive frames,
  and no two white flashes fall within one second of each other (photosensitivity).

## 2. Main trailer: beat sheet (36 bars, 83.1 s)

Setup column: `map / seed / wave` plus staging. Seeds are the ones the store kit and the `@shots` specs already use;
a shot whose predicate fails after a balance change is re-seeded by the scan in package B, not by hand.
`fort` = Fortress Works bought at the start (`fortify()` in `capture-steam.ts`, start money 45 000).

### Act 0: hook (bars 1–3, 0.00–6.92). This is the micro trailer.

| # | Time | Setup | Camera | Caption | Audio | Rhythm |
|---|---|---|---|---|---|---|
| 01 | 0.00–2.31 | nightbloom / 2 / siege w20 +12 s, fort. Sand Colossus at the wall, Green Flash fired at 1.15 s | Cine, low dolly-in, fortress left, boss right | none | Cold open: no music, fortress hum, flash SFX. Bed enters on bar 2 (war kit + bass) | 1 shot, 4 beats; whiteout clears exactly on the cut |
| 02 | 2.31–4.04 | scar / 2 / w20 +28 s. Twin Leviathans surface, Orbital Lance lands on beat 2 | Cine, low, 15° orbit; slow-mo 0.25× for 20 frames around the impact | HOLD THE FORTRESS | Full combat layers + boss layer | 3 beats |
| 03 | 4.04–5.19 | glasspan / 1 / w20 +16 s. Hand cannon volley into the column, combo counter climbing | Play, HUD on, pointer visible | none | Cannon shots on the 8ths | 2 beats |
| T1 | 5.19–6.92 | Title slam over the frozen last frame of 03 (dimmed 0.35) | Wordmark stamps in over 6 frames, 2 px shake, sun slits wipe left to right | SUNSCAR (wordmark) | Cannon-shot SFX on the stamp; bed cuts to silence for one beat, then a single drum hit | 3 beats |

### Act 1: your tools (bars 4–9, 6.92–20.77). Bed drops to pad + bass and adds one layer per bar.

| # | Time | Setup | Camera | Caption | Audio | Rhythm |
|---|---|---|---|---|---|---|
| 04 | 6.92–9.23 | scar / 1 / w1 build phase, no bot, money 2000. Four turrets placed on beats 1–4 (`placeTurret`) | Play, slow push-in | BUILD | Build SFX on each beat | 1 shot |
| 05 | 9.23–11.54 | mirage / 3 / w7 +8 s. Click a turret, upgrade twice, choose a branch | A: play, panel open (1 beat). B: cine close-up of that turret as the model changes (3 beats) | UPGRADE. BRANCH. | Upgrade SFX on beats 2, 3, 4 | 2 cuts |
| 06 | 11.54–13.85 | scar / 1 / w12, `allturrets`, one of each type scripted onto lane-side pads | Cine close-up, each turret firing | 8 TURRETS | Each turret's own shot sound | 8 cuts of one 8th (0.29 s) |
| 07 | 13.85–16.15 | glasspan / 1 / w14. `fireCannon` dragged along the lane at 8 shots/s | Play, HUD on | AIM IT YOURSELF | Cannon, ground hits | 1 shot |
| 08 | 16.15–18.46 | wadi / 2 / w20 +20 s, fort. Overcharge on beat 1, Orbital Lance lands on beat 3 | Cine, 20° orbit, pull back on the impact | CALL THE LANCE | Overcharge whine into the lance | 1 shot |
| 09 | 18.46–20.77 | veinfall / 3 / w10 +20 s, money 900 000. Forge three times, buy a card; then `fortify` steps on the 8ths so the model grows | A: play, Fortress Works panel (2 beats). B: cine orbit of the growing fortress (2 beats) | FORGE THE FORTRESS | Forge SFX, fort purchase stingers | 2 cuts |

### Act 2: nine maps, six tricks (bars 10–18, 20.77–41.54). Full layers; a small "NEW" tag on shots 13–15.

| # | Time | Setup | Camera | Caption | Audio | Rhythm |
|---|---|---|---|---|---|---|
| 10 | 20.77–23.08 | mirage / 2 / w20 +12 s, fort | Cine crane from top view down to palm height | MIRAGE HOLLOW | Bed | 1 shot |
| 11 | 23.08–25.38 | wadi / 2 / w8, advanced until flood phase 3 (as store shot 05) | Cine, tracking with the flood front down the riverbed | DROWNED WADI | Flood roar | 1 shot |
| 12 | 25.38–27.69 | nightbloom / 4 / w11 +18 s, fort. `mapAction(0)` on beat 2 | Cine, high static, both routes in frame | NIGHTBLOOM | Gate SFX on beat 2 | 1 shot |
| 13 | 27.69–32.31 | mirror / 3 / w12 +18 s, money 8000. `mapAction(15)` on every beat: the beam walks all four zones | A: play, HUD on (4 beats). B: cine, low along the burning zone (4 beats) | A: MIRROR FLATS. B: SWING THE SUN | Beam swing SFX per beat | 2 cuts |
| 14 | 32.31–36.92 | terraces / 2 / w9, advanced until `mech.eruptions` is about to increment (1.2 s before) | A: cine at the spring, slow-mo 0.3× through the eruption (5 beats). B: play, top view of the column thrown back (3 beats) | A: EMERALD TERRACES. B: KILLS FEED GEYSERS | Pressure build, eruption | 2 cuts |
| 15 | 36.92–41.54 | veinfall / 3 / w10 +22 s. Turrets on vein pads | A: play, zoomed on a vein pad, Solite counter visible (4 beats). B: cine, wide over the crossing lanes (4 beats) | A: VEINFALL. B: DOUBLE BOUNTY | Bounty ticks | 2 cuts |

### Act 3: depth and platforms (bars 19–23, 41.54–53.08). Bed thins for two bars, then the riser starts.

| # | Time | Setup | Camera | Caption | Audio | Rhythm |
|---|---|---|---|---|---|---|
| 16 | 41.54–43.85 | A: campaign screen, save patched to 22/30 stars (`__game.campaign(patch)`). B: `?mission=m05` run to its end, result screen stamping three stars | UI, full frame | 10 MISSIONS. 30 STARS. | Star stamps on beats 3, 3½, 4 | 2 cuts |
| 17 | 43.85–46.15 | `?mission=m09` (LAST WALL): the fortress alone, wall guns firing | Cine, low, slow orbit | NO TURRETS. ONE WALL. | Wall guns | 1 shot |
| 18 | 46.15–48.46 | Three cuts: Daily Strike start card; Gauntlet boon draft (store shot 10 staging); gen / 7 / w12 | UI, UI, play | DAILY. WEEKLY. ENDLESS. | Bed | 3 cuts |
| 19 | 48.46–53.08 | scar / 2 / w20 +28 s, the same seed captured three times: 1920×1080, 1280×800 `?deck` (pad glyphs), 390×844 touch portrait | Three captures composited in sync inside code-drawn generic device outlines; outlines slide in on beats 1, 2, 3 | PHONE. HANDHELD. DESKTOP. | Riser starts | 1 shot, 8 beats |

### Act 4: climax (bars 24–32, 53.08–73.85). Cuts accelerate; only boss names are captioned.

| # | Time | Setup | Camera | Caption | Audio | Rhythm |
|---|---|---|---|---|---|---|
| 20 | 53.08–55.38 | scar / 2 / w20. Leviathan breach | Cine, under the arc, slow-mo 0.25× at the apex | LEVIATHAN | Boss layer in, sub drop on the breach | 1 shot |
| 21 | 55.38–57.69 | glasspan / 1 / w20 +14 s. Colossus walking, an armour plate breaking on beat 3 | Cine, low, tracking backwards ahead of it | SAND COLOSSUS | Plate break | 1 shot |
| 22 | 57.69–62.31 | Finales: mirror w20 (beam on the boss); terraces w20 (eruption under the boss); veinfall w20; wadi w20 (flood and Leviathans) | Cine, a different angle each | none | Full layers | 4 cuts of 2 beats |
| 23 | 62.31–66.92 | Impacts: orbital, mortar, arc chain, flak on flyers, mine field, rail shot, stasis pop, cannon | Cine close, each cut starts 3 frames before the hit | none | Each hit on the beat | 8 cuts of 1 beat |
| 24 | 66.92–69.23 | The eight hardest hit frames of shots 02–23, picked from the sim event log | as captured | none | Snare roll | 8 cuts of one 8th |
| 25 | 69.23–73.85 | nightbloom / 2 / w20 +12 s, fort, flash charge ready. Boss at the wall; Green Flash on bar 32 beat 3 | Cine, one continuous orbit around the fortress, rising | GREEN FLASH (bar 31) | Riser peaks; everything stops on the flash | 1 shot; whiteout holds, cut to black on bar 33 |

### Act 5: end card (bars 33–36, 73.85–83.08)

| # | Time | Content | Audio |
|---|---|---|---|
| E1 | 73.85–76.15 | Black. The wordmark draws in (the sun slits wipe across, then the gradient fills). | The game's victory cue |
| E2 | 76.15–80.77 | Background: scar after the win, cine camera, dimmed 0.45, slow drift. Wordmark in the top third. Line 1: **WISHLIST ON STEAM**. Line 2: **PLAY FREE IN YOUR BROWSER** and the short URL. Platform row (code-drawn glyphs): Windows, macOS, Linux, handheld, phone browser. | Victory cue tail, calm pad |
| E3 | 80.77–83.08 | Studio mark sting on black (BRANDING.md §5). Skipped until a studio name is chosen: E2 then holds to the end. | Sting |

End card rules: macOS, Linux and handheld glyphs appear only after the checks in "Hold until verified" pass; until
then the row is Windows + browser. The Steam logo may be used only as Valve's brand guidelines allow (official asset,
unmodified); the default is the plain text line. The URL on the card is a studio domain that redirects to the Pages
build (BRANDING.md §8), not a `github.io` address. After release the line becomes **OUT NOW ON STEAM** (one string in
the card data).

## 3. Title and logo

- **Title card (T1)**: the existing geometric wordmark from `wordmark()` in `capture-steam.ts` (no font), white-hot
  to orange gradient, three sun-slit cuts. Animation: scale 1.18 → 1.0 over 6 frames, ease-out; slits wipe in 12
  frames; 2 px shake for 8 frames; backdrop is the frozen last frame of shot 03 at 35 % brightness.
- **Captions**: condensed heavy grotesque, upper case, tracking +0.04 em, white with a 2 px `#120b08` outline and a
  soft shadow; an orange (`#ff8a1f`) 4 px bar to the left. Position: lower left, inside the 90 % title-safe area and
  above the bottom 14 % (Steam's player controls). In: 4 frames slide + fade. Out: hard cut with the shot. Font: an
  OFL family vendored under `scripts/trailer/fonts/` (BRANDING.md §6); captions never use a system font, so renders
  are identical on every machine.
- **Map names** (shots 10–15) use the same style with a thin rule above; the "NEW" tag is a small orange chip.

## 4. Cuts

### 4.1 Micro trailer (6.0 s)

Shots 01, 02, 03 and T1 trimmed to 6.0 s (T1 holds 0.81 s). It loops: the last frame is the title on a dark
backdrop, the first is the flash building, so the seam reads as a cut. It carries no information in the audio.
The main trailer's first 6 s are this cut frame for frame. Check the result in the Steamworks trailer preview before
publishing; if Steam samples elsewhere, upload `sunscar-micro.mp4` as its own first video.

### 4.2 30 s cut (13 bars)

| Bars | Content (main-trailer shots) | Captions |
|---|---|---|
| 1–3 | 01, 02, 03, T1 | HOLD THE FORTRESS |
| 4–5 | 06 (8 turrets), 09 (fortress) | 8 TURRETS · FORGE THE FORTRESS |
| 6–8 | 13A, 14A, 15A | SWING THE SUN · KILLS FEED GEYSERS · DOUBLE BOUNTY |
| 9 | 19 trimmed to one bar | PHONE. HANDHELD. DESKTOP. |
| 10–11 | 23 (4 cuts), 25 from the last bar to the flash | none |
| 12–13 | E1 + E2 compressed (no studio sting) | end card |

The bed is re-rendered for 13 bars from the same cue list (section 6.4), not cut from the long one.

### 4.3 Vertical 9:16 cut (16 bars, 36.9 s)

Captured natively in portrait: viewport 540×960 CSS px, device scale factor 2, `&touch`, so the play shots show the
real phone layout. Cine shots are re-framed by the camera package (taller field of view, fortress low, boss high),
never cropped from the 16:9 masters.

| Bars | Content | Captions |
|---|---|---|
| 1–2 | 01 (flash on beat 3), 02 | HOLD THE FORTRESS (on frame 0: socials autoplay muted) |
| 3 | T1 | wordmark |
| 4–6 | 04 on a phone (taps visible as touch rings), 07 (hold and drag the cannon), 09B | BUILD · AIM IT YOURSELF · FORGE THE FORTRESS |
| 7–9 | 13B, 14A, 15A | SWING THE SUN · KILLS FEED GEYSERS · DOUBLE BOUNTY |
| 10–13 | 20, 21, 23 (8 cuts), 25 to the flash | LEVIATHAN · SAND COLOSSUS |
| 14–16 | End card, stacked: wordmark, PLAY FREE IN YOUR BROWSER + URL, WISHLIST ON STEAM | end card |

Captions sit in the band between 14 % and 72 % of the height (clear of platform UI top, bottom and right edge) and
are 1.6× the 16:9 size. No studio sting.

## 5. What the current script lacks

| Need | Today in `scripts/capture-steam.ts` | Gap |
|---|---|---|
| Moving camera | `cinematic()` replaces `rig.apply` with one fixed pose | Keyframed paths, orbit and track-a-target helpers, portrait framing |
| Slow motion | `__tick` always advances 1000/60 ms | Per-frame time scale with ramps; CSS animations and audio must follow |
| Hidden HUD | `hideUi()` (CSS) and `__hideBars()` | Also damage numbers, lane arrows and pad markers, per shot; pointer and touch rings for play shots |
| Scripted actions | `flashAt`, `gateAt`, `orbitalAt` only | A frame-indexed action list: place, upgrade, branch, cannon, orbital, overcharge, forge, fortify, `mapAction`, clicks |
| New maps and missions | `MapId` stops at nightbloom; no `?mission` | All ten map ids, missions, campaign save patch, `?deck`, touch viewport |
| Captions and cards | none | Overlay renderer, title card, end card, device outlines, studio sting |
| Music | each clip records whatever the game plays | One bed from a cue list; shots render SFX only (`music` volume 0) |
| Mix | `alimiter` per clip, concat | Stems, ducking, loudness target, true-peak limit |
| Cuts | one concat list | An edit list per deliverable, checks, contact sheet |
| Shot stability | fixed seeds | A predicate per shot and a seed scan when it fails |

No change to the shipped game is planned: everything is reachable through the existing debug hook
(`src/app/debugHook.ts`), URL parameters and `window.__rig`. If a package finds it needs a game-side hook, it stops
and reports (rule 7.1).

## 6. Engineering

### 6.1 Layout

```
scripts/capture/            shared by capture-steam.ts and the trailer (P0 extracts it)
  harness.ts                virtual clock, offline audio, __tick / __hold / __frame / __wav
  run.ts                    openRun, toWave, fortify, bossAt, hideUi
  encode.ts                 ffmpeg spawn, frame pipe, mux
scripts/trailer/
  types.ts                  Shot, CameraPath, Action, Caption, Cue, Edit (frozen after P0)
  index.ts                  CLI: npm run capture:trailer -- --cut=main|30|micro|vertical --shots=01,13 --draft
  camera.ts   time.ts                       package A
  shots.ts    actions.ts    record.ts       package B
  cards/      fonts/                        package C
  score.ts    sting.ts      mix.ts          package D
  edits.ts    assemble.ts   check.ts        package E
```

Intermediate files go to `steam/store/trailer/work/` (untracked): `shot-NN.mp4` (video only), `shot-NN.wav` (SFX),
`overlay-*.mov`, `bed-*.wav`. A shot is re-recorded only when its entry in `shots.ts` or a file it depends on
changed (content hash in `work/manifest.json`), so a caption or music change does not re-render gameplay.
`--draft` records at 960×540 and 30 fps for timing reviews.

### 6.2 Contracts (P0 writes them, packages fill them)

```ts
interface Shot {
  id: string; run: RunSpec; frames: number;            // frames at 60 fps, a whole number of beats
  camera: 'play' | CameraPath; hide: HideFlags;        // hud, bars, numbers, arrows, pads
  time?: TimeRamp[];                                   // slow-mo: [{ at, rate, ease }]
  actions?: Action[];                                  // { at: frame, do: 'flash' | 'orbital' | 'place' | ... }
  ready: string;                                       // predicate source, evaluated in the page before frame 0
  caption?: Caption; tag?: 'new';
}
interface RunSpec { map?: MapId; mission?: MissionId; seed: number; wave: number; extra: number;
  fort?: boolean; money?: number; bot?: boolean; view: 'desktop' | 'deck' | 'phone'; params?: string; }
```

`ready` examples: `bossAt() !== null`, `getState().mech.eruptions > n0`, `abilities.orbital.cd <= lead`. A shot
whose predicate is false at frame 0 fails the run with its id; package B's `--scan=NN` tries seeds 1–20 and prints
the ones that pass.

### 6.3 Techniques

- **Camera path**: keyframes `{ t, pos, look, fov }`, Catmull-Rom through positions, eased `t`; helpers `orbit(target,
  radius, height, from, to)`, `dolly(from, to)`, `track(() => bossAt(), offset)`. Applied by replacing `rig.apply`
  each frame (the method `cinematic()` uses now). The game's camera trauma is added on top so hits still shake.
- **Slow motion**: `__tick(ms)` takes the frame's game time. At rate `r` the clock advances `r × 1000/60` ms per
  video frame, so the fixed-step sim steps less often. Whether the renderer interpolates between sim steps decides
  how low the rate can go without stutter: package A measures it first. CSS animations already follow the harness
  clock. SFX stay at normal pitch because the offline audio context still advances 1/60 s per frame;
  a low-pass sweep on the SFX stem (package D) sells the slow-down.
- **Overlays**: each caption, title, end card and device outline is an HTML/SVG page stepped on the same virtual
  clock in a transparent Chromium page and captured to PNG frames (`omitBackground`), encoded once to ProRes 4444
  or QuickTime Animation with alpha, then composited by ffmpeg `overlay`. No text is burnt in during gameplay
  capture, so wording changes are cheap.
- **Platform shot (19)**: three `RunSpec`s with the same seed and actions, recorded frame-locked; the composite page
  draws generic outlines (no vendor product shapes) and ffmpeg places the three videos inside them.
- **Music bed**: `score.ts` bundles `src/audio/music/*` with esbuild into a scratch page and drives the sequencer in
  an `OfflineAudioContext` from a cue list: `{ bar, theme: 'scar', layers, boss?, stop?, cue?: 'victory' }`. Cue
  lists exist per cut. One theme throughout keeps tempo and key constant; the themes of the other maps are not used
  in the bed.
- **Mix** (ffmpeg filtergraph): bed + SFX stems placed by the edit list + UI stamps + sting; the bed is ducked 4 dB
  under the SFX bus (`sidechaincompress`), muted for the scripted silences, then `loudnorm` to −14 LUFS integrated,
  −1 dBTP. The muted micro trailer is exported from the same timeline.
- **Checks** (`check.ts`, run by the CLI after assembly): ffprobe duration within one frame of the bar count,
  60 fps constant, 1920×1080 or 1080×1920, bitrate ≥ 5000 kbit/s (STEAM.md §6), loudness within 1 LU, no black
  frame inside the first 6 s, every caption on screen ≥ 66 frames and inside its safe area, at most 12 consecutive
  frames above 95 % mean luma, no caption text outside the allow-list in `edits.ts`.

### 6.4 Packages

P0 runs first and alone. A to E run in parallel in their own worktrees from the P0 merge; each owns the listed
files and touches nothing else. Merge order A, B, C, D, E. Nothing under `src/` changes.

| Pkg | Owns | Work | Acceptance |
|---|---|---|---|
| **P0** prep | `scripts/capture/*`, `scripts/capture-steam.ts`, `scripts/trailer/{types,index}.ts`, `package.json` (`capture:trailer` only), stub files for A–E | Extract harness, run and encode from `capture-steam.ts` without changing its output; add the three map ids, `mission`, `view`; freeze the contracts of 6.2; CLI with `--cut`, `--shots`, `--draft`; `__tick(ms)` | `npm run capture:steam -- --only=trailer` still produces the 42 s assembly; a stub shot records through the new CLI |
| **A** camera and time | `scripts/trailer/camera.ts`, `time.ts`, `tests/unit/trailer-camera.test.ts` | Path evaluation, helpers, portrait framing, trauma pass-through; time ramps; hide flags (numbers, arrows, pads) by scene traversal or CSS | Unit tests for path maths; a 4 s orbit with a 0.25× ramp renders without a frame jump (frame-difference check) |
| **B** shots | `scripts/trailer/shots.ts`, `actions.ts`, `record.ts` | All shots of section 2 as data; action runner; predicates; seed scan; pointer and touch-ring drawing for play shots; SFX-only audio per shot; work manifest | Every shot records in `--draft`; each predicate holds; contact sheet reviewed against section 2 |
| **C** cards | `scripts/trailer/cards/*`, `scripts/trailer/fonts/*` (OFL files + licences) | Caption component, map-name and NEW tag, title slam, end card (data-driven lines and platform row), device outlines, studio sting visual from the BRANDING.md SVG; alpha capture | Each card renders to an alpha clip at 16:9 and 9:16; safe-area test passes; text comes only from `edits.ts` |
| **D** audio | `scripts/trailer/score.ts`, `sting.ts`, `mix.ts` | Offline bed from the cue list; scripted silences, riser, victory cue; sting synth (BRANDING.md §5); stem placement, ducking, loudness | Bed for each cut is bar-exact; mix meets the loudness check; no clipping |
| **E** edit and QA | `scripts/trailer/edits.ts`, `assemble.ts`, `check.ts`, `docs/STEAM_RELEASE.md` (trailer lines), `docs/tech/STEAM.md` §6 (trailer row), README media line | Edit lists for the four cuts; assembly; checks; contact sheet; doc updates | All four files pass `check.ts`; the first 6 s of the main trailer equal the micro trailer |

Rules for every package:

1. Report instead of improvising if a game-side hook, a `src/` change or a new dependency seems necessary. The only
   tools are Playwright, ffmpeg (libx264, and ProRes or `qtrle` for alpha) and esbuild, all already available.
2. Use `MEDIA_PORT` 4311 (A), 4312 (B), 4313 (C), 4314 (D), 4315 (E); kill the preview server when done.
3. Package agents work in `--draft`; full-resolution renders happen at integration (a full main-trailer record is
   about 5000 frames of GPU capture).
4. Do not track anything under `steam/store/trailer/`. Fonts are the only binary added to the repository.
5. No captions, claims or platform glyphs beyond sections 1 and 2.

### 6.5 Integration

1. Full render of the four cuts on a machine with a GPU; `check.ts` green.
2. Watch the main trailer muted, then with sound; watch the micro trailer on a loop; watch the vertical cut on a
   phone.
3. Read every caption against `description.md` and its "Hold until verified" table.
4. Update the trailer lines in `docs/STEAM_RELEASE.md` §7 and the README clip.

## 7. Risks

| Risk | Mitigation |
|---|---|
| A balance patch moves a staged moment | Predicates fail loudly; seed scan; the bot is off in the scripted shots (04, 06, 07, 09) |
| Low cameras show unfinished horizon or terrain edges | Package A reviews each cine path in `--draft`; paths stay inside the angles the capsule art already uses |
| The HUD at 1080p reads small in a video player | Play shots use a tighter play-camera zoom; the 9:16 cut uses the phone layout |
| Alpha overlay codecs missing from a local ffmpeg | Fall back to PNG sequences as ffmpeg `image2` inputs |
| Slow-mo interpolation stutter | Ramp rates limited to 1, 0.5, 0.3, 0.25; frame-difference check in A |
| Photosensitivity | White-frame cap and flash spacing in `check.ts` |
| Steam builds the micro trailer differently than assumed | Verify in the Steamworks preview; the standalone micro file is the fallback |

## 8. Owner decisions

- Studio name (BRANDING.md): decides whether E3 and the YouTube bumper exist.
- The short play URL for the end card (needs the domain).
- Whether the end card says WISHLIST (before release) or OUT NOW, and when the platform row may grow.
- Upload: Steamworks trailer slot, YouTube, and the vertical cut to the short-video platforms.
