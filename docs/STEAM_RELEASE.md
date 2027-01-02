# SUNSCAR: Steam release checklist

For the owner, in order. Technical background: [tech/STEAM.md](tech/STEAM.md). Items marked **(wait)** are calendar
waits on Valve or Apple: start them first.

## 1. Accounts and money

- [ ] **(wait)** Create the Steamworks partner account: legal name, address, bank, tax interview, identity check.
- [ ] **(wait)** Pay the Steam Direct fee (US$100, returned after US$1,000 adjusted gross revenue). Release is possible
      no sooner than **30 days** after payment.
- [ ] **(wait)** Join the Apple Developer Program (US$99 per year).
- [ ] Decide price and regions. The web build stays free; a low paid price is the recommendation.
- [ ] Check that the name "SUNSCAR" is free to use (Steam search and a trademark search in your markets).

## 2. App setup in Steamworks

- [ ] Note the AppID. Create three depots (Windows, macOS, Linux; set each depot's operating system) and a branch `beta`.
- [ ] Write `steam/steam.local.json` (untracked):

```json
{ "appId": 1234560, "depots": { "win": 1234561, "mac": 1234562, "linux": 1234563 } }
```

- [ ] Installation, launch options: Windows `SUNSCAR.exe`; macOS `SUNSCAR.app`; Linux and SteamOS `sunscar.sh`.
      Select **Steam Linux Runtime 3.0 (sniper)** for Linux.
- [ ] Steam Cloud: quota 10 MB and 10 files, Auto-Cloud root `WinAppDataRoaming`, subdirectory `SUNSCAR/save`, pattern
      `profile*.json`; root overrides `MacAppSupport` (macOS) and `LinuxXdgConfigHome` (Linux), same subdirectory.
- [ ] Achievements: enter the 35 rows from `steam/achievements.json` (API name, display name, description, hidden off)
      with the two icons per row from `steam/store/achievements/`. Publish the changes.
- [ ] Controller: support level "Full" and default configuration "Gamepad" (only once controller play is verified on
      hardware, §5).

## 3. Build machine (a Mac)

- [ ] Download the Steamworks SDK and unpack it so that `steam/sdk/redistributable_bin/{win64,osx,linux64}/` exist.
- [ ] Install `steamcmd`. Create a **separate builder account** with only build-upload rights and log in once by hand
      (`steamcmd +login <account>`) to cache the Steam Guard token.
- [ ] In the Apple developer account create a **Developer ID Application** certificate and add it to the login keychain.
- [ ] Store notarization credentials: `xcrun notarytool store-credentials sunscar-notary`.
- [ ] `npm ci` (if `node_modules/electron/dist` is missing: `node node_modules/electron/install.js`).
- [ ] Check the version in `package.json` (`1.2.0` now; bump it for every uploaded build, then repackage: the checklist fails a stale package) and add a
      [CHANGELOG.md](../CHANGELOG.md) entry.

## 4. Build

```bash
APPLE_KEYCHAIN_PROFILE=sunscar-notary npm run package:steam     # release/{mac-universal,win-unpacked,linux-unpacked}
npm run steam:checklist -- --release win mac linux
```

- `package:steam` cross-builds Windows and Linux from the Mac (it fetches their Koffi packages and verifies them against
  the lockfile). The macOS build only runs on a Mac. `npm run package:steam -- mac` builds one system.
- Without a certificate the Mac app is ad-hoc signed: fine on your own machine, rejected by `--release`.
- Windows is deliberately not code-signed (STEAM.md D10).

## 5. Test on hardware

- [ ] Run the checklist in [tech/STEAM.md](tech/STEAM.md) §13: macOS, Windows, Linux desktop, Steam Deck, achievements,
      Cloud. Until it passes, nothing hardware-dependent counts as done.
- [ ] macOS: a freshly downloaded copy opens without a Gatekeeper warning, on Apple Silicon and Intel.
- [ ] Play one full run on each system from the Steam client, not from a terminal.
- [ ] macOS: the game opens covering the display (simple fullscreen, menu bar and Dock hidden), Alt+Enter / F11 and
      the Display row switch to a window and back (STEAM.md §13 item 9).

### Verify before publishing

Written, tested in the browser, in Electron on this Mac and with simulated pads, but **not yet on hardware**. Each claim
goes on the store page (and in the Steamworks settings) only after the named check passes:

| Claim | Status at ST-I (2027-01-01) | Verify with |
|---|---|---|
| Full controller support | Code done; whole runs played with the virtual pad and the simulated Web Gamepad API in e2e. No physical pad tested | A full run with an Xbox and a PlayStation pad on Windows (Steam Input on and off), macOS and Linux; STEAM.md §13 item 3 |
| Playable on Steam Deck (never "Verified") | Deck layout, legibility and focus ring checked at 1280×800 / 1280×720 in Chromium with `?deck`. No Deck tested | STEAM.md §13 items 5 and 6, then Valve's compatibility review |
| Steam Achievements | Unlock path tested against the fake bridge; real binding loads but no SDK / AppID yet | STEAM.md §13 item 7 with the real AppID |
| Steam Cloud | Save file path fixed and flushed on quit; Auto-Cloud not configured | STEAM.md §13 item 8 (two machines) |
| macOS, Linux / SteamOS support | macOS unsigned dev package boots; Linux built but never run | STEAM.md §13 items 1, 2, 4 |

The same table, in store-copy terms, is the "Hold until verified" section of `steam/store/description.md`.

## 6. Upload

```bash
STEAM_BUILDER=<account> npm run steam:upload -- --dry-run     # checks the packages and renders the VDF files
STEAM_BUILDER=<account> npm run steam:upload                  # uploads and sets the build live on `beta`
```

Upload from macOS or Linux only: a Windows upload loses executable bits and the links inside `SUNSCAR.app`.
The default branch is set live by hand on the Steamworks Builds page.

## 7. Store page

- [ ] Regenerate the assets from the final build: `npm run capture:steam -- --build` (needs ffmpeg and a GPU). Look at
      every image. (Last regenerated for 1.2.0: key art on Nightbloom with Fortress Works, ten screenshots including
      the three MAPS2 maps, the Fortress Works panel, a Drowned Wadi flood and Uncharted.) The key art camera finds the
      wave-20 boss through the test hook (`__game.bossAt()`); `KEYART_MAP`, `KEYART_SEED` and `KEYART_ANGLE` reframe it.
- [ ] Upload from `steam/store/`:

| Steamworks slot | File |
|---|---|
| Header capsule 920×430 | `header_capsule_920x430.jpg` |
| Small capsule 462×174 | `small_capsule_462x174.jpg` |
| Main capsule 1232×706 | `main_capsule_1232x706.jpg` |
| Vertical capsule 748×896 | `vertical_capsule_748x896.jpg` |
| Library capsule 600×900 | `library_capsule_600x900.jpg` |
| Library header 920×430 | `library_header_920x430.jpg` |
| Library hero 3840×1240 | `library_hero_3840x1240.png` |
| Library logo | `library_logo_1280x236.png` |
| Page background 1438×810 | `page_background_1438x810.jpg` |
| Screenshots (1920×1080) | `screenshots/01…10.jpg` (the first four are the strongest); mark all as suitable for all ages if the survey agrees |
| Community icon 184×184, client icon | `community_icon_184x184.jpg`, `client_icon.ico` (confirm sizes on the upload page) |

- [ ] Trailer: `trailer/` is untracked (trailer.mp4 about 55 MB, about 110 MB with the clips; `steam/store/.gitignore`); regenerate it with
      `npm run capture:steam -- --only=trailer`. `trailer/trailer.mp4` is a rough 42 s assembly (1080p60, game audio) of `trailer/clip-1…6.mp4`: Nightbloom with a Green Flash first, then Drowned Wadi, Mirage Hollow, Glasspan, the Nightbloom gate and the Scar's twin Leviathans. Do the
      final cut and any captions. Steam makes its micro trailer from the first video, so keep the strongest 6 s first.
- [ ] Text, tags, languages and system requirements from [`steam/store/description.md`](../steam/store/description.md).
      Respect its "Hold until verified" table.
- [ ] Content survey: answer the violence and **AI-generated content** questions truthfully. This project was built with
      AI assistance, and the non-English strings are machine drafts: disclose both as the survey asks.
- [ ] Privacy: the game sends no analytics and needs no account; say so only if it is still true for the final build.

## 8. Release

- [ ] **(wait)** Submit the store page for review (allow five business days).
- [ ] **(wait)** Publish the page as "Coming soon". It must be public for at least **two weeks** before release.
- [ ] **(wait)** Submit the build for review; request the Steam Deck compatibility review.
- [ ] Pick the release date, write the announcement, set a launch discount if wanted.
- [ ] Set the reviewed build live on the default branch and press Release.
- [ ] After release: buy or redeem a copy and install it on a clean machine.
