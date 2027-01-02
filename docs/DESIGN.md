# SUNSCAR — Design Document

Working title: **SUNSCAR**. A 3D fortress/tower defense game for the browser. Original desert-planet sci-fi setting.
No lore, no story text, no tutorial. Press START, fight.

**Design pillar, in priority order:** (1) shooting and destroying feels visceral, (2) every decision is fast and readable,
(3) strategy is deep enough to replay. When two goals conflict, the lower number wins.

All numbers here are the specification for M1–M4. M5 may retune values in the data tables (`src/sim/data/*`), never the formulas.

---

## 1. Research summary and what we take from it

| Finding | Source | Decision |
|---|---|---|
| Nijman's "Art of Screenshake": a dull shooter becomes good through ~30 small tweaks — lower time-to-kill, higher rate of fire, bigger bullets, muzzle flash, impact effects, hit reactions, camera lerp/kick, screenshake, knockback, hit pause, recoil, permanence (corpses/shells), bass-heavy sound | Vlambeer talk, fan recreation breakdown, Gamedeveloper write-up | Section 10 is that checklist translated to a TD. Turrets recoil, projectiles are oversized and bright, enemies flash/knock back, scorch decals and wreckage persist |
| Camera shake should use accumulated **trauma** (0..1) that decays linearly; visible shake = trauma² (or ³); offsets from smooth noise, not white random; rotational shake reads better than translational in 3D | Eiserloh GDC 2016 "Juicing Your Cameras With Math" (via secondary implementations: Bevy example, Godot/Unity ports) | Section 10.1 |
| Hit-stop: 2–3 frames for light hits, 8–12 frames for heavy, 12–20 for finishers; over 20 frames reads as a bug. Freezing everything incl. UI/audio feels wrong | Practitioner articles, Smash hitlag data | Hit-stop freezes the **sim only**; particles, shake, audio and UI keep running. 35–180 ms, reserved for rare events (Section 10.2) |
| Repetition fatigue: vary pitch ±5% for gunshots (wider ranges sound wrong for guns, fine for impacts), layer sounds in phases (click / body / tail), cap overlapping voices for automatic fire | Game-audio articles and forum practice | Section 11: per-sound pitch jitter, 2–3 layers, voice caps and minimum re-trigger intervals |
| TD needs both *strategy* and *mayhem* and must pick a focus; towers must differ by how position changes their value; upgrade paths on one tower are a major draw | Siege of Centauri dev journal, TD design guides, Bloons analysis | Focus = mayhem. 6 towers with non-overlapping roles; 3 linear tiers + a 2-way final branch |
| Kingdom Rush pays bonus gold and reduces spell cooldowns for calling a wave early | KR guides | Adopted exactly (Section 7). **No interest mechanic** — interest rewards hoarding and passivity, the opposite of catharsis |
| X-Morph: Defense (TD + shooter): action time is scarce, redundant options hurt, one resource, instant placement, no build timers, bold silhouettes at gameplay zoom | Gamedeveloper postmortem | One resource, instant build/sell, no build timers, 6 towers only, enemies colour-coded against sand |

**Direct player weapon: YES.** A pure TD leaves the player watching during waves. We add three low-management actions:
the **Bastion Cannon** (click any ground to fire, always available), **Orbital Lance** (big cooldown nuke) and **Overcharge**
(all turrets double fire rate). The cannon is deliberately weak per shot (about one L1 turret of DPS) so it supplements
rather than replaces building, but it is where the strongest per-click feedback lives.

Caveat: the trauma² formula and the Vlambeer tweak list were confirmed through secondary sources, not the original talks.
Bloons/Defense Grid economy specifics were not found by search; the economy below is our own design.

---

## 2. Core loop

1. START → 10 s countdown with 250 Solite. Place turrets on pads.
2. Wave spawns. Turrets fire automatically; the player fires the Bastion Cannon, casts abilities, builds and upgrades mid-fight (no pause needed, building is instant).
3. Kills pay Solite. Clearing a wave pays a bonus. The next-wave timer starts; calling early pays extra.
4. Every 10th wave is a Leviathan boss wave. Wave 20 cleared = victory screen → optional endless mode.
5. Core integrity reaches 0 → defeat screen with stats → RETRY (one click, no menu detour).

Session target: 20 waves in 18–25 minutes at 1x speed.

---

## 3. Map — "The Scar"

**Decision: fixed lanes, not open mazing.** Rationale: (a) authored lanes give authored kill zones, which is where
spectacle concentrates; (b) pathing becomes polyline arc-length math — trivially deterministic and unit-testable, no A*;
(c) mazing is a puzzle-first mechanic that competes with the mayhem pillar.

**Decision: 22 fixed build pads, not free placement.** Rationale: each pad has a distinct value (lane coverage, dual-lane
reach, boss stun exposure), so choosing *where* is meaningful without collision/validity UI; pads are big click targets;
tests can address pads by id.

Coordinates: world units (u) ≈ metres, ground plane XZ, +Y up. Play area x ∈ [-64, 64], z ∈ [-44, 44]. Sim is 2D (XZ);
altitude is visual only, and all range/splash checks use XZ distance.

### 3.1 Lanes (polylines, XZ)

| Lane | Waypoints | Length |
|---|---|---|
| `A` (north ground) | (-60,-28) (-36,-28) (-36,-8) (-14,-8) (-14,-24) (8,-24) (8,0) (22,0) (22,14) (36,14) (36,0) (46,0) | 194 |
| `B` (south ground) | (-60,26) (-40,26) (-40,10) (-20,10) (-20,24) (-2,24) (-2,0) (8,0) (22,0) (22,14) (36,14) (36,0) (46,0) | 188 |
| `N` (north air) | (-64,-18) (46,0) | ≈111.5 |
| `S` (south air) | (-64,18) (46,0) | ≈111.5 |

A and B merge at (8,0) and share the last 66 u (the "throat", an S-bend in front of the gate). Lane visual width 5 u.
Each enemy has a fixed lateral offset (ground ±1.6 u, air ±3 u, seeded) applied along the segment normal, so groups spread out.

### 3.2 Fortress

Gate at (46,0) (lane end). Core at (52,0). Footprint x 46..62, z -10..10. Bastion Cannon muzzle at (50, 14, 0) (x,y,z).

### 3.3 Build pads (id: x,z)

```
0:(-46,-22)  1:(-42,-14)  2:(-25,-15)  3:(-25,-2)   4:(-8,-16)   5:(-3,-30)
6:(14,-14)   7:(2,-8)     8:(-46,18)   9:(-30,17)  10:(-30,4)   11:(-11,17)
12:(-10,30) 13:(-9,4)    14:(4,10)    15:(15,7)    16:(15,-7)   17:(29,6)
18:(29,21)  19:(16,20)   20:(43,8)    21:(41,-7)
```

Invariants (unit-tested): every pad is 5.5–9 u from the nearest ground-lane segment; pads are ≥ 6 u apart.
Notable pads: 3 and 10 reach both lanes; 7, 13, 14 cover the merge; 17 sits inside the throat S-bend (best pad on the map).

### 3.4 Sandstorm

Waves flagged `storm` (7, 13, 18): all turret ranges ×0.85 for the whole wave; fog thickens, wind audio rises. Telegraphed
in the next-wave preview with a storm icon. On Twin Maw (`storm: 'alternate'`) each storm sweeps one flank, alternating,
and only turrets on that flank's pads (nearest ground lane) lose range (P3-F); the other flank fights at full range.

### 3.5 Green maps with a trick (MAPS2)

Three further maps, each with one map mechanic (`MapDef.mechanic`, pure sim in `src/sim/mechanics/`; full spec in
`docs/tech/MAPS2.md`). All are green oases: instanced palms, acacia, cacti, scrub, reeds and grass that sway in one
shared wind shader, plus shaded water.

- **Mirage Hollow** (`mirage`, the easy one): seven grove pads. A turret on one grows one stage (0 to 5) per cleared
  wave, adding damage and range, and palms grow around it. Selling it or moving it resets the growth. Fords slow ground
  enemies that wade through them.
- **Drowned Wadi** (`wadi`, medium): flood waves (flagged FLOOD in the wave preview) run warn, surge, hold and drain.
  Low pads go under water, and their turrets stop firing until the water drains. The surge sweeps small enemies
  downstream, and traffic shifts to the bank road.
- **Nightbloom** (`nightbloom`, the hard one): a sand gate at the fork sends ground traffic north or south. Toggle it
  with G, the GATE button, a tap or click on the doors, or LT+A on a gamepad (LT+Y is the Fortress Works panel). It has a cooldown. The branch with no
  traffic blooms and charges a damage bonus for its pads (at most +75%), which drains while enemies walk that branch.

---

## 4. Turrets

Six types, one job each. Levels 1–3 are linear; level 4 is a choice of branch A or B (irreversible except by selling).
`rate` = shots/s. `AP` = armor pierce fraction. Costs in Solite. Sell refund = 70% of total spent on that turret, floored.

### 4.1 Stat tables

**Pulse Cannon** (key 1) — cheap rapid hitscan, ground + air. Weak vs armor.

| Lvl | Cost | Dmg | Rate | Range | Notes |
|---|---|---|---|---|---|
| 1 | 100 | 8 | 4.0 | 14 | |
| 2 | 80 | 12 | 5.0 | 15 | |
| 3 | 140 | 18 | 6.0 | 16 | |
| 4A Gatling | 260 | 14 | 12.0 | 16 | spin-up: rate ×0.5 rising linearly to ×1 over 1.5 s of continuous fire; resets after 1 s idle |
| 4B Sabot | 260 | 60 | 2.5 | 19 | AP 0.6 |

**Mortar** (key 2) — arcing AoE shell, ground only, knockback. Min range 6.

| Lvl | Cost | Dmg | Rate | Range | Splash r | Knockback | Notes |
|---|---|---|---|---|---|---|---|
| 1 | 160 | 40 | 0.50 | 24 | 4.0 | 1.5 | flight time 0.9 s, aims at target's predicted position |
| 2 | 130 | 65 | 0.55 | 26 | 4.5 | 1.5 | |
| 3 | 220 | 100 | 0.60 | 28 | 5.0 | 2.0 | |
| 4A Cluster | 380 | 45 ×5 | 0.60 | 28 | 3.0 each | 1.0 | 5 bomblets land at seeded-random points within 5 u of the aim point |
| 4B Quake | 380 | 260 | 0.35 | 30 | 6.5 | 3.0 | stuns 0.8 s |

**Arc Coil** (key 3) — chain lightning, shield stripper, ground + air. `shieldMult` 3.

| Lvl | Cost | Dmg | Rate | Range | Chain targets | Notes |
|---|---|---|---|---|---|---|
| 1 | 180 | 14 | 1.6 | 11 | 3 | each jump ×0.8 damage, jump range 6 u |
| 2 | 150 | 20 | 1.8 | 12 | 4 | |
| 3 | 240 | 28 | 2.0 | 13 | 5 | |
| 4A Storm | 400 | 28 | 2.2 | 13 | 9 | no falloff per jump |
| 4B Overload | 400 | 34 | 2.0 | 13 | 5 | enemies killed by this turret explode: 30% of their max HP (cap 400) in r 4, AP 0, chains to other Overload kills |

**Sun Lance** (key 4) — long-range rail beam, AP 1.0, pierces every enemy within 1.5 u of the beam line out to full range. Default target mode `strongest`.

| Lvl | Cost | Dmg | Rate | Range | Notes |
|---|---|---|---|---|---|
| 1 | 240 | 140 | 0.40 | 26 | |
| 2 | 200 | 240 | 0.45 | 29 | |
| 3 | 320 | 400 | 0.50 | 32 | |
| 4A Annihilator | 520 | 1100 | 0.30 | 34 | |
| 4B Prism | 520 | 70 | 5.0 | 30 | single target, no pierce; +8% damage per consecutive hit on the same target, max +120%; resets on target change |

**Flak Battery** (key 5) — anti-air specialist; `airMult` 2.5; targets flyers first, ground only if no flyer is in range. Homing shells, speed 60 u/s.

| Lvl | Cost | Dmg | Rate | Range | Splash r | Notes |
|---|---|---|---|---|---|---|
| 1 | 140 | 10 | 3.0 | 18 | 2.5 | |
| 2 | 110 | 15 | 3.5 | 20 | 2.8 | |
| 3 | 190 | 22 | 4.0 | 22 | 3.2 | |
| 4A Skyshredder | 340 | 22 | 7.0 | 26 | 3.2 | airMult 3.0 |
| 4B Seeker Pods | 340 | 55 ×4 | 0.8 | 24 | 3.0 | 4 missiles per salvo, each picks a distinct target when available |

**Stasis Emitter** (key 6) — aura, no damage. Slows do not stack (strongest wins). Bosses take half slow.

| Lvl | Cost | Slow | Range | Notes |
|---|---|---|---|---|
| 1 | 120 | 30% | 9 | |
| 2 | 100 | 40% | 10 | |
| 3 | 160 | 50% | 11 | |
| 4A Cryo Lock | 300 | 50% | 11 | every 6 s, stuns all enemies in range 1.2 s (bosses 0.3 s) |
| 4B Resonance | 300 | 50% | 12 | enemies in the field take +30% damage (does not stack) |

**Rail Driver** (key 7, phase 3, Arsenal unlock 200 Cores) — slow ground-only hitscan line from the turret through its
target out to full range; pierces the nearest `pierce` ground enemies within 1.3 u of the line (flyers ignored). Value
depends on pad alignment with straight lane segments. Default target mode `first`. Data: `src/sim/data/turrets/rail.ts`.

| Lvl | Cost | Dmg | Rate | Range | Pierce | AP | Notes |
|---|---|---|---|---|---|---|---|
| 1 | 220 | 85 | 0.35 | 30 | 4 | 0.5 | |
| 2 | 180 | 140 | 0.38 | 32 | 5 | 0.5 | |
| 3 | 280 | 220 | 0.40 | 34 | 6 | 0.6 | |
| 4A Skewer | 460 | 340 | 0.42 | 38 | 14 | 1.0 | |
| 4B Shockline | 460 | 210 | 0.40 | 34 | 7 | 0.6 | leaves a burning strip along the shot line for 3 s: 48 dps (ticks every 0.25 s) to ground enemies within 1.6 u |

**Mine Layer** (key 8, phase 3, Arsenal unlock 200 Cores) — never fires. After 1 s with no ground target in range it
lobs a mine onto a lane point in range every `seed` seconds (0.5 s arm time, farthest-from-other-mines of 4 seeded
candidates), up to `cap` live mines. A mine detonates when a ground enemy's edge comes within `trigger`; every armed
mine within `chain r` of a blast goes off 0.12 s later with damage × (1 + `bonus` × link depth, max 4 links). Selling
the layer sets its mines off. Data: `src/sim/data/turrets/mine.ts`.

| Lvl | Cost | Dmg | Splash r | Range | Cap | Seed s | Trigger | Chain r | Bonus | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 150 | 60 | 3.0 | 14 | 4 | 0.8 | 1.6 | 5.0 | 0.25 | |
| 2 | 120 | 90 | 3.2 | 15 | 5 | 0.7 | 1.6 | 5.0 | 0.25 | |
| 3 | 200 | 130 | 3.4 | 16 | 6 | 0.6 | 1.6 | 5.5 | 0.30 | |
| 4A Cluster Field | 360 | 75 | 2.6 | 17 | 14 | 0.3 | 1.4 | 4.5 | 0.35 | more, smaller mines |
| 4B Tremor Charge | 360 | 220 | 4.2 | 16 | 5 | 0.7 | 1.8 | 6.0 | 0.30 | a burrowed boss trips the mine; each blast forces a burrowed boss within 9 u to surface (`forceSurface`) before the damage lands |

Synergies by construction: Stasis + Mortar (clumping + longer in splash), Arc strips shields for Pulse, Lance + Sabot
answer armor, Resonance multiplies everything, Overload chain-reacts through swarms.

### 4.2 Targeting

Modes: `first` (least distance remaining to gate), `last`, `strongest` (highest hp+shield), `weakest`, `closest`.
Ties → lowest enemy id. Burrowed bosses and dead enemies are never targetable. Mortar ignores flyers and anything closer than min range.

### 4.3 Damage formula (single source of truth)

```
d = base × (target.flying ? airMult : 1) × (target.resonance ? 1.3 : 1) × splashFalloff
if target.shield > 0:
    s = d × shieldMult
    if s < target.shield: target.shield -= s; return            // no HP damage
    d = (s - target.shield) / shieldMult; target.shield = 0     // emit shieldBreak, stagger 0.4 s
if d > 0: target.hp -= max(1, d - target.armor × (1 - AP))
```

Defaults: `airMult` 1, `shieldMult` 1, `AP` 0. Splash falloff: 1.0 inside half radius, then linear to 0.5 at the edge.
Any damage resets the target's shield-regen timer. **Overkill** = killing blow's HP damage ≥ 50% of target max HP.

---

## 5. Enemies

Dark chitin/metal bodies (#2b1d24) with hot red emissive seams (#ff2e4d) so they read instantly against sand.

| Id | Role | HP | Shield | Armor | Speed | Mass | Bounty | Leak dmg | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `scuttler` | swarm | 14 | 0 | 0 | 7.5 | 0.5 | 3 | 1 | tiny, comes in dozens |
| `raider` | grunt | 40 | 0 | 0 | 4.5 | 1 | 7 | 1 | |
| `shieldbearer` | shielded | 60 | 50 | 0 | 4.0 | 1.2 | 14 | 1 | hex shield flickers when hit, shatters on break |
| `crawler` | armored | 260 | 0 | 8 | 2.6 | 3 | 26 | 2 | low segmented crawler |
| `flitwing` | flyer | 50 | 0 | 0 | 8.0 | – | 12 | 1 | flapping-wing craft, air lane, immune to knockback |
| `gunship` | heavy flyer | 320 | 0 | 4 | 4.5 | – | 40 | 3 | |
| `walker` | elite | 900 | 0 | 14 | 2.0 | 8 | 80 | 5 | tall mech, big death explosion |
| `leviathan` | boss | 5000 | 0 | 6 | 1.6 / 3.2 | ∞ | 500 | 12 | colossal sand worm, see 5.1 |

Rules:
- HP and shield scale per wave: `hpMult(w) = 1 + 0.12(w-1) + 0.006(w-1)²` for w ≤ 20; `hpMult(20) × 1.10^(w-20)` after. Armor, speed, bounty never scale.
- Shield regen: after 3 s without damage, +20% of max shield per second.
- Knockback moves an enemy back along its lane by `knockback / mass` (never below distance 0). Flyers and bosses are immune.
- Slow: `speed × (1 - slow)`. Stun/stagger: speed 0. Statuses are timers on the enemy.
- Reaching the lane end: core integrity −leak dmg, enemy removed, no bounty.

### 5.1 Leviathan (boss and hazard)

Follows a ground lane like any enemy but alternates two states:
- **Burrowed** (6 s): speed 3.2, untargetable, immune to all damage. Visible as a moving sand ripple + dust plume, with sub-bass rumble.
- **Surfaced** (10 s): speed 1.6, targetable. On each surfacing: shockwave **stuns all turrets within 12 u for 2.5 s**.

Spawns burrowed. Body = head + 14 segments trailing 2.2 u apart along the lane (visual only; the hitbox is the head, radius 3).
Takes half slow, 0.3 s max from stuns. Wave 20's "Elder" has HP ×1.6. Leak = −12 core integrity and the worm is removed.

### 5.2 Sand Colossus (finale boss of Glasspan and Twin Maw, P3-E)

A four-legged walker-fortress (`colossus`: HP 2100, armour 8, speed 1.35, bounty 600, leak 14) on wave 20 of Glasspan
(HP ×1.6 on top of the map scale) and Twin Maw (×2.85, west flank). It never burrows, so it plays opposite to the
Leviathan: always visible, a damage race.
- **Three armour plates** (front, left flank, right flank), each with 26% of the colossus' max HP, break in order. While
  any plate stands, a hit goes to the current plate (after armour) and only 12% of it reaches the core. Each break
  staggers it (0.3 s, the boss cap), freezes the game for a beat, blows the slab off with debris and a screen kick and
  calls out `PLATE n/3 DOWN`; the third calls out `CORE EXPOSED` and the core glows white-hot. The HP bar counts
  plates and core together.
- **Scuttler pods**: first volley after 7 s, then every 10 s, two pods (over the map's ground lanes, its own lane first)
  of four scuttlers, landing 1.4 s later 30–60% of the way ahead on the lane. They count toward the colossus' wave; a
  colossus that dies with pods in the air takes them with it.
- Half slow, 0.3 s max from stuns, knockback immune (like every boss).
- Death: long freeze and slow motion, explosions chain across hull and legs, the knees blow, the keep collapses onto
  the sand (shockwave, dust wall), then the core goes up in a white pillar; the victory screen waits for the collapse.
  Music adds a war-tom march and a minor-second groan while it walks, with arrival and fall stingers.

---

## 6. Waves

Ground group lanes: `A`, `B`, or `AB` (alternate A,B per spawn). Air: `N`, `S`, `NS`. Format: `type×count @interval +startDelay lane`.
Enemies in a wave carry its wave number for HP scaling and clear detection.

| W | Groups | Σ bounty |
|---|---|---|
| 1 | raider×10 @1.2 A | 70 |
| 2 | raider×8 @1.2 A · raider×8 @1.2 B | 112 |
| 3 | scuttler×24 @0.35 AB · raider×6 @1.0 +6 A | 114 |
| 4 | shieldbearer×6 @1.5 A · raider×10 @1.0 B | 154 |
| 5 | flitwing×8 @0.8 N · raider×12 @0.9 AB · scuttler×20 @0.3 +5 AB | 240 |
| 6 | crawler×4 @3.0 A · shieldbearer×10 @1.2 B | 244 |
| 7 (storm) | scuttler×40 @0.25 AB · flitwing×10 @0.7 +4 S · crawler×4 @3.0 +6 B | 344 |
| 8 | shieldbearer×12 @1.0 AB · crawler×6 @2.5 AB · flitwing×12 @0.6 +5 NS | 468 |
| 9 | walker×1 A · raider×16 @0.8 AB · scuttler×30 @0.25 +8 AB | 282 |
| 10 | **leviathan×1 A** · scuttler×30 @0.3 +5 B · shieldbearer×8 @1.2 +10 B | 702 |
| 11 | gunship×3 @3.0 N · flitwing×14 @0.6 S · crawler×8 @2.0 AB | 496 |
| 12 | walker×2 @0 AB · shieldbearer×16 @0.9 AB · scuttler×40 @0.2 +8 AB | 504 |
| 13 (storm) | scuttler×60 @0.18 AB · flitwing×20 @0.5 NS · raider×20 @0.6 +6 AB | 560 |
| 14 | crawler×12 @1.8 AB · gunship×4 @2.5 NS · shieldbearer×12 @0.9 +6 AB | 640 |
| 15 | walker×4 @5.0 AB · shieldbearer×24 @0.7 AB · gunship×6 @2.5 +8 NS | 896 |
| 16 | scuttler×80 @0.15 AB · crawler×16 @1.5 AB · flitwing×16 @0.5 +6 NS | 848 |
| 17 | walker×6 @4.0 AB · gunship×8 @2.0 NS · raider×30 @0.4 +5 AB | 1010 |
| 18 (storm) | shieldbearer×30 @0.6 AB · crawler×20 @1.3 AB · flitwing×24 @0.4 +6 NS | 1228 |
| 19 | walker×8 @3.5 AB · gunship×10 @1.8 NS · scuttler×100 @0.12 +4 AB | 1340 |
| 20 | **leviathan(elder)×1 A** · **leviathan×1 +20 B** · walker×6 @4.0 +5 AB · shieldbearer×40 @0.6 +10 AB · gunship×12 @1.5 +15 NS · scuttler×80 @0.2 +30 AB | 2760 |

**Phase 3 insertions (P3-F, from the P3-C proposal; the golden fixture was re-recorded for them).** Added to the rows
above (HP ×1.25 on 16, 18, 19 like their wave): W6 splitter×4 @1.6 +8 A · W8 burrower×3 @2.0 +4 B · W10 jammer×2
@4.0 +13 AB · W12 bulwark×1 +14 A · W14 splitter×8 @1.2 +10 AB · W16 burrower×6 @1.6 +8 AB, jammer×3 @3.0 +12 AB ·
W18 bulwark×2 AB, jammer×4 @0.8 +2 AB, shieldbearers now +4 · W19 splitter×10 @1.0 +6 AB, burrower×6 @1.5 +10 AB.
Glasspan and Twin Maw tables: `src/sim/data/waves/glasspan.ts`, `twinmaw.ts`.

**Endless (w > 20):** generated from the seeded RNG. `budget(w) = 1340 × 1.15^(w-20)` bounty points. Repeatedly pick a
type (weights: scuttler 3, raider 2, shieldbearer 3, crawler 3, flitwing 2, gunship 2, walker 2) and add a group of
`clamp(round(budgetShare / bounty), 1, 120)` where `budgetShare` = 20–35% of the remaining budget, until < 5% remains.
Interval = `clamp(12 / count, 0.1, 3)`. Every 5th wave adds one leviathan per ground lane. Every 6th wave is a storm.

**Telegraphing:** the HUD shows next-wave composition as type icons with counts; in-world, holographic icons hover over each
lane entrance that will be used. Boss waves: HUD border pulses red and a low horn sounds at countdown start.

---

## 7. Economy

| Item | Value |
|---|---|
| Starting Solite | 250 |
| Core integrity | 20 |
| Kill bounty | per enemy table, × combo bonus (Section 8.4) |
| Wave clear bonus | `40 + 6 × w`, paid when every enemy of wave w is dead or leaked |
| Pre-game countdown | 10 s (skippable with Space, no bonus) |
| Next-wave timer | 18 s, starts when the **last enemy of the current wave has spawned** (waves can overlap) |
| Early call (Space) | `+3 × floor(secondsRemaining)` Solite and all ability cooldowns −0.5 s per second skipped |
| Sell refund | 70% of total spent, instant |
| Interest | none |
| Oasite ◆ (Fortress Works, §19) | FORGE turns Solite into Oasite at `round(360 × 1.045^n)` for the n-th crystal of the run; Oasite buys fortress cards and is lost at run end |

Expected income through wave 19 ≈ 250 + 10,250 (bounties) + 1,900 (clear) + ~500 (early calls) ≈ 12,900. Maxing all 22 pads
costs ≈ 19,000, so the player must specialise. Total cost to max: Pulse 580, Mortar 890, Arc 970, Lance 1280, Flak 780, Stasis 680.

---

## 8. Player actions

### 8.1 Bastion Cannon (LMB on open ground; hold to auto-fire)

Fortress main gun. Shell flight time 0.45 s to the clicked point, ground + air, AP 0, knockback 1.0.

| Lvl | Upgrade cost | Dmg | Splash r | Cooldown |
|---|---|---|---|---|
| 1 | – | 60 | 3.5 | 1.2 s |
| 2 | 300 | 110 | 4.0 | 1.0 s |
| 3 | 600 | 180 | 4.5 | 0.8 s |

### 8.2 Orbital Lance (Q, then click; RMB/Esc cancels)

0.6 s telegraph (converging ring + rising tone) → strike. 600 damage at centre, radius 7, standard splash falloff,
AP 1.0, ground + air, cannot hit burrowed bosses. Cooldown 40 s. Available from the start.

### 8.3 Overcharge (E)

All turrets fire rate ×2 for 6 s (does not affect stunned turrets or Stasis). Cooldown 60 s, starting when cast.

### 8.4 Combo

A kill within 1.5 s of the previous kill increments the combo; otherwise it resets to 1. Tier thresholds: 10 / 20 / 40 →
tier 1 / 2 / 3. Bounty bonus = `floor(bounty × 0.1 × tier)`. Callouts (big centre text, 0.9 s): ×5 **SHREDDING**,
×10 **RAMPAGE**, ×20 **ANNIHILATION**, ×40 **CATACLYSM**. Kill-sound pitch rises one semitone per combo step, capped at +12.

---

## 9. Camera, controls, HUD

**Camera:** perspective, FOV 40°, pitch 52° below horizon, orbiting a focus point on the ground. Default focus (-6,0), distance 105,
yaw such that the fortress is on the right. Pan: WASD / arrows / middle-drag (focus clamped to x ±60, z ±40). Zoom: wheel,
distance 35–120, smoothed (lerp 10/s). Rotate: RMB-drag (yaw only). `Home` resets. Shake is applied as an additive offset after the rig.

**Controls:**

| Input | Action |
|---|---|
| LMB on pad | select pad (opens build options) |
| 1–6 | with an empty pad hovered or selected: build that turret instantly; otherwise arm build mode (next pad click builds; Shift keeps it armed) |
| LMB on turret | select (range ring + panel) |
| U / X / T | upgrade / sell / cycle target mode of hovered-or-selected turret. At level 3, U opens the branch choice (keys A-branch `Z`, B-branch `C`) |
| LMB on ground | fire Bastion Cannon (hold = auto-fire) |
| Q, E | Orbital Lance, Overcharge |
| Space | start / call next wave early |
| F | speed 1x ↔ 2x |
| P or Esc | pause (Esc first cancels targeting/selection) |
| M | mute |
| B / R | Fortress Works panel (also: click or tap the fortress, or the FORT chip) / cast a held Green Flash |
| Pad LT + Y / LT + X | Fortress Works panel / Green Flash (inside the panel: A buys, hold A on FORGE repeats, B closes) |

**HUD (DOM overlay, no text walls; icons + numbers):**
- Top-left: core integrity bar (20 pips), Solite counter (ticks up with a count animation, pulses on gain).
- Top-centre: `WAVE 7 / 20`, next-wave ring timer with early-call bonus (`+42`), next-wave composition icons, storm icon.
- Top-right: speed, pause, mute.
- Bottom-centre: build bar, 6 cards (icon, hotkey, cost; dimmed when unaffordable, shake + deny blip on failed buy).
- Bottom-right: Q and E with radial cooldown sweeps; Bastion Cannon level + upgrade button.
- Contextual turret panel beside the selected turret: level pips, damage/rate/range with green deltas for the next level, upgrade cost, sell value, target mode.
- Centre: combo counter and callouts. Screen edges: red vignette pulse on core damage.
- Start screen: title, START button, one row of control glyphs. End screens: wave reached, kills, best combo, RETRY (and CONTINUE → endless on victory).

---

## 10. Juice specification

Sim emits events; the presentation layer maps each to feedback. Everything below scales by the user's `fx` setting and is
disabled by `?nofx`.

### 10.1 Camera trauma

`trauma ∈ [0,1]`, add on events, decay 1.2 per second (linear). `shake = trauma²`. Offsets sampled from smooth value noise
at 22 Hz with a separate seed per axis: yaw ±1.2°, pitch ±1.2°, roll ±2.0°, translation ±0.8 u × shake.
Trauma is attenuated by distance from camera focus: `× clamp(1 - dist/140, 0.35, 1)`.

| Event | Trauma | Event | Trauma |
|---|---|---|---|
| Pulse / Flak / Arc shot | 0 | Walker death | 0.35 |
| Mortar impact | 0.18 | Overload chain explosion | 0.06 each |
| Sun Lance shot | 0.12 (Annihilator 0.25) | Orbital Lance impact | 0.80 |
| Bastion Cannon fire / impact | 0.08 / 0.15 | Leviathan surfacing | 0.60 |
| Small enemy death | 0.02 | Leviathan death | 1.00 |
| Crawler / gunship death | 0.10 | Core hit | 0.45 |

Additionally a directional **camera kick**: on Bastion Cannon fire, push the camera 0.6 u away from the impact direction, spring back (stiffness 120, damping 14).

### 10.2 Hit-stop (sim freeze; particles, shake, audio, UI keep running)

| Event | Freeze | Event | Freeze |
|---|---|---|---|
| Overkill by Sun Lance / Sabot | 35 ms | Leviathan surfacing | 80 ms |
| Bastion Cannon shot killing ≥ 5 | 45 ms | Orbital Lance impact | 110 ms |
| Walker death | 60 ms | Leviathan death | 180 ms, then 0.25× slow-mo for 1.2 s easing back to 1× |
| Core hit | 70 ms | | |

Rules: never stack — a new request replaces the current one only if longer; min 250 ms gap between freezes (boss events
exempt); total freeze ≤ 160 ms in any 2 s window; disabled when game speed > 2x or `?nofx`.

### 10.3 Per-hit feedback

| Technique | Spec |
|---|---|
| Muzzle flash | emissive quad/cone at barrel, 50 ms, scale 1→1.6; point-light pool of 8, intensity 6→0 over 80 ms |
| Recoil | barrel slides back 0.25 u (Pulse) / 0.6 u (Mortar, Lance), returns over 120 / 300 ms, easeOutBack; turret body squashes 6% |
| Tracers | Pulse: stretched additive quad 0.25 u wide × 6 u long, travels at 220 u/s visual speed, colour #ffc46b; oversized on purpose |
| Lance beam | core 0.5 u white + 1.6 u orange halo, fades over 220 ms, leaves a 0.8 s heat-shimmer streak and a scorch line decal |
| Arc | jagged polyline re-randomised every 30 ms for 120 ms, #7df3ff, branches with 3 forks |
| Hit flash | enemy instance colour → white for 60 ms, then back over 80 ms |
| Hit squash | enemy scale 1.15× along hit direction for 80 ms |
| Impact sparks | 6 particles per Pulse hit, 14 per Flak burst, speed 8–16 u/s, life 0.25 s |
| Shield hit | hex shell alpha 0→0.9→0 over 150 ms with ripple from hit point; on break: 24 cyan shards + white flash + stagger |
| Knockback | sim knockback + visual overshoot 30% that settles in 150 ms |
| Damage numbers | pooled (48), aggregated per enemy per 120 ms, rise 2 u over 0.6 s; size scales with log(damage); overkill = orange, 1.6× |
| Explosion (mortar) | white core flash 40 ms → orange fireball sphere scale 0→r in 90 ms → 28 fire particles + 16 smoke (life 1.2 s) + expanding ground shock ring + scorch decal r×0.8 lasting 25 s |
| Death (small) | 10 debris cubes with gravity and 1 bounce, 8 sparks, red emissive pop, body removed same frame |
| Death (crawler/gunship) | 24 debris, 18 fire particles, shock ring, 1 burning wreck chunk for 6 s |
| Death (walker) | 0.25 s stagger-glow, then 60 debris, 40 fire, 24 smoke, white screen flash 0.15 alpha, scorch r 6, chromatic pulse |
| Overkill | debris count ×2, launch speed ×1.8, extra "splat" ring, pitch-dropped bass thump |
| Kill reward | bounty number flies to the Solite counter in 0.35 s; counter pops 1.2× |
| Solite motes | each kill drops 1–3 glowing orange-blue motes that are vacuumed to the fortress after 0.4 s (visual only) |
| Multi-kill callout | Section 8.4, text scale 1.6→1 with easeOutBack, screen-edge glow in Solite orange |
| Orbital Lance | telegraph ring closing over 0.6 s → 2 u white column from the sky for 0.25 s → full-screen flash 0.35 alpha → shock ring to r 14 → 120 particles, 40 debris → 0.5 s chromatic aberration 0.012 → scorch r 8 |
| Overcharge | all turrets glow Solite-blue, fire sounds +3 semitones, FOV +2° for the duration |
| Leviathan surfacing | sand geyser 150 particles, 30 rock debris, shock ring r 12, turrets in range spark and dim |
| Leviathan death | segments detonate head-to-tail every 90 ms (each: 30 particles, 12 debris), then finale: flash 0.5, 200 particles, Solite mote fountain ×60 |
| Core hit | red vignette 0.5 → 0 over 0.6 s, desaturate 40% for 0.3 s, gate sparks, alarm stab |
| Post flash / chromatic | final pass uniforms: `flash` (additive white), `chroma` (RGB split, max 0.012 UV), both decay exponentially (rate 8/s) |
| Permanence | scorch decals (pool 64, oldest recycled), wreck chunks (pool 24), shell-casing particles at Pulse turrets |

### 10.4 UI juice

Buttons scale 0.94 on press; build = turret drops from 6 u with a dust ring and thud; upgrade = white sweep up the turret
+ ring burst + rising arpeggio; sell = collapse + coins fly to counter; unaffordable = card shake 6 px for 200 ms + deny blip.

---

## 11. Audio (WebAudio, fully synthesised)

Graph: voices → bus gains (`sfx` 0.8, `ui` 0.6, `ambience` 0.35, `music` 0.3) → master gain → DynamicsCompressor
(threshold −14 dB, ratio 6, attack 3 ms, release 120 ms) → destination. Reverb send: ConvolverNode with a generated impulse
(stereo noise × exp decay, 1.8 s), send level 0.15 (explosions 0.3). Pre-generated buffers: 2 s white noise, 2 s brown noise.
AudioContext is created/resumed on the START click.

Voice management per sound id: max concurrent voices and minimum re-trigger interval; excess triggers are dropped.
Pitch jitter: weapons ±5%, impacts/deaths ±12%. Stereo pan from screen-space x (−0.7..0.7).

| Sound | Recipe | Voices / min gap |
|---|---|---|
| Pulse shot | square osc 880→220 Hz exp sweep 60 ms + white noise burst 30 ms through bandpass 2.5 kHz; gain 0.25 | 6 / 35 ms |
| Gatling | as Pulse, 50 ms, lowpass 3 kHz, plus 90 Hz sine click | 6 / 25 ms |
| Sabot | noise crack 20 ms highpass 3 kHz + sine 160→50 Hz 180 ms | 3 / 80 ms |
| Mortar launch | sine 140→60 Hz 200 ms "thoomp" + lowpassed noise 80 ms | 3 / 100 ms |
| Mortar whistle | sine 1400→700 Hz over flight time, gain 0.05 | 3 / – |
| Explosion (med) | brown noise through lowpass sweeping 1800→120 Hz, 0.7 s exp decay + sine 90→35 Hz 0.4 s + 8 ms white click | 4 / 60 ms |
| Explosion (big) | same, 1.4 s, sub sine 55→25 Hz 0.9 s, waveshaper distortion (tanh drive 3) | 2 / 150 ms |
| Arc zap | sawtooth 1200 Hz with 60 Hz square FM (depth 800) 110 ms + highpassed noise crackle | 4 / 50 ms |
| Sun Lance | charge: sine 300→2400 Hz 120 ms; fire: detuned saw pair 110 Hz through lowpass opening to 6 kHz, 350 ms decay + sub 50 Hz thump | 3 / 100 ms |
| Flak | short noise pop 25 ms bandpass 900 Hz; burst: noise 60 ms lowpass 1.2 kHz | 6 / 40 ms |
| Stasis hum | looped sine 110 Hz + 165 Hz with 4 Hz tremolo, gain 0.04 per emitter (max 3 audible) | 3 / loop |
| Bastion Cannon | Explosion (med) body at fire + metallic ring: 3 sines 410/620/930 Hz 0.5 s decay | 2 / 100 ms |
| Hit tick | triangle 1800 Hz 15 ms (armored: add 320 Hz square "clank" 40 ms) | 8 / 30 ms |
| Shield hit / break | sine 1200 Hz with vibrato 30 Hz 90 ms / glassy: 5 sines 2–5 kHz random, 0.4 s decay + noise burst | 4 / 50 ms |
| Death (small) | noise pop 50 ms + square 300→80 Hz 90 ms; pitch +1 semitone per combo step | 8 / 25 ms |
| Death (heavy) | Explosion (big) + descending metallic groan: saw 220→40 Hz 0.8 s lowpass 800 Hz | 2 / 200 ms |
| Overkill sweetener | sine 60 Hz 0.25 s + pitch-dropped click | 2 / 100 ms |
| Orbital Lance | riser: saw 200→1600 Hz 0.6 s + noise swell; impact: Explosion (big) ×1.5 gain + 30 Hz sub 1.5 s + reverb send 0.5; duck other sfx −8 dB for 0.4 s | 1 / – |
| Leviathan rumble | looped brown noise lowpass 80 Hz + 28 Hz sine with slow LFO, gain follows proximity to surfacing | 1 / loop |
| Leviathan roar | 3 detuned saws 55 Hz with formant bandpasses 300/700 Hz, pitch bend −5 semitones over 1.6 s, heavy distortion | 1 / – |
| Core hit alarm | square 440/330 Hz alternating 2×120 ms | 1 / 300 ms |
| UI build / upgrade / sell / deny | thud (sine 120→50) + click / 3-note rising arpeggio (triangle C5-E5-G5, 60 ms each) / falling two notes + coin tick (sine 2 kHz 20 ms ×3) / square 140 Hz 90 ms | 2 / 50 ms |
| Solite pickup | sine 1568 Hz 30 ms, pitch up per rapid pickup (max +7 semitones) | 4 / 20 ms |
| Wave start horn | 2 saws 73 Hz (detune ±8 cents) lowpass 400→1200 Hz swell, 1.8 s; boss wave: octave lower, 2.5 s | 1 / – |
| Combo callout | noise whoosh (bandpass sweep 400→4 kHz, 200 ms) + power chord (saws root+fifth), root rises per tier | 1 / – |
| Wind ambience | looped brown noise → bandpass 400 Hz (Q 0.8) with 0.07 Hz LFO on frequency (250–700 Hz) and gain; storm: gain ×2.5, add highpassed hiss | loop |
| Music | adaptive soundtrack (`src/audio/music*`): a theme per map plus the menu, each with its own root / mode, tempo / meter, instruments and motif (Scar D hijaz 104 4/4 · Glasspan E dorian 112 · Twin Maw A aeolian 126 7/8 · Uncharted F phrygian 98, seed-varied · Mirage Hollow E♭ lydian 90 · Drowned Wadi C dorian 116 6/8 · Nightbloom F♯ harmonic minor 80 · menu D aeolian 76); four-chord progressions; layers pad / bass / kick / low / high / arp / lead / boss fade with mode (menu, calm build phase, combat, boss, end) and pressure (enemies alive, recent leaks, run progress); Colossus: tom march + ♭2 brass and groan, Leviathan: sub pulses + tritone; victory / defeat cues in the map key 2 s after the sfx stinger; bar-aligned 2.5 s crossfades; 250 ms lookahead scheduler on the audio clock; voice budget 32 (18 on weak / touch devices); limiter before the music bus | loop |

---

## 12. Visual style

Brutalist fortress of slab sandstone and dark metal at dusk on a dune sea. Long shadows, warm haze, cold energy accents.

| Token | Hex | Token | Hex |
|---|---|---|---|
| Sky zenith | `#1b2a4a` | Enemy body | `#2b1d24` |
| Sky horizon | `#f2a65a` | Enemy emissive | `#ff2e4d` |
| Sun disc | `#ffd9a0` | Enemy shield | `#6ae0ff` |
| Sand lit | `#d9a066` | Player tracer / muzzle | `#ffc46b` |
| Sand shadow | `#8a5a3c` | Arc | `#7df3ff` |
| Lane (packed sand) | `#a8754a` | Lance core / halo | `#fff1c9` / `#ff6a00` |
| Rock | `#6b4a3a` | Solite orange / blue | `#ff8a1f` / `#3ad1ff` |
| Fortress sandstone | `#b08a62` | UI text | `#f4e3c8` |
| Fortress metal / dark | `#3b3f46` / `#1f2226` | UI panel | `rgba(20,14,10,0.72)` |
| Pad idle / hover | `#5a4632` / `#3ad1ff` | Danger / good | `#ff3b30` / `#7dffb0` |

- **Renderer:** `WebGLRenderer`, antialias off (post AA not needed at DPR 2), ACES filmic tone mapping, exposure 1.0, sRGB output.
- **Lighting:** directional sun elevation 28°, azimuth from behind-left of the default camera, colour `#ffd2a1`, intensity 2.6, one 2048² PCF soft shadow map fitted to the play area. Hemisphere light sky `#8fb4ff` / ground `#c98a55`, intensity 0.7.
- **Fog:** `FogExp2` `#d8a06a`, density 0.0065 (storm: 0.02 and tint `#c48a52`, lerped over 3 s).
- **Sky:** inverted sphere with a vertical gradient shader + sun disc + 3 faint moons.
- **Terrain:** 240×200 plane, 200×160 segments, displaced by layered sine + value noise dunes (amplitude up to 6 u, flattened to 0 within 5 u of any lane, pad or the fortress), vertex-coloured, flat-shaded ripples via a normal perturbation in the shader or a procedural normal texture.
- **Fortress:** merged boxes and slanted slabs, recessed glowing Solite channels (emissive, bloom), rotating main gun on top. Pads are octagonal metal plates with a thin emissive rim.
- **Turrets:** distinct silhouettes — Pulse twin barrel, Mortar squat tube, Arc tall coil with rings, Lance long rail, Flak quad box, Stasis floating ring. Level adds parts (extra barrels, fins, glow); branches swap the head.
- **Enemies:** instanced merged primitives. Walker = two-legged box mech with animated leg bob (vertex shader or per-instance matrices). Flitwing = body + 4 flapping wing quads (wing angle from a per-instance phase). Leviathan = ring-segmented cylinder chain with a three-part radial maw.
- **Post (EffectComposer):** RenderPass → UnrealBloomPass (strength 0.9, radius 0.6, threshold 0.85, half resolution) → FinalPass (chromatic aberration, additive flash, vignette 0.35, red damage vignette, desaturation, heat-haze UV wobble 0.0012 in the screen band y 0.55–0.8, film grain 0.03) → OutputPass.
- **Weather:** constant low sand streaks (400 instanced quads drifting with wind); storm = 1500 streaks + fog + dimmer sun.

---

## 13. Performance budget (60 fps on a MacBook at DPR ≤ 2)

| Item | Cap | Technique |
|---|---|---|
| Live enemies | 350 (spawns defer while at cap) | one `InstancedMesh` per enemy type; matrices + instance colour updated per frame |
| Turrets | 22 | individual meshes built from merged geometry (≤ 6 draw calls each) |
| Projectiles / tracers | 300 / 200 | instanced, pooled |
| Particles | 4096 | one instanced additive quad mesh, CPU-simulated ring buffer |
| Debris | 512 | one instanced cube mesh with gravity + one bounce |
| Decals / wrecks | 64 / 24 | pooled, oldest recycled |
| Damage numbers | 48 | pooled DOM nodes, transform-only updates |
| Dynamic lights | 8 pooled point lights (no shadows) + sun + hemisphere | |
| Draw calls | ≤ 150 | |
| Triangles | ≤ 500k | |
| Sim step | ≤ 2 ms at 350 enemies | fixed 60 Hz, plain arrays, swap-remove, no per-frame allocation in hot loops |
| Frame | ≤ 12 ms CPU+GPU typical | |

Pixel ratio = `min(devicePixelRatio, 2)`. Adaptive quality: if the 2 s average frame time exceeds 18 ms, step down:
DPR 1.5 → DPR 1 → shadows off → bloom off. Never steps back up within a session.

---

## 14. Originality guardrails

Original names only: SUNSCAR, Solite, Leviathan, Flitwing, Bastion. No names, factions, characters, logos, costume or vehicle
designs from any existing franchise. The worm is a generic segmented sand worm with our own maw design; flyers are generic
flapping-wing craft. No text beyond HUD labels and callouts.

## 15. Sources

- Vlambeer, "The Art of Screenshake" — summary: https://gamedeveloper.com/design/vlambeer-co-founder-shares-advice-on-building-better-action-games ; recreation: https://dkliao.itch.io/the-art-of-screenshake-recreation/devlog
- Eiserloh, "Math for Game Programmers: Juicing Your Cameras With Math" (GDC 2016): https://gdcvault.com/play/1023146/Math-for-Game-Programmers-Juicing ; implementation following it: https://bevy.org/examples/camera/2d-screen-shake/
- Hit-stop durations: https://gamejuice.pages.dev/articles/hit-stop-frame-trick ; https://ssbwiki.com/Hitlag ; https://bugnet.io/blog/how-to-fix-hitstop-or-freeze-frame-feeling-off
- Audio variation: https://www.asoundeffect.com/game-audio-immersion/ ; https://gamedeveloper.com/audio/the-power-of-pitch-shifting
- TD design: https://forums.sinsofasolarempire2.com/495008/siege-of-centauri-dev-journal-what-makes-a-good-tower-defense-game ; https://www.gamedeveloper.com/design/kingdom-rush---the-wonderful-campaign-level-design ; https://gamedeveloper.com/design/optimizing-tower-defense-for-focus-and-thinking---defender-s-quest
- TD + direct weapon: https://www.gamedeveloper.com/design/combining-tower-defense-with-a-shooter-game-design-implications
- Early wave call: https://www.levelwinner.com/kingdom-rush-5-alliance-beginners-guide/
- Three.js post-processing: https://threejs.org/manual/en/webgpu-postprocessing.html ; https://threejs.org/docs/pages/UnrealBloomPass

## 16. Score

One deterministic score per run (`src/sim/score.ts`, weights in `src/sim/data/score.ts`), shown on the over screen
with a grade, NEW BEST or the standing best with a delta. Same seed + same commands → same score.

```
core  = phase lost ? 0 : coreHp
base  = W_WAVE·wavesCleared + W_CORE·core + W_EARLY·earlyBonus + W_COMBO·bestCombo + (won ? W_WIN : 0)
score = round(base · scoreMult)        scoreMult = 1 in phase 1 (phase 2: s.mods.scoreMult)
```

| Weight | Value | Input |
|---|---|---|
| W_WAVE | 1000 | waves cleared (endless keeps adding) |
| W_CORE | 250 | Core HP left (0 on defeat) |
| W_EARLY | 2 | Solite paid out by early calls |
| W_COMBO | 25 | best combo |
| W_WIN | 5000 | once, for holding the final wave |

| Grade | Rule (ratios, never raw balance numbers) |
|---|---|
| S | won, no leaks |
| A | won, Core ≥ 75% of the starting Core |
| B | won |
| C | lost after clearing ≥ 50% of the final wave |
| D | otherwise |

Endless after a victory counts as won and keeps adding W_WAVE per wave; the grade shown at the victory stays frozen.
Bests are kept per run key (`map:length:difficulty`, phase 1 always `scar:siege:veteran`); debug runs (`?god`,
`?wave`, `?money`, `?autoplay`) never set one. The card counts up over 0.6 s (instant with reduced motion), then the
grade slams in and NEW BEST stamps; RETRY stays the first focusable control.

## 17. Modes, difficulty, medals, mutators

Run options enter the sim only through `GameConfig` and become one `RunMods` object (`src/sim/mods.ts`): length →
difficulty → mutators → perks (perks ignored on Scorched). Tables: `src/sim/data/modes.ts`, `src/sim/data/mutators.ts`.
Absent fields are Siege · Veteran · no mutators — the phase-1 game byte for byte. The start screen's select strip
defaults to **Skirmish · Veteran** (app-layer choice) and remembers the last pick (`lastRun` slice); `?map`, `?len`,
`?diff`, `?mut` override it for one session without being remembered.

| Length | Final wave | Notes |
|---|---|---|
| Skirmish | 10 | ends on the first Leviathan, whose HP is × 2 (boss HP × 2 for the whole run, P3-F: the finale is the test); endless continuation stays |
| Siege | 20 | phase-1 run |

| Difficulty | Enemy HP × | Bounty × | Core | Early call × | Score × | Perks |
|---|---|---|---|---|---|---|
| Recruit | 0.75 | 1.10 | 30 | 1.0 | 0.75 | yes |
| Veteran | 1 | 1 | 20 | 1 | 1.0 | yes |
| Scorched | 1.35 | 0.90 | 10 | 1.5 | 1.6 | ignored |

| Mutator | Effect | Score × |
|---|---|---|
| Swarm | enemy count × 2, HP × 0.5 | 1.10 |
| Glass Core | Core = 5 (overrides difficulty) | 2.00 |
| Blackout | storm every wave | 1.20 |
| Ironclad | ground non-boss armor + 6 | 1.25 |
| No Bastion | Bastion Cannon disabled | 1.30 |
| Rich Veins | start Solite × 2, bounty × 0.8 | 0.80 |
| Fast Forward | between-wave timer × 0.5 | 1.15 |
| Air Raid | every 3rd wave adds a flyer group worth 50% of the wave's non-boss bounty (flitwings; gunships from wave 11), seeded per wave | 1.20 |
| Twin Worms | every boss group duplicated on the other ground lane, 10 s later | 1.30 |
| Budget | at most 10 live turrets | 1.25 |
| Overclock | overcharge permanent, ability cooldowns × 2 | 1.10 |

Mutators apply once each in id order, whatever order they were picked; score multipliers multiply with each other and
with the difficulty. Mutator toggles sit behind a MUTATORS disclosure and show only when unlocked.

**Medals.** Each map × length × difficulty cell holds one medal: *win* (outline mark) or *flawless* (filled mark, no
leaks). Upgrade only. Runs with mutators, `?god`, `?wave`, `?money`, `?autoplay` or a daily earn none. A new or
upgraded medal stamps the over screen and emits `medal_awarded` (Cores are paid by the Arsenal). The select strip marks
each difficulty with the medal of the chosen map and length.

Balance bands (seeds 1–5, greedy bot, no perks; `tests/unit/balance.test.ts`): Recruit wins 5/5; Veteran unchanged;
Scorched loses ≥ 4/5 with the defeat wave within 60–95 % of the run (bot falls on wave 12, the first walker pair);
Skirmish Veteran wins ≥ 3/5 (bot: 5/5). Phase 3 bands v2 (every map × length × difficulty, seeds 1–10):
`tests/balance/bands.ts`, results in `docs/BALANCE.md` §8.

## 18. Arsenal, perks, feats, cosmetics

Capped meta-progression (roadmap 2.3 / 2.4). Runs pay **Cores**; Cores buy from a flat list. All six turrets stay
free; perks are small and the slot count caps their sum, so a veteran's run and a new player's run are the same game.
Perks enter the sim only through `GameConfig.perks` (config layer `perks`); Scorched and the Daily Strike ignore them.
Tables live in `src/sim/data/perks.ts`, `src/sim/data/feats.ts`, `src/app/arsenal.ts`, `src/render/palette.ts`.

| Perk | Effect (`RunMods`) | Cores |
|---|---|---|
| VEINS | startMoneyMult × 1.05 | 60 |
| SALVAGE | sellRefund + 0.05 | 60 |
| WALLS | startCore + 1 | 60 |
| SIGNAL | earlyCallMult × 1.05 | 60 |
| BREECH | cannonCdMult × 0.95 | 90 |
| LONGBURN | overchargeDurMult × 1.05 | 90 |
| BOUNTY | bountyMult × 1.03 | 90 |
| PREFAB | buildCostMult × 0.97 | 90 |
| WIDE LANCE | orbitalRadiusMult × 1.05 | 120 |
| CAPACITOR | orbitalCdMult × 0.95 | 120 |
| TOOLING | upgradeCostMult × 0.96 (turret upgrades + branches, not cannon levels) | 120 |
| OPTICS | turretRangeMult × 1.03 | 120 |

Each perk is single rank. **3 equip slots** (slot 1 free, slot 2 = 150, slot 3 = 300) → permanent power ≤ ~15 %.
The sim applies each id once, in `PERK_IDS` order, at most 3. A bought perk is equipped at once when a slot is free.

| Earn | Cores |
|---|---|
| Run end (not `?god` / `?wave` / `?money` / autoplay) | min(20, floor(score / 2500)); an endless fall tops up to the larger score |
| First medal per cell (`medal_awarded`) | 15 for WIN, +15 for FLAWLESS (paid once per cell) |
| Feat | 5 / 10 / 20 by tier 1 / 2 / 3 |
| Daily Strike (paid by the daily feature) | 20 + 2 × min(streak, 7) |

| Unlock | Cores |
|---|---|
| Mutator (SWARM and BLACKOUT free) | 40 each |
| FX palette: COBALT, TOXIC / ROSE, PHOSPHOR / VIOLET / CRIMSON | 50 / 70 / 90 / 100 (SOLAR = default, free) |
| Phase 3: turrets / maps | 200 / 150 |

**Feats** (35, four groups; tier in brackets): skill — UNTOUCHED [2], LAST CORE [2], CHAIN ×40 [2], CHAIN ×80 [3],
ONE BREATH (Leviathan killed in the surfacing it was first hit) [3], BASTION BLOW [2], FIVE IN ONE [1], SKYFALL
(12 with one Orbital) [2], FULL SIEGE [2], NO LEAKS [3], SCORCHED [3], PAST THE END (wave 25 endless) [2]; style —
MONOCULTURE [2], HANDS OFF (no cannon) [2], GROUNDED (no Orbital) [1], NO REGRETS (no sell) [1], IMPATIENT (every
wave called early) [3], MINIMALIST (≤ 6 turrets) [3], HOARDER (2000 Solite at the win) [2], MUTANT [1],
ABOMINATION (3 mutators) [3], GLASS JAW [3], LOADED (3 perks) [1]; volume — FIRST STAND [1], REGULAR (10 runs) [1],
GARRISON (50) [2], TEN HELD (10 wins) [2], THOUSAND / TEN THOUSAND kills [1] / [2], SEVEN SUNS (7 days) [2],
ON SCHEDULE (daily streak 3) [2]; discovery — FULL KIT (every turret type) [1], EVERY PATH (every branch) [3],
BIG GUN (cannon level 3) [1], STRIKE (finish a daily) [1]. Evaluated at run end; lifetime progress (kills, types,
branches) in the `feats` slice. Debug runs and autoplay never unlock feats.

**Juice.** A feat unlock slams in as a ticked callout block at the top (tier pips, name, +Cores in energy blue, a light
sweep, the upgrade chime), queued one at a time, never focusable. The over screen's rewards line counts the run's
Cores up under RETRY. In the Arsenal a purchase pops the card with a glow ring and ticks the balance; a refusal shakes
it red. The ARSENAL button blips when new Cores can buy something.

---

## 19. Fortress Works

The in-run Solite sink (spec: docs/tech/FORTRESS.md). Surplus Solite is forged into **Oasite** (◆, green crystal)
at an escalating price (`360 × 1.045^n`, hold FORGE to repeat). Oasite buys five fortress cards:

| Card | Effect | Cost |
|---|---|---|
| ARRAY | turret damage `× (1 + 0.45 × (1 − 0.91^n))` (applied like a boon) | `1 + floor(tier / 3)` ◆ (tier = the card's current tier) |
| BATTERY | tiers 1–4 add a wall gun (7 dmg, 4 /s, range 16, nearest-to-gate target); tiers 5+ raise gun damage toward +400 % | same |
| BASTION | cannon damage toward +100 %; needs cannon level 3; disabled under No Bastion | same |
| PLATING | +2 plates (cap `ceil(startCore / 2)`); a plate absorbs one point of a non-boss leak (the leak still counts) | 2 ◆ |
| GREEN FLASH | one charge (needs rank 6); cast: after 0.5 s every targetable enemy loses 40 % of max HP + shield (bosses 10 %), survivors stunned 1 s; 30 s cooldown | 4 ◆ |

Rank = ARRAY + BATTERY + BASTION tiers. The fortress model grows with every purchase (crystal clusters by rank,
ARRAY shards, wall guns, plates on the side walls, a green core cap, the flash spire). Panel: the FORT chip (B / LT+Y)
or a click or tap on the fortress; a bottom sheet on phones (right-hand sheet in landscape). Nothing carries between
runs; replays record `forge`, `fortify`, `fireFlash`. The reference bot (`surplus`) forges only after saturation.

