# SUNSCAR: Steam store page copy

Paste-ready text for the Steamworks store page editor. Everything here describes what the 1.2.0 build does; the lines
under "Hold until verified" go live only after the named check passes. No review quotes, awards or discount text.

## Short description (limit 300 characters)

Hold a desert fortress at dusk. Build turrets on the dunes, fire the Bastion Cannon by hand and upgrade the fortress
itself across six hand-made maps, from a flooding riverbed to a night garden, in a 3D tower defense against burrowing
Leviathans and the Sand Colossus.

(268 characters.)

## About This Game

Enemies come down the lanes, through the air and from under the sand. You place turrets on the pads, choose how each one
upgrades, and step in yourself when a wave gets past them.

[h2]Fight alongside your turrets[/h2]
Click or hold on the ground to fire the Bastion Cannon. Save the Orbital Lance for the worst cluster, and hit Overcharge
when every gun needs to fire faster. Call the next wave early to earn a bonus, if you trust your line.

[h2]Six hand-made maps, and more generated[/h2]
The Scar, Glasspan and Twin Maw are open sand. Three more each have a rule of their own:
[list]
[*][b]Mirage Hollow[/b]: turrets on the grove pads grow stronger as the oasis grows each wave.
[*][b]Drowned Wadi[/b]: a flash flood runs down the riverbed, sweeps enemies back and knocks the low pads offline until it drains.
[*][b]Nightbloom[/b]: a sand gate switches the night garden between two routes; turrets on the open branch hit harder.
[/list]
Uncharted builds a new map from a seed whenever you want something you have not seen.

[h2]Build up the fortress[/h2]
Fortress Works turns spare Solite into Oasite crystals. Spend them on wall guns, turret damage, a stronger cannon,
armour plating that absorbs leaks, and the Green Flash: a shockwave that hits every enemy on the map. The fortress
model grows with each purchase.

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
The Daily Strike is one seeded run per day with fixed mutators. Weekly Operations add a special rule. Medals, perks and
palettes give every run something to aim at. SHARE on the result screen copies your run as text with a replay code;
a friend pastes it into the Rivals board, where the game re-simulates and verifies it, then watches it or tries to beat
it. No account and no server are involved.

[h2]A soundtrack that follows the fight[/h2]
Every map has its own synthesised theme, and the menu has one more. Layers come in as the pressure rises, the bosses
bring their own, and short cues mark a victory or a defeat.

## Feature list

- Single-player 3D tower defense, playable offline
- Six hand-made maps (two open from the start, four unlock as you play) plus generated Uncharted maps
- Three map mechanics: the growing grove (Mirage Hollow), flash floods (Drowned Wadi), a switchable gate (Nightbloom)
- Fortress Works: forge Oasite, buy wall guns, damage tiers, plating and the Green Flash
- Eight turret types with upgrade branches and target modes
- Hand-aimed Bastion Cannon, Orbital Lance and Overcharge
- Two boss types: Leviathans and the Sand Colossus
- Skirmish, Siege, endless Gauntlet, Daily Strike, weekly Operations, eleven mutators
- Replay codes you can copy, paste and verify (no account, no server)
- Adaptive synthesised soundtrack, a theme per map
- Rebindable keyboard controls; mouse, keyboard and gamepad menus

## Genre and tags

Genre: Strategy (primary), Indie. Player mode: Single-player.

Tags, most relevant first: Tower Defense, Strategy, 3D, Action, Singleplayer, Base Building, Low-poly, Replay Value,
Building, Difficult, Sci-fi, Casual, Procedural Generation.

("Procedural Generation" covers the Uncharted maps only. "Real Time with Pause" was dropped: the game pauses, but
towers cannot be placed while paused. Add "Controller" only with the controller claim below.)

## Supported languages

List **English** (interface). German, Spanish, French, Japanese, Polish, Portuguese, Turkish and Ukrainian are in the
build as machine drafts, selectable by hand in Settings and marked as drafts; the game starts in English. Add a
language to the store page only after a native speaker has reviewed its catalogue (`src/ui/locales/<code>.ts`, lines
marked `// review`) and it is in `REVIEWED_LOCALES`. No voice audio.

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
| Full controller support (and the "Controller" tag) | A run played start to finish with a physical pad only, on each OS, including MENU → Arsenal → another map (code and simulated-pad e2e are done) |
| Playable on Steam Deck (never write "Verified": Valve awards that badge) | STEAM.md §13 items 5 and 6 pass on a Deck |
| Steam Achievements (also "35 achievements" in the text and feature list) | An unlock seen in the Steam client with the real AppID (§13 item 7) |
| Steam Cloud | Auto-Cloud configured and a two-machine round trip done (§13 item 8) |
| macOS and Linux / SteamOS support | STEAM.md §13 items 1, 2 and 4 pass |
| Any frame-rate or performance figure | Tested on a low-end Windows laptop and on the Deck |

Status at 1.2.0 (2027-01-02): none of these is hardware-verified yet; see "Verify before publishing" in
`docs/STEAM_RELEASE.md`.

Do not claim online leaderboards or multiplayer: the game has neither. Replay codes travel by copy and paste only; the
Steam build opens no links.
