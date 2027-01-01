# SUNSCAR: Steam store page copy

Paste-ready text for the Steamworks store page editor. Everything here describes what the game does today; the lines
under "Hold until verified" go live only after the named check passes. No review quotes, awards or discount text.

## Short description (limit 300 characters)

Hold a desert fortress at dusk. Build turrets on the dunes, fire the Bastion Cannon by hand, call down an Orbital Lance
and stop burrowing Leviathans and the Sand Colossus in a 3D tower defense with quick Skirmishes, 20-wave Sieges and a
daily seeded run.

## About This Game

Enemies come down the lanes, through the air and from under the sand. You place turrets on the pads, choose how each one
upgrades, and step in yourself when a wave gets past them.

[h2]Fight alongside your turrets[/h2]
Click or hold on the ground to fire the Bastion Cannon. Save the Orbital Lance for the worst cluster, and hit Overcharge
when every gun needs to fire faster. Call the next wave early to earn a bonus, if you trust your line.

[h2]Eight turrets, two upgrade paths each[/h2]
Pulse, Mortar, Arc Coil, Sun Lance, Flak and Stasis are ready from the first run. The Rail Driver and Mine Layer unlock
as you play. Every turret branches two ways and can be told whom to shoot first.

[h2]Bosses[/h2]
Leviathans burrow and surface, so your guns only get their window. The Sand Colossus walks in under armour plates that
have to come off first.

[h2]Choose how hard it is[/h2]
A 10-wave Skirmish or a 20-wave Siege, three difficulties, and eleven mutators that raise (or lower) your score.
Win, and you can keep going into an endless Gauntlet, picking one boon from three after each boss wave.

[h2]Come back tomorrow[/h2]
The Daily Strike is one seeded run per day with fixed mutators. Weekly Operations add a special rule. Medals, perks,
palettes and 35 achievements give every run something to aim at.

## Feature list

- Single-player 3D tower defense, playable offline
- Three hand-made maps (two unlock as you play) and generated "Uncharted" maps
- Eight turret types with upgrade branches and target modes
- Hand-aimed Bastion Cannon, Orbital Lance and Overcharge
- Two boss types
- Skirmish, Siege, endless Gauntlet, Daily Strike, weekly Operations
- 35 achievements

## Genre and tags

Genre: Strategy (primary), Indie. Player mode: Single-player.

Tags, most relevant first: Tower Defense, Strategy, 3D, Action, Real Time with Pause, Singleplayer, Base Building,
Low-poly, Building, Difficult, Replay Value, Sci-fi, Casual.

("Real Time with Pause": the game pauses, but towers cannot be placed while paused. Drop the tag if that reads as a
promise.)

## Supported languages

List **English** (interface). German, Spanish, French, Japanese, Polish, Portuguese, Turkish and Ukrainian are in the
build as machine drafts; add a language to the store page only after a native speaker has reviewed its catalogue
(`src/ui/locales/<code>.ts`, lines marked `// review`). No voice audio.

## System requirements

The minimums follow from Electron 45 and WebGL 2. Hardware figures are estimates until tested on a low-end machine.

| | Windows | macOS | Linux / SteamOS |
|---|---|---|---|
| OS | Windows 10 64-bit | macOS 13 Ventura | SteamOS 3 / Ubuntu 22.04 (Steam Linux Runtime 3.0) |
| Processor | 64-bit dual-core 2 GHz | Apple Silicon or Intel 64-bit | 64-bit dual-core 2 GHz |
| Memory | 4 GB RAM | 4 GB RAM | 4 GB RAM |
| Graphics | WebGL 2 capable (DirectX 11) | any Mac that runs macOS 13 | WebGL 2 capable |
| Storage | 500 MB | 700 MB | 500 MB |

## Hold until verified

| Claim | Publish only after |
|---|---|
| Full controller support | Code merged (ST-B); a run played start to finish with a physical pad only, on each OS |
| Playable on Steam Deck (never write "Verified": Valve awards that badge) | STEAM.md §13 items 5 and 6 pass on a Deck |
| Steam Achievements (also "35 achievements" in the text and feature list) | An unlock seen in the Steam client with the real AppID (§13 item 7) |
| Steam Cloud | Auto-Cloud configured and a two-machine round trip done (§13 item 8) |
| macOS and Linux / SteamOS support | STEAM.md §13 items 1, 2 and 4 pass |

Status at ST-I (2027-01-01): none of these is hardware-verified yet; see "Verify before publishing" in
`docs/STEAM_RELEASE.md`.

Do not claim online leaderboards, multiplayer, or replay links: the Steam build has none of them.
