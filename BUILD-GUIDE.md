# PINNACLE — BUILD GUIDE (client build, phases 0–9)

**Version 1.0 — 2026-10-04.** Audience: the implementing model building the **client**.
Companion documents in this repo (read in this order): `decisions-log.md` (every owner
ruling — **the law**), `ART-MANIFEST.md` v1.2 (asset list; filenames are contracts),
this guide (the plan), `tools/texqa.py` + `tools/seamtest.html` (art QA).

---

## PART 0 — HOW TO WORK (obey always)

1. Build in **phases 0–9** (PART 5). Read the entire phase before starting. A phase is
   done only when **every acceptance check passes**. Keep a `TESTS.md` checklist and
   tick boxes.
2. **Never invent gameplay rules.** Every rule lives in this guide or the decisions
   log. If something seems missing or ambiguous: add one line to `QUESTIONS.md`
   (`[P4] how does X work? (assumed Y)`) and use the closest default from `balance.js`
   (PART 8) meanwhile. An unresolved question is never a reason to stop building.
3. **Never modify** `sim/`, `server/`, `balance.js` semantics, or any filename listed
   in `ART-MANIFEST.md`. Filenames are load-bearing code.
4. **Tech constraints:** plain ES modules + an importmap. No frameworks, no bundlers,
   no TypeScript, no dependencies beyond three.js (vendored into `lib/three/`). The
   client runs by opening `index.html` from any static file server.
5. Checkpoint/commit after every phase.

## PART 1 — THE GAME + DIVISION OF LABOR

Pinnacle is a real-time first-person roguelike: an endless Black Tower — secretly an
ancient attack ship embedded in the world of **Theratis** — climbed floor by floor,
procedurally generated, six schools of magic on a hexagon, THAC0-era combat rules,
permadeath, XP-graded highscores. Lore and every ruling: `decisions-log.md` §13.

| Who | Builds |
|---|---|
| Senior model (assigned, in progress) | `sim/` — ALL game logic; `server/` — Node host + WebSocket; `balance.js` defaults; the real `LocalSim` adapter |
| **You** | `client/` — everything the player sees and touches (phases 0–9) |
| Art agent | `art/` per `ART-MANIFEST.md` (everything has a procedural fallback — **you are never blocked on art**) |
| Owner | rulings, tunable values, final review |

**The client contains NO game math.** You render snapshots and send commands; every
die roll, curve, and formula lives in `sim/`. If you find yourself writing a THAC0
formula in the client, you have made a mistake.

## PART 2 — REPO + TECH RULES

```
pinnacle/
  index.html          entry: importmap (three + vendor), mounts client/main.js
  client/
    main.js           boot, game loop, phase wiring
    input/            kb/mouse/pad → commands; gesture detection
    render/           three.js scene, world builder, foes, viewmodel, fx, post
    ui/               HUD, bars, map, menus, inventory, trader, death, highscores
    audio/            WebAudio synth
    net/              adapter.js (LocalSim/RemoteSim), mocksim.js (dev)
  sim/                PROVIDED by senior model (pure logic — no DOM, no three.js)
  server/             PROVIDED by senior model (Node: static + WebSocket + cfg)
  balance.js          PROVIDED — every tunable number (PART 8 mirrors it)
  art/                per ART-MANIFEST (tex/ mesh/ ui/ fx/)
  tools/              texqa.py, seamtest.html
  QUESTIONS.md TESTS.md decisions-log.md ART-MANIFEST.md BUILD-GUIDE.md
```

- Fixed-timestep **sim at 60 Hz**, decoupled from render (rAF, cap 60 fps).
- The adapter owns the tick in solo mode (PART 3.1) — the client never ticks the sim.
- Pointer lock on click; **ESC** never pauses in remote mode (MP design rule).
- Internal canvas **1280×720**, letterboxed to the window.

## PART 3 — THE CONTRACT (client ↔ sim)

### 3.1 Adapter (the only seam you build against)

```js
// client/net/adapter.js — build all client code against this surface only.
createLocalAdapter(characterSpec, saveState?) -> adapter  // solo: sim runs in-page
// Phase 9 adds: createRemoteAdapter(url, password, name)  // same surface

adapter.command(cmd)        // send an input command (movement: latest-wins)
adapter.onSnapshot(cb)      // solo: ~30 Hz; remote: on "snap"/"delta" messages
adapter.onEvent(cb)         // ordered events (fx/sound/log/kill/levelup/…)
adapter.localId             // your player id
adapter.save()              // JSON save (solo only; throws in remote)
```

The solo adapter self-ticks the sim at 60 Hz and emits a snapshot every 2nd tick plus
immediately after any action command. Until the senior model's `sim/` lands, bind the
same interface to **MockSim** (Appendix A) — the swap later is one import.

### 3.2 Command (client → sim)

```json
{ "seq": 42,
  "move": [0.31, 0, -0.95],
  "look": { "yaw": 1.23, "pitch": -0.05 },
  "jump": false, "crouch": false,
  "hand": { "L": { "a": "attack", "g": "chop" },
            "R": { "a": "block", "on": true } },
  "sel":  { "L": 2, "R": 0 },
  "interact": true }
```
`hand.<L|R>` actions: `attack` (the WEAPON picks the swing — see §4.3; the
client still labels it with `g: thrust|slash|chop` for debug), `cast`, `block`
(+`on`). `sel.<L|R>` sets the active slot 0–5 (optional, fires on change). `interact`
is one-shot per press: pickup / door / stairs / trade / res.

**Optional fields (senior-model build additions — the real sim implements these):**
`spend: { "attr": "str" }` (queued attribute point), `assign: { "hand", "slot",
"itemId" }` (equip item to a bar slot; armor to its body slot), `bind: { "hand",
"slot", "spellId" }` (bind a known spell to a bar slot), `trade: { "giveItemId",
"takeIndex" }` (accept a trader offer).

**The real LocalSim exists:** `client/net/localadapter.js` (self-ticking, 30 Hz
snapshots, localStorage save + cross-run gravestones + XP-graded highscores). The
client imports the adapter from ONE seam; swap MockSim → real by changing a single
import line. `attack` also fires wands / scrolls / spells when slotted in the active
slot — one input path, whatever the hand holds.

### 3.3 Floorplan (delivered once per floor, on the `floorplan` event)

```json
{ "w": 34, "h": 26, "wallHeight": 3,
  "walls": [[2,4],[2,5],[2,6]],
  "wallTex": "tex_wall_masonry",
  "rooms": [ { "x": 3, "z": 3, "w": 10, "h": 8,
               "floorTex": "tex_floor_cobble", "ceilTex": "tex_ceil_beams" } ],
  "corridor": { "floorTex": "tex_floor_roughstone", "ceilTex": "tex_ceil_plaster" },
  "doors": [ { "x": 12, "z": 6, "axis": "x", "material": "iron", "style": "barred" } ],
  "theme": null,
  "stairs": { "x": 31, "z": 4 },
  "shaft": null,
  "props": [ { "kind": "brazier", "x": 17, "z": 13, "rot": 0.5 } ],
  "lights": [ { "x": 17, "z": 13, "kind": "brazier" } ],
  "spawn": [17, 24] }
```
Build the level from this once: instanced wall boxes on `walls` cells (1 m grid, 3 m
tall), room/corridor floor+ceiling quads by texture name, door meshes at door cells
(`mesh` if present else a hinged box with `tex_door_<material>_<style>`), stairs, props
(`mesh_prop_*` / `mesh_elec_*` if present else simple primitives), lights. Texture
names resolve to `art/tex/<name>.png`; **if the file is missing, use the fallback flat
color** per ART-MANIFEST §2 school hues or neutral `#8a8578` — never fail to load.

### 3.4 Snapshot (sim → client)

```json
{
  "tick": 123456, "floor": 3,
  "you": { "id": 1, "race": "dwarf", "pos": [12, 0, 8], "yaw": 1.2, "pitch": 0,
    "state": "alive", "hp": 41, "hpMax": 58, "mp": 12, "mpMax": 30,
    "level": 6, "xp": 1234, "xpNext": 2200, "ac": 6,
    "attrs": { "str": 12, "con": 3, "agi": 5, "int": 5, "kno": 7, "vit": 7 },
    "mr": { "ballista": 12, "viscus": 9, "miasma": 7, "plasma": 0,
            "pneuma": 6, "vita": 7 },
    "bars": { "L": [ { "kind": "weapon", "type": "sword1h", "material": "iron",
                       "enchants": [], "dur": 250, "durMax": 250, "icon": "ui_wpn_sword1h_iron" },
                     null, null, null, null, null ],
              "R": [ { "kind": "spell", "spell": "stoneskin" }, null, null, null, null, null ] },
    "buffs": [ { "id": "stoneskin", "t": 21.4 } ],
    "knownSpells": [ "shard_volley", "bulwark" ],
    "cooldowns": { "L": 0.3, "R": 0 } },
  "players": [ { "id": 2, "name": "elf", "pos": [14,0,9], "yaw": 2.1, "hp": 20, "hpMax": 44, "state": "alive" } ],
  "foes":    [ { "id": 71, "kind": "rat_giant", "tier": 1, "pos": [8,0,9], "yaw": 0.4,
                 "anim": "walk", "hp": 8, "hpMax": 10, "status": [] } ],
  "items":   [ { "id": 301, "kind": "weapon", "type": "sword1h", "material": "iron",
                 "enchants": [], "dur": 250, "durMax": 250, "pos": [10,0,6] } ],
  "containers": [ { "id": 55, "kind": "chest", "pos": [14,0,20], "opened": false } ],
  "traps":   [ { "id": 61, "school": "plasma", "kind": "arc_jet", "pos": [6,0,12],
                 "hidden": false, "sprung": false } ],
  "traders": [ { "id": 91, "race": "elf", "pos": [22,0,18], "state": "idle" } ],
  "graves":  [ { "id": 92, "name": "Urist", "floor": 3, "pos": [30,0,5] } ],
  "projectiles": [ { "id": 44, "school": "plasma", "pos": [9,1,8], "vel": [3,0,2] } ],
  "map":     { "cells": [[12,8],[13,8]] },
  "floorCleared": false
}
```
`bars.L/R` = 6 slots (index 0 = active, 1–5 loaded). `foes.kind` = manifest mesh name
+ variant suffix (e.g. `rat_giant` — apply the ART-MANIFEST §5 variant map ops:
`rat_giant` = rat mesh ×1.8). `map.cells` = discovered 1 m cells for the minimap.

### 3.5 Events (ordered; drive fx/sound/ui)

`t` ∈ `fx` (kind, pos, school), `sound` (s, pos), `hit` (targetId, amount), `kill`
(foeId, xp), `damage` (amount), `wear` (itemId), `levelup` (level, attrPoint),
`floorclear` (bonus), `newfloor` (floor) — always followed by a `floorplan` event,
`death` (cause), `grave` (name), `trade` (offer), `resurrect` (playerId, byId),
`loot` (item), `log` (msg).

### 3.6 MP protocol (Phase 9; senior model builds the server)

- `ws://host:port`, JSON messages.
- C→S `{"t":"hello","name":"…","password":"…"}` → S→C `{"t":"welcome","you":1,"snap":{…}}`
  or `{"t":"reject","why":"badpass|full"}`.
- C→S `{"t":"input","cmd":{…}}` — movement 20 Hz, actions immediate.
- S→C `{"t":"snap","s":{…}}` every 500 ms (full), `{"t":"delta","d":{…}}` at 20 Hz
  (positions/yaw/anim/hp of entities), `{"t":"event","e":{…}}` as solo.
- Keepalive ping/pong every 5 s; server drops silent clients after 15 s.
- **server.cfg** (owner-specified fields, exactly): `{ "port": 7777,
  "password": "…", "maxPlayers": 4, "seed": 0, "saveDir": "./data" }` (seed 0 = random
  per run).

## PART 4 — GAME REFERENCE (render/UI semantics; no math needed)

### 4.1 Schools (accent colors everywhere: UI, FX, glows, themed floors)

| School | Hue | Opposed to | Adjacent to |
|---|---|---|---|
| Ballista | `#9AA1AB` | Plasma | Viscus, Vita |
| Viscus | `#2FA3C7` | Pneuma | Ballista, Miasma |
| Miasma | `#8FD6B4` | Vita | Viscus, Plasma |
| Plasma | `#FF7A29` | Ballista | Miasma, Pneuma |
| Pneuma | `#B48CFF` | Viscus | Plasma, Vita |
| Vita | `#7FD75A` | Miasma | Vita, Ballista |

### 4.2 Races & creation

Dwarf → birth school **Ballista** (+3 Str, +1 Vit, +1 Kno; −3 Con, −1 Int, −1 Agi).
Elf → birth school **Plasma** (exact mirror). Creation UI: pick race, name, spend
**6 points** across the six attributes (base 9 each; spend cap 12 per attribute), live
racial preview. Attributes: str/con/agi/int/kno/vit.

### 4.3 Controls (full map)

| Action | Keyboard+Mouse | Gamepad |
|---|---|---|
| Move / look | WASD / mouse | LS / RS |
| Fire main hand / off hand | LMB / RMB | RT / LT |
| Cycle left bar / right bar | keys **1–5** (direct select) / **mouse wheel** | LB / RB |
| Jump / crouch | Space / Ctrl | A / B |
| Interact (pickup/door/stairs/trade/res) | E | X |
| Toggle map | M | Y |
| Inventory / character sheet | I / C | dpad |
| Quick-spellbook (bind spell to a hand) | hold Tab (overlay, game live) | dpad up hold |
| Options / quit | Esc (never in remote mode) | Start |

**One attack per weapon (owner ruling 2026-10-04 — replaces flick gestures):**
every press fires that weapon's single swing, resolved by the sim from the
weapon type (`balance.gesture.weaponSwing`): **thrust** = swords + daggers,
**slash** = spears + axes, **chop** = maces + knuckles. No 100 ms window, no
flick classification. Ranged (bow/crossbow/longbow) = click-to-fire at the
reticle. **Blocking:** hold RMB with a shield in the active off-hand slot (shield
moves to guard pose). Dual-wield: both hands fire independently, each with its own
per-weapon-type cooldown (PART 8) shown as a sweep on the bar slot.

### 4.4 Action bars

Two bars (LMB hand, RMB hand), **6 slots each: index 0 = active (rendered 64 px,
enlarged), 1–5 = loaded (48 px)**. Slot contents can be weapons, wands, scrolls,
shields, spells — anything the snapshot puts there. Cooldown sweep overlay
(`ui_cooldown.png` or arc); durability sliver under item slots; school-colored rim
on spells and enchanted items.

### 4.5 HUD layout (1280×720 coordinates)

- Compass strip: top-center, 360×28, N/E/S/W + stairs bearing tick.
- HP orb bottom-left (96 px), MP orb to its right (80 px); numeric on hover.
- XP bar: 420×6 thin bar centered above the bars.
- Bars: L cluster centered at x=460, R at x=820, baseline y=640.
- Map: toggle (M), **opaque** panel 640×360 at top-right (exactly ¼ of the screen):
  discovered `map.cells`, stairs icon, visible traps (`ui_trap_<school>`), graves,
  party dots. No fog styling on the panel itself — opaque.
- Buffs row under the compass: school-tinted icons + timer rings.
- Crosshair center; brief red vignette on damage; small floating damage numbers.

### 4.6 Foes

Render `foes[].kind` via ART-MANIFEST §5: mesh `mesh_foe_<base>` + scale/tint variant
ops; animations `idle/walk/attack/hit/death` from the GLB clips. **Fallback (no mesh
yet):** capsule body + sphere head, category color (rodent `#7a6a55`, canine
`#8a7a60`, feline `#8f835f`, insect `#6f6f4f`, bat/bird `#5f5f6f`, reptile `#6f7f5f`,
aquatic `#4f6f7f`, hoofed `#7f7f7a`, ape `#6f5f4f`) + bob animation. Flash white on
`hit`; play `death` then fade over 1 s. Water foes only in flooded cells. Traders:
`mesh_npc_elf_trader`/`mesh_npc_dwarf_trader` (fallback: taller capsule, teal/violet
aura). Gravestone prop + epitaph on interact.

### 4.7 World dressing

Floors/ceilings per floorplan texture names; school-themed floors (1-in-8) tint
lighting gels toward the school hue. Traps: mostly visible (foam runes/scorch/grate
marks); visuals per school (PART 7 sounds; `fx_trap_*` sprites). Electronics creep:
`mesh_elec_*` props + screen lights grow common above floor 20; above floor **100**
walls use `tex_wall_tech` — tech screens and glow accents use an **off-palette hue**
(proposed pale synthetic cyan `#C8F4FF`, deliberately outside the six school colors —
the trilogy's "reads as wrong" tradition; owner to bless the exact hue). Stairs glow faint gold; shafts (rare skip-ahead) hum
teal and are visibly one-way (railing, no down side).

### 4.8 FX reference

Spell cast → school projectile (`fx_<school>_projectile`) + trail; impacts burst;
buff rings for Stoneskin/Bastion (Ballista silver), Flame Shield (orange ring,
range grows with level), Ancestor (violet orb orbiting), Tidal (teal pulsing ring),
Regen (green motes). Trap sprites per `fx_trap_*`. Enchant glints
`fx_glint_<school>` on equipped enchanted gear. All additive-blended; bloom lifts
them (PART 6).

### 4.9 Items & icons

Icon names arrive in snapshots (`ui_wpn_sword1h_iron` etc.); resolve to `art/ui/`,
fallback: tinted school/material silhouette drawn on a canvas (a dagger/sword/axe
glyph by type, material by tint). Inventory grid; equip by drag or click; tooltips
show damage dice, material, durability %, enchantments (school icons), and opposing-
school items are **unusable — render with a red slash and school-tinted desaturation**.

### 4.10 Meta screens

Title (New Run / Highscores / Options) · Creation · Death screen: *"You were not the
first."* + epitaph + stats + XP total + highscore placement · Highscores (by total
XP) · Trader barter panel (their offers vs your gear; they seek their own school and
overpay in items they can't use — show school icons) · Level-up toast + attribute
point spend (+1 per 5 levels).

## PART 5 — CLIENT BUILD PHASES

**P0 — Scaffold.** index.html + importmap (vendor three into `lib/three/`); 1280×720
letterboxed canvas; rAF loop; fps/tick debug overlay; pointer lock; input skeleton
(kb/mouse/Gamepad API); QUESTIONS.md + TESTS.md.
*Accept:* serves via `python3 -m http.server`; pointer locks; a lit gray room
renders at 60 fps; gamepad detected and logged.

**P1 — Movement + collision + camera.** Command emission (move/look/jump/crouch) at
fixed cadence; local camera flythrough on a test floor (grid + boundary walls);
1 m grid AABB collision (crouch height 0.9 vs 1.7).
*Accept:* WASD/jump/crouch all move correctly; no wall clipping; look clamps pitch.

**P2 — Adapter + MockSim + snapshot-driven state.** Build `client/net/adapter.js` to
the PART 3.1 surface; bind MockSim (Appendix A); all camera/player state now comes
from snapshots; events → on-screen log (debug); save/quit/load round-trip.
*Accept:* movement flows through commands and renders from snapshots; killing a mock
rat via gesture produces `hit`/`kill`/xp events; save → reload resumes.

**P3 — World render.** Consume `floorplan`; instanced walls/rooms/corridors/doors
(18 variants by name, fallback hinged box + texture); stairs/shaft; props; lights;
collision from `walls`; minimap from `map.cells`.
*Accept:* debug regen key produces 20 distinct floors, each fully rendered and
walkable; doors open on interact; stairs emit `newfloor` + new floorplan; dropping
`art/tex/tex_wall_masonry.png` in hot-swaps the look with zero code change.

**P4 — Combat + bars + viewmodels + foes.** Gesture detection (PART 4.3); action
bars UI (6+6, select/keys/wheel/pad); cooldown sweeps; blocking pose; viewmodels
(fallback: primitive weapons + `pose_*` hand shapes; swap to GLB when present);
foe meshes/variants/animations + fallback capsules; projectiles + spell FX (sprite
fallback: additive quads, school colors); floating damage numbers.
*Accept:* all four gestures register (debug overlay); foe death anim + loot drop
event; wand fires school bolt (own school color); scroll casts (no MP change);
dual-wield swings independently with per-weapon cooldowns; block reduces incoming
damage (snapshot reflects).

**P5 — HUD + menus complete.** Compass, orbs, XP bar, opaque ¼-screen map, buffs,
title, creation (racial preview + 6-point spend), inventory + equip + opposing-
school lockout, quick-spellbook binding per hand, level-up spend, death screen,
highscores, trader barter, gravestone interact.
*Accept:* every screen opens/flows without console errors; creation preview shows
racial modifiers live; highscore entry writes on death; barter completes a trade
(events confirm).

**P6 — The 360-era pass.** ACES tone mapping; **UnrealBloomPass at half res**
(strength 0.55, radius 0.6, threshold 0.82) + FXAA; per-theme fog (exp2 0.02);
brazier flicker; emissive screens/gels; particle polish (≤600); trap + enchant glows.
*Accept:* school-colored emissives visibly bloom; 60 fps holds with 24 foes + 6
braziers + full FX (budget in PART 6); screenshot suite of floors 1 / 10 / 25 / 101
(compared against the Dark Messiah/Oblivion feel target).

**P7 — Audio.** WebAudio synth per PART 7; event→sound mapping; M mute.
*Accept:* footsteps vary by floor material; each school trap has a distinct sound;
distant growls play when foes are near; zero audio files on disk.

**P8 — Save/quit + polish.** localStorage run save; cross-run gravestone records;
options (sensitivity, invert, mute, FOV 60–100, toggle damage numbers); tooltips;
QUESTIONS.md sweep — every entry answered or defaulted.
*Accept:* quit mid-floor → resume exact state; a death writes a gravestone that
appears in the next run on that floor near the stairs.

**P9 — MP client.** `createRemoteAdapter` per PART 3.6; auth; 20 Hz input; snapshot/
delta handling; 100 ms interpolation buffer for other entities; **local prediction**
for your own movement with reconciliation (correct ≤10 %/frame, snap if > 2 m);
party HP bars; res prompt on corpse touch (half max HP cost, 90 s corpse ring timer);
auto-revive toast (¼ HP) on forced ascent; options fields host/port/password.
*Accept:* two browser windows on the senior model's server: both see each other
(200 ms interpolated), a kill credits both XP (+ party bonus), death → res works
end-to-end, disconnects are graceful. (If `server/` has not landed yet: build
against a stub server implementing Appendix B, mark P9 blocked-pending in TESTS.md.)

## PART 6 — RENDERING + PERFORMANCE

- WebGL2, ACESFilmic tone mapping, sRGB output. **No shadow maps** — fake AO: dark
  tint band at wall bases + baked edge AO in textures.
- Lights: 1 hemisphere + ≤24 point lights (braziers, screens, theme gels). Flicker
  = intensity + 0.1·sin(13t)·noise.
- Instancing: walls/floors/ceilings via InstancedMesh per texture set; doors/props
  individual (≤150 draw calls total).
- Foes: GLTFLoader + AnimationMixer; ≤30 animated foes visible; LOD = skip anim
  beyond 30 m.
- Particles: ≤600 quads, additive, sprite fallbacks = radial-gradient canvas
  textures tinted by school.
- **Budget (acceptance gate):** 60 fps @ 1280×720 on GTX 1050-class; ≤150 draw
  calls, ≤24 lights, ≤30 animated foes, ≤600 particles, ≤512 MB textures. Over
  budget → cut lights first, then particles.

## PART 7 — AUDIO (WebAudio synth; zero assets)

- Master gain 0.5; **M** mutes. Ambience: brown-noise loop → lowpass; faint 55 Hz
  hum above floor 20 rising slowly with depth.
- Footsteps: 80 ms filtered noise bursts; rate from speed; tone by floor material.
- Traps: rock (noise thud + falling sine), water pit (splash sweep), gas (2 s hiss),
  arc (square zap pitch-drop), wail (detuned sine glide), spore (soft crackle).
- Foe growls: sawtooth 60–140 Hz by size, lowpassed, random 4–12 s within 30 m;
  hit/kill stings by tier; player damage thud.
- UI: click blip, levelup arpeggio, death drone.

## PART 8 — balance.js TUNABLES (defaults; owner may retune any value, never the shape)

| Group | Constants (defaults) |
|---|---|
| Movement | walk 4.6, crouch 2.2, jumpVel 4.8, gravity 14, eyeHeight 1.7/0.9 |
| Gesture | window 100 ms, deadzone 24 px, chop ×1.25, slash ×1.0, thrust ×0.9 (+1 m reach) |
| Cooldowns (s) | dagger .45, knuckles .4, mace .8, axe1h .85, sword1h .7, spear2h 1.1, axe2h 1.4, sword2h 1.2, bow .9, longbow 1.1, crossbow 1.5, wand .8 |
| Weapon dice | dagger 1d4, knuckles 1d3, mace 1d6, axe1h 1d6, sword1h 1d8, spear2h 1d8, axe2h 1d10, sword2h 1d10, bow 1d6, longbow 1d8, crossbow 1d4+2 |
| Materials | tier: wood 1, stone 2, copper 3, bronze 4, iron 5, silver 5, steel 6, mithril 8; maxDur = 50×tier; dmg bonus = floor((tier−1)/2); materialAC: 1/1/2/2/3/3/4/5 |
| Armor | slot weights: chest .40, head .20, legs .15, arms .10, feet .10, hands .05; shield = block stance, AC −(materialAC), 1 wear per block |
| Attributes | L1 HP = 12+con+floor(vit/2); L1 MP = 10+int+floor(kno/2); str hit floor((str−12)/8), dmg floor((str−8)/5); agi AC −floor((agi−8)/7), ranged hit floor((agi−12)/8); con HP/level floor((con−9)/9); int MP/level floor((int−10)/12); kno MR/level floor((kno−10)/13); vit HP/level floor((vit−10)/12); missile str: longbow 100 %/bow 50 %/crossbow 0 % |
| THAC0 | start 20; school rate N: Ballista 3, Vita 4, Viscus 5, Miasma 6, Plasma 7, Pneuma 8; THAC0(L)=max(0, 20−floor((L−1)/N)); nat 20 always hits, nat 1 always misses |
| Leveling | cap 144; per-level gain = 1+floor(rand×M(L)), M(L)=4−3(L−1)/99 (L≤100) else 1; attribute point per 5 levels |
| MR | starts = linked attribute; growth ×1/.75/.5 (birth/adjacent/far, min 1, round down); opposing permanently 0; spell-AC threshold = 10+floor(MR/10) |
| XP | threshold T(L)=100·L²·(1+L/100); kill = 12×foeLevel; clear bonus = (15+0.5·floor) % of floor-earned XP (cap 60 %); entry bonus = 5×floor; party bonus: 2p +10 %, 3p +12.5 %, 4p +15 % |
| Mana | costs: utility 6 / attack 10 / big 16, ×(1+0.03·level); regen 0.4+0.015·level MP/s; spell power ×(1+0.05·level)×affinity (1/.75/.5) |
| Wear | weapon 1/swing (enchanted ×1.5), wand 1/charge, armor 1/hit on struck slot, shield 1/block, jewelry 1/90 s worn; effectiveness = remaining durability %; destroyed at 0; no repair except Living Mail (very slow, rare) |
| Floors | long side = clamp(52−0.6·floor, 16, 52); short = round(long×(0.7…1.0)); population ≈ area/90 ±30 %; school theme 1/8; traps ≈1/60 cells; containers ≈1/40; hidden caches ≈1/60; shafts 15 %/floor (skip 2–3); electronics props from 20 (chance 2 %·(floor−20), cap 90 %); tex_wall_tech above 100 |
| Co-op | res cost 50 % of rescuer max HP → revived at 25 % of theirs (same as auto-revive); corpse window 90 s (foes can destroy); auto-revive on ascent at 25 %; FF off; no comms this cut |
| Boss (post-slice) | floor 101: 5 % boss floor on entry; floors 102+: 1 % per floor; beating = run won |

## PART 9 — POST-SLICE SPECS (designed now; NOT in this cut)

**9.1 Boss — the Cyborg Lich (the BBG).** Floor 101+ (the tech-wall zone): 5 % boss
floor on entering 101, then 1 % per floor entered. Beating him **destroys the Black
Tower — the run is WON**: ending screen, world-saved epitaph, crowned highscore.
**Trilogy canon (decisions-log §17):** he is Sacrosanct's invader — the villain who
came to steal Theratis's magic; his giant black attack ship (staffed with evil
things) IS the Tower, drilled into the planet ~1200 years ago; he used theraticytes
aboard it to create horrors (read: the variant/giant foes). The six schools are
Theratis's born abilities, born of Delphi's stargate detonation; the player comes
from the warded city of Sacrosanct, arriving when the expanded wards reach the drill
site. Escape motive (inferred, pending owner): fleeing the radiation-sealed quadrant
using stolen theraticyte magic. Design TBDs (co-design post-slice): combat kit;
whether he **breaks the hexagon law** (wields opposing school pairs — the abomination
that makes him the boss; proposed, unapproved); phases/arena; his name (unsettled);
boss art placeholder in manifest B5.

**9.2 Multiplayer.** Per PART 3.6 + P9 + PART 8 co-op row; co-op only, 1–4 players,
star topology, server-authoritative, VPS-hosted, `server.cfg` as specified.

## APPENDIX A — MockSim (dev stand-in until `sim/` lands)

```js
// client/net/mocksim.js — implements the adapter surface. Dev only.
export function createMockAdapter(spec, saveState) {
  const S = JSON.parse(saveState || "null");
  const fl = S?.floor ?? 1;
  const P = S?.player ?? { x: 17, z: 22, yaw: 0, pitch: 0, hp: 58, hpMax: 58,
    mp: 30, mpMax: 30, level: 1, xp: 0, ac: 6, race: spec.race };
  const foes = (S?.foes ?? [
    { id: 71, kind: "rat",     x: 8,  z: 9,  hp: 10, hpMax: 10, yaw: 0 },
    { id: 72, kind: "rat_giant", x: 24, z: 8, hp: 18, hpMax: 18, yaw: 2 },
    { id: 73, kind: "newt",    x: 10, z: 18, hp: 4,  hpMax: 4,  yaw: 1 },
    { id: 74, kind: "bat",     x: 28, z: 20, hp: 6,  hpMax: 6,  yaw: 3 },
    { id: 75, kind: "jackal",  x: 14, z: 12, hp: 12, hpMax: 12, yaw: 4 }
  ]).map(f => ({ ...f, path: [[f.x, f.z], [f.x + 4, f.z], [f.x + 4, f.z + 4], [f.x, f.z + 4]], i: 0 }));
  const items = S?.items ?? [ { id: 301, kind: "weapon", type: "sword1h",
    material: "iron", enchants: [], dur: 250, durMax: 250, x: 12, z: 18 } ];
  const walls = [];
  const W = 34, H = 26;
  for (let x = 0; x < W; x++) { walls.push([x, 0], [x, H - 1]); }
  for (let z = 1; z < H - 1; z++) { walls.push([0, z], [W - 1, z]); }
  const floorplan = () => ({ w: W, h: H, wallHeight: 3, walls,
    wallTex: "tex_wall_masonry",
    rooms: [ { x: 3, z: 3, w: 10, h: 8, floorTex: "tex_floor_cobble", ceilTex: "tex_ceil_beams" },
             { x: 20, z: 12, w: 9, h: 8, floorTex: "tex_floor_roughstone", ceilTex: "tex_ceil_vault" } ],
    corridor: { floorTex: "tex_floor_roughstone", ceilTex: "tex_ceil_plaster" },
    doors: [ { x: 12, z: 6, axis: "x", material: "iron", style: "barred" } ],
    theme: null, stairs: { x: 31, z: 4 }, shaft: null,
    props: [ { kind: "brazier", x: 17, z: 13, rot: 0.5 } ],
    lights: [ { x: 17, z: 13, kind: "brazier" } ], spawn: [17, 24] });

  let tick = 0, seq = 0; const snapSubs = [], evSubs = [], evq = [];
  const emit = e => { evq.push(e); };
  const attrs = spec.race === "dwarf"
    ? { str: 9, con: 3, agi: 5, int: 5, kno: 7, vit: 7 }
    : { str: 3, con: 9, agi: 7, int: 7, kno: 5, vit: 5 };
  const known = [ "shard_volley", "bulwark", "stoneskin" ].slice(0, 3);

  const cmd = c => {
    seq = c.seq ?? seq + 1;
    if (c.move) { P.x += c.move[0] * 0.08; P.z += c.move[2] * 0.08; }
    if (c.look) { P.yaw = c.look.yaw; P.pitch = c.look.pitch; }
    for (const [hand, a] of Object.entries(c.hand ?? {})) {
      if (a?.a === "attack") {
        const g = { chop: 1.25, slashL: 1, slashR: 1, thrust: 0.9 }[a.g ?? "chop"];
        for (const f of foes) {
          const d = Math.hypot(f.x - P.x, f.z - P.z);
          if (d < (a.g === "thrust" ? 3.2 : 2.2)) {
            f.hp -= Math.round(6 * g); emit({ t: "hit", targetId: f.id, amount: Math.round(6 * g) });
            if (f.hp <= 0) { const xp = 12; P.xp += xp;
              emit({ t: "kill", foeId: f.id, xp }); emit({ t: "sound", s: "foe_die", pos: [f.x, 0, f.z] });
              if (P.xp >= 100 * P.level * P.level) { P.level++; emit({ t: "levelup", level: P.level, attrPoint: P.level % 5 === 0 ? 1 : 0 }); }
              foes.splice(foes.indexOf(f), 1); }
            break;
          }
        }
      }
    }
    if (c.interact) {
      const it = items.find(i => Math.hypot(i.x - P.x, i.z - P.z) < 1.5);
      if (it) { items.splice(items.indexOf(it), 1); emit({ t: "loot", item: it }); }
      else if (Math.hypot(31 - P.x, 4 - P.z) < 2) { emit({ t: "newfloor", floor: fl + 1 });
        emit({ t: "floorplan", plan: floorplan() }); }
    }
  };

  const snap = () => ({ tick, floor: fl,
    you: { id: 1, race: spec.race, pos: [P.x, 0, P.z], yaw: P.yaw, pitch: P.pitch,
      state: "alive", hp: P.hp, hpMax: P.hpMax, mp: P.mp, mpMax: P.mpMax,
      level: P.level, xp: P.xp, xpNext: 100 * P.level * P.level, ac: P.ac,
      attrs, mr: {}, bars: { L: [], R: [] }, buffs: [], knownSpells: known,
      cooldowns: { L: 0, R: 0 } },
    players: [], foes: foes.map(f => ({ id: f.id, kind: f.kind, tier: 1,
      pos: [f.x, 0, f.z], yaw: f.yaw, anim: "walk", hp: f.hp, hpMax: f.hpMax, status: [] })),
    items: items.map(i => ({ ...i, pos: [i.x, 0, i.z] })), containers: [], traps: [],
    traders: [], graves: [], projectiles: [], map: { cells: [] }, floorCleared: false });

  let last = performance.now(), acc = 0;
  const frame = now => { acc += now - last; last = now;
    while (acc > 1000 / 60) { acc -= 1000 / 60; tick++;
      for (const f of foes) { const t = f.path[(f.i + 1) % f.path.length];
        const d = Math.hypot(t[0] - f.x, t[1] - f.z);
        if (d < 0.1) { f.i = (f.i + 1) % f.path.length; } else {
          f.x += (t[0] - f.x) / d * 0.02; f.z += (t[1] - f.z) / d * 0.02;
          f.yaw = Math.atan2(t[0] - f.x, t[1] - f.z); } } }
    if (tick % 2 === 0) snapSubs.forEach(cb => cb(snap()));
    while (evq.length) { const e = evq.shift(); evSubs.forEach(cb => cb(e)); }
    requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  emit({ t: "floorplan", plan: floorplan() });

  return { command: cmd, localId: 1,
    onSnapshot: cb => snapSubs.push(cb), onEvent: cb => evSubs.push(cb),
    save: () => JSON.stringify({ floor: fl, player: P, foes, items }) };
}
```

## APPENDIX B — PROTOCOL EXAMPLES (Phase 9 + stub server)

```json
C→S { "t": "hello", "name": "Urist", "password": "hunter2" }
S→C { "t": "welcome", "you": 2, "snap": { "…full snapshot…": 0 } }
C→S { "t": "input", "cmd": { "seq": 9, "move": [0, 0, -1], "look": { "yaw": 1.2, "pitch": 0 }, "hand": { "L": { "a": "attack", "g": "chop" } } } }
S→C { "t": "delta", "d": { "players": [ { "id": 1, "pos": [12.1, 0, 8.4], "yaw": 1.19 } ], "foes": [ { "id": 71, "pos": [8.2, 0, 9.1], "anim": "walk" } ] } }
S→C { "t": "event", "e": { "t": "kill", "foeId": 73, "xp": 24 } }
S→C { "t": "bye", "why": "runended" }
```

## APPENDIX C — DOCUMENT MAP

`decisions-log.md` — every ruling with owner quotes (the law; §13 = world/lore/boss).
`ART-MANIFEST.md` v1.2 — assets, filenames, QA (`tools/texqa.py`, `tools/seamtest.html`),
delivery log. This guide — the plan. When documents conflict: decisions log > this
guide > manifest > your judgment (and your judgment goes in QUESTIONS.md, never into
the game).


### Canid facial refinement rebuild (2026-10-14)

After the creature/adopt-canids build, run `/home/jerr/.local/bin/blender -b -t 4 --python tools/artbuild/refine_canid_faces.py` from the project root. The builder can also run alone from the retained licensed body/rig baselines in `art/source/references/canid-base/`; it rebuilds the four editable sources, GLBs and manifests. Validate exports with `node tools/canid-detail-regressions.mjs`. Baseline attribution is retained in that reference directory and `Fox-LICENSE.md`.


Bat refinement rebuild: `/home/jerr/.local/bin/blender -b -t 4 --python tools/artbuild/build_bestiary.py -- bat` builds only the bat via `bat_sculpt.py`, retaining other species. Validate with `node tools/bat-detail-regressions.mjs`.


Spider refinement rebuild: `/home/jerr/.local/bin/blender -b -t 4 --python tools/artbuild/build_bestiary.py -- spider` selects only the spider via `spider_sculpt.py`. Validate with `node tools/spider-detail-regressions.mjs`. Other species stay in the merged bestiary manifest.


Scorpion refinement rebuild: `/home/jerr/.local/bin/blender -b -t 4 --python tools/artbuild/build_bestiary.py -- scorpion` builds only the scorpion using `scorpion_sculpt.py`, merging other species in the manifest. Validate with `node tools/scorpion-detail-regressions.mjs`; production visual review group `scorpions` in `client/render/mammal-check.html`, full-pipeline crowd type Scorpions.


Ant refinement rebuild: `/home/jerr/.local/bin/blender -b -t 4 --python tools/artbuild/build_bestiary.py -- ant` selects only the ant via `ant_sculpt.py`, preserving other species in the merged bestiary manifest. Validate `node tools/ant-detail-regressions.mjs`. Review group `ants` in `client/render/mammal-check.html`; combat fixture crowd type Ants includes normal/fire/soldier variants.


2026-10-14 aquatic retirement: no aquatic roster, flooded rooms, confinement or aquatic asset builder remains active. build_remaining_animals.py builds nine land/air species; crocodiles use land behavior. Legacy save compatibility is covered by `node tools/land-roster-regressions.mjs`. Current animal/effect checklist is NONHUMANOID-CREATURES.txt (25 meshes/51 kinds/nine families). Retired sources/assets preserved outside shipped art under .design-backup/aquatic-removal-pass/.


Giant beetle rebuild: `/home/jerr/.local/bin/blender -b -t 4 --python-exit-code 1 --python tools/artbuild/build_bestiary.py -- giantbeetle`. Validate `node tools/beetle-detail-regressions.mjs`. Review group beetles in client/render/mammal-check.html; full-pipeline crowd type Giant beetles uses kind beetle_giant.


Centipede rebuild: `/home/jerr/.local/bin/blender -b -t 4 --python-exit-code 1 --python tools/artbuild/build_remaining_animals.py -- centipede`. Selected-species builds merge the nine-species manifest; accepted primates remain untouched. Validate `node tools/centipede-detail-regressions.mjs`. Studio group centipedes; full-pipeline crowd type Centipedes.


Final bee/raven/serpent/horse models (2026-10-14): `blender -b -t 4 --python-exit-code 1 --python tools/artbuild/build_remaining_animals.py -- bee raven snake cobra horse`. Geometry/pose helper `tools/artbuild/final_animals_sculpt.py`; selected builds merge the nine-entry remaining-animal manifest. Validate with `node tools/final-creature-regressions.mjs` and `node tools/combat-feedback-regressions.mjs`. Production review groups `bees`, `ravens`, `serpents`, `horses` expose Hold pose/Pose fraction. Full-pipeline Mixed graphics pass + Auto walk + Spell stress + Juice stress + Both borders exercises the combined render pipeline. Shake-off remains the existing game option; OS reduced-motion preference also suppresses shake and border pulsing.


Spell readability pass (2026-10-14): `node tools/spell-fx-regressions.mjs` and `node tools/weapon-animation-regressions.mjs` validate effect pooling, shared school resources, trail reuse/orientation, school metadata and hand presentation. Review `client/render/spell-check.html`: Impact/Flight/Cast/Periodic/Melee, Hold/Age, foreground Occluder. This deterministic fixture uses production shaders; full lighting/post/audio/combat testing remains in `pipeline-check.html`, whose Spell school selector can isolate each school. `ImpactPool` is fixed at 24 effects/two instanced batches; FX keeps 600 particles. Projectile static resources are shared and tagged for existing disposal rules; trail buffers/sample records remain owned by each projectile. Optional `FX.update` renderHeight must be the internal target height, while `updateProjectile` optionally takes the viewer position for facing ribbons.

The full-pipeline fixture's Impact preview button emits the selected school's visual burst at the crowd-view target. It changes no foe health or saved-run state; use it for production lighting/post screenshots after stopping auto-walk and hiding diagnostics.
