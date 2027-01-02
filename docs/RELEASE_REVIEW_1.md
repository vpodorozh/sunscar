# SUNSCAR: release review 1 (Steam)

Reviewed 2027-01-02 against `main` at `6e0e3f2` (v1.1.0). Bar: a US$5–10 indie tower defense on Steam.

## VERDICT: NOT READY (code-side)

Three blockers, all small. The game itself is in good shape: it is stable, fast, readable most of the time, and has
enough content for the price. What fails is the desktop wrapper around it: the Steam build still behaves like a web
page in three places (no way back to the menu, a share link that points nowhere, a store kit that describes 1.0.0).

Counts: **3 blockers**, **9 should-fix** (3 high priority), 9 nice-to-have, 12 owner-only.

## How this was checked

Hands-on, on the development Mac (Apple M1 Max, Metal). Scripts and screenshots are in the session scratchpad
(`review1/`), not in the repo.

| Session | Build | Result |
|---|---|---|
| First visit, clean profile, real mouse and keyboard only | web, 1920×1080 | Two starter turrets, CLICK TO FIRE coach, build hint. First wave starts within 2 s of START. No errors |
| Full Skirmish, bot-played | web, 1080p | Won in 211 sim seconds, 60 fps, no errors |
| Ranked Skirmish through the test hooks (Recruit, naive build order) | web, 1080p | Won; +55 Cores, 5 feats, medal, NEW BEST shown |
| Siege to the wave-20 boss on all seven maps (Scar, Glasspan, Twin Maw, Uncharted, Mirage Hollow, Drowned Wadi, Nightbloom) | web, 1080p | All won by the Veteran bot in 439–695 sim seconds. Lowest fps 56, at most 129 draw calls, `__game.errors` empty on every map |
| Endless after a win | Electron | Continued to wave 21 and lost there; no errors |
| Steam build menus: start, settings, Arsenal, Rivals, mutators, pause | Electron (`dist-steam`, fake Steam bridge), 1280×720 and 1280×800 `?deck` | Findings B1, B2, S3 below |
| Gamepad only (simulated Web Gamepad API) | Electron | Focus ring, glyphs and d-pad navigation work on the start screen |
| Fortress Works panel, turret panel, Nightbloom gate | web `?deck`, 1280×800 | Legible; two small overlaps (S8) |
| Quit and relaunch | Electron | `profile.json` and `profile.bak.json` written; start screen returns cleanly |
| `npm test` | | 1018 of 1018 pass |

Not checked, and the reader should not assume otherwise:

- **Audio by ear.** The scripts cannot hear. The music finding (S1) comes from reading `src/audio/music.ts`.
- **`npm run balance`.** The first attempt was stopped at a 20-minute limit while browser sessions ran beside it; a
  second run, alone, was stopped by hand after about 22 minutes without a result. Difficulty claims here rest on the bot sessions above and on
  `docs/BALANCE.md`, not on a fresh matrix.
- **The Playwright e2e suite.** Not run in this review.
- **Performance on weak hardware.** 60 fps on an M1 Max says nothing about a Steam Deck or an old laptop.
- Windows, Linux, a real Deck, a physical pad, real Steam services: owner hardware checklist (`docs/tech/STEAM.md` §13).

## BLOCKERS

### B1. No way back to the main menu once a run starts

After the first START, the start screen is unreachable without quitting the app. The pause screen offers RESUME,
RESTART, SETTINGS, COPY CODE, PASTE FROM CLIPBOARD, RESET, QUIT TO DESKTOP. The result screen offers CONTINUE ·
ENDLESS, RETRY, SHARE. RETRY and RESTART go straight into the same map. A player who wins a first Skirmish and earns
55 Cores cannot open the Arsenal to spend them, pick another map, change difficulty or start the Daily Strike. On the
web a page reload does this; in the Steam build the only route is QUIT TO DESKTOP and a relaunch.

- Files: `src/ui/screens/pause.ts`, `src/ui/screens/over.ts`, `src/app/game.ts` (`stopPlayback()` already returns to a
  fresh start screen, so the mechanism exists), `src/ui/focus/` scopes, locale catalogues.
- Acceptance:
  - A MENU button on the pause screen and on the result screen (victory and defeat) returns to the start screen in
    every build. Mouse, keyboard and pad can all reach it.
  - From pause it asks once before abandoning a run in progress. The autosave is kept or cleared by a stated rule
    (suggested: kept, so CONTINUE · WAVE N appears on the start screen).
  - Rewards for a finished run are granted before leaving; nothing is granted twice on a later resume.
  - RETRY stays the first focused control on defeat.
  - e2e: start → win → MENU → Arsenal purchase → another map → START, pad only, in the `deck` project.

### B2. The Steam build ships web-only sharing: a dead link and an unusable Rivals board

- SHARE on the result screen copies this in the Electron build (observed):
  `SUNSCAR · SKIRMISH · VETERAN / 19 447 · B / … / app://sunscar/index.html?c=AQABAAAHAAAA90sAAA`. The `app://` link
  opens nothing for anyone.
- RIVALS is on the Steam start screen. Its empty state reads "Open a friend's replay link: once it verifies, the run
  lands here". The Steam build has no way to open a link, so the board can never fill.
- `steam/store/description.md` already says the Steam build has neither; the build disagrees with its own store copy.

- Files: `src/app/portal/steam.ts` (`capabilities.share: true`), `src/app/features/share.ts`, `src/app/share.ts`
  (`pageUrl`), `src/app/features/replay.ts`, `src/ui/rivals.ts`, `src/ui/screens/start.ts`.
- Acceptance:
  - Steam build: no RIVALS button, no replay-link import, no `app://` string in anything copied or shown.
  - SHARE is either removed in the Steam build or copies the result text with no link. Pick one; removing is leaner.
  - Pad focus order on the start and result screens has no hole where the buttons were.
  - A check in `scripts/size-report.mjs` or an e2e in the `desktop` project fails if the share text contains `app://`.
  - Web and portal builds unchanged.

### B3. Store kit and README describe 1.0.0

- `steam/store/description.md`: "Three hand-made maps (two unlock as you play)". The build has six hand-made maps.
  Nothing mentions Mirage Hollow, Drowned Wadi, Nightbloom, their mechanics, or Fortress Works.
- `steam/store/screenshots/01…08.jpg` and the trailer clips are dated before the 1.1.0 merge: no FORTRESS chip in the
  HUD, none of the three new maps. Those maps are the only ones with greenery and water, and are the best-looking
  content in the game. Screenshot 05 also shows the mute icon on.
- `README.md` "Features" says "Three maps".

- Files: `steam/store/description.md`, `scripts/capture-steam.ts`, `steam/store/screenshots/`, `README.md`,
  `docs/STEAM_RELEASE.md` §7.
- Acceptance:
  - Short description, About text and feature list state six hand-made maps plus Uncharted, name the three map
    mechanics in one line each, and describe Fortress Works. Every number matches the build (maps, turrets, mutators,
    achievements, boss types).
  - `npm run capture:steam` produces at least eight 1920×1080 screenshots from the 1.1.0 build, at least three of them
    on the new maps (one each), one with the Fortress Works panel open, none with the mute icon on, none washed out by
    bloom. The first four are the strongest.
  - Trailer clip list includes each new map and a Green Flash. The first 6 seconds are action, not build-up.
  - README features match.

## SHOULD-FIX

### High priority

**S1. Music is one drone and one drum.** `src/audio/music.ts` is 172 lines: two detuned saws on D2, a fifth, and a
war drum whose pattern thickens with enemy count. The Colossus adds a tom march, a dissonant groan and two stingers.
There is no melody, no harmonic movement, no menu theme, and every map and every hour sounds the same. For a free
browser game that is fine. For a paid game meant to be replayed for hours it will be the most common complaint after
"where is the menu", and many players will mute it. Synth-only is not the problem; the amount of material is.

- Files: `src/audio/music.ts`, `src/audio/engine.ts`, `src/audio/index.ts`, map definitions for a per-map key.
- Acceptance:
  - Each of the six hand-made maps has its own root and mode and at least one melodic or arpeggiated layer that the
    others do not share (Nightbloom and Mirage Hollow should not sound like The Scar).
  - The harmony moves: a progression of at least four steps, so no single pitch class is held for more than about
    20 seconds of play.
  - A distinct menu state, and short victory and defeat cues.
  - Intensity layering, the Colossus variant and the MUSIC slider keep working. No audio files added; the bundle stays
    under the size gate.
  - The owner listens to ten minutes on two maps and does not reach for the slider. This one cannot be signed off by a
    script.

**S2. The field becomes unreadable in two situations.**

- Drowned Wadi, storm plus flood (seen on wave 12): the whole field goes flat grey-green. Turrets are dark
  silhouettes, pads and lanes almost vanish, enemies outside the stasis bubbles cannot be picked out. This is when
  the player most needs to see which pads are under water.
- Late waves on Nightbloom and Glasspan: several overlapping bloom blow-outs cover enemy groups and turrets in pure
  white for seconds at a time (waves 17–20 on both). REDUCE FLASHES exists but is off by default, and this is
  sustained bloom, not a flash.

- Files: `src/render/weather.ts`, `src/render/water.ts`, `src/render/mapFx/`, `src/render/post/`, `src/fx/lights.ts`.
- Acceptance:
  - Storm and flood together: turret silhouettes, pad outlines (with the offline state) and enemy health bars stay
    distinguishable in a 1080p screenshot taken mid-flood. Cap the combined fog and tint, or lift gameplay objects
    above it.
  - Bloom: no more than roughly 5% of the frame at full white in a wave-20 Siege capture on Nightbloom and Glasspan at
    default settings. Cap additive accumulation per screen region or tone-map the highlights.
  - Orbital strike and Green Flash stay spectacular; these are the intended white-outs.
  - Perf budgets in `tests/e2e/perf.spec.ts` still hold.

**S3. The Steam start screen does not fit a 1280×720 window, and scrollbars are the operating system's.** In the
Electron build at 1280×720 (the windowed size the Display row switches to) the "FORTRESS DEFENSE · 10 WAVES" kicker is
cut off at the top, QUIT TO DESKTOP runs off the bottom (button bottom at 731 px of 720), and a native scrollbar
appears at the right edge. The Arsenal shows a bright white native scrollbar beside a dark panel. The 1280×800 Deck
layout fits.

- Files: `src/ui/css/` (start screen, Arsenal), `src/ui/screens/start.ts`, `src/ui/desktop.ts`.
- Acceptance:
  - The start screen fits with no page scroll at 1280×720, 1280×800, 1366×768, 1920×1080 and 2560×1440 in the Steam
    build, QUIT TO DESKTOP included. Extend `tests/e2e/steam-deck.spec.ts` or the `desktop` project to assert
    `scrollHeight <= innerHeight` and every button inside the viewport.
  - Scrollers inside the game (Arsenal, settings, build bar) use a styled thin scrollbar in the game's palette, or
    hide it where the pad focus ring already shows position.

### Medium priority

**S4. Unreviewed machine translations are the default for eight languages.** LANGUAGE is AUTO, so a German,
Japanese or Ukrainian Steam client gets a catalogue in which every line (590 of 590) still carries `// review`,
while the store page lists English only. Samples read plausibly, but nobody has checked them.

- Files: `src/ui/i18n.ts`, `src/app/features/settings.ts`, `src/ui/settings.ts`.
- Acceptance: a `REVIEWED_LOCALES` list (English only today). In the Steam build AUTO resolves only to a reviewed
  locale. Unreviewed languages stay selectable by hand and are marked as drafts in the list. Adding a language to the
  list is a one-line change the owner makes after a native review.

**S5. Profile tools sit in the pause menu, and RESET is two presses of A.** COPY CODE, PASTE FROM CLIPBOARD, RESET
and the seed line are rarely used, and the owner asked for lean panels. RESET wipes every unlock; its only guard is
a second press on the same button, labelled "TAP AGAIN TO RESET" even with a mouse or pad. With Steam Cloud the wipe
then syncs to every machine.

- Files: `src/app/features/profile-io.ts`, `src/ui/screens/pause.ts`, `src/ui/settings.ts`, locale catalogues.
- Acceptance: pause shows RESUME, RESTART, MENU (B1), SETTINGS and, on Steam, QUIT TO DESKTOP. Profile tools move to
  the end of Settings. RESET opens a confirm dialog whose default focus is CANCEL and whose wording fits every input
  device. The seed line moves with them or goes.

**S6. The first start screen shows everything at once.** A new player sees map, length, difficulty, mutators, Daily
Strike with a streak bar and countdown, a weekly Operation with its own difficulty stepper and modifier text,
Arsenal, Settings and Rivals before the first wave. The opening run itself is good; the screen before it is busy.

- Files: `src/ui/screens/start.ts`, `src/app/features/daily.ts`, `src/app/features/operations.ts`, profile flag
  `firstRunDone`.
- Acceptance: until the first run has finished, the start screen shows the select strip, START, SETTINGS and (Steam)
  QUIT only. Daily Strike, Operation and Arsenal appear from the second visit to the menu, which B1 makes reachable.

**S7. No key rebinding.** Keys are fixed to physical positions, which handles AZERTY, but left-handed players and
anyone who dislikes `Q`/`E`/`U`/`Z`/`C`/`X` have no recourse. Steam reviews for strategy games raise this often.

- Files: `src/app/input.ts`, `src/ui/settings.ts`, a new settings slice.
- Acceptance: a CONTROLS page reached from Settings (not more rows in the main settings grid) lists every keyboard
  action and lets each be rebound, with conflict detection and RESET TO DEFAULTS. Key hints in the HUD, legend and
  pause screen follow the bindings. Pad layout stays fixed.

**S8. Small HUD overlaps.**

- Glasspan, before wave 1: the world-anchored lane tag ("LANE A · 24") renders underneath the CORE / SOLITE panel.
- Deck, Nightbloom with Fortress Works: the RB glyph sits on top of the sixth build card's icon.
- Deck: the N / S labels inside the GATE button are 6 CSS px (9 px at 150%), at Valve's minimum and below the
  project's own 12 px floor for glyph labels.

- Files: `src/ui/wavePreview.ts`, `src/ui/css/`, `src/app/buildBar.ts`, `src/ui/mechHud.ts`.
- Acceptance: lane tags are clamped clear of HUD panels; LB / RB sit outside the card row at every width; no text
  under 12 screen px in the `deck` legibility audit, gate labels included.

**S9. "Applies on reload" means nothing in a desktop app.** QUALITY and LANGUAGE carry that note. Changing the
language from Settings during a run does nothing until the player quits to desktop and relaunches.

- Files: `src/app/features/settings.ts`, `src/ui/settings.ts`, locale key `settings.reload`.
- Acceptance: on the start screen both apply at once (language already reloads there; quality should too). During a
  run the note reads "applies after this run" and the change is applied on the next return to the menu (B1).

## NICE-TO-HAVE (after launch)

1. Achievements for the 1.1.0 content (a medal on each new map, a Green Flash kill count, a maxed fortress). The 35
   existing ones cover none of it.
2. A colour-blind option: lane arrows, pad outlines and enemy accents are all orange or red on sand.
3. Frame-rate cap and VSync rows for laptops and the Deck's battery.
4. A third boss type. Two bosses across six maps is the thinnest part of the content.
5. Perks are +3% to +5% each; they read as bookkeeping. Fewer, larger perks would suit "pure action".
6. Steam leaderboards for the Daily Strike, replacing what Rivals did on the web.
7. Steam Rich Presence (map, wave).
8. A lifetime stats page (the counters already exist in the profile).
9. A free demo (The Scar, Skirmish only); the web build already serves this role if the store page links to it.

## OWNER-ONLY (never blocks the code-side verdict)

1. Steamworks partner account, tax and bank, identity check.
2. Steam Direct fee (US$100); release no sooner than 30 days after payment.
3. Apple Developer Program, Developer ID certificate, notarization profile.
4. AppID, three depots, `beta` branch, `steam/steam.local.json`, Steamworks SDK into `steam/sdk/`, builder account.
5. Steamworks data entry: launch options, Auto-Cloud paths, 35 achievements with icons, controller support level.
6. Hardware checklist, `docs/tech/STEAM.md` §13 items 1–9: macOS signed build, Windows with Steam Input on and off,
   Linux under the sniper runtime, Steam Deck in Game and Desktop mode, a real achievement unlock, a two-machine Cloud
   round trip. None of the "Hold until verified" store claims may be published before these pass.
7. Performance on a low-end Windows laptop and on the Deck; confirm the system requirements table.
8. Listen to the game for ten minutes per map (S1 sign-off, and whether effects get tiring).
9. Native-speaker review of each language before it is listed or added to `REVIEWED_LOCALES` (S4).
10. Price and regions; trademark and Steam name search for "SUNSCAR".
11. Content survey, including the AI-assistance disclosure; privacy wording (the build makes no network requests and
    stores data only in the local save file, which is what the page should say).
12. Final trailer cut and captions, store page submission, two weeks as "Coming soon", build review, Deck
    compatibility review, release date and announcement.

## What is already at the bar

- **Stability:** no console errors, page errors or `__game.errors` in any session, web or Electron.
- **Performance on this machine:** 56–60 fps through wave-20 Sieges on every map at 1080p.
- **First ten minutes:** one click to the first wave, starter turrets placed, coach prompts that respond to what the
  player does. A naive build order wins Recruit.
- **Reward loop:** the first win pays 55 Cores with a clear breakdown; the first map unlock (150) is about three
  wins away.
- **Content for the price:** six hand-made maps (three with their own mechanic), generated maps, eight turrets with
  two branches each, two lengths, three difficulties, eleven mutators, endless Gauntlet, Daily Strike, weekly
  Operations, Fortress Works, 35 achievements. A Siege runs 7–12 minutes.
- **Controller and Deck UI:** focus ring, glyph sets, chord legends, 150% scale at 1280×800.
- **Save safety:** file-backed profile with a backup, flushed on quit, autosave at every wave clear, crash page after
  a second renderer crash, WebGL failure page.
- **Privacy:** no network calls anywhere in `src/` or `desktop/`.
- **Originality:** no franchise names or terms found in source, strings, store copy or achievements. Setting, names
  (Solite, Oasite, Leviathan, Colossus) and art are the project's own. No lore screens.
- **Store copy tone:** honest; unverified claims are already fenced off in "Hold until verified".

## Exit condition for the next review

READY when B1–B3 are closed and S1–S3 are closed or explicitly waived by the owner. S4–S9 can ship in a first patch,
though S5 (one-screen profile wipe) is the one to take first.
