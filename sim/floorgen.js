// sim/floorgen.js — procedural rectangular floor generation (§13/§15 + guide §3.3).
// Full-space layout: rooms fill the whole floor (buildings don't waste space).
// Deterministic given the run's RNG state: World derives each floor's child RNG
// from the live run stream, so the same seed + same play gives the same tower
// (a different fight earlier gives different later floors).
// Output: a floor object whose `.plan` matches the guide's floorplan schema EXACTLY;
// the extra fields (traps, containers, caches, foes, trader, grave) are
// sim-side state the client never needs to see.

import { BAL } from "../balance.js";
import { SCHOOLS } from "./schools.js";
import { pickFoeKind, populationFor, FOES, foeHp, difficultyMults } from "./foes.js";

const F = BAL.floors;

const NEUTRAL_FLOORS = ["roughstone", "cobble", "plank", "dirt", "gravel", "grate"];
const NEUTRAL_CEILS = ["beams", "coffered", "vault", "plaster", "truss", "rivetmetal"];
const DOOR_MATERIALS = ["wood", "stone", "copper", "bronze", "iron", "mithril"];
const DOOR_STYLES = ["plank", "paneled", "barred"];
const TRAPS = [
  { id: "falling_rock", school: "ballista", desc: "heavy damage + brief stun" },
  { id: "water_pit", school: "viscus", desc: "fall in, climb out takes a second" },
  { id: "gas_vent", school: "miasma", desc: "blindness + slow" },
  { id: "arc_jet", school: "plasma", desc: "damage + brief stun" },
  { id: "wailing_rune", school: "pneuma", desc: "fear + mana burn" },
  { id: "spore_snare", school: "vita", desc: "poison DoT + brief root" },
];
const ELECTRONIC_PROPS = ["wallpanel", "cablebundle", "ventfan", "console",
  "servicehatch", "warninglight", "conduit"];

// ---- geometry ----

export function floorSize(rng, floor) {
  const long = Math.max(F.longMin, Math.round(F.longStart - F.taperPerFloor * (floor - 1)));
  const ratio = F.shortRatioMin + rng.float() * (F.shortRatioMax - F.shortRatioMin);
  const short = Math.max(10, Math.round(long * ratio));
  return rng.chance(0.5) ? { w: long, h: short } : { w: short, h: long };
}

// Split the rectangle into rooms (guillotine cuts, 1-cell walls).
// Every cell of the floor belongs to a room or a wall — full space usage.
function splitRooms(rng, x, z, w, h, out) {
  const MIN = 5; // min room inner size (incl. shared walls)
  if (w <= MIN * 2 + 1 && h <= MIN * 2 + 1) {
    out.push({ x, z, w, h }); return out;
  }
  const canX = w >= MIN * 2 + 1, canZ = h >= MIN * 2 + 1;
  if (canX && (!canZ || rng.chance(0.5))) {
    const cut = x + MIN + rng.int(0, w - MIN * 2 - 1);
    splitRooms(rng, x, z, cut - x, h, out);
    splitRooms(rng, cut + 1, z, x + w - cut - 1, h, out);
  } else {
    const cut = z + MIN + rng.int(0, h - MIN * 2 - 1);
    splitRooms(rng, x, z, w, cut - z, out);
    splitRooms(rng, x, cut + 1, w, z + h - cut - 1, out);
  }
  return out;
}

// Cells inside a room (interior, walls are the grid lines around rooms).
const cellsOf = (r) => {
  const c = [];
  for (let x = r.x; x < r.x + r.w; x++)
    for (let z = r.z; z < r.z + r.h; z++) c.push([x, z]);
  return c;
};

// Interaction ranges never overlap at this spacing: anywhere within 1.8 m of
// the stairs is > 2.2 m from the trader (1.8 + 2.2, plus margin).
const CLEAR = 4.1;
// First cell of `cells` at least CLEAR from every point in `avoid`; else the
// cell farthest from the nearest of them. No RNG — keeps floor streams stable.
function clearCell(cells, avoid) {
  let best = cells[0], bestD = -1;
  for (const c of cells) {
    const d = Math.min(...avoid.map((a) => Math.hypot(c[0] - a[0], c[1] - a[1])));
    if (d >= CLEAR) return c;
    if (d > bestD) { bestD = d; best = c; }
  }
  return best;
}

// ---- generation ----

// generateFloor(rng, floor, graveRecord?) -> floor object
//   floor.plan        — EXACT guide §3.3 floorplan schema (client builds from this)
//   floor.state       — sim-side: traps, containers, caches, foes, trader, grave
export function generateFloor(rng, floor, graveRecord = null, difficulty = 5) {
  const diff = difficultyMults(difficulty);
  const { w, h } = floorSize(rng, floor);
  const area = w * h;

  // Theme roll: ~1/8 of floors take a dominant school (weights palette/traps).
  const themed = rng.chance(F.themeChance) ? rng.pick(SCHOOLS) : null;

  // Rooms + wall cells.
  const rooms = splitRooms(rng, 1, 1, w - 2, h - 2, []);
  const roomCells = rooms.map((r) => cellsOf(r));
  const cellRoom = new Map();
  roomCells.forEach((cells, i) => cells.forEach(([x, z]) => cellRoom.set(x + "," + z, i)));
  const inRoom = (x, z) => cellRoom.has(x + "," + z);

  // Border walls + implicit room boundary walls (rooms were cut with shared 1-cell
  // gaps = walls). Compute wall cells: border + cut lines.
  const walls = [];
  for (let x = 0; x < w; x++) { walls.push([x, 0]); walls.push([x, h - 1]); }
  for (let z = 1; z < h - 1; z++) { walls.push([0, z]); walls.push([w - 1, z]); }
  // cut lines: any cell not in a room is a wall
  for (let x = 1; x < w - 1; x++)
    for (let z = 1; z < h - 1; z++) if (!inRoom(x, z)) walls.push([x, z]);

  // ---- doors: connect adjacent rooms through shared walls (spanning + loops) ----
  // A door is a 1-cell OPENING: its cell is removed from plan.walls so it is
  // physically passable (sim has no door state yet — see QUESTIONS.md). A
  // connectivity repair after spawn/stairs guarantees spawn → stairs + all rooms.
  const doors = [];
  const carved = new Set();               // "x,z" wall cells opened into doorways
  const keyOf = (x, z) => x + "," + z;
  const doorMat = () => {
    const mats = DOOR_MATERIALS.filter((m) =>
      m !== "mithril" || floor >= F.mithrilDoorFrom);
    const target = Math.min(8, 1 + Math.floor(floor / 10));
    return rng.weighted(mats.map((m) => {
      const t = { wood: 1, stone: 2, copper: 3, bronze: 4, iron: 5, mithril: 8 }[m];
      return [m, 1 / (1 + Math.abs(t - target) ** 2)];
    }));
  };
  // every candidate opening between each pair of rooms that share a wall cell
  const pairCands = new Map();            // "a:b" (a<b) -> [[x, z, axis], ...]
  for (let a = 0; a < rooms.length; a++) {
    for (const [x, z] of roomCells[a]) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        if (nx <= 0 || nz <= 0 || nx >= w - 1 || nz >= h - 1) continue;
        const b = cellRoom.get((nx + dx) + "," + (nz + dz));
        if (b === undefined || b === a) continue;
        const k = a < b ? a + ":" + b : b + ":" + a;
        if (!pairCands.has(k)) pairCands.set(k, []);
        pairCands.get(k).push([nx, nz, dz !== 0 ? "z" : "x"]);
      }
    }
  }
  const carveDoor = ([x, z, axis]) => {
    const k = keyOf(x, z);
    if (carved.has(k)) return false;
    carved.add(k);
    doors.push({
      x, z, axis, material: doorMat(), style: rng.pick(DOOR_STYLES),
      // owner ruling 2026-10-04: some doors spawn ajar (passable); the very
      // first door — the spawn room's exit — is always ajar so nobody starts
      // sealed in. No locks this pass; E opens any closed door.
      open: doors.length === 0 ? true : rng.chance(F.ajarChance),
    });
    return true;
  };
  // spanning tree over the room graph: one door per newly joined room. Crucially,
  // a room is only marked joined when a door was ACTUALLY carved (the old code
  // marked it linked even when tryDoor failed — sealing rooms off).
  const adj = rooms.map(() => new Set());
  for (const k of pairCands.keys()) {
    const [a, b] = k.split(":").map(Number);
    adj[a].add(b); adj[b].add(a);
  }
  const joined = new Set([0]);
  const queue = [0];
  while (queue.length) {
    const a = queue.shift();
    for (const b of [...adj[a]].filter((x) => !joined.has(x))) {
      const k = a < b ? a + ":" + b : b + ":" + a;
      const cands = (pairCands.get(k) ?? []).filter((c) => !carved.has(keyOf(c[0], c[1])));
      if (!cands.length) continue;        // guillotine dual is connected; safety only
      carveDoor(rng.pick(cands));
      joined.add(b); queue.push(b);
    }
  }
  // extra loop doors (buildings have circulation) — F.loopDoorChance of adjacent
  // pairs (owner 2026-10-06: was a hardcoded 0.30, averaging 54 doors/floor)
  for (const k of pairCands.keys()) {
    if (!rng.chance(F.loopDoorChance ?? 0.30)) continue;
    const cands = (pairCands.get(k) ?? []).filter((c) => !carved.has(keyOf(c[0], c[1])));
    if (cands.length) carveDoor(rng.pick(cands));
  }

  // ---- spawn + stairs (stairs ≥ 80% of the floor diagonal from spawn) ----
  const spawnRoom = 0;
  const spawn = roomCells[spawnRoom][Math.floor(roomCells[spawnRoom].length / 2)];
  let stairs = null, stairsRoom = 0, bestD = -1;
  for (let i = 0; i < rooms.length; i++) {
    if (i === spawnRoom) continue;
    const c = roomCells[i][0];
    const d = Math.hypot(c[0] - spawn[0], c[1] - spawn[1]);
    if (d > bestD) { bestD = d; stairs = c; stairsRoom = i; }
  }
  if (bestD < F.stairs.awayFromSpawn * Math.hypot(w, h)) {
    // pick the farthest corner cell of the farthest room
    for (const [x, z] of roomCells[stairsRoom]) {
      const d = Math.hypot(x - spawn[0], z - spawn[1]);
      if (d > bestD) { bestD = d; stairs = [x, z]; }
    }
  }

  // ---- connectivity guarantee (owner requirement): flood from spawn and carve
  // doorways until every room — hence the stairs, shaft and trader — is reachable.
  // Normally the spanning tree already suffices; this is the hard safety net. ----
  const wallSet = new Set(walls.map(([x, z]) => keyOf(x, z)));
  for (const k of carved) wallSet.delete(k);
  const walkable = (x, z) => !wallSet.has(keyOf(x, z));
  const flood = (sx, sz) => {
    const seen = new Set([keyOf(sx, sz)]);
    const q = [[sx, sz]];
    let head = 0;
    while (head < q.length) {
      const [x, z] = q[head++];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
        const k = keyOf(nx, nz);
        if (seen.has(k) || !walkable(nx, nz)) continue;
        seen.add(k); q.push([nx, nz]);
      }
    }
    return seen;
  };
  let reach = flood(spawn[0], spawn[1]);
  let repairGuard = 0;
  while (repairGuard++ <= rooms.length * 4) {
    let carvedAny = false;
    for (let i = 0; i < rooms.length; i++) {
      if (roomCells[i].some(([x, z]) => reach.has(keyOf(x, z)))) continue;
      // carve the first boundary wall cell of room i touching the reached region
      let cell = null;
      for (const [x, z] of roomCells[i]) {
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, nz = z + dz;
          if (nx <= 0 || nz <= 0 || nx >= w - 1 || nz >= h - 1) continue;
          if (!wallSet.has(keyOf(nx, nz))) continue;
          const touchesReach = [[1, 0], [-1, 0], [0, 1], [0, -1]]
            .some(([ox, oz]) => reach.has(keyOf(nx + ox, nz + oz)));
          if (touchesReach) { cell = [nx, nz, dz !== 0 ? "z" : "x"]; break; }
        }
        if (cell) break;
      }
      if (cell) {
        carveDoor(cell);
        wallSet.delete(keyOf(cell[0], cell[1]));
        reach = flood(spawn[0], spawn[1]);
        carvedAny = true;
      }
    }
    if (!carvedAny) break;
  }

  // ---- doorway dressing (owner 2026-10-06: adjacent openings read as ONE
  // double/triple door, so they share material + style + axis — no more
  // mismatched leaves side by side). Runs after ALL carving (tree + loops +
  // repair). Open states stay independent (gameplay, not looks).
  {
    const byCell = new Map(doors.map((d) => [keyOf(d.x, d.z), d]));
    const seenD = new Set();
    for (const d of doors) {
      const k0 = keyOf(d.x, d.z);
      if (seenD.has(k0)) continue;
      const run = [d];
      seenD.add(k0);
      const q = [[d.x, d.z]];
      let head = 0;
    while (head < q.length) {
        const [x, z] = q[head++];
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nb = byCell.get(keyOf(x + dx, z + dz));
          if (nb && !seenD.has(keyOf(nb.x, nb.z))) {
            seenD.add(keyOf(nb.x, nb.z)); run.push(nb); q.push([nb.x, nb.z]);
          }
        }
      }
      if (run.length > 1) {
        for (const m of run) { m.material = d.material; m.style = d.style; m.axis = d.axis; }
      }
    }
  }

  // ---- shaft (rare skip-ahead, one-way) ----
  let shaft = null;
  if (rng.chance(F.shaftChance)) {
    const skip = F.shaftSkipMin + rng.int(0, F.shaftSkipMax - F.shaftSkipMin);
    const shaftRoom = rooms.length > 2 ? 1 + rng.int(0, rooms.length - 2) : spawnRoom;
    const c = roomCells[shaftRoom][rng.int(0, roomCells[shaftRoom].length - 1)];
    shaft = { x: c[0], z: c[1], to: floor + skip };
    // never on top of the stairs: interact() checks stairs first, so a shaft
    // there could never be used. Deterministic nudge (no extra RNG draws).
    if (Math.hypot(c[0] - stairs[0], c[1] - stairs[1]) < CLEAR) {
      const alt = clearCell(roomCells[shaftRoom], [stairs]);
      shaft.x = alt[0]; shaft.z = alt[1];
    }
  }

  // ---- traps (~1/60 cells, mostly visible) ----
  const trapSchoolWeights = (s) => themed === s ? 2 : 1;
  const traps = [];
  const nTraps = Math.round(area * F.trapPerCells);
  const freeCells = [];
  for (let i = 1; i < rooms.length; i++) for (const c of roomCells[i]) freeCells.push(c);
  const shuffledFree = rng.shuffle(freeCells);
  for (let i = 0; i < nTraps && i < shuffledFree.length; i++) {
    const [x, z] = shuffledFree[i];
    const trap = rng.weighted(TRAPS.map((t) => [t, trapSchoolWeights(t.school)]));
    traps.push({ x, z, ...trap, hidden: rng.chance(F.hiddenTrapChance), sprung: false });
  }

  // ---- loot: containers (~1/160), hidden caches (~1/60) ----
  const containers = [], caches = [];
  let ci = nTraps;
  const nChests = Math.round(area * F.containerPerCells);
  for (let i = 0; i < nChests && ci < shuffledFree.length; i++, ci++) {
    const [x, z] = shuffledFree[ci];
    containers.push({ x, z, kind: "chest", opened: false });
  }
  const nCaches = Math.round(area * F.cachePerCells);
  for (let i = 0; i < nCaches && ci < shuffledFree.length; i++, ci++) {
    const [x, z] = shuffledFree[ci];
    caches.push({ x, z, kind: "cache", opened: false });
  }

  // ---- gravestone (past hero deaths on this floor — near the stairs) ----
  let grave = null;
  if (graveRecord) {
    const gx = Math.max(1, Math.min(w - 2, stairs[0] + rng.int(-2, 2)));
    const gz = Math.max(1, Math.min(h - 2, stairs[1] + rng.int(-2, 2)));
    grave = { x: gx, z: gz, name: graveRecord.name, floor, looted: false };
  }

  // ---- foes (pre-populated only; cleared stays cleared; level+amount scaling) ----
  const pop = Math.max(1, Math.round(populationFor(rng, floor, area) * diff.count));
  const foes = [];
  const occupied = new Set([...traps, ...containers].map(t => keyOf(t.x, t.z)));
  const foeCells = rng.shuffle(freeCells.filter(([x, z]) => !occupied.has(keyOf(x,z))));
  for (let i = 0; i < pop && i < foeCells.length; i++) {
    const [x, z] = foeCells[i];
    const kind = pickFoeKind(rng, floor), cell = [x, z];
    const def = FOES[kind];
    const foe = {
      // jitter around the cell CENTER — around the corner it put ~half of all
      // foes inside a neighboring wall cell (found 2026-10-05)
      id: i + 1, kind, x: cell[0] + 0.5 + rng.float() * 0.6 - 0.3, z: cell[1] + 0.5 + rng.float() * 0.6 - 0.3,
      yaw: rng.float() * Math.PI * 2, hp: Math.max(1, Math.round(foeHp(def) * diff.hp)), hpMax: Math.max(1, Math.round(foeHp(def) * diff.hp)),
      state: "idle", anim: "idle", atkCd: 0,
    };
    if (def.cat === "humanoid") { // Tower crew: one school + a race body each; wand users carry charges
      foe.school = rng.pick(SCHOOLS);
      foe.race = rng.pick(["elf", "human", "dwarf"]); // owner 2026-10-05: crew take the three races' shapes
      if (def.flags.kit === "wand") foe.charges = rng.int(...BAL.foes.magic.wandCharges);
    }
    foes.push(foe);
  }

  // ---- trader (from floor 2, ~25%; school-driven barter) ----
  let trader = null;
  if (floor >= F.traderFromFloor && rng.chance(F.traderChance)) {
    const race = rng.chance(0.5) ? "elf" : "dwarf";
    // keep the trader clear of stairs + shaft (review 2026-10-05 #2): interact()
    // checks the trader (2.2 m) before the stairs (1.8 m), so a trader on the
    // stairs cell made the floor impossible to leave.
    const avoid = [stairs, ...(shaft ? [[shaft.x, shaft.z]] : [])];
    const c = clearCell(roomCells[rooms.length - 1], avoid);
    trader = { race, x: c[0], z: c[1], state: "idle", stock: null, offers: null };
  }

  // ---- electronics creep (from floor 20; full shift at 100) ----
  const props = [], lights = [];
  // Decor must never sit in a doorway or on the cells in front of one, nor on the
  // stairs / shaft / spawn (owner 2026-10-05: decor blocked doors).
  const keepClear = [...doors.map((d) => [d.x, d.z]), stairs, spawn, ...(shaft ? [[shaft.x, shaft.z]] : [])].filter(Boolean);
  const blockedForDecor = (c) => keepClear.some((k) => Math.abs(k[0] - c[0]) <= 1 && Math.abs(k[1] - c[1]) <= 1);
  const decorCells = (cells) => { const ok = cells.filter((c) => !blockedForDecor(c)); return ok.length ? ok : null; };
  const elecChance = floor >= F.electronicsFrom
    ? Math.min(F.electronicsCap, F.electronicsChancePerFloor * (floor - F.electronicsFrom)) : 0;
  for (let i = 0; i < rooms.length; i++) {
    const c = roomCells[i];
    // braziers light most rooms
    const free = decorCells(c);
    if (free && rng.chance(0.7)) {
      const mid = free[Math.floor(free.length / 2)];
      props.push({ kind: "brazier", x: mid[0], z: mid[1], rot: rng.float() * 6.28 });
      lights.push({ x: mid[0], z: mid[1], kind: "brazier" });
    }
    if (free && rng.chance(elecChance)) {
      const kind = rng.pick(ELECTRONIC_PROPS);
      const p = free[rng.int(0, free.length - 1)];
      props.push({ kind: `elec_${kind}`, x: p[0], z: p[1], rot: rng.float() * 6.28 });
      if (kind === "console" || kind === "warninglight")
        lights.push({ x: p[0], z: p[1], kind: "screen" });
    }
    if (free && rng.chance(0.35)) { // plain decor
      const kind = rng.pick(["crate", "barrel", "rubble", "bonepile", "skull", "pillar", "bookshelf", "table", "chair", "banner"]);
      const p = free[rng.int(0, free.length - 1)];
      props.push({ kind, x: p[0], z: p[1], rot: rng.float() * 6.28 });
    }
  }

  // ---- floor/ceiling textures per room (theme-weighted) ----
  const pickTex = (list, schoolList) => {
    if (themed && rng.chance(0.6)) return `tex_${schoolList}_${themed}`;
    return `tex_${schoolList}_${rng.pick(list)}`;
  };
  const texRooms = rooms.map(() => ({
    floorTex: pickTex(NEUTRAL_FLOORS, "floor"),
    ceilTex: pickTex(NEUTRAL_CEILS, "ceil"),
  }));

  // ---- assemble ----
  const wallTex = floor >= F.techWallFrom ? "tex_wall_tech" : "tex_wall_masonry";
  const plan = {
    w, h, wallHeight: 3,
    walls: walls.filter(([x, z]) => !carved.has(keyOf(x, z))), // doorways are open cells
    wallTex,
    rooms: rooms.map((r, i) => ({
      x: r.x, z: r.z, w: r.w, h: r.h,
      floorTex: texRooms[i].floorTex, ceilTex: texRooms[i].ceilTex,
    })),
    corridor: { floorTex: "tex_floor_roughstone", ceilTex: "tex_ceil_plaster" },
    doors,
    theme: themed,
    stairs: { x: stairs[0], z: stairs[1] },
    shaft,
    props,
    lights,
    spawn,
  };
  return {
    floor, w, h, plan,
    doorMap: new Map(doors.map((d) => [keyOf(d.x, d.z), d])), // sim-side closed-door lookup
    traps, containers, caches, wallSet,
    trapMap: new Map(traps.map(t => [keyOf(t.x, t.z), t])), discovered: new Set(),
    foes, trader, grave,
    cleared: false, xpEarnedOnFloor: 0, enteredAt: 0,
  };
}
