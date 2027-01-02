# SUNSCAR: release review 2 (Steam)

Reviewed 2027-01-02 against `main` at `028bc93` (v1.2.0). Same bar as review 1: a US$5–10 indie tower defense on
Steam. Same exit condition: READY when no code-side blocker and no high-priority should-fix remains.

## VERDICT: READY (code-side)

All three blockers and all three high-priority items from review 1 are closed, and the six medium items are closed
too. The sweep for regressions found nothing launch-affecting: three new medium items (soundtrack level matching,
one word in the README, feat toasts over menu titles) and a few nits.

One condition travels with the verdict. S1 (music) is closed as far as a script can close it: structure, pitch
content, levels and clipping were measured on offline renders. Nobody has listened to it. Review 1 already said this
item "cannot be signed off by a script"; the listening check is owner item 8 below and should happen before the store
page goes live.

Counts: **0 blockers**, **0 high-priority should-fix**, 3 medium should-fix, 14 nice-to-have, 12 owner-only.

## How this was checked

Hands-on, on the development Mac (Apple M1 Max, Metal). Scripts and screenshots are in the session scratchpad
(`review2/`), not in the repo.

| Session | Build | Result |
|---|---|---|
| `npm run build`, `build:steam`, `desktop:build` | | Pass. Initial download 372.6 KB gzip (web), 373.9 KB (Steam), under the 400 KB gate |
| `npm test` | | 1065 of 1065 pass |
| Playwright `chromium`, `deck` and `desktop` projects | web preview, Electron | 143 pass, 0 fail, 80 skipped (79 screenshot generators, 1 visible-window test) in 22 min |
| First visit, clean profile, real mouse: start, MORE OPTIONS, START, pause, MENU, CONTINUE; then a hook-played win, result, MENU, Arsenal, Settings, CONTROLS, PROFILE, RESET | web at 1920×1080, 1280×720, 1280×800 `?deck` | No page scroll, no button outside the viewport, no errors at any size |
| First-run start and pause screens | Electron (`dist-steam`, fake Steam) at 1280×720, 1366×768, 1280×800 `?deck` | Fit; QUIT TO DESKTOP inside the window |
| Win, SHARE, MENU, Rivals PASTE, Arsenal, second map, pause, language change mid-run, MENU, language back, quit, relaunch | Electron, 1280×720 | Findings under B1, B2, S3, S9 below; no errors |
| Pad only (virtual pad): win, MENU, Arsenal, buy GLASS CORE, B, pick Mirage, START | web `?deck`, 1280×800 | Every target reached with the d-pad; Cores 55 → 15; second run started |
| Veteran Siege to wave 20, bot-played, default settings, GPU | web 1080p: Drowned Wadi, Nightbloom, Glasspan | All won. Lowest fps 58.6, at most 130 draw calls, `__game.errors` empty. Readability numbers under S2 |
| Offline render of every theme through the real `Engine` + `Music` (OfflineAudioContext, 32 s each, calm then rising combat; boss, victory and defeat variants) | dev server | Numbers under S1 |
| `npm run package:steam`, then launch the packaged macOS app | `release/` | Packs win, mac, linux in 31 s; the app reports 1.2.0, boots from `app://`, shows the first-run start screen, no errors |
| Store kit | `steam/store/` | Copy read against the build; 7 of 10 screenshots and 9 trailer frames viewed |

Not checked, and the reader should not assume otherwise:

- **Audio by ear.** Everything under S1 is measurement and code reading.
- **`npm run balance`.** Not run (it did not finish in review 1 either). Difficulty was not re-examined; no balance
  code changed in round 1 apart from the endless double-pay fix.
- **The phone projects of the e2e suite** (iPhone 15, Pixel 7). Not run in this review; the Steam build does not use
  them.
- **Performance on weak hardware**, Windows, Linux, a real Deck, a physical pad, real Steam services: owner hardware
  checklist, unchanged.

Side effect of this review: `release/` (git-ignored) was repackaged. Before that it held a build from 1 January whose
macOS bundle reported version 0.1.0.

## Round-1 items

### B1. Return to the main menu: CLOSED

- Pause shows RESUME, RESTART, MENU, SETTINGS (plus QUIT TO DESKTOP in Electron). The result screen shows CONTINUE ·
  ENDLESS, RETRY, SHARE, MENU.
- Pause → MENU on wave 1 of a first run returned to the start screen with CONTINUE · WAVE 1; no question asked
  because the run was saved. The unsaved case (asks once, KEEP PLAYING focused) passes in
  `release-review1.spec.ts`.
- Win → MENU: Cores 55 before and after, phase `menu`, Arsenal shows 55. Nothing paid twice.
- Pad only, Deck layout: RETRY is focused first on the result screen, two presses right reach MENU, then Arsenal,
  a purchase, B back to the start screen, another map, START. This is the acceptance flow, done by script here and
  in part by `steam-menu.spec.ts`.

### B2. Web-only sharing in the Steam build: CLOSED

Closed by the other route than the one review 1 suggested (Rivals was kept and made usable instead of removed),
which meets the acceptance.

- SHARE in Electron copied: `SUNSCAR · SKIRMISH · RECRUIT / 14 843 · B / … /
  https://vpodorozh.github.io/sunscar/?c=…#r=…`. No `app://` in the clipboard or in the page text.
- Rivals has an input with PASTE and IMPORT. PASTE of that share text gave `VERIFIED · WAVE 10`, one entry on the
  board with BEAT IT, and a replay card on the start screen (WATCH, BEAT IT) that fits 1280×720.
- `desktop-share.spec.ts` guards both. The store copy now says the same thing the build does.

### B3. Store kit and README: CLOSED

- `steam/store/description.md` describes 1.2.0: six hand-made maps plus Uncharted, one line per map mechanic,
  Fortress Works, eight turrets, two boss types, eleven mutators, the soundtrack, replay codes. Checked against
  `MAP_IDS`, the Arsenal unlock list (two maps open, four bought) and `achievements.json` (35).
- Ten 1920×1080 screenshots. The seven viewed: Nightbloom, Drowned Wadi (twice, one mid-flood), Mirage Hollow, the
  Fortress Works panel, a turret panel, a Gauntlet draft. None of them is blown out by bloom and the first four are
  the strongest. Glasspan, The Scar and Uncharted (06, 08, 09) were checked by file name and size only.
- Trailer: 42 s, 1080p60, with audio; opens on a Nightbloom boss fight, includes a Green Flash and the new maps.
- README features match. Two wording leftovers are listed as M2.

### S1. Music: CLOSED code-side; listening is an owner item

Code (`src/audio/music.ts`, `src/audio/music/`): eight themes (menu plus seven maps), each with its own root, mode,
tempo, meter, instruments and motif; four-chord progressions at two bars per chord; layers driven by a pressure
value; a boss layer; victory and defeat cues in the map's key; a limiter before the MUSIC bus; the pause screen
ducks it. The music chunk is lazy and loads in the Electron build.

Measured on the offline renders:

| | Result |
|---|---|
| Distinct themes | Pitch-content (chroma) similarity between pairs runs from 0.29 to 0.95. Nightbloom against The Scar is 0.56; Mirage Hollow against The Scar is 0.88 |
| Harmonic movement | Seven or more dominant pitch classes per theme; no pitch class dominates for longer than 1.8 s (the acceptance asked for under 20 s) |
| Clipping | Peak at or below −6.2 dBFS in every render; no NaN samples; limiter gain reduction mostly under 2.5 dB, 5.9 dB at most (Colossus on The Scar) |
| Boss layer | The Scar with a Colossus: centroid falls from 467 Hz to 289 Hz and level rises about 4 dB |
| Cues | Victory: a 4 dB swell about three seconds after the win, then a fade. Defeat: present, a little lower |

What the measurements cannot say is whether it is pleasant, whether the loops tire, and whether the motifs sound
like music. Two things for the owner to listen for in particular: Mirage Hollow and Drowned Wadi use the same seven
notes (E♭ Lydian and C Dorian), separated only by tonic, meter, tempo and instruments (similarity 0.95); and the
level differences in M1.

### S2. Readability: CLOSED

- Drowned Wadi, storm and flood together (waves 6, 12, 18): luminance spread (p95 − p5) 0.47 to 0.57 and RMS
  contrast 0.13 to 0.14 in all five samples. In the wave-18 screenshot turrets, pad rims, chevrons on the water,
  health bars and enemies are all distinct; in the wave-12 one the offline pads read as black octagons with orange
  corners.
- Late waves: 44 samples on Glasspan, 60 on Nightbloom and 44 on Drowned Wadi during waves 17–20. Full-white area
  was 0.00% of the frame in every one (limit 5%).
- Green Flash still whites out the frame in the trailer, as intended.
- Perf budgets pass in `perf.spec.ts`.

### S3. 1280×720 layout and scrollbars: CLOSED

Electron at 1280×720, 1366×768 and 1280×800: `scrollHeight` equals `innerHeight`, the kicker is on screen, QUIT TO
DESKTOP is inside the window, on the first-run screen and on the full one. The Arsenal scroller has a thin orange
bar. `desktop-shell.spec.ts` asserts the four sizes.

### S4. Unreviewed translations as default: CLOSED

A clean profile starts in English in the browser and in Electron. The eight other languages are in the list with
"· machine translated". `REVIEWED_LOCALES` is `['en']`. AUTO is still in the list, marked the same way, so it is a
choice and not a default.

### S5. Profile tools and RESET: CLOSED

Pause has no profile tools. Settings → PROFILE has EXPORT, IMPORT, RESET. RESET opens a confirm with CANCEL focused;
one click on HOLD TO ERASE left the profile intact. The seed line is still on the pause screen (nit).

### S6. First start screen: CLOSED

A clean profile sees START, MORE OPTIONS, SETTINGS (and QUIT TO DESKTOP in Electron). MORE OPTIONS reveals the rest
and still fits 720p. After the first finished run the full screen shows.

### S7. Key rebinding: CLOSED

Settings → CONTROLS lists 27 actions with RESET TO DEFAULTS. Rebind, conflict swap, persistence and reset pass in
`steam-review1.spec.ts`.

### S8. HUD overlaps: CLOSED

Glasspan before wave 1: the lane tag sits clear of the CORE panel. Deck, Nightbloom: LB and RB are outside the card
row. No text under the floor in the Deck legibility audit.

### S9. "Applies on reload": CLOSED

Mid-run the notes read "applies after this run". German chosen mid-run in Electron: still English on closing
Settings, German on the start screen after MENU, Cores intact. English chosen on the start screen: applied on
closing Settings. `profile.json` and `profile.bak.json` were on disk and the relaunch came back in English with 55
Cores.

## NEW BLOCKERS

None.

## SHOULD-FIX

### High priority

None.

### Medium priority

**M1. Soundtrack levels are not matched between themes.** Calm-phase RMS on the renders: The Scar −24.7 dBFS,
Drowned Wadi −25.0, menu −24.0, Uncharted −21.3, Twin Maw −21.0, Glasspan −18.3, Mirage Hollow −18.3, Nightbloom
−18.2. That is a 6.5 dB spread, and the quiet end holds the menu and the first map. Combat is 2.5 to 3 dB louder
than calm on The Scar and Drowned Wadi, about 1 dB on Twin Maw, and not louder at all on the other four (Nightbloom
is 0.7 dB quieter in combat). On those maps the pressure is carried by arrangement alone.

- Files: `src/audio/music/themes.ts` (a per-theme gain), `src/audio/music/sequencer.ts` (`layerTargets`),
  `src/audio/music/instruments.ts`.
- Acceptance: calm-phase RMS of all eight themes within 2 dB of each other on the same render; combat at full
  intensity 2 to 4 dB above calm on every map; peak still under −3 dBFS. Then the owner listens.

**M2. "Sandworm" in the README.** Line 1 (image alt text) and line 8 say "sandworm(s)". The game, the store copy and
every locale call them Leviathans. The owner's rule is an original setting with no echo of that franchise, and this
is the one word on a public page that breaks it.

- Files: `README.md`.
- Acceptance: "Leviathans" (or "burrowing Leviathans") in both places; no match for `sandworm` outside
  `node_modules`.

**M3. Feat toasts cover menu titles after a win.** The first win unlocks five feats. Their toasts play one after
another at top centre, for some 15 to 20 seconds by the screenshots, and sit on whatever is there: half of the SUNSCAR title on the Deck
start screen, the kicker at 1280×720, the ARSENAL header and the CONTROLS heading. The result screen has already
shown "FEATS +35".

- Files: `src/ui/toasts.ts`, `src/app/features/feats.ts`.
- Acceptance: at most one toast after leaving the result screen (for example a single "5 FEATS · +35"), or toasts
  held back while a menu overlay is open; nothing overlaps a screen title at 1280×720 or on the Deck.

## NICE-TO-HAVE (after launch)

New in this review:

1. The soundtrack is mono (left and right are identical in every render). A little width on the pad and arpeggio
   layers would help on headphones.
2. `scripts/steam-checklist.mjs` passes a stale package: it does not compare the packaged version with
   `package.json`. A one-line check would have caught the 0.1.0 bundle.
3. `docs/STEAM_RELEASE.md` line 41 still says the version is `1.0.0`.
4. Store screenshot 07 (turret panel, Mirage Hollow in a storm) is hazy and the weakest of the ten. Re-shoot it in
   clear weather or drop it.
5. The seed line is still on the pause screen; move it to Settings → PROFILE or remove it.

Carried over from review 1, unchanged:

6. Achievements for the 1.1.0 content (a medal on each new map, a Green Flash kill count, a maxed fortress).
7. A colour-blind option.
8. Frame-rate cap and VSync rows.
9. A third boss type.
10. Fewer, larger perks.
11. Steam leaderboards for the Daily Strike.
12. Steam Rich Presence.
13. A lifetime stats page.
14. A free demo, or a store link to the web build.

## OWNER-ONLY (never blocks the code-side verdict)

1. Steamworks partner account, tax and bank, identity check.
2. Steam Direct fee (US$100); release no sooner than 30 days after payment.
3. Apple Developer Program, Developer ID certificate, notarization profile. The packaged macOS app is ad-hoc signed
   today.
4. AppID, three depots, `beta` branch, `steam/steam.local.json`, Steamworks SDK into `steam/sdk/`, builder account.
   Run `npm run package:steam` again once the SDK and AppID are in place; the checklist warns about both today.
5. Steamworks data entry: launch options, Auto-Cloud paths, 35 achievements with icons, controller support level.
6. Hardware checklist, `docs/tech/STEAM.md` §13 items 1–9. None of the "Hold until verified" store claims may be
   published before these pass.
7. Performance on a low-end Windows laptop and on the Deck; confirm the system requirements table.
8. **Listen to the game: ten minutes on each of two maps at least, plus the menu.** This is the S1 sign-off. Listen
   for whether the loops tire, whether Mirage Hollow and Drowned Wadi sound like different places, whether The Scar
   and the menu are too quiet next to Glasspan and Nightbloom (M1), and whether the effects get tiring.
9. Native-speaker review of each language before it is listed or added to `REVIEWED_LOCALES`.
10. Price and regions; trademark and Steam name search for "SUNSCAR".
11. Content survey, including the AI-assistance disclosure; privacy wording.
12. Final trailer cut and captions, store page submission, two weeks as "Coming soon", build review, Deck
    compatibility review, release date and announcement.

## What is at the bar

Everything review 1 listed still holds: no errors in any session, 58–60 fps through wave-20 Sieges at 1080p on this
machine, a one-click first run, a reward loop that pays once, content for the price, controller and Deck UI, save
safety, no network calls, no lore screens. Added since then: a menu the player can get back to, replay codes that
work without a browser, a field that stays readable in the worst weather and the heaviest fire, a start screen that
fits a small window, rebindable keys, and a soundtrack with eight themes in place of one drone.

## Exit condition

Met code-side. M1–M3 can ship in a first patch, though M2 is a two-word edit and M1 is worth doing before the owner's
listening session so that the session judges the music and not the volume knob. The release itself now waits on the
owner-only list, with item 8 first.
