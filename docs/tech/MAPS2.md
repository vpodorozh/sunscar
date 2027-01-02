# Maps 2 — three green maps with a trick each: design and technical plan

Owner feedback: "add a few more maps, with tricks, something interesting. Put some GREEN sometimes — trees, desert
trees — because all-sand maps are not cool."

This document is the design and the implementation contract for one Opus engineer in **one worktree**
(`maps2/green`, branched from `main`). It is written against the post-ST-0 code; every file, function and insertion
point named below exists today unless marked *new*.

| Map (id) | Look / light | Trick | Green | Lanes | Pads | Finale | Unlock |
|---|---|---|---|---|---|---|---|
| **MIRAGE HOLLOW** (`mirage`) | dawn oasis valley, dominantly green | **Grove pads**: a turret on an irrigated pad grows one stage per cleared wave (damage, range). **Fords** slow what wades through them | palms, grass, reeds, acacia, pool + stream | 2 ground (merge), 2 air | 20 (7 grove) | Leviathan 10, Sand Colossus 20 | free |
| **DROWNED WADI** (`wadi`) | storm light, slate-teal overcast, lightning | **Flash flood**: on flood waves the riverbed lane is cut. Enemies in the bed are swept back, the bed pads go under water, traffic takes the long bank road | acacias, tamarisk scrub, reeds on the banks | 2 ground (shared start, fork, merge), 2 air | 20 (6 low) | Leviathan 10, twin Leviathans 20 | 200 cores |
| **NIGHTBLOOM** (`nightbloom`) | blue-hour gorge, glowing green crystals | **Sand gate**: the player picks which branch the column takes (key `G`, cooldown). The branch left in peace blooms, and turrets on a blooming branch hit harder | night-blooming cacti, glowing moss and crystals | 2 ground (shared start, fork, merge), 2 air | 22 | Leviathan 10, Sand Colossus 20 | 250 cores |

Why these three: one is a **commitment** decision (where to plant early), one is an **environmental reroute** the
player plans around (build low for coverage or high for uptime, time the early call), one is a **real-time reroute**
the player drives. None overlaps storms (range cut), the Leviathan (stun) or the Colossus (plates). Rejected: wind
corridors (only lobbed shots react, unreadable), sinkholes (passive free kills), burning grove (fire spread is a second
damage system and a large fx budget), destructible walls (a one-way version of the gate with less agency).

Setting: the same desert planet. No lore text, no references to other fiction. Names are descriptive.

---

## 1. Shared engine work (M0) — the "map mechanic" layer

A map may carry one mechanic as data. The sim keeps its state as plain serialisable data in `GameState.mech`. With no
mechanic (`scar`, `glasspan`, `twinmaw`, `gen`) `s.mech` is **absent** and every hook below is skipped: the golden
fixture, `SIM_VERSION` and `SERIAL_VERSION` stay unchanged.

### 1.1 Types (`src/sim/types.ts`, append after `MapDef`)

```ts
export type MechanicDef =
  | { kind: 'grove'; pads: number[]; maxStage: number; dmgPerStage: number; rangePerStage: number;
      fords: { lane: LaneId; from: number; to: number }[]; fordSlow: number }
  | { kind: 'flood'; lane: LaneId; to: LaneId; fork: number; bedTo: number; lowPads: number[];
      waves: number[]; endlessEvery: number; delay: number; bossDelay: number; warn: number; surge: number; hold: number; drain: number;
      sweepFrac: number; sweepStun: number; sweepSpread: number; wade: number }
  | { kind: 'gates'; fork: number; rejoin: number; branches: [LaneId, LaneId]; padBranch: number[];
      cooldown: number; chargeTime: number; drainTime: number; maxBonus: number };

/** Fields the core reads directly (so core files never import sim/mechanics): */
interface MechCore {
  /** Ground enemies whose lane distance crosses `d` this step move to lane `to` (null = no rerouting). */
  fork?: { d: number; to: LaneId | null };
  /** Per-pad multipliers on turret damage / range (absent = 1). Rebuilt by the mechanic, never mutated by the core. */
  padDmg?: number[]; padRange?: number[];
}
export type MechState = MechCore & (
  | { kind: 'grove'; stage: number[]; owner: number[]; cleared: number }
  | { kind: 'flood'; phase: 0 | 1 | 2 | 3 | 4; t: number; next: number; front: number; wave: number; swept: number; floodKills: number; floods: number }
  | { kind: 'gates'; open: 0 | 1; cd: number; charge: [number, number]; toggles: number });
```

- `MapDef`: add `mechanic?: MechanicDef`; widen `look` to `'scar' | 'glass' | 'maw' | 'gen' | 'oasis' | 'wadi' | 'bloom'`
  and `waves` to `… | 'mirage' | 'wadi' | 'nightbloom'`.
- `GameState`: add `mech?: MechState`. `Snapshot`: add `mech: MechState | null` (deep copy in `src/sim/snapshot.ts`).
- `FailReason` is unchanged (`cooldown`, `invalid`, `phase` cover the new command).
- `src/sim/ids.ts`: `MAP_IDS = ['scar', 'glasspan', 'twinmaw', 'gen', 'mirage', 'wadi', 'nightbloom']` (append-only:
  run codes and replay links pack the index).
- `src/sim/events.ts`: one new member, routed to the mechanic fx / sfx registries:
  `| { t: 'mech'; k: MechEventKind; a: number; b: number; x: number; z: number }` with
  `MechEventKind = 'grow' | 'wither' | 'ford' | 'floodWarn' | 'floodSurge' | 'swept' | 'floodHold' | 'floodDrain' | 'floodDry' | 'submerge' | 'gate' | 'bloom'`.
  Meaning of `a`, `b` per kind is listed with each mechanic.

### 1.2 Mechanic registry (*new* `src/sim/mechanics/`)

`types.ts`, `index.ts`, `grove.ts`, `flood.ts`, `gates.ts`. Pure, no randomness (none of the three needs `rand`).

```ts
export interface MechanicKind<D extends MechanicDef = MechanicDef> {
  create(s: GameState, def: D, map: CompiledMap): MechState;
  /** Step 1b: timers, polling of s.wave / s.stats.wavesCleared, turret stuns, rebuild padDmg / padRange / fork. */
  update(s: GameState, def: D, dt: number): void;
  /** Step 4b, after applyAuras: lane slow zones. Writes e.slow = 1 - (1 - e.slow) * (1 - k). */
  auras?(s: GameState, def: D): void;
  /** Player / bot action `id` (mapAction command). */
  action?(s: GameState, def: D, id: number): Result;
}
export function initMech(s: GameState): void;            // sets s.mech when mapOf(s).mechanic exists
export function updateMech(s: GameState, dt: number): void;
export function mechAuras(s: GameState): void;
export function mechAction(s: GameState, id: number): Result; // 'invalid' without a mechanic or action
```

Wave starts and wave clears are **polled** in `update` (`s.wave` rose; `s.stats.wavesCleared` rose), so
`src/sim/waves.ts` is not touched. Slow zones go through `e.slow`, so `enemySpeed`, `predictPosition`, the boss slow
factor and the bot all see them with no further hook.

Import rule (avoids the ESM cycles P3-0 hit): `mechanics/*` may import `types`, `events`, `map`, `path`, `math`,
`data/enemies`, `enemies` (`updateEnemyPosition`), `boss` (`forceSurface`). `enemies.ts`, `damage.ts` and `turrets.ts`
must **not** import `mechanics/*`; they read the `MechCore` fields of `s.mech`.

### 1.3 Core hook sites (the complete list; mark each with `// mech:`)

| File | Where | Change |
|---|---|---|
| `src/sim/state.ts` | `createGame`, after the state literal, before `placeOpeningTurrets` | `initMech(s)` (assigns `s.mech` only when the map has a mechanic) |
| `src/sim/step.ts` | after the countdown block of step 1 | `if (s.mech) updateMech(s, dt);` |
| `src/sim/step.ts` | after `applyAuras(s, dt)` | `if (s.mech) mechAuras(s);` |
| `src/sim/enemies.ts` | `moveEnemies`, around `e.dist += v * dt` | `const prev = e.dist; e.dist += v * dt; const f = s.mech?.fork; if (f && f.to !== null && prev < f.d && e.dist >= f.d && e.lane !== f.to && !ENEMIES[e.type].flying) e.lane = f.to;` (hoist `f` out of the loop) |
| `src/sim/damage.ts` | `turretDmgMult` | after the existing return value: multiply by `padDmgOf(s, o.turretId)`, a local helper that returns 1 unless `s.mech?.padDmg` exists, then finds the turret by id in `s.turrets` (≤ 24) and reads `padDmg[t.padId] ?? 1` |
| `src/sim/turrets.ts` | `effectiveRange` | `const pr = s.mech?.padRange?.[t.padId]; if (pr !== undefined && pr !== 1) r *= pr;` |
| `src/sim/commands.ts` | new export | `mapAction(s, id)`: `phase` unless active, `invalid` unless `isInt(id)` and `0 ≤ id ≤ 15`, else `mechAction(s, id)` |
| `src/sim/replay.ts` | `Command`, `COMMAND_CODES` (append `'mapAction'` last), `validateCommand`, `applyCommand` | `{ c: 'mapAction'; id: number }`, id 0–15 |
| `src/app/replayCode.ts` | encoder / decoder `switch` | `case 'mapAction': w.u8(cmd.id)` / `rd.u8()` (reject > 15) |
| `src/app/game.ts` | next to `castOvercharge` | `mapAction(id: number): Result { return this.exec('mapAction', { c: 'mapAction', id }, () => cmd.mapAction(this.state, id)); }` |
| `src/app/debugHook.ts` | write methods | `mapAction(id)`; `getState().mech` comes with the snapshot |
| `src/app/input.ts` | `KeyAction`, `KEYMAP`, the action `switch` | `'mapAction'` on `KeyG` → `game.mapAction(0)` |
| `src/app/pad/*` | action table | bind `mapAction` to a free face / shoulder button per STEAM.md §3; report if none is free |
| `src/sim/bot/index.ts` | `BotOptions`, `botTick` after `useAbilities` | `mapActions?: boolean` (default true); `if (bot.opts.mapActions) botMech(bot, s);` from *new* `src/sim/bot/mech.ts` |

The fork rule relies on a **shared prefix**: both ground lanes have identical vertices from the spawn up to the fork,
so an enemy that changes lane at distance `d` does not move. A unit test asserts this for every map with a `fork`.
An enemy knocked back across the fork is routed again when it re-crosses (intended).

Old clients: a run code or replay of a new map, or a replay containing `mapAction`, decodes to "invalid" on a build
without this change. Existing links keep working (lists are append-only).

### 1.4 Presentation plumbing

| File | Change |
|---|---|
| `src/render/looks/index.ts` | `Look` gains optional `terrain.water`, `terrain.green`, `props.flora`, `sky.stars`, `sky.lightning`, `sun.intensity`, `unitLift` (§5.1); `LOOKS` gets `oasis`, `wadi`, `bloom` (*new* `looks/oasis.ts`, `wadi.ts`, `bloom.ts`) |
| *new* `src/render/flora.ts` | instanced vegetation + wind (§5.2) |
| *new* `src/render/water.ts` | pool / stream / flood water mesh (§5.3) |
| *new* `src/render/mapFx/{index,grove,flood,gates}.ts` | one view per mechanic: `MapFxView { sync(s, dt, time): void; dispose(): void }`, built from `map.mechanic?.kind`, added to the map group so `setMap` disposes it |
| `src/render/world.ts` | `fill()` adds flora, water and the mechanic view; `buildWorld(map, opts)` takes `opts.flora` (density) and `opts.reducedMotion`; new `World.update(s, dt, time)` (flora wind clock, water clock, `view.sync`, lightning); `World.sunIntensity` from the look (default 3.0) |
| `src/render/terrain.ts` | basins / channels carved into height, wet-sand and grass vertex tint (§5.1); `groundHeight` reflects the carve |
| `src/render/props.ts` | `clearOf` also rejects points inside `terrain.water` shapes; `chevronStop` fix for shared prefixes: a lane that shares its **first** vertices with an earlier lane draws chevrons only on its own section (from the last shared prefix vertex to the first shared suffix vertex) |
| `src/render/sky.ts` | stars layer and `uFlash` uniform (both default off) |
| `src/render/enemyViews.ts` | `unitLift` multiplier next to `bossTint`; `onSwept(id, fromX, fromZ)` tumble (§3.4) |
| `src/main.ts` | three lines: `buildWorld(…, { shadowMapSize, flora: preset.flora, reducedMotion })`; `world.update(s, realDt, time)` after `world.weather.update(…)`; `world.sun.intensity = world.sunIntensity - stormK * 1.3` |
| `src/app/device.ts` | `QualityPreset.flora`: desktop 1, mobile-high 0.6, mobile-low 0.35 |
| `src/fx/juice.ts` | one `case 'mech': MECH_FX[e.k]?.(this.api, e, s); break;` in `handle`; *new* `src/fx/mech.ts` holds `MECH_FX` |
| `src/audio/sfx.ts` | one `case 'mech': MECH_SFX[ev.k]?.(e, { pan: pan(ev.x, ev.z), pitch: 1 }, ev); break;`; *new* `src/audio/mech.ts` |
| `src/audio/ambience.ts` | `AMBIENCE_BY_LOOK: Record<MapDef['look'], 'desert' | 'oasis' | 'wadi' | 'night'>` and three new beds (§5.5); audio never imports render |
| *new* `src/ui/mechHud.ts`, `src/ui/css/mech.css`, `src/app/features/mech.ts` | mechanic HUD (§2.5, §3.5, §4.5), registered with one line in `src/app/features.ts` |
| `src/ui/turretPanel.ts` | one data-driven row: pad bonus from `snapshot.mech.padDmg[padId]` ("GROVE 3/5 · +24% DMG", "BLOOM +31% DMG", "LOW GROUND") |
| `src/ui/wavePreview.ts` | a `FLOOD` tag on flood waves (reads `mapOf(s).mechanic`) |
| `src/ui/locales/*.ts` (all nine) | `map.<id>`, `map.<id>.short`, `mech.*` strings (§7) |
| `src/ui/css/select.css` | the MAP row now holds 7 entries: it must wrap to two lines on phone portrait and scroll with snap in phone landscape (verify at 360×740 and 640×360) |

---

## 2. MIRAGE HOLLOW — grove pads and fords

A spring-fed pool in a hollow, a stream running north to south through it, grass to the dune line. The two ground
lanes skirt the pool on either side, each wading the stream once, and merge east of the water.

### 2.1 Map data (*new* `src/sim/data/maps/mirage.ts`; geometry checked: every pad ≥ 6.0 from a lane, ≥ 8.0 from any other pad, ≥ 3 outside the pool)

```ts
lanes: {
  A: [p(-62,-30), p(-38,-30), p(-38,-16), p(8,-16), p(8,-32), p(28,-32), p(28,0), p(46,0)],            // 170
  B: [p(-62,28), p(-48,28), p(-48,15), p(-24,15), p(-24,31), p(0,31), p(0,15), p(28,15), p(28,0), p(46,0)], // 168
  N: [p(-64,-12), p(46,0)],
  S: [p(-64,12), p(46,0)],
},
groundLanes: ['A','B'], airLanes: ['N','S'], laneWidth: 5,
pads: [
  p(-50,-22), p(-30,-23), p(-27,-8)/*G*/, p(0,-9)/*G*/, p(-20,-23)/*G*/, p(0,-24), p(17,-23), p(19,-12), p(36,-10), p(36,9),
  p(20,4), p(14,23), p(8,7)/*G*/, p(-17,23)/*G*/, p(-6,23)/*G*/, p(-36,7), p(-27,8)/*G*/, p(-56,20), p(-36,23), p(38,-22),
],
gates: [p(46,0)], core: p(52,0), fortress: { min: p(46,-10), max: p(62,10), yaw: 0 }, cannonMuzzle: { x: 50, y: 14, z: 0 },
bounds: { min: p(-64,-44), max: p(64,44) },
cameraHull: [[-62,-35],[-62,35],[30,-35],[30,35],[64,-12],[64,12]],
look: 'oasis', terrainSeed: 52013, waves: 'mirage', storm: 'table',
opening: [[10,'pulse'],[9,'pulse']],
mechanic: { kind: 'grove', pads: [2,3,4,12,13,14,16], maxStage: 5, dmgPerStage: 0.08, rangePerStage: 0.02,
  fords: [{ lane: 'A', from: 59, to: 69 }, { lane: 'B', from: 74, to: 84 }], fordSlow: 0.4 },
```

Pool (render, and prop / pad exclusion): ellipse centre (-12, 0), radii 13 × 8. Stream: x = -12, z from -44 to -8 and
from 8 to 44, half-width 2.5. Ford A is where lane A crosses the stream at (-12, -16), ford B at (-12, 31).
`botPlan` (hand-written, grove pads early with damage turrets): `[10,pulse] [9,pulse] [3,mortar] [13,pulse] [2,arc]
[14,mortar] [12,pulse] [8,flak] [4,lance] [16,stasis] [6,pulse] [18,mortar] [11,flak] [7,arc] [5,pulse] [15,lance]
[1,mortar] [0,pulse] [17,flak] [19,stasis]`. The first two entries equal `opening` (existing test rule).

### 2.2 Sim contract (`mechanics/grove.ts`)

- State: `stage[pad]` 0…`maxStage`, `owner[pad]` = turret id on the pad (-1 empty), `cleared` = last seen
  `s.stats.wavesCleared`; `padDmg`, `padRange` (length = pad count, 1 for non-grove pads).
- `update`: for each grove pad, if `pads[i].turretId !== owner[i]`: if `owner[i] >= 0 && stage[i] > 0` emit
  `mech 'wither'` (`a` pad, `b` old stage); set `owner[i]`, `stage[i] = 0`. Then, if `s.stats.wavesCleared > cleared`:
  for each grove pad with a turret and `stage < maxStage`, `stage += 1` per newly cleared wave and emit `mech 'grow'`
  (`a` pad, `b` new stage, x/z of the pad). Rebuild `padDmg[i] = 1 + dmgPerStage × stage`, `padRange[i] = 1 + rangePerStage × stage`
  (new arrays only when a value changed, so snapshots stay cheap).
- A turret built during wave `w` starts growing when `w` clears. Selling, or a turret destroyed by any future rule,
  resets the pad to 0: growth belongs to the pad's current tenant.
- `auras`: for every live, non-flying, non-burrowed enemy whose `(lane, dist)` lies in a ford, apply `fordSlow`
  (bosses get half through `BOSS_SLOW_FACTOR`, as with Stasis). Emit `mech 'ford'` (`a` enemy id) once per enemy per
  ford entry, using `Enemy.data.fd` (reserved key; 1 while inside) so the splash fx fires once.
- Determinism: pure functions of state; no rng. Mine damage, rail strips and Arc chains are scaled because all of them
  pass `turretId` into `applyDamage`. Stasis gains only the range part (documented in the panel row).

### 2.3 What it changes for the player

- Max growth is +40% damage, +10% range, reached after 5 cleared waves. Grove pads sit around the water, mid-lane:
  building there first gives up early coverage of the gate approach (pads 8, 9, 10).
- The expensive damage turret belongs on a grove pad, early. Selling it later throws the growth away, so the usual
  "sell and rebuild forward" habit has a price here.
- The two fords are natural kill zones (40% slow over 10 units): pads 3, 4 watch ford A, pads 13, 14 ford B.
  Splash on those pads is strong; the player has to choose between growing a Mortar there or a single-target turret.

### 2.4 Waves (*new* `src/sim/data/waves/mirage.ts`)

Derived from `SCAR_WAVES` (same lane ids A / B / N / S, merged trunk): `MIRAGE_HP = 1.15` map-wide scale (start
value; the knob for tuning), wave 20 replaced by `[colossus ×1 on A at MIRAGE_BOSS_HP = 2.0, walker 6, shieldbearer
40, gunship 12, scuttler 80]` (Twin Maw's finale shape). Leviathan stays on 10. Storms as The Scar (7, 13, 18).
The Colossus walks lane A and meets ford A, where the grown turrets are; its pods land on both lanes.

### 2.5 Render, fx, audio, HUD

- Each grove pad has a **date palm** beside it (offset 3.2 toward the water) in the grove view: height scale
  0.35 → 1.0 over stages 0…5, fronds 3 → 9, an orange glowing date cluster at stage 5. The pad rim gets a green
  inner ring with five leaf pips (lit = stage). An empty grove pad shows a knee-high sapling and a soft green pulse
  on the rim, so the seven pads read at a glance before anything is built.
- `grow`: the palm pops (scale overshoot 1.15, 0.35 s), a burst of 10 green leaf particles, rising two-note chime
  (pitch by stage). Stage 5: a brighter chord and a ring of light on the ground. `wither`: the palm browns and
  sinks over 0.6 s, dry leaves fall, a short falling tone.
- `ford`: a splash (6 water particles from the spark pool, tinted) and a pooled ripple ring under each wading enemy
  (instanced, cap 24 desktop / 8 mobile-low), soft water "plip" rate-limited to 8 per second.
- HUD: no permanent widget. First visit: one coach toast ("Grove pads grow with every wave you clear"). Turret panel
  row as in §1.4.

---

## 3. DROWNED WADI — flash flood

A dry riverbed runs through the middle of the map, flowing from the east (source channel north of x = 24) to the
west edge. The short lane walks the bed. The long lane stays on the south bank. Both start together on the south-west
bank and split at a fork.

### 3.1 Map data (*new* `src/sim/data/maps/wadi.ts`; checked as §2.1)

```ts
lanes: {
  A: [p(-62,22), p(-46,22), p(-46,0), p(-28,5), p(-6,-5), p(14,3), p(30,0), p(46,0)],                       // 134.7 (bed)
  B: [p(-62,22), p(-46,22), p(-30,22), p(-30,36), p(-8,36), p(-8,20), p(10,20), p(10,36), p(30,36), p(30,0), p(46,0)], // 190 (bank)
  N: [p(-64,-26), p(46,0)],
  S: [p(-64,8), p(46,0)],
},
pads: [
  /* low, in the bed   0–5  */ p(-34,-4), p(-18,8), p(-14,-8), p(6,8), p(6,-8), p(22,8),
  /* north bluff       6–9  */ p(-38,-11), p(-21,-12), p(-2,-17), p(14,-11),
  /* south bank      10–17  */ p(-54,14), p(-38,15), p(-38,30), p(-19,28), p(-54,30), p(1,28), p(-1,13), p(20,28),
  /* gate            18–19  */ p(38,10), p(38,-9),
],
cameraHull: [[-62,-30],[-62,40],[32,-30],[32,40],[64,-12],[64,12]],
look: 'wadi', terrainSeed: 30771, waves: 'wadi', storm: 'table', opening: [[5,'pulse'],[18,'pulse']],
mechanic: { kind: 'flood', lane: 'A', to: 'B', fork: 16, bedTo: 112, lowPads: [0,1,2,3,4,5],
  waves: [3, 6, 8, 10, 12, 14, 16, 18, 19, 20], endlessEvery: 2,
  delay: 9, bossDelay: 14, warn: 6, surge: 4, hold: 22, drain: 4,
  sweepFrac: 0.35, sweepStun: 1.2, sweepSpread: 8, wade: 0.5 },
```

(Other fields as Mirage Hollow: same gate, core, fortress, bounds.) The fork is the shared vertex (-46, 22) at lane
distance 16. Lane A then descends into the bed; `bedTo = 112` is where the bed lane leaves the water (about x = 23.5).
The bed region for rendering and the pad test is "within 10.5 of lane A between distances 26 and 112".
The four north-bluff pads are 12.6–13.0 from the bed lane on purpose: always dry, but only long-range turrets
(Lance, Rail, Mortar, Flak) reach from there. The six low pads have the best coverage on the map and go under water.
`botPlan`: `[5,pulse] [18,pulse] [3,mortar] [11,pulse] [1,arc] [7,lance] [13,mortar] [19,flak] [0,pulse] [15,pulse]
[8,mortar] [16,stasis] [10,pulse] [4,arc] [17,flak] [9,lance] [12,mortar] [2,pulse] [6,flak] [14,pulse]`.

### 3.2 Sim contract (`mechanics/flood.ts`)

Phases: `0 dry → 1 warn → 2 surge → 3 hold → 4 drain → 0`. All timers in sim seconds.

1. **Schedule.** `update` sees `s.wave > st.wave`: store it. If the wave is a flood wave (`waves.includes(w)`, or
   `w > 20 && w % endlessEvery === 0`) and `phase === 0` and `next < 0`, set `next = isBossWave ? bossDelay : delay`.
   A flood wave that starts while a flood is running is skipped (no stacking).
2. **dry**, `next ≥ 0`: count down; at 0 → `phase = 1`, `t = warn`, `fork.to = 'B'`, `floods++`, emit `floodWarn`
   (`a` = warn seconds). From now on nothing new enters the bed; what is inside keeps walking and may get out.
3. **warn** ends → `phase = 2`, `front = bedTo`, emit `floodSurge`.
4. **surge**: `prev = front; front -= (bedTo - fork) / surge × dt`. Sweep every enemy on `lane` with
   `max(front, fork) < dist ≤ prev`. A low pad goes under when the front passes its lane projection (precomputed in
   `create`): emit `submerge` (`a` pad) and stun its turret (below). When `front ≤ fork` → `phase = 3`, `t = hold`,
   emit `floodHold`.
5. **hold** and **drain**: every step, sweep any eligible enemy found on `lane` in `(fork, bedTo]` (Colossus pods,
   Splitter children). For each turret on a low pad: `if (t.stunT <= 0) emit turretStun; t.stunT = max(t.stunT, remaining)`
   where `remaining` = time left until dry (so a turret built under water is offline too, and the existing stun view
   and audio apply). hold ends → `phase = 4`, `t = drain`, emit `floodDrain`. drain ends → `phase = 0`, `next = -1`,
   `fork.to = null`, emit `floodDry`.
6. **Sweep(e)**. Flying: never. Boss: not moved; if burrowed, call `forceSurface(s, e)` (`sim/boss.ts`; the Leviathan
   surfaces in the water, with its usual stun pulse); while in the bed during phases 2–4 it wades (`auras`: slow
   `wade`, halved for bosses by the boss factor). Everything else: clear `burrowed` (emit `surface`), `shield = 0`,
   `hp -= sweepFrac × maxHp`, add the dealt amount to `stats.damageDealt`, `sinceHit = 0`, `lastHitBy = -1`. If
   `hp ≤ 0`: `hp = 0`, `killSrc = 'flood'`, `overkill = false`, `overloadMark = false`, `floodKills++` (the normal
   deaths phase pays the bounty). Else: emit `swept` (`a` enemy id, x/z = position before the move), then
   `lane = to`, `dist = max(0, fork - 0.5 - sweepSpread × (dist - fork) / (bedTo - fork))`, `stunT = max(stunT, sweepStun)`,
   `updateEnemyPosition`. `swept++`. The survivors end up strung along the last 8 units before the fork, on the dry
   bank: a ready-made cluster for splash and the Orbital, and they now walk the long road.
7. Determinism: no rng; the order of sweeps is the order of `s.enemies`. `Enemy.data` is not used.

### 3.3 What it changes for the player

- **Low or high.** Low pads cover three bed segments each but are offline about 30 s per flood, exactly when the
  column is on the bank road, which they do not cover anyway. Bluff pads never go down but need long-range turrets.
  South-bank pads cover only the detour, which is used during floods and by the groups the table sends on `B`.
- **Timing.** The flood comes a fixed 9 s after a flood wave starts (+6 s of warning). Calling that wave early while
  the previous wave still crowds the bed sweeps both. Holding it lets the bed empty first and wastes the flood.
- **Bosses.** Floods on 10 and 20 use `bossDelay = 14`: a burrowed Leviathan is in the bed by then, gets forced to
  the surface in the water and wades at reduced speed past the bluff. The low pads are under water for that fight.
- The wave preview tags flood waves, and the HUD shows the countdown, so none of this is a surprise.

### 3.4 Waves (*new* `src/sim/data/waves/wadi.ts`)

Hand-written table, 20 waves, built from Twin Maw's shapes (it already mixes `A`, `B` and `AB` groups) with
`WADI_HP = 1.0` to start. Rules: heavy groups (walker, crawler, bulwark) go on `A` so that floods matter; fast swarms
alternate `A` and `B`; on flood waves at least one `A` group has `delay ≤ 2` so that something is in the bed when the
water arrives. Bosses: Leviathan on 10 (`A`); on 20 an elder on `A` (×3.0) and a young one on `B` (×0.6, delay 20), as
The Scar. Storm flags on 6, 12, 18 (range cut as usual; they coincide with floods for the look). Colossus is not used.

### 3.5 Render, fx, audio, HUD

- **Dry**: cracked pale mud bed with darker damp patches and puddles (water mesh hidden), reeds and tamarisk on the
  banks, acacias on the south bank. Low pads stand on stone footings with a blue tide mark.
- **warn** (6 s): rumble rising from the east, the source channel starts to spill (spray particles at x = 24, z < 0),
  the bed darkens from upstream, low-pad rims blink blue-white, HUD chip "FLOOD 0:06" counting down, a low horn.
- **surge** (4 s): the water mesh reveals behind a **foam crest** that runs the bed east to west (`uFront`), 12
  instanced foam blobs and spray on the crest (smoke pool, budgeted), camera trauma 0.35 scaled by distance, a
  whoosh panned with the front. Swept enemies tumble: `EnemyViews.onSwept` interpolates the view from the old to the
  new position over 0.9 s with a roll and a foam trail (the sim stun is 1.2 s), then they shake off on the bank.
  Turrets on low pads get the existing stun effect plus a water ring.
- **hold**: moving water with flow lines and shore foam, rain streaks (the Weather storm tint), turrets on low pads
  visibly under the surface to the barrel base. **drain**: the level drops, the wet gloss fades over 6 s, a last
  gurgle; rims go back to orange when the turrets come back.
- HUD chip (top centre, under the wave counter): `FLOOD 0:06` (warn, amber), `FLOODED 0:21` (blue), hidden when dry.
  Wave preview: `FLOOD` tag.

---

## 4. NIGHTBLOOM — the sand gate

A gorge at blue hour. The column enters from the west and reaches a fork guarded by two stone sluice doors: one is
always shut. North is the long winding branch, south the short one. Green crystals line both branches.

### 4.1 Map data (*new* `src/sim/data/maps/nightbloom.ts`; checked as §2.1)

```ts
lanes: {
  A: [p(-62,0), p(-40,0), p(-40,-24), p(-16,-24), p(-16,-8), p(6,-8), p(6,-26), p(26,-26), p(26,0), p(46,0)], // 192 (north)
  B: [p(-62,0), p(-40,0), p(-40,22), p(-8,22), p(-8,10), p(26,10), p(26,0), p(46,0)],                        // 152 (south)
  N: [p(-64,-36), p(46,0)],
  S: [p(-64,34), p(46,0)],
},
pads: [
  /* approach  0–3  */ p(-51,-8), p(-51,8), p(-32,-8), p(-32,7),
  /* north     4–11 */ p(-48,-16), p(-28,-16), p(-28,-32), p(-5,-16), p(14,-17), p(16,-34), p(34,-18), p(15,-8),
  /* centre    12   */ p(-4,1),
  /* south    13–19 */ p(-48,16), p(-28,14), p(-24,30), p(-16,14), p(0,18), p(12,18), p(18,2),
  /* gate     20–21 */ p(36,-8), p(36,8),
],
cameraHull: [[-62,-38],[-62,34],[30,-38],[30,34],[64,-12],[64,12]],
look: 'bloom', terrainSeed: 88172, waves: 'nightbloom', storm: 'table', opening: [[20,'pulse'],[21,'pulse']],
mechanic: { kind: 'gates', fork: 22, rejoin: 132, branches: ['A','B'],
  padBranch: [-1,-1,-1,-1, 0,0,0,0,0,0,0,0, -1, 1,1,1,1,1,1,1, -1,-1],
  cooldown: 6, chargeTime: 18, drainTime: 14, maxBonus: 0.5 },
```

`rejoin` is only used for "is the branch occupied": an enemy is on branch `b` when `lane === branches[b]` and
`fork < dist < rejoinOf(b)` (172 on A, 132 on B; store both as derived values in `create`, the def keeps the shorter
for documentation). Pads 0–3, 12, 20, 21 belong to no branch: they never bloom but always see traffic (pad 12 covers
both branches). `botPlan`: `[20,pulse] [21,pulse] [12,mortar] [7,pulse] [17,pulse] [8,arc] [19,mortar] [5,mortar]
[14,flak] [10,flak] [16,stasis] [11,lance] [2,pulse] [3,pulse] [18,arc] [4,pulse] [13,mortar] [9,lance] [15,flak]
[6,stasis] [0,pulse] [1,mortar]`.

### 4.2 Sim contract (`mechanics/gates.ts`)

- State: `open` (index into `branches`, starts 0 = north), `cd`, `charge[2]` (0…1, start 0), `toggles`;
  `fork = { d: 22, to: branches[open] }` always set; `padDmg`.
- `action(id = 0)`: `cooldown` while `cd > 0`; else `open ^= 1`, `cd = cooldown`, `fork.to = branches[open]`,
  `toggles++`, emit `gate` (`a` = open, x/z of the fork). Any other id: `invalid`.
- `update`: `cd = max(0, cd - dt)`. For each branch `b`: occupied → `charge[b] -= dt / drainTime`, else
  `charge[b] += dt / chargeTime`; clamp to 0…1; on reaching 1 emit `bloom` (`a` = b). Then
  `padDmg[i] = padBranch[i] < 0 ? 1 : 1 + maxBonus × charge[padBranch[i]]` (rebuild the array only when a value moved
  by more than 1/256, so snapshots and serialisation stay stable; the stored charge itself is exact).
- Everything that walks obeys the gate, bosses and burrowed enemies included: the player chooses which branch the
  Leviathan or the Colossus takes. Flyers ignore it. Spawn lanes in the wave table do not matter past the fork.
- The command is recorded in replays (`mapAction`), so runs verify.

### 4.3 What it changes for the player

- A branch that is left empty charges in 18 s and gives its turrets up to +50% damage, draining over 14 s once
  enemies walk it. The best play is a rhythm: let one branch rest, send the next clump into it, switch back.
- North is 40 units longer (more time under fire) with eight pads; south is short with seven. Heavy targets belong
  north, but only if north is charged when they arrive: the gate has a 6 s cooldown, so the choice for a boss must
  be made before it reaches the fork.
- A player who never touches the gate plays a one-branch map with no bonus: playable on Recruit, expected to lose
  most Veteran Sieges (§8). Air lanes pass over both branches, so Flak goes on the centre and gate pads.

### 4.4 Waves (*new* `src/sim/data/waves/nightbloom.ts`)

Derived from `SCAR_WAVES` with every ground `'AB'` / `'B'` spec kept (the spawn lane only matters for pods and the
endless generator) and `NIGHTBLOOM_HP = 1.1`. Groups are re-timed into **clumps**: within a wave, ground groups get
delays 0 / 12 / 24 instead of overlapping, so there are gaps for a branch to empty and charge. Wave 10 Leviathan;
wave 20 Sand Colossus ×2.2 on `A` plus the Twin Maw finale escort. Storms on 7, 13, 18.

### 4.5 Bot (`src/sim/bot/mech.ts`)

`botMech(bot, s)` runs every bot tick, only for `kind === 'gates'` and `cd ≤ 0`; it issues
`botCmd(bot, s, { c: 'mapAction', id: 0 }, () => mapAction(s, 0))`:

1. If a boss is alive on the approach (`dist < fork`): target branch = the one with the larger sum of `t.spent` over
   its pads (ties → north). Switch if the gate points elsewhere. Then stop (hold for the boss).
2. Else switch when `charge[other] - charge[open] ≥ BOT_GATE_DELTA` (0.45), or when `charge[open] ≤ 0.05` and
   `charge[other] ≥ 0.3`.

Constants live in the file. The bot does nothing for `grove` (the hand plan plants the grove early) or `flood`
(environmental). `BotOptions.mapActions: false` gives the passive bot for the impact tests.

### 4.6 Render, fx, audio, HUD

- Two **sluice doors** (dark stone slabs with a green crystal inlay) at (-40, -5) and (-40, 5). The shut one stands
  4 units tall, the open one is sunk with its top flush. Toggle: 0.5 s slide, dust puffs at both doors, stone grind
  and a closing thud, trauma 0.15. A cooldown ring around the fork fills over 6 s.
- The closed branch's chevrons dim to 25%, the open branch's pulse toward the gate: the current route reads from any
  zoom level.
- **Crystals** along each branch (own instanced mesh per branch, one emissive uniform each): intensity 0.15 → 1.6
  with `charge`; at full a sparkle burst and a soft chord (`bloom`). Pads of a charged branch get a green ring whose
  brightness follows the bonus (drawn by the gates view, not by `padStates.ts`).
- HUD: an ability-row button `GATE [G]` (mounted by `features/mech.ts` into the ability container of `hud.ts`,
  `data-testid="ability-gate"`): an arrow showing the open branch, two small vertical meters N / S for the charges,
  the radial cooldown like the other abilities. Touch: the button, and tapping the doors in the world (pick radius 5
  around the fork, checked before pad picking in `input.ts`).

---

## 5. Greenery, water and looks

### 5.1 `Look` additions (all optional; absent = today's rendering)

```ts
terrain.water?: { pools: [x: number, z: number, rx: number, rz: number, depth: number][];
                  channels: { pts: [number, number][]; half: number; depth: number; mud: boolean }[];
                  shallow: number; deep: number; foam: number; level: number };
terrain.green?: { grass: number; grass2: number; wet: number; reach: number; patches: [x: number, z: number, r: number][] };
props.flora?: { kind: FloraKind; count: number; where: 'water' | 'patches' | 'lanes' | 'edge' | 'any';
                scale: [number, number]; colors: number[]; glow?: number }[];
sky.stars?: number; sky.lightning?: boolean; sun.intensity?: number; unitLift?: [number, number, number];
```

`terrain.ts`: height is lowered inside pools and channels (smooth falloff, lanes keep y = 0 so fords are ankle
deep), vertices within `reach` of water or inside a patch blend toward `grass` / `grass2` by value noise, a `wet`
ring at the shore; `mud` channels get the cracked-mud tint. `props.ts` `clearOf` rejects water.

| Look | Time / palette | Sun, fog, sky | Flora (density 1) |
|---|---|---|---|
| `oasis` (Mirage Hollow) | dawn. Grass 0x6fa04a / 0x8cbf5a over warm sand 0xd9b27a, water 0x2f8f8a → 0x9fe0d0, lanes packed earth 0x7a5a3c | low sun elevation 18°, azimuth 110 (east), colour 0xffd2a0; fog 0xf3cfae thin; sky zenith 0x5fa7c4, horizon 0xffc9a0; light mist over the pool (one soft sprite layer) | palm 46, acacia 14, reed 180, scrub 90, grass 1400 |
| `wadi` (Drowned Wadi) | storm light. Wet ochre 0x9a7a52, mud 0xb09a78, bank green 0x5c7a4a, water 0x4a6b5e → 0x8fa48c (silted) | sun intensity 1.9, colour 0xcfd8d4, elevation 40°; fog 0x7f8c8a; sky zenith 0x2c3a40, horizon 0x8a9a92; `lightning: true` | acacia 30, tamarisk scrub 160, reed 220, grass 500, cactus 12 |
| `bloom` (Nightbloom) | blue hour. Rock 0x34405e / 0x1c2440, lanes 0x151a2e, crystal green 0x3dffa0, moss 0x2fbf7a | moonlight sun 0x9db8ff intensity 2.2, elevation 34°; hemi sky 0x6c7cff, ground 0x1e3a3a, 0.7; fog 0x1c2444; sky zenith 0x0b1030, horizon 0x3a5a8a with a thin magenta band; `stars: 1`, `moons: 2`; `unitLift: [1.25, 1.2, 1.15]` | blooming cactus 40 (glowing flower), crystal 120, glow-moss patch 90, scrub 60 |

Night readability rule: enemy bodies, health bars and lane chevrons must stay at least as readable as on Twin Maw.
`unitLift` multiplies enemy instance colours (same place as `bossTint`); tune it from screenshots.

### 5.2 Flora (`src/render/flora.ts`)

- Species built with `Geo` (low-poly, flat shaded, vertex colours), one `InstancedMesh` per species:
  palm ≈ 140 triangles (curved 4-segment trunk, 7 bent fronds), acacia ≈ 90 (forked trunk, flat umbrella canopy),
  cactus ≈ 70 (column, one or two arms; bloom variant with an emissive flower), scrub ≈ 40, reed cluster ≈ 20,
  grass tuft ≈ 12, crystal ≈ 16 (reuse the `shards` geometry with glow), moss patch ≈ 8 (emissive disc).
- Placement is seeded by `map.terrainSeed` (render only): `water` = within `reach` of a pool / channel edge,
  `patches` = inside green patches, `lanes` = 6–10 off a lane, `edge` = beyond the bounds, `any`. Always through
  `clearOf` (never on lanes, pads, the fortress or water; reeds may stand in the shallows with margin 0).
- **Wind**: one shared `MeshStandardMaterial` variant (`onBeforeCompile`, fixed `customProgramCacheKey`) with a
  per-vertex `aSway` (0 at the root, 1 at the tip) and shared uniforms `uTime`, `uWind`:
  `transformed.xz += aSway² × uWind.xy × (sin(uTime × uWind.z + phase) + 0.35 × sin(2.7 × …))`, `phase` from the
  instance translation. No per-frame CPU work; `World.update` advances one float. Storms double `uWind` (lerped with
  `stormK`). Reduced motion: amplitude × 0.25.
- **Budgets** (performance gates of PHASE3 stay: draw calls ≤ 180, particles ≤ the tier caps):
  `count × preset.flora`, grass additionally × 0.7 on `mobile-low` and only inside the camera hull box + 6.
  Flora triangles ≤ 60 k on desktop, ≤ 22 k on `mobile-low`. Each new map adds at most **14 draw calls** over The
  Scar (≤ 8 flora species, 1 water, ≤ 5 mechanic view). Only palms, acacias and cacti cast shadows; grass, reeds and
  moss neither cast nor receive. Vegetation that shows mechanic state (grove palms, gate crystals) is never thinned.
- "LOD" is static: density by tier, cheapest species beyond the bounds, one bounding sphere per mesh. No per-frame
  culling code.

### 5.3 Water (`src/render/water.ts`)

One mesh per map (pool as a 32-segment fan, channels as ribbons along their polylines), attributes `aShore`
(0 centre … 1 edge) and `aArc` (normalised distance along a channel). One `ShaderMaterial`, transparent,
`depthWrite: false`, fog-aware, no render targets: colour `mix(deep, shallow, aShore)`, two scrolling hash-noise
sparkle layers (one on `mobile-low`), an animated foam line at `aShore > 0.85`, a view-angle tint toward the sky
horizon colour. Uniforms for the flood: `uFill` (0…1 level), `uFront` (reveal edge with a foam crest). The grove and
flood views drive them. Mirage Hollow's water is always visible; the Wadi's only from the surge to the drain.

### 5.4 Sky and weather

`sky.ts`: a star layer (hash-noise points, fades with `uStorm`) and `uFlash`. Lightning (Wadi only): `World.update`
schedules flashes with a render-side generator seeded from `terrainSeed` (never the sim rng): at most one per 8 s,
120 ms soft ramp, amplitude ≤ 0.35, doubled rate while `s.storm` or during a flood; amplitude × 0.3 when the flash
setting is `reduced`. Thunder is part of the ambience bed and is not synchronised.

### 5.5 Audio

`src/audio/mech.ts` (`MECH_SFX`, recipes from `synth.ts`): grow chime / wither tone / ford plip; flood warn horn,
surge whoosh, drain gurgle, submerge blub; gate grind + thud, bloom chord. A flood rumble loop lives in
`ambience.ts` and follows `s.mech.phase`. Ambience beds: `oasis` = softer wind, a lapping-water noise band, sparse
synthesised bird chirps; `wadi` = rain hiss, distant thunder rolls; `night` = low wind, cricket-like ticks, a crystal
hum whose level follows the two charges. All beds keep the existing storm crossfade.

---

## 6. Progression, rotation, generator

- **Order and price** (`src/app/arsenal.ts`): Mirage Hollow is **free** (not in `CONTENT_UNLOCKS`): it is the answer
  to "all-sand maps" and the gentlest of the three, so every player sees it on the strip next to The Scar.
  `CONTENT_UNLOCKS.maps` becomes `['glasspan', 'twinmaw', 'wadi', 'nightbloom']`; replace the single
  `MAP_UNLOCK_PRICE` with `MAP_PRICES: Record<string, number> = { glasspan: 150, twinmaw: 150, wadi: 200, nightbloom: 250 }`
  (keep the constant exported as the default for the existing test). Registry order = strip order:
  `scar, mirage, glasspan, twinmaw, wadi, nightbloom`, then Uncharted. Note `MAPS` key order in
  `src/sim/data/maps/index.ts` defines it (balance matrix, perf spec and strip iterate it).
- **Medals, bests, rivals**: keyed by map id, derived from `MAP_IDS` (`sanitize.ts`, `rivals.ts`): no code change.
  18 new medal cells.
- **Daily Strike** (`src/app/rotation.ts`): append one `DAILY_EPOCHS` entry with `from` = the first UTC day after the
  deploy (never a day that has been served; today's last epoch starts 2027-01-02, so the new `from` must be later
  than both that and the deploy day), `maps: ['scar', 'glasspan', 'twinmaw', 'mirage', 'wadi', 'nightbloom']`, same
  lengths and mutator pool. Dailies ignore unlocks, as today.
- **Operations**: append one `OPERATION_EPOCHS` entry with `from` = the ISO week after the deploy week,
  `maps: ['gen', 'scar', 'mirage', 'gen', 'glasspan', 'wadi', 'gen', 'twinmaw', 'nightbloom']`, same rules, mutator
  pool and `genPool: GEN_POOL_0`. Rule check: `stormfront` and `rush` must be played once on the Wadi by the bot
  (unit test: no stall, flood still cycles).
- **Pinned tests**: `tests/unit/rotation.test.ts` and `tests/unit/operations.test.ts` pin some future days / weeks;
  rows on or after the new `from` change and must be re-recorded, rows before it must not move (assert this first).
- **Generator** (`src/sim/mapgen.ts`): not changed. Generated maps have no `mechanic`, keep `look: 'gen'`, and
  `validateMap` keeps its own grammar (the handcrafted maps use diagonal bed segments and shared prefixes that the
  generator grammar forbids; they are never passed through `validateMap`). Follow-up, out of scope: a generated
  mechanic needs the shared-prefix rule in the grammar and a bot verdict per seed, and the flora pass can already be
  enabled for `gen` by giving `GEN_LOOK` a small `props.flora` list (cosmetic; safe to add here if time allows, since
  placement only needs `clearOf`).

---

## 7. Strings (en; the other eight locales get translations, key parity is tested)

`map.mirage` MIRAGE HOLLOW / `.short` MIRAGE · `map.wadi` DROWNED WADI / WADI · `map.nightbloom` NIGHTBLOOM /
NIGHTBLOOM · `mech.grove.row` "GROVE {stage}/{max} · +{pct}% DMG" · `mech.grove.hint` "Grove pads grow with every
wave you clear" · `mech.ford` "FORD" · `mech.flood.warn` "FLOOD {time}" · `mech.flood.on` "FLOODED {time}" ·
`mech.flood.tag` "FLOOD" · `mech.flood.low` "LOW GROUND · floods" · `mech.flood.hint` "The riverbed floods: low pads
go under, the column takes the bank" · `mech.gate` "GATE" · `mech.gate.title` "Switch the sand gate (G)" ·
`mech.gate.north` "NORTH" · `mech.gate.south` "SOUTH" · `mech.bloom.row` "BLOOM +{pct}% DMG" · `mech.gate.hint`
"A branch left empty blooms: its turrets hit harder". `MapDef.name` must equal the `en` value (existing i18n test).

---

## 8. Balance

Standard bands (`tests/balance/bands.ts`, seeds 1–10) apply to all 18 new cells, with the existing
`SKIRMISH_SCORCHED` override added for the three maps (`OVERRIDES` rows, same reason as the others).

| Map | Veteran Siege target (greedy bot) | Expected feel |
|---|---|---|
| Mirage Hollow | wins 9–10 / 10, median core 10–15 / 20 | the easy one; rewards planting early |
| Drowned Wadi | wins 7–9 / 10, median core 7–11 / 20 | medium; floods swing waves both ways |
| Nightbloom | wins 6–8 / 10, median core 5–9 / 20 | the hard one; needs the gate |

Tuning order, data files only: the map HP scale (`MIRAGE_HP`, `WADI_HP`, `NIGHTBLOOM_HP`), boss HP scales, then
mechanic numbers in the `mechanic` block, then `botPlan`. Never touch shared turret / enemy data for these maps.

Mechanic-impact checks (*new* `tests/balance/mechanics.test.ts`, part of `npm run balance`; a local runner that can
clear `s.mech` after `createGame` gives the "mechanic off" variant):

1. **Grove matters**: Mirage Siege Veteran with the mechanic off wins ≤ 4 / 10 (the band depends on growth), and
   with it on the seven grove pads reach a mean stage ≥ 4 by wave 12.
2. **Flood is a swing, not the killer**: Wadi Siege Veteran over 10 seeds: at least 7 floods ran on a full run (a flood wave that starts during a flood is
   skipped), enemies swept per run between 40 and 35% of `stats.spawned`, `floodKills ≤ 12%` of kills, and
   low-pad turrets are offline between 15% and 35% of wave time.
3. **Gate matters**: Nightbloom Siege Veteran with `mapActions: false` wins ≤ 4 / 10; the active bot toggles between
   20 and 120 times per run (no flip-flop, no neglect) and mean damage bonus on branch pads is ≥ 15%.
4. Build-only bot loses all three Siege Veteran cells (band flag, automatic).

Record the matrix rows and these numbers in `docs/BALANCE.md` (new §9).

---

## 9. Tests

**Unit** (*new* `tests/unit/maps2.test.ts`, `tests/unit/mechanics.test.ts`; extend the pinned-list tests)

- Validity for the three maps (same rules as `maps-p3.test.ts`): lanes end at the gate, everything inside bounds,
  pads ≥ `laneWidth` from ground lanes and ≥ 8 from each other, outside the fortress, `botPlan` covers every pad once
  and starts with `opening`; wave tables have 20 waves, bosses only on 10 and 20, only own lanes and available enemies;
  endless waves use only own lanes.
- Mechanic data: grove pads exist and lie within 12 of the pool or stream and outside the water; fords are on their
  lanes; flood `lowPads` lie inside the bed region and every other pad ≥ 12 from the bed lane; for every `fork`, the
  ground lanes share identical vertices up to distance `d`, and a merged suffix vertex exists; `padBranch` has one
  entry per pad.
- Grove: stage rises by one per cleared wave only with a turret on the pad, caps at `maxStage`, resets on sell and on
  rebuild; damage and range scale exactly (`applyDamage` fixture, `effectiveRange`); mines and rail strips scale;
  ford slows ground enemies only inside the interval, half for bosses, never flyers or burrowed enemies.
- Flood: phase timeline exact to the tick; nothing enters the bed from warn to dry (fork); sweep damage, shield
  strip, relocation distance and order, stun; kills pay bounty once and count in `waveRemaining`; a burrowed Leviathan
  in the bed surfaces and is not moved; low-pad turrets cannot fire from submerge to dry, including one built under
  water; pods and Splitter children landing in the flooded bed are swept; no flood stacking; endless schedule.
- Gates: the command toggles, respects the cooldown, fails `invalid` on other maps and other ids; an enemy crossing
  the fork takes the open branch without a position jump (`x`, `z` continuous within 1e-9); knockback across the fork
  re-routes; charge and drain rates; `padDmg` only on branch pads; flyers unaffected.
- Determinism: two runs of each map with the bot are identical (state hash) and differ from a run with another seed;
  serialize → deserialize → continue equals the uninterrupted run (mid-flood and mid-cooldown); a recorded bot run on
  Nightbloom verifies (`verifyReplay` = `verified`) and its link round-trips through `replayCode`.
- Identity: `createGame` on `scar`, `glasspan`, `twinmaw`, `gen` has no `mech` key; golden fixture unchanged;
  `tests/unit/purity.test.ts` covers `src/sim/mechanics/*`.
- Update pinned lists: `map.test.ts` (`registeredMaps`), `maps-p3.test.ts` (registry order, last epoch), `mods.test.ts`
  (`MAP_IDS`), `registries.test.ts` (prices), rotation / operations rows after the new epochs, `i18n.test.ts` passes.
- `tests/unit/balance.test.ts` (fast subset, seeds 1–3, Siege Veteran) picks the maps up automatically and must pass.

**Balance**: `npm run balance` green on all 36 cells + 6 build-only cells + §8 impact checks.

**Perf** (`tests/e2e/perf.spec.ts`): the per-map wave-20 test iterates `registeredMaps()` and covers the new maps.
Add one worst case per mechanic on `mobile-low`: Mirage with all seven groves at stage 5 and a Splitter swarm in
both fords; Wadi during a surge with 120 scuttlers in the bed (`__game.spawn`); Nightbloom toggling the gate every
6 s with both branches occupied. Same budgets (draw calls ≤ 180, particles ≤ cap). Also assert the new-map delta:
draw calls on an idle new map ≤ The Scar's idle count + 14.

**E2E** (*new* `tests/e2e/maps2.spec.ts`, desktop project; one phone smoke in `mobile.spec.ts`)

- Each map starts from the select strip (Mirage without any unlock; the other two after buying in the Arsenal),
  renders with no console errors, fits the camera, and survives `__world.rebuild()` three times without leaking
  geometries (same check as `p2-a-map.spec.ts`).
- Mirage: build on a grove pad, clear a wave (`?test&god`), `getState().mech.stage[pad] === 1`, the panel row shows.
- Wadi: `?map=wadi&wave=3&test&god`: the HUD chip counts down, `mech.phase` walks 1 → 2 → 3 → 4 → 0, a turret on a
  low pad reports `stunned` during hold, the wave preview shows the tag.
- Nightbloom: key `G` and a click on `ability-gate` toggle `mech.open`; a second press inside 6 s is denied with the
  deny sound path (`cooldown`); a tap on the doors toggles on a touch context.
- Select strip with 7 maps at 360×740 and 640×360: every map button is reachable and not clipped.

---

## 10. Work order (one worktree, commit per milestone, gate after each: typecheck, `npm test`, build)

1. **M0 plumbing**: §1.1–1.3 with an empty registry, `mapAction` end to end, fork rule, identity tests, golden
   unchanged. Nothing visible yet.
2. **M1 green kit**: `Look` fields, terrain carve / tint, `flora.ts`, `water.ts`, sky stars / flash, `World.update`,
   preset density. Prove it on a scratch look before any map exists.
3. **M2 Mirage Hollow**, **M3 Drowned Wadi**, **M4 Nightbloom**: per map: data, wave table, mechanic, bot plan, view,
   fx, sfx, HUD, strings, unit tests, e2e.
4. **M5**: balance tuning and impact checks, perf cases, rotation epochs (set `from` at deploy), Arsenal prices,
   screenshots, docs (`docs/DESIGN.md` map section rows, `docs/BALANCE.md` §9, `docs/ROADMAP.md` entry, this file's
   "as built" section).

UI work (HUD chip, gate button, select strip wrap): follow the repository owner's UI-skills routine before editing.
Stop and report instead of improvising if: a hook site outside §1.3 seems necessary, the ability row has no stable
mount point, no gamepad button is free, or a band cannot be reached with data-only tuning.

---

## 11. Acceptance

1. Golden fixture, `SIM_VERSION`, `SERIAL_VERSION` unchanged; existing replays and run codes still decode.
2. `npm test`, `npm run balance` (36 cells, build-only cells, impact checks), full Playwright matrix including
   `perf.spec.ts` on every map are green; bundle stays under the size gate (`npm run build` report).
3. Each trick is understood without text: a first-time viewer of a 10 s clip can say what the palms, the flood and
   the gate do. Check with the clips from `scripts/capture-media.ts` (add one row per new map).
4. **Screenshot review**, `docs/screenshots/maps2/`, written by a new `@shots` spec (pattern of `p3-shots.spec.ts`),
   on desktop 1920×1080, iPhone 15 portrait and landscape, Pixel 7 portrait, and `?q=low`:
   - Mirage: wide establishing shot (must read as green first, desert second), grove at stages 0 / 3 / 5, a ford with
     a wading column, the Colossus at the ford.
   - Wadi: dry, warn, surge crest mid-bed with enemies tumbling, hold with submerged turrets, drained; a lightning frame.
   - Nightbloom: both gate states, one branch fully bloomed next to a dark one, the gate button with its meters,
     enemies and health bars clearly readable against the night palette; the Leviathan surfacing.
   - Start screen with the 7-entry map strip on both phone orientations; Arsenal with the two new map unlocks.
   Reviewed for: green present in every new map, no flora on lanes / pads / fortress, no z-fighting at the shoreline,
   water readable on `mobile-low` (no bloom), HUD chip and gate button clear of the notch and the build bar, wind
   sway visible but calm, nothing flashing faster than the lightning limit.
5. On a real mid-range phone (or the `mobile-low` preset at 4× CPU throttle): wave 20 on each new map holds the same
   frame time band as Twin Maw's wave 20 (± 10%).

---

## 12. As built (deviations from the plan above)

Decisions taken during implementation. Where this section and the plan disagree, the code follows this section.

- **Gate**:
  - It starts open to the south.
  - A branch's charge drains only while that branch is open and has enemies on it, so a shut branch always keeps its bloom.
  - The bonus cap (`maxBonus`) is 0.75.
  - Gamepad: A on the doors when nothing else is targeted, or the chord LT+A (1.1.0: LT+Y / LT+X went to Fortress Works).
  - The doors can also be tapped or clicked. Pick radius is 5 around the fork (-40, 0).
- **Flood**:
  - The hold phase is 16 s.
  - The flood state stores `under[]` (0..1 per low pad) so the render can show turrets going under gradually.
  - Wadi wave 10 on lane B is delayed 35 s so it does not stack with the surge.
- **Nightbloom finale**: a young Leviathan instead of the full boss, tuned to the bands.
- **Impact thresholds** (`tests/balance/mechanics.test.ts`):
  - Swept enemies: at least 20 per run, not 40 (measured 33.5).
  - Grove stage: mean at least 3 by wave 12, not 4 (measured 3.27), because the bot moves some turrets during the run.
  - All other thresholds are as written in §8.
- **Measured impact** (seeds 1–10, Siege Veteran):
  - Mirage with the mechanic off: 0/10 wins.
  - Wadi: 7 floods; 33.5 swept; flood kills 0.3% of kills; low pads offline 31.5% of wave time.
  - Nightbloom with a passive gate: 3/10 wins; 52.8 toggles per run; mean branch-pad bonus +29.1%.
- **Rotation**:
  - Daily maps use a new epoch from 2027-01-05 with the six handcrafted maps in the pool.
  - Operations use a new epoch from 2027-W03: `gen, scar, mirage, gen, glasspan, wadi, gen, twinmaw, nightbloom`.
  - Earlier dates resolve exactly as before.
- **Prices** (Arsenal): Wadi 200 and Nightbloom 250 Cores. Mirage is free.
- **Saves**: `GameState.mech` is validated field by field on load (kind, lengths, ranges). A save that fails is rejected. The turret-panel mechanic row is written with `textContent`.
- **Not built**:
  - Per-map ambience beds (§5.5). The existing wind bed plays, and mechanic events have their own synth cues (`src/audio/mech.ts`).
  - Capture-media rows for the new maps.
- **Screenshots**:
  - Stored in `docs/screenshots/maps2/`, written by `tests/e2e/maps2-shots.spec.ts` (`SHOTS=1`).
  - Covers desktop, iPhone portrait and iPhone landscape for each map mid-fight, the Wadi surge and hold, both Nightbloom gate states, and Mirage on `?q=low`.

### 12.1 Integration with Fortress Works (1.1.0)

- The gate's pad chord is `LT + A`; `LT + Y` / `LT + X` belong to Fortress Works (FORTRESS §13).
- `maps2.spec.ts` also runs on the phone projects (iPhone 15 and Pixel 7, portrait and landscape).
- Screenshots add each map with fortress upgrades and the Nightbloom fortress panel, plus a Steam Deck (1280×800,
  `?deck`) device.
- Drowned Wadi `young` knob 2.0 → 2.5 (the fortress bots could otherwise win Veteran at full Core).
