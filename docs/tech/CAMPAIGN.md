# Campaign and three reward maps (1.3.0): design and technical plan

Owner request: "Add a small campaign with a few more maps that get unlocked once you finish the campaign."

Owner constraints, binding for every package:

- **No lore, no story text.** The campaign is a chain of missions. A mission is described by icons and numbers only.
- **Lean UI.** Few big controls, nothing new on screen during a run beyond two goal chips. Phones, Deck, desktop, pad.
- **Original desert setting.** No references to other fiction (no "worm sign", "spice", "sandworm"). Greenery welcome.
- **Do not touch trailer or store art.** Never run `npm run capture:steam` or `scripts/capture-media.ts` for this work.

This document is the design and the implementation contract. It is written against v1.2.1 (`119db3c`). Every file
and function named exists today unless marked *new*.

| Part | Content |
|---|---|
| Campaign | 10 missions (9 in a line + 1 optional side mission) on the six existing maps, 5 to 8 waves each, 30 stars |
| Reward | Winning mission 9 unlocks three new maps at once: **Mirror Flats**, **Emerald Terraces**, **Veinfall** |
| Work | P0 prep (sequential), then A, B, C, D in parallel worktrees, then integration (§9) |

---

## 1. Campaign design

### 1.1 Rules

- A mission is a fixed run: map, difficulty, mutators, its own wave table, a turret set, one rule, a **fixed seed**.
  The same inputs give the same run on every machine, so a mission run records and verifies like any other (§4.5).
- Perks are off in missions (as in the Daily Strike). Arsenal locks are ignored: a mission may use a map or a turret
  the player has not bought. Rail Driver and Mine Layer are first played here.
- No endless continuation after a mission. No Gauntlet draft.
- Missions are replayable without limit. The best result is kept.
- Unlock: mission 1 is open. A mission opens when the one before it has at least one star. The side mission opens
  after mission 5 and blocks nothing.
- "Campaign finished" = mission 9 won once.

### 1.2 Stars

`stars = 1 (won) + goals met in that same run` (0 for a loss). Every mission has exactly two goals. A goal is one
icon and one number. Six goal kinds, all computed by the sim from the final state:

| Kind | Met when | Icon |
|---|---|---|
| `leaks` | `stats.leaks ≤ max` | broken gate |
| `core` | `coreHp ≥ min` at the win | core hex |
| `turrets` | most turrets alive at once `≤ max` | pad ring |
| `boss` | seconds from the boss wave's start to the last boss death `≤ max` | boss skull, clock |
| `time` | seconds from wave 1's start to the win `≤ max` | clock |
| `combo` | `combo.best ≥ min` | chain |

The stored result is the best star count; on a tie the later run's goal mask replaces the old one.

### 1.3 Missions

All numbers below are **start values**. Package D tunes them with the bot inside the bands of §7.1, data only.
`SCAR 1–5` means "waves 1 to 5 of that map's table, copied in that order"; a `×` is an HP scale on every group.
Names are labels, not story. Recruit for the first two, Veteran after.

| # | id | Name | Map | Waves | Turrets allowed | Twist | Goal A | Goal B | Fort |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `m01` | FIRST LIGHT | The Scar | 5: SCAR 1–5 | Pulse, Mortar | Recruit | leaks ≤ 0 | time ≤ 210 | off |
| 2 | `m02` | CHAIN REACTION | Mirage Hollow | 6: MIRAGE 2, 3, 4, 5, 7, 8 | Pulse, Mortar, Arc | Recruit, SWARM, grove pads | combo ≥ 30 | leaks ≤ 2 | off |
| 3 | `m03` | CLEAR SKIES | Glasspan | 6: GLASSPAN 3, 5, 6, 7, 8, 9 | Pulse, Flak, Stasis | AIR RAID | leaks ≤ 0 | turrets ≤ 8 | off |
| 4 | `m04` | HIGH GROUND | Drowned Wadi | 7: WADI 2, 3, 4, 5, 6, 8, 9 (floods on mission waves 3 and 6) | Pulse, Mortar, Lance, Stasis | flash floods | core ≥ 18 | time ≤ 400 | off |
| 5 | `m05` | DEEP TREMOR | The Scar | 7: SCAR 4–10 | the six base turrets | Leviathan, boss HP × 1.5 | boss ≤ 70 | leaks ≤ 2 | off |
| S | `s01` | SIX GUNS (side) | Twin Maw | 8: TWINMAW 3–9, 11 | the six base turrets | at most 6 turrets, 500 Solite | core ≥ 16 | combo ≥ 40 | off |
| 6 | `m06` | SWITCHYARD | Nightbloom | 8: NIGHTBLOOM 3–10 | the six base turrets | FAST FORWARD, sand gate, Leviathan | leaks ≤ 2 | time ≤ 480 | off |
| 7 | `m07` | DEAD LINE | Twin Maw | 8: TWINMAW 6, 8, 9, 11, 12, 14, 15, 16 | Pulse, Stasis, Rail, Mine | IRONCLAD, 700 Solite | leaks ≤ 0 | turrets ≤ 9 | off |
| 8 | `m08` | GIANT'S WALK | Glasspan | 7: GLASSPAN 11–16, then Sand Colossus × 1.2 with 24 Shieldbearers and 6 Gunships | all eight | BLACKOUT, 1400 Solite | boss ≤ 110 | core ≥ 14 | on |
| 9 | `m09` | LAST WALL (finale) | The Scar | 8: own table `LAST_WALL` (swarms, then a young Leviathan × 0.8) | **none** (`padLimit 0`) | fortress only: 4 wall guns and 4 plates from the start, cannon cooldown × 0.6, 1200 Solite to forge | core ≥ 10 | time ≤ 420 | on |

What the ramp teaches, in order: building and the cannon (1), splash and chains and the combo (2), air defence and
slows (3), range and a map that changes under you (4), the first boss with Orbital and Overcharge (5), doing more with
less (S), routing and tempo (6), the two Arsenal turrets against armour (7), storms and the second boss with Fortress
Works (8), the fortress alone (9). Every map, every turret, both bosses and all three existing map mechanics appear.

Mission 9 fallback, decided now so nobody improvises: if D cannot bring the bot inside the finale band with
`padLimit 0`, the rule becomes `padLimit 4` (one data line). D reports which one shipped.

### 1.4 Rewards

| Earned | Reward | Paid |
|---|---|---|
| Each star, first time | 10 Cores (30 per mission, 300 in all) | once per star per mission |
| Mission 9 won | the three maps, the **VERDANT** FX palette, 50 Cores | once |
| 30 stars | the **SOLSTICE** FX palette | once |
| Any mission run | the usual run-end Cores (`min(20, floor(score / 2500))`) | as every run |

350 campaign Cores are about 10 % of the whole Arsenal catalogue (3,470 Cores). Nothing here adds run power: the
perk slots still cap permanent power at about 15 % (DESIGN §18). Both palettes are cosmetic and cannot be bought.

Feats (appended to `src/sim/data/feats.ts`, so each is also a Steam achievement `FEAT_<ID>`; 35 becomes 41):

| id | Name | Tier | Condition |
|---|---|---|---|
| `campaign` | CAMPAIGN | 2 | mission 9 won |
| `campside` | DETOUR | 1 | side mission won |
| `campstars15` | FIFTEEN STARS | 2 | 15 stars |
| `campstars30` | THIRTY STARS | 3 | 30 stars |
| `lastwall3` | UNBROKEN WALL | 3 | 3 stars on mission 9 |
| `newground` | NEW GROUND | 2 | a medal on each of the three new maps |

### 1.5 What a mission run does and does not count for

| System | Mission run |
|---|---|
| Medals | never (`medalEligible` returns false when `config.mission` is set) |
| Bests | own key `mission:<id>` (never a map cell) |
| Feats | volume counters (runs, wins, kills, days) and discovery progress only. Skill and style feats are not evaluated: a one-turret mission would hand out MONOCULTURE |
| Daily streak, Operations | untouched |
| Autosave | works: CONTINUE · WAVE N resumes the mission with its state |
| Share | replay link; the text shows the mission name and stars. No `?c=` run-code fallback for missions |

---

## 2. UI

Package B follows the repository owner's UI-skills routine (`npx ui-skills start`, then the smallest relevant skill)
before it reads or changes UI code.

### 2.1 Start screen

- One new big button, **CAMPAIGN ★ 7/30**, `data-testid="campaign-button"`, in a new start slot `campaign`.
- Landscape, desktop, Deck: START and CAMPAIGN share one row (START about 60 % wide, first in focus order). This adds
  **no height**, so 1280×720 and 1280×800 still fit with no page scroll. Phone portrait: CAMPAIGN sits under START.
- First-run start screen (START and SETTINGS only) hides it with the other options. After the first run it is shown,
  and it pulses until mission 1 has been played once.
- The select strip gains nothing per mission. While the reward maps are locked the MAP row ends with one small lock
  chip, `+3`, `data-testid="map-teaser"`; it opens the campaign screen. Once unlocked the chip is gone and the three
  maps are ordinary entries before Uncharted.
- MAP row with up to 10 entries: two lines of five on phone portrait (short names at most 7 characters), scroll with
  snap in phone landscape, one line on desktop and Deck. Check at 360×740, 640×360, 1280×720, 1280×800.

### 2.2 Campaign screen (mission select)

A full-screen layer `.campaign-layer` (same pattern as the Arsenal layer), opened by the button, closed by BACK,
Escape or pad B. It is a lazy chunk (dynamic import on first open).

- Header: `CAMPAIGN`, `★ 12/30`, BACK.
- **Node path**: nine round nodes on a line, the side node hanging under node 5. A node shows its number and three
  star pips. Locked nodes are dim with a lock. The next open mission is preselected and glows.
  Landscape: the path runs left to right and scrolls with snap when it does not fit. Phone portrait: the path runs
  top to bottom in a gentle zigzag.
- **End of the path**: a gate node and three map cards (look swatch, map name, lock). Before the unlock they are the
  teasers. After it each card is a button that selects the map in the strip and returns to the start screen.
- **Mission card** for the selected node: right-hand panel on landscape, bottom sheet on phone portrait. Content, in
  this order, no sentences:
  1. number and name; map name; wave count (`5 ≋`)
  2. allowed turrets as the build-bar icons (a fortress icon alone for mission 9)
  3. twist chips: mutator glyphs, rule icon with its number (`⊘ 6` pad limit, boss icon, flood / grove / gate icon)
  4. two goal rows: icon, number, and a filled star when that goal was met in the best run
  5. **START**, `data-testid="mission-start"`
- Controls in total: nodes, START, BACK. Pad: d-pad moves along the path (down from node 5 reaches the side node),
  A starts, B goes back. Focus scope `campaign`, above `start` in the scope list.

### 2.3 During a run

- Two goal chips under the wave counter, in the container the flood chip uses (`src/ui/mechHud.ts`): icon and live
  value (`⌂ 0`, `◷ 2:41`). A chip turns green when secured and red when lost. Nothing else is added to the HUD.
- The build bar shows only the allowed turrets (existing `UiState.lockedTurrets`). Mission 9 shows no build bar.
- Pause screen unchanged (RESUME, RESTART, MENU, SETTINGS).

### 2.4 Result screen

- Win: three stars stamp in one after another in the `rewards` slot, each with its goal row (icon, the run's value,
  tick or cross), then `+N` Cores. Reduced motion: no stamp animation.
- Buttons: **NEXT** (new over slot `next`, first in the row, primary on a win; it starts the next open mission, or
  opens the campaign screen after mission 9 and after the side mission), RETRY, SHARE, MENU. CONTINUE (endless) is
  hidden for missions. On a defeat RETRY stays the first focusable control.
- First win of mission 9: the three map cards slide in under the stars with `UNLOCKED`.
- MENU returns to the start screen with the campaign layer open on that mission.
- Feat toasts keep the 1.2.1 rule (held while a menu or result screen is open).

### 2.5 Strings (all nine locales; English in `en.ts`, machine drafts marked `// review` in the other eight)

`camp.title` CAMPAIGN · `camp.stars` "★ {n}/{m}" · `camp.next` NEXT · `camp.start` START · `camp.locked` LOCKED ·
`camp.unlocked` UNLOCKED · `camp.waves` "{n} WAVES" · `camp.side` SIDE · `mission.<id>` (ten names of §1.3) ·
`goal.leaks` "LEAKS ≤ {n}" · `goal.core` "CORE ≥ {n}" · `goal.turrets` "TURRETS ≤ {n}" · `goal.boss` "BOSS ≤ {t}" ·
`goal.time` "TIME ≤ {t}" · `goal.combo` "CHAIN ≥ {n}" · `camp.rule.pads` "{n} TURRETS MAX" · `camp.rule.fort`
"FORTRESS ONLY" · `map.mirror` MIRROR FLATS / `.short` MIRROR · `map.terraces` EMERALD TERRACES / TERRACE ·
`map.veinfall` VEINFALL / VEINS · `palette.verdant` VERDANT · `palette.solstice` SOLSTICE · `mech.beam` BEAM ·
`mech.beam.title` "Move the sun beam (G)" · `mech.beam.row` "GLARE −{pct}% DMG" · `mech.vent.row` "VENT {n}/{m}" ·
`mech.vein.row` "VEIN {n} ◆" · `mech.vein.dry` "VEIN SPENT" · feat names and descriptions of §1.4.
The goal strings are used as `aria-label`s and in the share text; on screen a goal is its icon and number.

---

## 3. The three reward maps

Shared facts: same gate `p(46,0)`, core `p(52,0)`, fortress box `min p(46,-10) max p(62,10) yaw 0`, cannon muzzle
`{50,14,0}` and bounds `±64 × ±44` as every handcrafted map, so Fortress Works (wall guns, plates, Green Flash, the
growing model) needs no change. Two ground lanes `A`, `B`, two air lanes `N`, `S`, `laneWidth 5`, 21 pads each.
Geometry is checked: every pad is at least 8.0 from a ground lane and 8.0 from any other pad, outside the fortress
and the water. Each mechanic uses the MAPS2 mechanic layer (`MechanicDef`, `GameState.mech`, `src/sim/mechanics/`);
none overlaps storms, floods, groves, gates or either boss.

| Map (id) | Look | Mechanic | Decision it asks for | Green / water | Finale (wave 20) |
|---|---|---|---|---|---|
| **MIRROR FLATS** (`mirror`) | high noon on a white salt pan, mirror towers | **Sun beam**: the player moves a burning beam between four lane zones; pads in the lit zone are dazzled | real-time: where does the light live | teal brine pool, salt grass, reeds | Sand Colossus × 2.2 on A |
| **EMERALD TERRACES** (`terraces`) | late-afternoon hot-spring terraces, dominantly green | **Pressure vents**: kills near a vent build pressure; a full vent erupts and throws the column back | placement: build kill zones on the vents | spring pools, ferns, moss, palms | elder Leviathan × 3.0 on A, young × 0.6 on B |
| **VEINFALL** (`veinfall`) | red canyon at golden hour, glowing Solite seams, lanes that cross | **Vein pads**: kills by the turret on a vein pad pay double until that vein is spent | greed: put killers on weak forward pads | spring pool, stream, juniper, agave | Sand Colossus × 2.4 on B |

Rejected: a moving shade wedge (second sun zone effect, weaker than the beam), obelisk sets (a static puzzle, no
catharsis), a player-triggered dam (a flood with a button), derelict guns (a second turret system).

### 3.1 MIRROR FLATS: the sun beam

```ts
lanes: {
  A: [p(-62,-26), p(-40,-26), p(-40,-8), p(-14,-8), p(-14,-30), p(10,-30), p(10,-12), p(28,-12), p(28,0), p(46,0)], // 178
  B: [p(-62,26), p(-46,26), p(-46,10), p(-24,10), p(-24,30), p(0,30), p(0,12), p(28,12), p(28,0), p(46,0)],          // 174
  N: [p(-64,-14), p(46,0)], S: [p(-64,14), p(46,0)],
},
pads: [
  /* north 0–9  */ p(-51,-17), p(-31,-17), p(-48,-2), p(-27,0), p(-23,-19), p(-5,-19), p(-2,-38), p(19,-21), p(1,-9), p(19,-3),
  /* south 10–18 */ p(-55,17), p(-35,19), p(-35,1), p(-14,19), p(-12,38), p(9,21), p(-18,1), p(20,5), p(19,21),
  /* gate 19–20 */ p(37,-9), p(37,9),
],
cameraHull: [[-62,-40],[-62,40],[30,-40],[30,40],[64,-12],[64,12]],
look: 'salt', terrainSeed: 61403, waves: 'mirror', storm: 'table', opening: [[19,'pulse'],[20,'pulse']],
mechanic: { kind: 'beam',
  zones: [{ lane: 'A', from: 44, to: 60 }, { lane: 'B', from: 35, to: 51 }, { lane: 'A', from: 113, to: 129 }, { lane: 'B', from: 99, to: 115 }],
  zonePads: [[1,3,12,16], [3,11,12], [7,8], [15]],
  travel: 2.5, burn: 12, burnFrac: 0.03, bossFrac: 0.25, shieldMult: 2, glare: 0.75 },
```

Render-only: mirror tower at (-6, 1), brine pool ellipse centre (8, 0) radii 7 × 4.

Sim contract (*new* `src/sim/mechanics/beam.ts`):

- State `{ kind: 'beam'; zone: 0|1|2|3; t: number; moves: number; burned: number; padDmg }`. `t > 0` = the mirrors are
  turning and the beam is off. Starts on zone 0, lit.
- `action(id)`: `id` 0–3 selects that zone, `id` 15 selects the next one. `cooldown` while `t > 0`, `invalid` for the
  current zone or any other id. Else `zone = id`, `t = travel`, `moves++`, emit `beamMove`.
- `update`: count `t` down; at 0 emit `beamOn`. While lit, every ground enemy on the zone's lane inside
  `[from, to]` that is not burrowed loses `(burn + burnFrac × maxHp × (boss ? bossFrac : 1)) × dt`. Shield first, at
  `shieldMult`. Armour is ignored. Add to `stats.damageDealt` and `burned`; at `hp ≤ 0` set `killSrc = 'beam'`,
  `lastHitBy = -1`. Flyers are never burned. `padDmg[i] = glare` for the pads of the lit zone, 1 otherwise
  (a new array only when the zone or lit state changes).
- No randomness. Recorded as `mapAction`, so runs verify.

What it changes: the beam kills light enemies outright and strips a Walker of about a quarter of its HP per pass,
but the four best-placed pad groups lose 25 % damage while it shines on them. Keep the beam where the guns are thin,
and move it 2.5 s before the heavy group arrives. The Colossus walks zones 0 and 2.

Presentation: one ability-row button `BEAM [G]` (`data-testid="ability-beam"`) with four pips for the zones and the
travel time as the radial cooldown. Keyboard `G`, pad `LT + A` (the gate's chord), both send id 15. Touch and mouse:
tap a zone's ground marker (pick radius 5, before pad picking) to send its index. The view: mirror field around the
pool, the tower, a bright additive beam quad from the tower to the zone, a scorched lane strip that glows, heat
shimmer (off with reduced motion), pad rims in the lit zone tinted white. Bot (`src/sim/bot/mech.ts`): when lit, move
to the zone holding the largest total enemy HP if that exceeds the current zone's by 40 %.

Waves (*new* `waves/mirror.ts`): derived from `SCAR_WAVES`, `MIRROR_HP = 1.15`, storms 7, 13, 18, Leviathan on 10.

### 3.2 EMERALD TERRACES: pressure vents

```ts
lanes: {
  A: [p(-62,-18), p(-44,-18), p(-44,-34), p(-20,-34), p(-20,-14), p(4,-14), p(4,-30), p(30,-30), p(30,0), p(46,0)], // 190
  B: [p(-62,18), p(-40,18), p(-40,34), p(-14,34), p(-14,12), p(10,12), p(10,28), p(30,28), p(30,0), p(46,0)],       // 190
  N: [p(-64,-6), p(46,0)], S: [p(-64,6), p(46,0)],
},
pads: [
  /* north 0–9   */ p(-53,-27), p(-53,-9), p(-35,-25), p(-29,-17), p(-12,-24), p(-4,-26), p(-8,-5), p(13,-21), p(13,-39), p(21,-18),
  /* south 10–17 */ p(-51,27), p(-51,9), p(-27,25), p(-6,23), p(2,21), p(-2,3), p(19,19), p(21,6),
  /* gate 18–20  */ p(38,-9), p(38,9), p(39,-24),
],
cameraHull: [[-62,-40],[-62,38],[32,-40],[32,38],[64,-12],[64,12]],
look: 'springs', terrainSeed: 27719, waves: 'terraces', storm: 'table', opening: [[18,'pulse'],[19,'pulse']],
mechanic: { kind: 'vents',
  vents: [p(-20,-24), p(4,-22), p(-14,23), p(10,20), p(30,0)],
  feed: 10, need: 14, radius: 7, frac: 0.3, stun: 2, back: 6, bossFrac: 0.05, bossStun: 0.6, cd: 8, decay: 4 },
```

Render-only: pools at (-30, -2) radii 8 × 5 and (12, -4) radii 5 × 4.

Sim contract (*new* `src/sim/mechanics/vents.ts`):

- State `{ kind: 'vents'; p: number[]; cd: number[]; idle: number[]; eruptions: number; hit: number }`.
- `death(e)` (the new registry hook, §4.3): each vent within `feed` of the dead enemy's position gains 1 pressure
  (a boss gives `need`) when its `cd` is 0, and its `idle` resets. Enemies killed by a vent do not feed that vent.
- `update`: `cd` counts down. A vent whose `idle` passes `decay` loses 1 pressure per `decay` seconds, so pressure
  cannot be banked between waves. At `p ≥ need` the vent erupts: every ground enemy within `radius` that is not a
  boss loses `frac × maxHp` (shield removed first), is stunned `stun` s and is moved back `back` along its lane
  (`dist = max(0, dist − back)`, then `updateEnemyPosition`); a burrowed one surfaces. A boss loses
  `bossFrac × maxHp`, is stunned `bossStun`, and a burrowed Leviathan is forced up (`forceSurface`). Then `p = 0`,
  `cd`, `eruptions++`, emit `erupt` (`a` = vent, `b` = enemies hit). Flyers are untouched.
- No player command, no bot code: the decision is where to build. Order of effects = order of `s.enemies`.

What it changes: a kill zone on a vent feeds itself. Fourteen kills throw the next clump back into the same guns.
Four vents sit mid-lane, one at the merge 16 from the gate (the edge of the wall guns' range). Fast swarms charge
vents quickly; a lone Walker does not, so heavies need real damage.

Presentation: each vent is a stone ring in a small pool with a pressure gauge of 14 rim pips (the only "HUD"; no
chip, no button). Filling: bubbles, then steam wisps, a rising hiss. Eruption: a water column with spray (smoke pool,
budgeted), enemies pop up and fall back (reuse `EnemyViews.onSwept` with a vertical arc), trauma 0.3 by distance, a
deep thump. Turret panel row on pads within 14 of a vent: `VENT 9/14`.

Waves (*new* `waves/terraces.ts`): derived from `SCAR_WAVES`, `TERRACES_HP = 1.2`, swarm counts × 1.25 on waves
3, 7, 13, 16, 19 (food for the vents), storms 6, 12, 18.

### 3.3 VEINFALL: vein pads

```ts
lanes: {
  A: [p(-62,-26), p(-26,-26), p(-26,14), p(2,14), p(2,30), p(28,30), p(28,0), p(46,0)],   // 194
  B: [p(-62,26), p(-44,26), p(-44,-6), p(6,-6), p(6,-28), p(28,-28), p(28,0), p(46,0)],   // 190, crosses A at (-26,-6)
  N: [p(-64,-10), p(46,0)], S: [p(-64,10), p(46,0)],
},
pads: [
  p(-52,-17)/*V*/, p(-40,-35)/*V*/, p(-35,-16), p(-17,-17), p(-53,10)/*V*/, p(-53,-8)/*V*/, p(-35,4), p(-35,17), p(-17,4), p(-17,23)/*V*/,
  p(-8,-15), p(-5,4), p(-7,23), p(11,21), p(15,-17), p(15,-37)/*V*/, p(19,-5), p(19,12), p(37,-10), p(37,10), p(37,-24),
],
cameraHull: [[-62,-40],[-62,36],[30,-40],[30,36],[64,-12],[64,12]],
look: 'canyon', terrainSeed: 90217, waves: 'veinfall', storm: 'table', opening: [[18,'pulse'],[19,'pulse']],
mechanic: { kind: 'veins', pads: [0,1,4,5,9,15], reserve: 500, bonus: 1.0 },
```

Render-only: spring pool at (13, 3) radii 4 × 5, stream from it to the south edge (a cosmetic ford on lane A).

Sim contract (*new* `src/sim/mechanics/veins.ts`):

- State `{ kind: 'veins'; left: number[]; paid: number }` (`left` per vein pad, starts at `reserve`).
- `death(e, bounty)`: when `e.lastHitBy` is a turret standing on a vein pad with `left > 0`, pay
  `extra = min(left, round(bounty × bonus))` through `addMoney(s, extra, true)`, subtract it, add to `paid`, emit
  `vein` (`a` = pad, `b` = extra). When `left` reaches 0 emit `veinDry`.
- The six vein pads see only the first third of one lane (14 to 22 lane units inside range 14, against 40 on a
  centre pad). The four pads around the crossing (2, 3, 6, 8) cover both lanes and are the tactical prize.
- 3,000 bonus Solite in all. The map's HP scale assumes it is mined.

What it changes: kill credit matters. The strongest single-target turret belongs on a vein early, in a bad spot,
and is worth selling once the vein is spent. Mortars and Arc Coils on veins earn fastest on swarm waves. More Solite
also means earlier Fortress Works, which is why the HP scale is the highest of the three.

Presentation: each vein pad sits on a glowing crystal seam whose brightness and crystal count follow `left`; the pad
rim carries an amber gauge. Every bonus payout throws a short arc of Solite sparks from the corpse to the pad and
ticks the money counter (existing money tick sound, pitched up). A spent vein goes dark with a crack. Turret panel
row: `VEIN 320 ◆` or `VEIN SPENT`. No bot code; the hand-written `botPlan` plants Lance and Pulse on veins first.

Waves (*new* `waves/veinfall.ts`): derived from `TWINMAW_WAVES` shapes (groups on `A`, `B`, `AB`),
`VEINFALL_HP = 1.25`, storms 7, 13, 18, Leviathan on 10.

### 3.4 Looks, flora, water, music

All three use the MAPS2 kit (`Look.terrain.water`, `terrain.green`, `props.flora`, `src/render/flora.ts`,
`src/render/water.ts`). Budgets are the MAPS2 ones: at most 14 draw calls over The Scar, flora at most 60 k triangles
on desktop and 22 k on `mobile-low`, vegetation that shows mechanic state is never thinned.

| Look | Palette | Light | Flora (density 1) |
|---|---|---|---|
| `salt` | salt white 0xece6d8 / 0xcfc6b2, lanes 0xa8977a, brine 0x2fa39a → 0xbfeee2, salt grass 0x8fae5a | sun elevation 72°, colour 0xfff4e0, intensity 3.4; fog 0xe9e2d2 thin; sky zenith 0x4f9fd0, horizon 0xf2ead8 | reed 160, grass 700, scrub 80, palm 6 |
| `springs` | moss 0x4f8a3c / 0x76b052 over ochre 0xc79a5e, travertine rims 0xe8dcc0, water 0x2aa6a0 → 0xf0b060 at the vents | sun elevation 28°, azimuth 250, colour 0xffc890; fog 0xd8e0c4 with steam sprites over the pools; sky zenith 0x5a9cc0, horizon 0xffd9a8 | palm 30, acacia 18, reed 200, grass 1600, moss 120, scrub 60 |
| `canyon` | red rock 0xb5533a / 0x7a3424, lanes 0x5c2f22, seam amber 0xffb43c, juniper 0x4e6b3a | sun elevation 14°, azimuth 290, colour 0xff9a5a; long shadows; fog 0xc9765a; sky zenith 0x3b5f9a, horizon 0xff9e6a | acacia 16, scrub 140, cactus 30, grass 300, crystal 90 (amber) |

New flora species only if the existing ten cannot carry a look; each costs triangles from the same budget.
Music: each new map gets its own entry in `src/audio/music/themes.ts` (own root, mode and tempo); the loudness rule
of 1.2.1 applies (calm RMS within 2 dB of the other themes, combat 2 to 4 dB above calm).

### 3.5 Unlock, teasers, rotation

- **Lock.** The maps are not for sale. `CAMPAIGN_MAPS = ['mirror', 'terraces', 'veinfall']` in `src/app/arsenal.ts`;
  their `UNLOCKS` entries are `kind: 'map', price: 0, free: false, granted: true`. `buyUnlock` refuses granted
  entries. Winning mission 9 pushes the three ids (and `verdant`) into `arsenal.unlocked`, so `isUnlocked`, the
  select strip and `resolveRunOptions` work unchanged.
- **Repair.** At boot, a profile whose campaign slice says mission 9 is won but whose Arsenal lacks a grant gets it
  again (profile import, Steam Cloud merge).
- **Teasers.** The three cards at the end of the campaign path and the single `+3` chip in the MAP row (§2.1, §2.2).
  The Arsenal does not list them.
- **Links.** An explicit `?map=`, a challenge link or BEAT IT on a friend's replay ignores the lock, exactly as it
  does for Arsenal maps today.
- **Daily Strike: never.** `DAILY_EPOCHS` is not touched. Everyone must be able to play the day's run, a single
  ranked attempt is the wrong place to meet a new mechanic, and the maps stay a reward.
- **Operations: yes, for everyone, from a new epoch.** Operations ignore locks today and are replayable all week.
  Append one `OPERATION_EPOCHS` entry with `from` = the ISO week four weeks after the deploy week (and later than
  `2027-W03`; never a served week), `maps: ['gen','scar','mirage','mirror','gen','glasspan','wadi','terraces','gen',
  'twinmaw','nightbloom','veinfall']`, same lengths, rules, mutator pool and `genPool`. Rows of
  `tests/unit/operations.test.ts` before the new `from` must not move (assert first); rows after it are re-recorded.
- **Medals, bests, rivals**: keyed by map id, derived from `MAP_IDS`. 18 new medal cells, no code change.
- **Generator**: unchanged.

---

## 4. Sim contract

Everything is absent on a run without a mission or on a map without a mechanic, so the golden fixture,
`SIM_VERSION` (1) and `SERIAL_VERSION` (1) do not change. An old build decodes a mission replay or a new-map code as
"invalid"; existing links keep working (all lists are append-only).

### 4.1 Ids and types

- `src/sim/ids.ts`: `MAP_IDS` gains `'mirror', 'terraces', 'veinfall'` at the end.
  `MISSION_IDS = ['m01','m02','m03','m04','m05','s01','m06','m07','m08','m09'] as const` (append-only, index packed in
  replay links), `MissionId`, `isMissionId`.
- `src/sim/types.ts`:

```ts
// GameConfig
mission?: MissionId;
// GameState
mission?: MissionState;
export interface MissionState { id: MissionId; maxLive: number; t0: number; bossAt: number; bossT: number; endT: number } // -1 = not yet
// Snapshot
mission: { id: MissionId; goals: [GoalView, GoalView]; stars: 0 | 1 | 2 | 3 } | null;
export interface GoalView { k: GoalDef['k']; target: number; value: number; state: 'open' | 'met' | 'lost' }
// MapDef
look: … | 'salt' | 'springs' | 'canyon';   waves: … | 'mirror' | 'terraces' | 'veinfall';
// MechanicDef (three new members, fields as in §3)   MechState (three new members, as in §3)
```

- `src/sim/events.ts`: `MechEventKind` gains `'beamMove' | 'beamOn' | 'erupt' | 'vein' | 'veinDry'`.
- `src/sim/data/missions.ts` (*new*):

```ts
export type GoalDef =
  | { k: 'leaks'; max: number } | { k: 'core'; min: number } | { k: 'turrets'; max: number }
  | { k: 'boss'; max: number } | { k: 'time'; max: number } | { k: 'combo'; min: number };
export interface MissionDef {
  id: MissionId; name: string; seed: number;
  map: MapId; difficulty: DifficultyId; mutators: MutatorId[];
  waves: WaveDef[];                      // wave i + 1; finalWave = waves.length
  money: number | null;                  // start Solite; null = the usual rule
  ops: readonly ModOp[];                 // existing RunMods fields only (padLimit, bossHpMult, cannonCdMult, …)
  allow: readonly TurretType[] | null;   // null = every available turret
  fort: boolean;                         // Fortress Works usable
  fortSeed?: { battery?: number; plating?: number };
  goals: [GoalDef, GoalDef];
  after: MissionId | null; side: boolean;
  botPlan?: [number, TurretType][];      // reference build for the balance bot
}
export const MISSIONS: Record<MissionId, MissionDef>;
```

  Wave tables live in *new* `src/sim/data/waves/campaign.ts` (built from the map tables with a `pick(table, [n…])`
  helper and the DSL). Seeds: `7301` to `7310` in `MISSION_IDS` order. PUBLISHED DATA once 1.3.0 ships: a change to
  a mission's waves, seed or rule breaks stored replays of it, so a later retune adds a new id instead.

### 4.2 `src/sim/mission.ts` (*new*, pure)

```ts
export function missionConfig(id: MissionId): GameConfig;      // { seed, map, length: 'siege', difficulty, mutators, mission: id }
export function applyMission(m: RunMods, c: GameConfig): void; // finalWave = waves.length, then ops
export function initMission(s: GameState): void;               // s.mission, fortSeed (through seedFort)
export function updateMission(s: GameState): void;             // polls: maxLive, t0, bossAt, bossT, endT
export function goalViews(s: GameState): [GoalView, GoalView];
export function missionStars(s: GameState): 0 | 1 | 2 | 3;     // 0 unless phase === 'won'
```

`updateMission` polls like a mechanic does: `maxLive = max(maxLive, s.turrets.length)`; `t0` = `s.time` when
`s.wave` first reaches 1; `bossAt` = `s.time` when the final wave starts and it is a boss wave; `bossT` =
`s.time − bossAt` at the first step with `bossAt ≥ 0`, no boss alive and no spawner left for that wave; `endT` =
`s.time − t0` at the first step with `phase === 'won'`. A goal is `lost` as soon as it cannot be met any more
(leaks over the limit, clock past the limit), which is what the HUD chip shows.

### 4.3 Hook sites (the complete list; mark each with `// mission:` or `// mech:`)

| File | Where | Change |
|---|---|---|
| `src/sim/mods.ts` | `buildMods`, after `applyOpRule` | `if (c.mission !== undefined) applyMission(m, c);` |
| `src/sim/state.ts` | `createGame`, money | `config.startMoney ?? MISSIONS[config.mission]?.money ?? round(baseMoney × startMoneyMult)` |
| `src/sim/state.ts` | `createGame`, after `initMech(s)` | `initMission(s)` (assigns `s.mission` only for a mission config) |
| `src/sim/waves.ts` | `getWaveDef`, before the map table | a mission's table wins for `1 ≤ w ≤ waves.length` |
| `src/sim/commands.ts` | `placeTurret`, after the `invalid` check | `allow` set and type not in it → `fail('disabled')` |
| `src/sim/commands.ts` | `continueEndless` | `s.mission` → `fail('invalid')` |
| `src/sim/fortress.ts` | `forge`, `fortify`, `fireFlash` | mission with `fort: false` → `fail('disabled')`; *new* export `seedFort(s, patch)` |
| `src/sim/step.ts` | after step 10 (win / lose) | `if (s.mission) updateMission(s);` |
| `src/sim/step.ts` | `processDeaths`, after `ENEMY_HOOKS[e.type].onDeath` | `if (s.mech) mechDeath(s, e, bounty);` |
| `src/sim/mechanics/types.ts`, `index.ts` | `MechanicKind` | optional `death?(s, def, e, bounty)`; `mechDeath` entry point; `KINDS` gains `beam`, `vents`, `veins` |
| `src/sim/snapshot.ts` | `Snapshot.mission` | from `goalViews` and `missionStars` |
| `src/sim/serialize.ts` | load | `mission` validated field by field (id in `MISSION_IDS`, finite numbers); the three new `mech` states validated like the existing ones (kind, lengths, ranges). A save that fails is rejected |

Import rule as MAPS2 §1.2: `mechanics/*` may import `economy` (`addMoney`) in addition to the listed modules;
`mission.ts` may import `data/missions`, `data/mutators` (`applyOp`), `fortress`, `waves` (`isBossWave`).
`tests/unit/purity.test.ts` covers both.

### 4.4 Mechanics and existing code

- Flood waves are numbered by the run's wave counter, so mission 4 floods on its waves 3 and 6 with no change.
- `mapAction` ids stay 0–15; the beam uses 0–3 and 15.
- `Enemy.data` is not used by the new mechanics.

### 4.5 Replay and codec

- `src/sim/replay.ts`: `REPLAY_CONFIG_KEYS` gains `'mission'`. `validateConfig`: when `mission` is present it must
  be a `MissionId` and the whole config must equal `missionConfig(mission)` (no perks, opening, daily, operation,
  rule or mapSeed, and the mission's own seed). A forged mix is rejected.
- `src/app/replayCode.ts`: flags bit 5 = mission, followed by the `MISSION_IDS` index as a varint (after the rule
  byte). The decoder rebuilds the config from `missionConfig` and returns null when the other encoded fields differ.
- Verification recomputes the stars: `missionStars(runReplay(replay).state)`. Rivals and WATCH show "verified ★★★".
- `src/app/runCode.ts` is not changed: missions have no `?c=` form.

### 4.6 Bot

`src/sim/bot/build.ts`, `index.ts`, `fort.ts`: a mission run uses `MissionDef.botPlan` filtered by `allow`, never
places past `padLimit`, and with `padLimit 0` goes straight to the fortress routine (forge, then BATTERY and
PLATING, GREEN FLASH when a boss is up) while it keeps firing the cannon and the Orbital. `src/sim/bot/mech.ts`
gains the beam rule of §3.1. `BotOptions.mapActions: false` still gives the passive bot.

---

## 5. App contract

### 5.1 Save slice `campaign` (*new* `src/app/slices/campaign.ts`, version 1)

```ts
export interface CampaignData {
  /** Best result per mission: stars 1–3 and the goals met in that run (bit 0 = goal A, bit 1 = goal B). */
  best: Partial<Record<MissionId, { stars: 1 | 2 | 3; mask: number }>>;
  /** Stars already paid in Cores per mission (0–3). */
  paid: Partial<Record<MissionId, number>>;
  /** Completion reward paid (maps, VERDANT, 50 Cores). */
  done: boolean;
  /** SOLSTICE granted. */
  all: boolean;
  /** Last mission opened on the campaign screen. */
  last: MissionId | null;
}
```

`sharedSlice`, `sanitize` drops unknown ids and clamps numbers (same rules as the other slices). Profile export,
import and Steam Cloud carry it with the rest of the profile.

### 5.2 Pure logic (*new* `src/app/campaign.ts`)

`missionOpen(d, id)`, `totalStars(d)`, `nextMission(d, after)`, `mergeResult(d, id, stars, mask)` (returns the new
data and the Cores owed), `campaignGrants(d)` (ids that must be in `arsenal.unlocked`). `CAMPAIGN_CORES = { star: 10,
done: 50 }`.

### 5.3 Feature (*new* `src/app/features/campaign.ts`, order 108: after `operations` 107, before `feats` 110)

- Start: `game.setConfigLayer('challenge', missionConfig(id))`, then `game.newRun({ opening: undefined })`. Picking a
  mode in the strip clears the layer, as it does for a daily.
- `run_end` on a mission run (not autoplay, not a replay): stars from `missionStars(e.state)`, `mergeResult`, Cores
  through `grantCores(…, 'campaign')`, grants, then `bus.emit({ e: 'mission_end', id, stars, first })` and, once,
  `{ e: 'campaign_complete' }`. It subscribes before `feats`, so the feats evaluator sees the updated slice.
- Mounts the UI classes of §5.5, keeps the goal chips in sync each frame from `snapshot.mission`, sets
  `ui.lockedTurrets` for the mission's `allow` list (taking over from `turret-unlocks` while a mission runs).
- `?mission=<id>` starts a mission (links, tests). Debug hook (`?test` / `?debug`): `__game.campaign(patch)` writes
  the slice, `__game.campaign()` reads it.

### 5.4 Other app changes

| File | Change |
|---|---|
| `src/app/bus.ts` | events `mission_end`, `campaign_complete`; `CoresReason` gains `'campaign'` |
| `src/app/arsenal.ts` | `CAMPAIGN_MAPS`, `granted` unlocks, `grantUnlock(profile, bus, id)`, `buyUnlock` refuses granted ids |
| `src/render/palette.ts` | `PALETTE_IDS` gains `'verdant', 'solstice'` (`price: 0`, `granted: true`) |
| `src/app/slices/medals.ts` | `medalEligible` false for a mission |
| `src/app/features/bests.ts` | `runKey` returns `mission:<id>` for a mission |
| `src/app/feats.ts`, `features/feats.ts`, `src/sim/data/feats.ts` | six feats; progress keys `campStars`, `campDone`, `campSide`, `campLast3`, `campMaps`; skill and style feats skipped on mission runs |
| `scripts/steam-achievements.mjs` output | `steam/achievements.json` and icon pairs regenerated (41 rows). Achievement icons are not store art |
| `src/app/share.ts`, `features/share.ts`, `features/replay.ts` | mission name and stars in the share text; verified stars on import |
| `src/app/features/resume.ts` | a mission save resumes as a mission |
| `src/app/params.ts`, `src/app/debugHook.ts` | `?mission=`, `campaign()` |

### 5.5 UI classes (skeletons in P0, filled by B; options and `data-testid`s are frozen in P0)

| File | Class | Options |
|---|---|---|
| *new* `src/ui/campaign.ts` | `CampaignScreen` | `{ missions: MissionView[]; maps: MapTeaser[]; onStart(id); onClose(); onPickMap(id) }`, `open(selected)`, `close()`, `refresh(data)` |
| *new* `src/ui/missionHud.ts` | `MissionChips` | `set(goals: [GoalView, GoalView] | null)` |
| *new* `src/ui/missionResult.ts` | `MissionResult` | `show({ stars, goals, cores, unlocked: MapId[] }, animate)`; `NextButton` with `onNext()` |

`data-testid`s: `campaign-button`, `campaign-layer`, `mission-node-<id>`, `mission-start`, `campaign-back`,
`map-teaser`, `map-card-<id>`, `goal-chip-0`, `goal-chip-1`, `mission-stars`, `next-button`.

---

## 6. Controller and Deck

- New focus scope `campaign` in `src/app/features/padnav.ts`, after `rivals` and before `mutators`.
- The path is one row (or column) of focus targets; the side node is reachable with down (landscape) or right
  (portrait) from node 5. START has `data-focus-initial` once a node is chosen.
- In a mission the pad layout is unchanged. `LT + A` is the gate on Nightbloom and the beam on Mirror Flats.
- Deck: every label at least 12 px, the mission card readable at 1280×800 with `?deck`, no page scroll.

---

## 7. Balance

### 7.1 Missions (*new* `tests/balance/missions.test.ts`, part of `npm run balance`)

The greedy bot with the mission's `botPlan`, on the shipped seed and on seeds `seed + 1 … seed + 9`:

| Missions | Wins (1 star) of 10 | Both goals (3 stars) of 10 | Each goal alone |
|---|---|---|---|
| `m01`, `m02` | 10 | at least 5 | met on at least 7 |
| `m03`, `m04`, `m05` | at least 8 | at most 4 | met on 2 to 6 |
| `s01`, `m06`, `m07`, `m08` | at least 7 | at most 3 | met on 1 to 5 |
| `m09` | at least 5 | at most 2 | met on 1 to 4 |

- The bot wins **the shipped seed** of every mission (proof that it can be finished).
- Every goal is met by the bot on at least one of the ten seeds (proof that every star can be earned).
- From `m05` on the build-only bot (no upgrades) loses the shipped seed.
- A pinned table `mission → stars the bot earns on the shipped seed` is the determinism regression test.
- Tuning order: goal numbers, then the wave picks and HP scale in `waves/campaign.ts`, then `money`, then `botPlan`.
  Never shared turret or enemy data. Band numbers live only in `tests/balance/bands.ts`.

### 7.2 Maps (standard bands of `tests/balance/bands.ts`, seeds 1–10, all 18 new cells, `SKIRMISH_SCORCHED` override)

| Map | Siege Veteran target (greedy bot) | Mechanic-impact checks (*new* `tests/balance/maps3-*.test.ts`) |
|---|---|---|
| Mirror Flats | wins 7–9, median core 7–11 / 20 | passive bot (`mapActions: false`) wins ≤ 4; active bot moves the beam 15 to 90 times a run; beam damage is 8 to 25 % of `damageDealt` |
| Emerald Terraces | wins 8–10, median core 9–14 / 20 | mechanic off wins ≤ 5; at least 25 eruptions a run; eruption damage 8 to 20 % of `damageDealt` |
| Veinfall | wins 6–8, median core 5–9 / 20 | mechanic off wins ≤ 3; bonus paid between 1,800 and 3,000 Solite a run; no vein left above 50 % |

Fortress: `tests/balance/fortress.test.ts` runs its existing checks on the three maps (the fortress bot must not win
Veteran Siege at full Core). Tuning order as MAPS2 §8: map HP scale, boss scale, mechanic numbers, `botPlan`.

---

## 8. Tests

**Unit**

- `tests/unit/mission.test.ts` (P0): `missionConfig` is complete and stable; `applyMission` sets `finalWave` and the
  ops; the allow list, the fortress switch and `continueEndless` fail as specified; each goal kind, including the
  `lost` state; `missionStars` is 0 on a loss; two bot runs of a mission are identical; serialize → deserialize →
  continue equals the uninterrupted run; a recorded bot run verifies, its link round-trips, and a link with a
  changed seed, map or mutator is rejected.
- Identity (P0): `createGame` without a mission has no `mission` key; golden fixture unchanged; pinned lists updated
  (`MAP_IDS`, palettes, prices, feats count, achievement table).
- `tests/unit/campaign.test.ts` (A): unlock graph, `mergeResult` (upgrade only, Cores paid once per star), grants and
  boot repair, sanitize, medals / bests / feats guards, share text.
- `tests/unit/maps3-c.test.ts`, `maps3-d.test.ts`: map validity (the rules of `maps2.test.ts`), mechanic data
  (zones lie on their lanes, vents lie on a lane, vein pads exist), each mechanic's rules to the tick, determinism,
  save and load mid-effect, replay of a bot run with beam moves.
- `i18n.test.ts` key parity passes in all nine catalogues.

**E2E** (desktop project unless noted)

- `campaign-flow.spec.ts` (A): `?mission=m01&test`, win with the debug hook, stars and Cores in the slice, mission 2
  open; finishing `m09` (state set by the hook, then one real win) unlocks the three maps and the palette; a reload
  keeps it; a mission replay link verifies and shows its stars.
- `campaign-ui.spec.ts` (B): the button, the path, locked nodes, the mission card's rows, START, the goal chips, the
  result stars, NEXT, MENU back to the layer, the teaser chip, the MAP row with 10 entries.
- `steam-campaign.spec.ts` (B, project `deck`): pad only, start screen → CAMPAIGN → node → START → pause → MENU.
- `mobile-campaign.spec.ts` (B, phone projects, run at integration): portrait path and bottom sheet, landscape path.
- `maps3-c.spec.ts`, `maps3-d.spec.ts`: each map starts (lock bypassed with `?map=`), renders with no console error,
  survives three `__world.rebuild()` calls; the beam moves with `G`, the button and a tap; a vent erupts after
  spawned kills and `mech.eruptions` rises; a vein pays and `mech.left` falls; panel rows show.
- `perf.spec.ts` picks the new maps up through `registeredMaps()`. One worst case per mechanic on `mobile-low`:
  three vents erupting into 120 Scuttlers; the beam on a full zone with shimmer; six veins paying at once. Budgets
  as today (draw calls ≤ 180, particle caps, new-map idle delta ≤ 14 draw calls).

---

## 9. Implementation

### 9.1 Rules for every package

- One worktree and branch each, from the P0 merge commit: `camp/a-framework`, `camp/b-ui`, `camp/c-maps`,
  `camp/d-veinfall-missions`. `npm install` first.
- **Speed rule.** Package agents run `npm run typecheck`, `npx vitest run`, `npm run build` and desktop Playwright
  only (`--project=chromium`, plus `--project=deck` for B). Phones, WebKit, `portal-sizes`, the Electron project, the
  full balance matrix and packaging run at integration. C and D also run their own balance files.
- **Own e2e port**: `E2E_PORT=4301` (A), `4302` (B), `4303` (C), `4304` (D). Kill the preview server when done.
- **Frozen after P0** (a needed change is reported, not made): `package.json`, `package-lock.json`,
  `playwright.config.ts`, `vite.config.ts`, `tsconfig.json`, `src/main.ts`, `src/app/features.ts`, `src/app/bus.ts`,
  `src/app/profile.ts`, `src/app/params.ts`, `src/app/debugHook.ts`, `src/app/game.ts`, `src/sim/types.ts`,
  `src/sim/ids.ts`, `src/sim/events.ts`, `src/sim/step.ts`, `src/sim/state.ts`, `src/sim/mods.ts`, `src/sim/waves.ts`,
  `src/sim/commands.ts`, `src/sim/replay.ts`, `src/sim/serialize.ts`, `src/sim/snapshot.ts`, `src/sim/mission.ts`,
  `src/sim/mechanics/{types,index}.ts`, `src/app/replayCode.ts`, `src/app/slices/campaign.ts`,
  `src/ui/screens/*.ts`, `tests/e2e/helpers.ts`, `tests/unit/helpers.ts`.
- **Strings**: each package adds keys only inside its own marked block at the end of all nine catalogues
  (`// ── CAMPAIGN A ──` … `// ── end CAMPAIGN A ──`, likewise B, C, D). P0 adds the shared keys of §2.5 in
  `// ── CAMPAIGN P0 ──`. English in `en.ts`, machine drafts with `// review` elsewhere.
- **Size.** The initial download is 373 KB gzip against a 400 KB warning. Budgets for the initial chunk: P0 + A
  6 KB, B 2 KB (the campaign screen itself is a lazy chunk of at most 12 KB), C 9 KB, D 5 KB. A package over its
  budget reports it.
- No commits to `main`, no version bump, no CHANGELOG edit, no store or trailer capture in a package.
- Stop and report instead of improvising if: a sim hook outside §4.3 seems necessary, a frozen file must change, a
  band cannot be reached with data-only tuning, the HUD has no stable mount for the goal chips, or no pad button is
  free.

### 9.2 P0: prep (one agent, **opus**, sequential, branch `camp/p0`, merged to `main` before A–D start)

Everything in §4.1 to §4.5 and the contracts of §5, with working logic and placeholder content:

- Sim: ids, types, events, `mission.ts`, every hook of §4.3, `seedFort`, replay, codec, serialize, snapshot.
- Placeholder content so every `Record` compiles and A and B can work against real ids: `data/missions.ts` with ten
  valid missions (the table of §1.3 with the start values), `waves/campaign.ts`, stub files
  `mechanics/{beam,vents,veins}.ts`, `waves/{mirror,terraces,veinfall}.ts`, `looks/{salt,springs,canyon}.ts`,
  `mapFx/{beam,vents,veins}.ts`, three entries in `audio/music/themes.ts`. The three maps are **not** registered in
  `data/maps/index.ts` yet (`isMapRegistered` is false until C and D add their line).
- App: `slices/campaign.ts`, `campaign.ts` signatures with working bodies, bus events, `arsenal.ts` and
  `palette.ts` grants, guards in `medals.ts` and `bests.ts`, `params.ts`, `debugHook.ts`.
- UI: start slot `campaign`, over slot `next` and the `mission` class that hides CONTINUE, focus scope `campaign`,
  the three skeleton classes of §5.5 (plain buttons with the final `data-testid`s), a minimal
  `features/campaign.ts` that starts a mission and records its result.
- `playwright.config.ts`: phone `testMatch` gains `mobile-campaign` and `maps3-[cd]`.
- Strings block P0. Tests: `mission.test.ts`, identity, pinned lists, codec.

Acceptance: typecheck, `npm test`, build and `--project=chromium` green; golden unchanged; `?mission=m01&test`
plays, ends and stores a star through the skeleton UI; a mission replay link verifies.

### 9.3 Package A: campaign framework (**opus**, port 4301, merge 1st)

Owns: `src/app/campaign.ts`, `src/app/features/campaign.ts`, `src/app/arsenal.ts`, `src/app/feats.ts`,
`src/app/features/{feats,share,replay,resume,turret-unlocks}.ts`, `src/app/share.ts`, `src/sim/data/feats.ts`,
`scripts/steam-achievements.mjs` and its output under `steam/` (rows and icons only), `tests/unit/campaign.test.ts`,
`tests/e2e/campaign-flow.spec.ts`, strings block A.

Work: rewards and grants, boot repair, NEXT logic, mission locks for the build bar, feats and achievement rows,
share text and verified stars, resume, `?mission=`.

P0 already shipped (extend, don't rewrite): `app/campaign.ts` (`mergeResult`, `nextMission`, `missionOpen`,
`campaignGrants`, `CAMPAIGN_CORES`), `app/slices/campaign.ts`, `grantUnlock` + the `granted` flag in `arsenal.ts`,
and a working `features/campaign.ts` (order 108: start slot, lazy screen, `?mission=`, chips, lockedTurrets
takeover, result + NEXT, Cores, grants, `mission_end` / `campaign_complete`, debug `campaign(patch)`). Still open
for A: boot repair, feats and achievement rows, share text, resume and RETRY after a resumed mission (neither is
mission-aware yet), and passing `onPickMap` through to the map strip.

Acceptance: §8 unit and e2e items marked A; Cores are paid once per star across reloads, imports and replays; the
three maps and VERDANT appear exactly once after mission 9; no medal, map best or style feat comes from a mission;
`steam-achievement-table.test.ts` passes with 41 rows.

### 9.4 Package B: campaign UI (**sonnet**, port 4302, merge 2nd, rebased on A)

Owns: `src/ui/campaign.ts`, `src/ui/missionHud.ts`, `src/ui/missionResult.ts`, *new* `src/ui/css/campaign.css`,
*new* `src/ui/icons/goals.ts`, `src/ui/select.ts`, `src/ui/css/select.css`, `src/ui/css/screens.css` (START /
CAMPAIGN row only), `src/ui/css/deck.css` (campaign rules only), `src/ui/arsenal.ts` (granted palettes shown with a
lock until earned), `tests/e2e/campaign-ui.spec.ts`, `steam-campaign.spec.ts`, `mobile-campaign.spec.ts`, strings
block B.

Work: §2 and §6 in full, inside the frozen options and `data-testid`s.

Chunk rule (measured in P0): `src/ui/campaign.ts` is a lazy chunk and must keep **type-only** imports from the
entry graph. Any value import (even `ui/dom`, `ui/i18n`) makes Rolldown split the shared modules into an extra
boot-time common chunk (+10 KB gzip initial). `t` arrives through `CampaignScreenOptions.t`; `el` is a local copy.
The map teaser inside `select.ts` is not started; the campaign-screen map cards exist as plain buttons.
`ui/arsenal.ts` still lists the two granted palettes without a lock (B).

Acceptance: §8 e2e items marked B; the start screen has no page scroll at 1280×720 and 1280×800; the whole flow
works with pad only, keyboard only and touch only; no sentence appears on the campaign screen, the mission card, the
chips or the result block (a test asserts that no text node there is longer than 24 characters); nothing smaller
than 12 px on the Deck; reduced motion removes the stamp and pulse animations.

### 9.5 Package C: Mirror Flats and Emerald Terraces (**opus**, port 4303, merge 3rd)

Owns: `src/sim/data/maps/{mirror,terraces}.ts` and their lines in `maps/index.ts`, `waves/{mirror,terraces}.ts`,
`mechanics/{beam,vents}.ts`, `src/sim/bot/mech.ts`, `render/looks/{salt,springs}.ts`, `render/mapFx/{beam,vents}.ts`,
`src/render/flora.ts`, `src/render/props.ts`, `src/render/enemyViews.ts` (the pop-up arc), `src/app/mechPick.ts`,
`src/app/input.ts` and `src/app/pad/*` (beam action only), its two entries in `audio/music/themes.ts`,
`tests/unit/maps3-c.test.ts`, `tests/balance/maps3-c.test.ts`, `tests/e2e/maps3-c.spec.ts`, strings block C.

Shared with D, own marked block only: `src/fx/mech.ts`, `src/audio/mech.ts`, `src/ui/mechHud.ts`,
`src/app/features/mech.ts`, `tests/balance/bands.ts` (override rows), `tests/e2e/perf.spec.ts` (worst cases).

P0 stubs to replace: `waves/{mirror,terraces}.ts` (empty arrays, already wired in `waves/index.ts`, so C does not
edit that index), `mechanics/{beam,vents}.ts` (state shapes of `MechState` frozen, logic empty; beam `action`
returns `invalid`), `looks/{salt,springs}.ts` (copies of SCAR), `mapFx/{beam,vents}.ts` (empty groups), the two
placeholder themes. Maps stay unregistered until C adds the `maps/index.ts` lines.

Acceptance: §3.1, §3.2, §7.2 rows, §8 items; 12 Veteran and Scorched cells inside their bands; each trick is clear
from a 10 s clip without text; green and water visible on both maps; draw-call and triangle budgets hold on
`mobile-low`; the loudness rule holds for both themes.

### 9.6 Package D: Veinfall, mission content, balance (**opus**, port 4304, merge 4th)

Owns: `src/sim/data/maps/veinfall.ts` and its line in `maps/index.ts`, `waves/veinfall.ts`, `mechanics/veins.ts`,
`render/looks/canyon.ts`, `render/mapFx/veins.ts`, its entry in `themes.ts`, `src/sim/data/missions.ts`,
`src/sim/data/waves/campaign.ts`, `src/sim/bot/{build,index,fort}.ts`, `tests/unit/maps3-d.test.ts`,
`tests/balance/maps3-d.test.ts`, `tests/balance/missions.test.ts`, `tests/balance/fortress.test.ts`,
`tests/e2e/maps3-d.spec.ts`, `docs/BALANCE.md` (new sections for the missions and the three maps), strings block D.

Shared with C as listed in §9.5.

P0 already shipped: all ten `MissionDef` rows (seeds 7301+i, goals and ops from §1.3, no `botPlan`), the ten
wave tables in `waves/campaign.ts`, and basic bot mission support in `bot/build.ts` (`allow` filter; `allow: []`
builds nothing; `MissionDef.botPlan` wins when set). Probe on P0 data: the bot wins all ten missions (m09 with no
turret). Stubs to replace: `waves/veinfall.ts`, `mechanics/veins.ts` (`death` hook already called from `step.ts`
via `mechDeath`), `looks/canyon.ts`, `mapFx/veins.ts`, the placeholder theme.

Order inside the package: bot mission support first (it is needed to measure anything), then the ten missions, then
Veinfall.

Acceptance: §3.3, §7.1, §7.2 row, §8 items; every mission inside its band; the pinned bot-stars table recorded; the
mission 9 decision (`padLimit 0` or `4`) reported; 6 Veinfall cells inside their bands.

### 9.7 Shared-file map (everything not listed has one owner)

| File | A | B | C | D |
|---|---|---|---|---|
| `src/ui/locales/*.ts` | own block | own block | own block | own block |
| `src/sim/data/maps/index.ts` | | | two lines | one line |
| `src/audio/music/themes.ts` | | | two entries | one entry |
| `src/fx/mech.ts`, `src/audio/mech.ts`, `src/ui/mechHud.ts`, `src/app/features/mech.ts` | | | own block | own block |
| `tests/balance/bands.ts`, `tests/e2e/perf.spec.ts` | | | own rows | own rows |
| `src/app/features/campaign.ts` | owns | reads | | |
| `src/sim/data/missions.ts` | reads | reads | | owns |

### 9.8 Integration (integrator, after A → B → C → D are merged in that order)

1. Full suite: typecheck, `npm test`, `npm run balance` (54 map cells, build-only cells, MAPS2 and new impact
   checks, fortress, missions), the whole Playwright matrix (chromium, deck, four phone projects, WebKit replay
   check with a mission replay fixture, `portal-sizes`, desktop), `npm run build` and `npm run build:steam` with
   the size report (initial download under 400 KB gzip, everything under 600 KB).
2. Cross-package checks: a full campaign played by the bot through `?mission=` from `m01` to `m09` in one profile;
   the unlock; the three maps from the strip with Fortress Works; a mission on each of the six old maps with the
   pad; profile export, reset, import.
3. Rotation: append the Operations epoch of §3.5 with the real `from`; re-record only the rows after it.
4. Screenshots, `docs/screenshots/campaign/`, written by a new `@shots` spec (pattern of `maps2-shots.spec.ts`,
   `SHOTS=1`), on desktop 1920×1080, iPhone 15 portrait and landscape, Deck 1280×800 (`?deck`): start screen with
   the CAMPAIGN button; campaign screen empty, half done and finished; mission card for `m01`, `m05`, `m09`; goal
   chips mid-run; result with one and with three stars; the unlock moment; MAP row with 10 entries; each new map
   wide, its mechanic firing, and with an upgraded fortress; one `?q=low` frame per new map.
   Review for: no sentence on any campaign surface, nothing clipped or under the notch, green visible on all three
   maps, the beam and the eruptions not whiting out the frame (the 1.2.0 bloom cap holds).
5. Docs: `CHANGELOG.md` 1.3.0, `README.md` features (nine hand-made maps, campaign), `docs/DESIGN.md` new §20
   (campaign) and rows in §3.5, `docs/ROADMAP.md` entry, this file's "as built" section. `package.json` 1.3.0.
   **Not** touched: `steam/store/**`, `docs/media/**`, `public/og.png`, the trailer.
6. Owner actions to list in the release note: enter the six new achievement rows in Steamworks from
   `steam/achievements.json`; listen to the three new themes.

---

## 10. Acceptance for the release

1. Golden fixture, `SIM_VERSION`, `SERIAL_VERSION` unchanged; every existing replay, run code and save still loads.
2. A new profile can play mission 1 right after its first run, finish the campaign, and finds the three maps in the
   strip. A profile that never opens the campaign sees one extra button and one small chip, nothing else.
3. Every mission is finished by the bot on its shipped seed, and every star is reachable (§7.1).
4. A shared mission run verifies on another machine and shows the same stars.
5. The Daily Strike is byte-identical to 1.2.1 for every date. Operations are identical for every week before the
   new epoch.
6. All gates of §9.8 are green, and the screenshot review has no open item.

## 11. Risks

| Risk | Answer |
|---|---|
| Mission 9 without turrets is not winnable or not fun | Own wave table, pre-installed wall guns and plates, and the decided `padLimit 4` fallback |
| The bot cannot show that a goal is reachable | Goal numbers come from the bot's own distribution (§7.1); a goal nobody meets on ten seeds is retuned |
| Ten entries crowd the MAP row on phones | Locked maps are hidden; the three appear only after the unlock; two lines of five with short names, checked at 360 px |
| Size gate | Campaign screen is a lazy chunk; per-package budgets (§9.1) |
| Mission data changes after release break replays | Published-data rule: a retune adds a new mission id (§4.1) |
| Beam or eruptions hurt readability | Bloom cap of 1.2.0, reduced-motion paths, the screenshot review of §9.8 |

## 12. As built

Filled at integration: deviations from this plan, the measured bands, the mission 9 rule that shipped, the
Operations epoch date.

### P0 deviations

Done directly on `main` (not `camp/p0`). Golden fixture, `SIM_VERSION`, `SERIAL_VERSION` unchanged.

- **Sim.** `buildMods` skips perks when `config.mission` is set (perks never apply to missions), then calls
  `applyMission` after the rule op. `mission.ts` reads boss flags from `data/enemies` (not `waves.ts`, to keep the
  import graph acyclic). Extra exports: `goalMask`, `seedFort(s, {battery, plating})` in `fortress.ts` (silent,
  plating capped, staggered gun cooldowns), `MAIN_MISSIONS`, `SIDE_MISSIONS`, `FINAL_MISSION`. Mechanic kinds got
  an optional `death(s, def, e, bounty)` hook (`mechDeath`, called right after `onDeath`). `waves/index.ts` already
  maps the three new tables. `serialize.ts` validates `config.mission` and `s.mission` together (same id).
- **Replay.** Codec flag bit 5 (32) = mission, followed by a varint index into `MISSION_IDS` after the rule byte;
  `validateConfig` accepts a mission config only when it equals `missionConfig(id)` exactly (no `mapSeed`).
- **App.** `debugHook.addDebugMethods()` lets a feature install debug writes late (`campaign(patch)`). Granted
  unlocks carry `granted: true`, are not `contentListed` (so `buyUnlock` answers `unknown`) and are handed out by
  `grantUnlock`. `bests.ts` keys mission runs as `mission:<id>`; medals are not eligible in missions.
- **UI.** Start screen: START and the new `campaign` slot sit in `div.start-row` (the `.screen.start > .big`
  selectors in `screens.css` / `daily.css` were extended to match). Over screen: slot `next` is first in its row;
  the root gets `.mission`, which hides CONTINUE. `ui/campaign.ts` takes `t` in its options (chunk rule, §9.4).
  `campaign.css` is imported from `missionHud.ts`. Pad scope `campaign` sits after rivals, before mutators.
- **Strings.** The 52 §2.5 keys are in every locale (non-English marked `// review`), followed by empty
  `CAMPAIGN A/B/C/D` marker blocks. `mech.beam.title` uses `({key})`, not a fixed "(G)". The i18n mirror test skips
  unregistered maps; a new test checks the names of the three reward maps.
- **Tests.** New `tests/unit/mission.test.ts` and `tests/e2e/campaign-p0.spec.ts` (scripted `?mission=m01` win with
  stars and NEXT, screen test ids and locks, mission replay link). Updated: `arsenal`, `mods` (id pins), `i18n`,
  `purity` (import rules for mechanics and `mission.ts`), `p1-0-profile.spec.ts` (slot list). `playwright.config.ts`
  phone pattern already includes `mobile-campaign`.
- **Size.** Initial download 379.7 KB gzip web (372.9 before P0, +6.8 KB, mostly the 52 English strings and the
  mission data), 381.1 KB Steam; the campaign screen chunk is 1.2 KB.

### Integration (1.3.0)

Merged in the planned order A → B → C → D, plus the player guide (`public/guide.html` from `scripts/build-guide.ts`).
Golden fixture, `SIM_VERSION` and `SERIAL_VERSION` unchanged.

**Shipped decisions.**

- **Mission 9 rule: `padLimit 0`** (fortress only). The `padLimit 4` fallback was not needed (docs/BALANCE.md §11).
- **Operations epoch: `from: '2027-W04'`** (four weeks after the deploy week 2026-W53) with the twelve-entry map list
  of §3.5. 2026-W53 to 2027-W03 are asserted unchanged; only the pinned 2032-W53 row was re-recorded.
- `DAILY_EPOCHS` untouched.

**Measured mission bands** (greedy bot, shipped seed + 9, `tests/balance/missions.test.ts`):

| Mission | Wins | 3★ | Goal A met | Goal B met | Shipped-seed stars |
|---|---|---|---|---|---|
| m01 | 10 | 10 | 10 | 10 | 3 |
| m02 | 10 | 10 | 10 | 10 | 3 |
| m03 | 10 | 1 | 5 | 5 | 2 |
| m04 | 10 | 3 | 5 | 4 | 2 |
| m05 | 10 | 2 | 3 | 4 | 2 |
| s01 | 9 | 2 | 2 | 4 | 2 |
| m06 | 10 | 3 | 3 | 4 | 3 |
| m07 | 10 | 1 | 2 | 5 | 1 |
| m08 | 10 | 1 | 3 | 5 | 2 |
| m09 | 6 | 2 | 2 | 4 | 2 |

The walk below plays the bot's *commands* in the live app (the same run as the bot's), and earns
m01 3 · m02 3 · m03 2 · m04 2 · m05 3 · m06 3 · m07 1 · m08 2 · m09 3 = 22 stars on the main line on every device.

**Integration fixes and deviations.**

- **Mirror Flats × fortress (C × D).** C and D were built side by side, so `fortress.test.ts` first ran the `rush`
  guard on Mirror Flats at integration: seed 5 won Siege · Veteran at Core 20 (band ≤ 16). `MIRROR_KNOBS.l10` 1.0 →
  1.1 (the wave-10 Leviathan, Veinfall's lever). Full `npm run balance` green afterwards (docs/BALANCE.md §13).
- **Music.** `audio-loudness.spec.ts` still listed the 1.2.1 maps only. With the three new themes in it, Mirror Flats
  (−20.3 LUFS calm) and Emerald Terraces (−19.5) were louder than the rest (−21.0); `trim` −3.5 → −4.2 and −3 → −4.5.
- **e2e written against start values or stand-ins.** `campaign-flow` won mission 9 with a scripted fortress loop that
  no longer beats D's tuned finale: it now replays the bot's recorded commands (`tests/e2e/missionBot.ts`).
  `campaign-ui` read the m01 time goal as the start value 3:30 (D shipped 2:00; now read from `MISSIONS`) and built
  the ten-entry MAP row from cloned stand-ins on top of the now-registered maps (13 entries, clipped); it now unlocks
  the real maps (ten entries, one line at 1280 px, nothing clipped).
- **Phone HUD.** In portrait the combo counter sat behind the goal chips (same row); with chips showing it moves to
  the row's right end. In landscape it drops below them.
- **Player guide.** The Veinfall entry (`TODO(guide)`) was checked against `mechanics/veins.ts`; all three reward-map
  entries and the mission twists now read their numbers from the map and mission data. **Settings → GUIDE ↗** opens
  it: a new tab on the web, the public web copy in the system browser on Steam (`portal.openLink`), no button on the
  portals (`externalLinks: false`). `settings.guide` in all nine locales. `guide.html` is precached and part of the
  worker's version hash, so a changed guide ships as an update like any asset (asserted in `p4-b-offline.spec.ts`).
- **Steam achievements**: 41 rows (`steam/achievements.json`). Owner action: enter the six new rows in Steamworks and
  listen to the three new themes.
- Trailer, store art, `public/og.png` and `docs/media/**` untouched.

**Size** (initial download gzip, warning at 400 KB): web 395.0 KB, Steam 396.5 KB, CrazyGames 395.2 KB, Poki
395.1 KB; on demand 47.7 KB (the campaign screen chunk 2.5 KB JS + 2.0 KB CSS). No budget change needed.

**Walk and screenshots.** `tests/e2e/campaign-shots.spec.ts` (`SHOTS=1`) plays a fresh profile through the real UI:
start screen → CAMPAIGN → m01 … m09 with NEXT → the unlock → the map cards → each reward map from the strip, on
desktop 1280×720, iPhone 15 portrait and the Deck (1280×800, `?deck`). Output: `docs/screenshots/campaign/walk-*.png`.

**Test totals at integration.** `npx vitest run` 1178 tests; `npm run balance` 118 passed, 1 skipped (the opt-in
GEN_SEEDS scanner); Playwright, all projects in one run: 303 passed (chromium 146, portal-sizes 8, webkit 7, deck
22, desktop 10, iphone-15 29, iphone-15-landscape 27, pixel-7 27, pixel-7-landscape 27), 0 failed, 0 flaky; 201
skipped, all by design (`@shots` without `SHOTS=1`, clipboard tests on WebKit, the opt-in visible-window Electron
test, size variants that run on one project only). `npm run package:steam -- mac` and `steam:checklist`: ok.
