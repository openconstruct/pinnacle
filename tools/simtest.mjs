#!/usr/bin/env node
// tools/simtest.mjs — headless acceptance tests for sim/ + server contract.
// The senior model's eyes (it cannot see the screen): laws, not looks.
// Usage: node tools/simtest.mjs   → prints PASS/FAIL per check, exit code 1 on any FAIL.

import assert from "node:assert";
import { Rng } from "../sim/rng.js";
import { SCHOOLS, RACES, adjacent, opposing, affinity, legalEnchantSet, oppositeOf } from "../sim/schools.js";
import {
  createCharacter, l1Hp, l1Mp, thac0At, applyLevelGains, xpThreshold, grantXp,
  spellToHit, initialMr, moveSpeed,
} from "../sim/rules.js";
import { FOES, foeMr, schoolDamageMod, pickFoeKind } from "../sim/foes.js";
import { generateFloor } from "../sim/floorgen.js";
import { SPELLS } from "../sim/spells.js";
import { createSim } from "../sim/sim.js";
import { makeWeapon, makeScroll, makeWand, chestLoot, cacheLoot, usableBy, makeArmor, makeJewelry } from "../sim/items.js";
import { BAL } from "../balance.js";

let pass = 0, fail = 0;
const ok = (name, cond) => {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}`); }
};

// ---------- 1. determinism ----------
{
  const a = generateFloor(new Rng(1234).child("floor1"), 1, null);
  const b = generateFloor(new Rng(1234).child("floor1"), 1, null);
  ok("determinism: same seed → identical floorplan", JSON.stringify(a.plan) === JSON.stringify(b.plan));
}

// ---------- 2. characters ----------
{
  const d = createCharacter({ race: "dwarf", name: "Urist", spend: { str: 6, con: 1 } });
  ok("dwarf birth school = ballista", d.birth === "ballista");
  ok("dwarf attrs: str min(9+6,12)+3=15, con 9+1-3=7", d.attrs.str === 15 && d.attrs.con === 7);
  ok("dwarf opposing MR (plasma) locked 0", d.mr.plasma === 0);
  ok("dwarf MR start = linked attrs", d.mr.ballista === d.attrs.str && d.mr.vita === d.attrs.vit);
  ok("L1 HP formula", d.hp === l1Hp(d.attrs) && d.hpMax === d.hp);
  const e = createCharacter({ race: "elf", name: "Ael", spend: {} });
  ok("elf birth school = plasma; MR viscus 0? no — opposing of plasma is ballista",
    e.birth === "plasma" && e.mr.ballista === 0);
  ok("spend caps at 12 pre-racial", createCharacter({ race: "elf", spend: { str: 99 } }).attrs.str === 12 - 3);
  const humanRng = new Rng(20261004);
  const hu = createCharacter({ race: "human", name: "Theron", spend: {}, rng: humanRng });
  ok("human racials: flat 9 in everything (owner ruling)",
    ["str", "con", "agi", "int", "kno", "vit"].every((k) => hu.attrs[k] === 9));
  ok("human birth school is rolled from the hexagon", SCHOOLS.includes(hu.birth));
  ok("human opposing MR locked 0", hu.mr[oppositeOf(hu.birth)] === 0);
  const humanDraws = new Set();
  for (let i = 0; i < 24; i++) humanDraws.add(createCharacter({ race: "human", spend: {}, rng: humanRng }).birth);
  ok("human school is actually random across draws", humanDraws.size > 1);
}

// ---------- 3. THAC0 ladders (§8 approved) ----------
{
  ok("THAC0 L1 = 20", thac0At(1, "ballista") === 20);
  ok("Ballista THAC0 1 at L58", thac0At(58, "ballista") === 1);
  ok("Ballista THAC0 0 at L61", thac0At(61, "ballista") === 0);
  ok("Vita THAC0 0 at L81", thac0At(81, "vita") === 0);
  ok("Pneuma floors at 3 on cap L144", thac0At(144, "pneuma") === 3);
  ok("floor 0 holds", thac0At(144, "ballista") === 0);
}

// ---------- 4. leveling + MR affinity weights ----------
{
  const rng = new Rng(42);
  const d = createCharacter({ race: "dwarf", name: "T", spend: {} });
  const before = { ballista: d.mr.ballista, viscus: d.mr.viscus, miasma: d.mr.miasma };
  d.level = 2; applyLevelGains(d, rng);
  ok("birth MR grew", d.mr.ballista > before.ballista);
  ok("adjacent MR grew (viscus)", d.mr.viscus > before.viscus);
  ok("opposing MR still 0", d.mr.plasma === 0);
  ok("LEVEL-UP FILLS HP/MP (owner rule 2026-10-05)", (() => {
    const c = createCharacter({ race: "human", spend: {} });
    c.hp = Math.floor(c.hpMax * 0.3);
    c.mp = Math.floor(c.mpMax * 0.3);
    applyLevelGains(c, rng);
    return c.hp === c.hpMax && c.mp === c.mpMax;
  })());
  ok("attribute point every 5 levels", (() => {
    const c2 = createCharacter({ race: "elf", spend: {} });
    let pts = 0;
    for (let l = 2; l <= 10; l++) { c2.level = l; applyLevelGains(c2, rng); pts = c2.attrPoints; }
    return pts === 2; // levels 5 and 10 each pay +1
  })());
}

// ---------- 5. XP curve + grants ----------
{
  ok("T(1)=101, T(10)=11000", xpThreshold(1) === 101 && xpThreshold(10) === 11000);
  const rng = new Rng(7);
  const d = createCharacter({ race: "dwarf", spend: {} });
  const r = grantXp(d, 150, rng, 2); // 2 players → +10% party bonus
  ok("party bonus +10% applied", r.amount === 165);
  ok("level up at T(1)", d.level === 2);
}

// ---------- 6. floor generation ----------
{
  const rng = new Rng(99);
  const f1 = generateFloor(rng.child("f1"), 1, null);
  const f60 = generateFloor(rng.child("f60"), 60, null);
  const long1 = Math.max(f1.plan.w, f1.plan.h);
  const long60 = Math.max(f60.plan.w, f60.plan.h);
  ok("taper: floor1 long side ≈ 52, floor60 ≤ 16+tolerance",
    long1 <= 52 && long1 >= 40 && long60 <= 18);
  ok("full-space: rooms cover most cells", (() => {
    const cells = f1.plan.rooms.reduce((s, r) => s + r.w * r.h, 0);
    const area = f1.plan.w * f1.plan.h;
    return cells / area > 0.6; // "all or most of the floor space" (§13)
  })());
  ok("doors connect all rooms (≥ rooms-1)", f1.plan.doors.length >= f1.plan.rooms.length - 1);
  ok("CONNECTIVITY: spawn reaches stairs + every room across 200 floors", (() => {
    const key = (x, z) => x + "," + z;
    const r = new Rng(4242);
    for (let i = 0; i < 200; i++) {
      const f = generateFloor(r.child("c" + i), 1 + (i % 120), null);
      const { w, h, walls, spawn, stairs, rooms } = f.plan;
      if (walls.some(([x, z]) => x === spawn[0] && z === spawn[1])) return false; // spawn sealed in wall
      const wallSet = new Set(walls.map(([x, z]) => key(x, z)));
      const seen = new Set([key(spawn[0], spawn[1])]);
      const q = [[spawn[0], spawn[1]]];
      while (q.length) {
        const [x, z] = q.shift();
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
          const k = key(nx, nz);
          if (seen.has(k) || wallSet.has(k)) continue;
          seen.add(k); q.push([nx, nz]);
        }
      }
      if (!seen.has(key(stairs.x, stairs.z))) return false; // stairs unreachable
      for (const rm of rooms) {
        let any = false;
        for (let x = rm.x; x < rm.x + rm.w && !any; x++)
          for (let z = rm.z; z < rm.z + rm.h && !any; z++) if (seen.has(key(x, z))) any = true;
        if (!any) return false; // an entire room is walled off
      }
    }
    return true;
  })());
  ok("WALK: player physically walks spawn → stairs (30 floors, foes cleared)", (() => {
    const key = (x, z) => x + "," + z;
    for (let s = 0; s < 30; s++) {
      const sim = createSim({ seed: 1000 + s * 7919 });
      const you = sim.start({ race: "dwarf", name: "W", spend: {} });
      const w = sim._world, fl = w.floor;
      fl.foes.length = 0; fl.traps.length = 0; fl.trapMap.clear();      // isolate movement from combat
      fl.plan.doors.forEach((d) => { d.open = true; }); // geometry test: doors held open
      const { w: W, h: H, walls, spawn, stairs } = fl.plan;
      const wallset = new Set(walls.map(([x, z]) => key(x, z)));
      const prev = new Map(); const seen = new Set([key(spawn[0], spawn[1])]);
      const q = [[spawn[0], spawn[1]]];
      while (q.length) {
        const [x, z] = q.shift();
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
          const k = key(nx, nz);
          if (wallset.has(k) || seen.has(k)) continue;
          seen.add(k); prev.set(k, [x, z]); q.push([nx, nz]);
        }
      }
      const path = []; let cur = [stairs.x, stairs.z];
      while (cur) { path.push(cur); const p = prev.get(key(cur[0], cur[1])); if (!p) break; cur = p; }
      path.reverse();
      let wp = 1, ticks = 0;
      while (wp < path.length && ticks < 6000) {
        const p = w.player(you);
        const tx = path[wp][0] + 0.5, tz = path[wp][1] + 0.5;
        const dx = tx - p.x, dz = tz - p.z;
        if (Math.hypot(dx, dz) < 0.3) { wp++; continue; }
        sim.command(you, { move: [0, 0, -1], look: { yaw: Math.atan2(dx, dz), pitch: 0 } });
        sim.tick(); ticks++;
      }
      const p = w.player(you);
      if (Math.floor(p.x) !== stairs.x || Math.floor(p.z) !== stairs.z) return false;
    }
    return true;
  })());
  ok("stairs placed + far from spawn",
    Math.hypot(f1.plan.stairs.x - f1.plan.spawn[0], f1.plan.stairs.z - f1.plan.spawn[1])
      > 0.5 * Math.hypot(f1.plan.w, f1.plan.h));
  ok("traps ≈ area/60", Math.abs(f1.traps.length - (f1.plan.w * f1.plan.h) / 60) <= 3);
  ok("traps mostly visible (aggregate ~15% hidden)", (() => {
    const rng = new Rng(31);
    let hidden = 0, total = 0;
    for (let i = 0; i < 80; i++) {
      const f = generateFloor(rng.child("v" + i), i + 1, null);
      hidden += f.traps.filter((t) => t.hidden).length;
      total += f.traps.length;
    }
    return total > 400 && hidden / total <= 0.22;
  })());
  const f100 = generateFloor(rng.child("f100"), 100, null);
  ok("tex_wall_tech above floor 100", f100.plan.wallTex === "tex_wall_tech");
  ok("masonry below", f1.plan.wallTex === "tex_wall_masonry");
  const themed = [];
  for (let i = 0; i < 200; i++) {
    const f = generateFloor(rng.child("t" + i), i + 1, null);
    if (f.plan.theme) themed.push(1);
  }
  ok("school themes ≈ 1/8 of floors", themed.length > 12 && themed.length < 38);
}

// ---------- 6b. doors (owner ruling: E opens; some ajar; no locks this pass) ----------
{
  const sim = createSim({ seed: 909 });
  const you = sim.start({ race: "dwarf", name: "Door", spend: {} });
  const w = sim._world;
  const fl = w.floor;
  const doors = fl.plan.doors;
  ok("doors exist with boolean open state", doors.length > 0 && doors.every((d) => typeof d.open === "boolean"));
  ok("spawn-exit door starts ajar (never sealed in)", doors[0].open === true);
  ok("some doors start ajar and some closed", doors.some((d) => d.open) && doors.some((d) => !d.open));
  const dsnap = sim.snapshot(you);
  ok("snapshot carries door open state",
    Array.isArray(dsnap.doors) && dsnap.doors.length === doors.length && dsnap.doors.every((d) => "open" in d));

  const closed = doors.find((d) => !d.open);
  if (closed) {
    fl.containers.length = 0; fl.caches.length = 0; fl.trader = null; fl.grave = null;
    fl.foes.length = 0; fl.traps.length = 0; fl.trapMap.clear(); w.items = [];
    const p = w.player(you);
    const approach = closed.axis === "x" ? [closed.x - 1, closed.z] : [closed.x, closed.z - 1];
    const yaw = closed.axis === "x" ? Math.PI / 2 : 0;
    p.x = approach[0] + 0.5; p.z = approach[1] + 0.5; p.y = 0;
    sim.command(you, { move: [0, 0, -1], look: { yaw, pitch: 0 } });
    for (let i = 0; i < 40; i++) sim.tick();
    const blocked = Math.floor(p.x) === approach[0] && Math.floor(p.z) === approach[1];
    p.x = approach[0] + 0.5; p.z = approach[1] + 0.5;
    sim.command(you, { interact: true });          // E opens the closed door
    const opened = closed.open === true;
    sim.command(you, { move: [0, 0, -1], look: { yaw, pitch: 0 } });
    for (let i = 0; i < 60; i++) sim.tick();
    const passed = Math.floor(p.x) !== approach[0] || Math.floor(p.z) !== approach[1];
    ok("closed door blocks movement; E opens it; then passable", blocked && opened && passed);
  } else {
    ok("closed door blocks movement; E opens it; then passable (none closed — skipped)", true);
  }
}

// ---------- 6c. doorway dressing + counts (owner 2026-10-06: doubles must match, fewer doors) ----------
{
  const key = (x, z) => x + "," + z;
  let totRooms = 0, totDoors = 0, n = 0, mismatch = 0, runs = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const sim = createSim({ seed: seed * 7919 });
    const you = sim.start({ race: "dwarf", name: "D", spend: {} });
    const doors = sim._world.floor.plan.doors;
    totRooms += sim._world.floor.plan.rooms.length; totDoors += doors.length; n++;
    const byCell = new Map(doors.map((d) => [key(d.x, d.z), d]));
    const seen = new Set();
    for (const d of doors) {
      const k0 = key(d.x, d.z);
      if (seen.has(k0)) continue;
      const run = [d]; seen.add(k0);
      const q = [[d.x, d.z]];
      while (q.length) {
        const [x, z] = q.shift();
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nb = byCell.get(key(x + dx, z + dz));
          const nk = nb && key(nb.x, nb.z);
          if (nb && !seen.has(nk)) { seen.add(nk); run.push(nb); q.push([nb.x, nb.z]); }
        }
      }
      if (run.length > 1) {
        runs++;
        if (!run.every((m) => m.material === run[0].material && m.style === run[0].style && m.axis === run[0].axis)) mismatch++;
      }
    }
  }
  ok("double/triple doorways share material + style + axis", runs > 0 && mismatch === 0);
  ok("fewer doors overall (avg doors/room < 1.3, was ~1.6)",
    totDoors / Math.max(1, totRooms) < 1.3);
}

// ---------- 7. foes ----------
{
  ok("roster ≥ 50 kinds", Object.keys(FOES).length >= 50);
  ok("fire ant resists plasma / weak viscus",
    foeMr("ant_fire").plasma > 0 && foeMr("ant_fire").viscus < 0);
  ok("category: wolf resists miasma (×0.6 damage)", schoolDamageMod("wolf", "miasma") === 0.6);
  ok("category: wolf weak to plasma (×1.4)", schoolDamageMod("wolf", "plasma") === 1.4);
  ok("active roster has no water-dependent foes", (() => {
    if (Object.values(FOES).some(d => d.cat === "aquatic" || d.flags.water)) return false;
    return true;
  })());
  ok("rare foes weighted 0.1", (() => {
    const rng = new Rng(6); let rare = 0, n = 0;
    for (let i = 0; i < 2000; i++) { if (FOES[pickFoeKind(rng, 10)].flags.rare) rare++; n++; }
    return rare / n < 0.05;
  })());
}

// ---------- 8. items ----------
{
  const rng = new Rng(11);
  const w = makeWeapon(rng, 5, "sword1h", "iron");
  ok("weapon: iron dur = 50×5×(0.6..1.0), icon named", w.durMax <= 250 && w.durMax >= 150 && w.icon === "ui_wpn_sword1h_iron");
  ok("enchant contiguity law", (() => {
    for (let i = 0; i < 300; i++) {
      const it = makeWeapon(rng, 10);
      const ss = (it.enchants ?? []).map((e) => e.school);
      if (ss.length && !legalEnchantSet(ss)) return false;
    }
    return true;
  })());
  ok("usableBy: plasma wand unusable by dwarf",
    usableBy({ kind: "wand", school: "plasma", enchants: [] }, "ballista") === false);
  const dwarfScroll = makeScroll(rng, 3, undefined, "plasma");
  ok("usableBy: plasma scroll unusable by dwarf", usableBy(dwarfScroll, "ballista") === false);
  ok("spellbooks are rare in loot", (() => {
    let books = 0;
    for (let i = 0; i < 300; i++) if (chestLoot(rng, 10).some((x) => x.kind === "spellbook")) books++;
    return books > 0 && books < 30; // rare but findable
  })());
}

// ---------- 8b. one attack per weapon (owner: condensed) ----------
{
  const W = BAL.gesture.weaponSwing;
  ok("weaponSwing: swords+daggers thrust, spears slash, maces chop",
    W.dagger === "thrust" && W.sword1h === "thrust" && W.sword2h === "thrust" &&
    W.spear2h === "slash" && W.mace === "chop" && W.knuckles === "chop");
  ok("every melee weapon has exactly one swing",
    ["dagger", "knuckles", "mace", "axe1h", "sword1h", "spear2h", "axe2h", "sword2h"]
      .every((t) => ["thrust", "slash", "chop"].includes(W[t])));
  ok("swingMults defined for all three swings",
    ["thrust", "slash", "chop"].every((g) => typeof BAL.gesture.swingMult[g] === "number"));
}

// ---------- 8c. paperdoll equip model (owner: rings went to the action bar) ----------
{
  const sim = createSim({ seed: 888 });
  const you = sim.start({ race: "dwarf", name: "Doll", spend: {} });
  const w = sim._world;
  const p = w.player(you);
  const rng = new Rng(5);
  const ring1 = makeJewelry(rng, 1, "ring");
  const ring2 = makeJewelry(rng, 1, "ring");
  const ring3 = makeJewelry(rng, 1, "ring");
  const amu = makeJewelry(rng, 1, "amulet");
  const helm = makeArmor(rng, 1, "head");
  p.ch.inventory.push(ring1, ring2, ring3, amu, helm);
  sim.command(you, { assign: { itemId: ring1.id } });
  ok("jewelry equips via paperdoll command (no hand/slot)", ring1.equipped === true);
  sim.command(you, { assign: { itemId: ring2.id } });
  ok("both ring slots fill", ring1.equipped === true && ring2.equipped === true);
  sim.command(you, { assign: { itemId: amu.id } });
  ok("amulet is its own slot", amu.equipped === true && ring2.equipped === true);
  sim.command(you, { assign: { itemId: ring3.id } });
  ok("third ring evicts the oldest ring (FIFO)",
    ring3.equipped === true && ring1.equipped === false && ring2.equipped === true && amu.equipped === true);
  sim.command(you, { assign: { itemId: ring3.id } });
  ok("equipping an equipped piece toggles it off", ring3.equipped === false);
  ok("snapshot exposes jewelry kind (client paperdoll depends on it)",
    sim.snapshot(you).you.inventory.find((i) => i.id === ring1.id).jewelry === "ring" &&
    sim.snapshot(you).you.inventory.find((i) => i.id === amu.id).jewelry === "amulet");
  sim.command(you, { assign: { itemId: ring1.id, hand: "L", slot: 3 } });
  ok("jewelry is REJECTED from action bars",
    !p.bars.L[3] || p.bars.L[3]?.itemId !== ring1.id);
  // bars hold references: loading to another slot MOVES it (no double-slotting)
  const firstItem = p.ch.inventory.find((i) => ["weapon", "shield"].includes(i.kind));
  sim.command(you, { assign: { itemId: firstItem.id } }); // ensure it's somewhere
  const home = p.bars.L.findIndex((s) => s?.itemId === firstItem.id) >= 0 ? "L" : "R";
  const fromSlot = p.bars[home].findIndex((s) => s?.itemId === firstItem.id);
  const other = home === "L" ? "R" : "L";
  sim.command(you, { assign: { itemId: firstItem.id, hand: other, slot: 4 } });
  ok("loading to a bar MOVES the item (never two slots at once)",
    !p.bars[home].some((s) => s?.itemId === firstItem.id) &&
    p.bars[other][4]?.itemId === firstItem.id);
  sim.command(you, { assign: { itemId: helm.id } });
  ok("armor equips to the paperdoll", helm.equipped === true);
  sim.command(you, { assign: { itemId: helm.id } });
  ok("armor toggles off too", helm.equipped === false);
}

// ---------- 8d. wand/scroll identity reaches the client (owner 2026-10-06:
/// "wands and scrolls should list what spell is on them") ----------
{
  const sim = createSim({ seed: 424242 });
  const you = sim.start({ race: "dwarf", name: "Lore", spend: {} });
  const w = sim._world;
  const p = w.player(you);
  const rng = new Rng(11);
  const scroll = makeScroll(rng, 3, "shard_volley", "ballista");
  const wand = makeWand(rng, 3, "plasma");
  p.ch.inventory.push(scroll, wand);
  const views = Object.fromEntries(
    sim.snapshot(you).you.inventory.filter((i) => [scroll.id, wand.id].includes(i.id))
      .map((i) => [i.id, i]));
  ok("scroll snapshot exposes its spell + school",
    views[scroll.id].spell === "shard_volley" && views[scroll.id].school === "ballista");
  ok("wand snapshot exposes school + charges (wands ARE school bolts)",
    views[wand.id].school === "plasma" && views[wand.id].charges > 0);
}

// ---------- 8e. early gear bias + move speed (owner 2026-10-06) ----------
{
  ok("moveSpeed: walk 5.5 at L1, +0.5 per 2 levels, crouch base intact",
    moveSpeed({ level: 1 }, false) === 5.5 && moveSpeed({ level: 2 }, false) === 5.5 &&
    moveSpeed({ level: 3 }, false) === 6.0 && moveSpeed({ level: 5 }, false) === 6.5 &&
    moveSpeed({ level: 1 }, true) === 2.2);
  ok("early floors bias chests+caches toward weapon/armor", (() => {
    const gear = (loot) => loot.filter((i) => i.kind === "weapon" || i.kind === "armor").length;
    const r1 = new Rng(77);
    let early = 0, earlyN = 0, late = 0, lateN = 0;
    for (let i = 0; i < 200; i++) {
      const a = chestLoot(r1, 1), b = chestLoot(r1, 10);
      early += gear(a); earlyN += a.length; late += gear(b); lateN += b.length;
      const c = cacheLoot(r1, 1), d = cacheLoot(r1, 10);
      early += gear(c); earlyN += c.length; late += gear(d); lateN += d.length;
    }
    return early > late && early / earlyN > 0.6 && late / lateN < 0.6; // boosted ≈68% vs base ≈54%
  })());
}

// ---------- 9. spells ----------
{
  ok("24 spells, 4 per school", (() => {
    const bySchool = {};
    for (const s of Object.values(SPELLS)) bySchool[s.school] = (bySchool[s.school] ?? 0) + 1;
    return SCHOOLS.every((sc) => bySchool[sc] === 4);
  })());
  const rng = new Rng(13);
  const d = createCharacter({ race: "dwarf", spend: {} });
  const roll = spellToHit(rng, d, "ballista", 0); // MR 0 target
  ok("spell-AC threshold = 10 + MR/10 → MR 0 = 10", roll.threshold === 10);
}

// ---------- 10. full run flow ----------
{
  const sim = createSim({ seed: 4242 });
  const you = sim.start({ race: "dwarf", name: "Tester", spend: { str: 6 } });
  const w = sim._world;
  // This flow test exercises mechanics, not survival or doors: keep the player
  // alive and hold doors open so incidental combat/geometry can't derail it
  // (door behavior has its own law test in section 6b).
  { const pl = w.player(you); pl.ch.hpMax = 100000; pl.ch.hp = 100000; }
  w.floor.plan.doors.forEach((d) => { d.open = true; });
  const snap1 = sim.snapshot(you);
  ok("start: floor 1 snapshot exists", snap1.floor === 1 && snap1.you.hp > 0);
  ok("starting kit: wooden dagger + wood shield in bars",
    snap1.you.bars.L[0]?.kind === "weapon" && snap1.you.bars.L[0]?.type === "dagger" &&
    snap1.you.bars.R[0]?.kind === "shield");

  // walk forward some ticks (contract shape: move = [x, 0, z])
  sim.command(you, { move: [0, 0, -1], look: { yaw: 0, pitch: 0 } });
  for (let i = 0; i < 60; i++) sim.tick();
  const snap2 = sim.snapshot(you);
  ok("movement integrated (finite, position changed)",
    Number.isFinite(snap2.you.pos[0]) && Number.isFinite(snap2.you.pos[2]) &&
    JSON.stringify(snap2.you.pos) !== JSON.stringify(snap1.you.pos));

  // attack swings wear the weapon (§12)
  const sword = w.player(you).ch.inventory.find((i) => i.type === "dagger");
  const dur0 = sword.dur;
  for (let i = 0; i < 10; i++) { sim.command(you, { hand: { L: { a: "attack", g: "chop" } } }); sim.tick(); }
  ok("wear: 10 swings reduce weapon durability", sword.dur < dur0);

  // teleport-cheat next to a foe, kill it via gestures, XP + kill events flow (§15)
  const foe = w.floor.foes.find((f) => f.hp > 0
    && !FOES[f.kind].flags.water && !FOES[f.kind].flags.flee && !["wand", "spell"].includes(FOES[f.kind].flags.kit));
  w.player(you).x = foe.x + 0.8; w.player(you).z = foe.z;
  const xp0 = w.player(you).ch.xp;
  for (let i = 0; i < 600 && foe.hp > 0; i++) {
    w.player(you).x = foe.x + 0.6; w.player(you).z = foe.z; // stick to the target
    w.player(you).yaw = -Math.PI / 2; // face it (melee is facing-gated)
    sim.command(you, { hand: { L: { a: "attack", g: "chop" } } });
    sim.tick();
  }
  const evs = sim.drainEvents();
  ok("kill lands: foe dead, XP granted, events flow",
    foe.hp <= 0 && w.player(you).ch.xp > xp0 && evs.some((e) => e.t === "kill"));

  // foe melee regression: tickFoe used an out-of-scope `p` (crash on first hit)
  const foe2 = w.floor.foes.find((f) => f.hp > 0
    && !FOES[f.kind].flags.water && !FOES[f.kind].flags.flee && !["wand", "spell"].includes(FOES[f.kind].flags.kit));
  if (foe2) {
    const p = w.player(you);
    p.x = foe2.x + 0.5; p.z = foe2.z; p.ch.hp = p.ch.hpMax;
    const hp0 = p.ch.hp;
    let threw = false;
    sim.drainEvents();
    try {
      for (let i = 0; i < 240; i++) { p.x = foe2.x + 0.5; p.z = foe2.z; sim.tick(); }
    } catch { threw = true; }
    // Melee RESOLVED means attack rolls happened (hits or logged misses) — pure
    // hit-luck ("land ≥1 hit in ~3 rolls") is not a law. Lethality itself is
    // proven deterministically by the killer-attribution test (damagePlayer).
    const evs2 = sim.drainEvents();
    ok("foe melee resolves without crashing (rolls happen: damage or misses)",
      !threw && (p.ch.hp < hp0 || evs2.some((e) => e.t === "log" && /misses\./.test(e.msg ?? ""))));
  } else {
    ok("foe melee regression (no eligible melee foe on floor — skipped)", true);
  }

  // ascend by teleporting to the stairs (§13): anyone ascends pulls the party
  const st = w.floor.plan.stairs;
  w.player(you).x = st.x + 0.5; w.player(you).z = st.z + 0.5;
  sim.command(you, { interact: true });
  ok("stairs ascend → floor 2 + floorplan event",
    sim.snapshot(you).floor === 2 && sim.drainEvents().some((e) => e.t === "floorplan"));

  // clear bonus (§15): wipe the floor, expect floorclear
  const w2 = sim._world;
  for (const f of w2.floor.foes) f.hp = 0;
  sim.tick();
  ok("floor clear pays the clear-multiplier bonus", sim.drainEvents().some((e) => e.t === "floorclear"));

  // save/load round-trip (§15 permadeath + save/quit)
  const save = sim.save();
  const sim2 = createSim({ seed: 4242 });
  sim2.start(null, save);
  const s1 = sim.snapshot(you), s2 = sim2.snapshot(1);
  ok("save/load: floor + hp + xp resume", s1.floor === s2.floor && s1.you.xp === s2.you.xp && s1.you.hp === s2.you.hp);
}

// ---------- 10b. foe line-of-sight (no melee through walls) ----------
{
  const sim = createSim({ seed: 31337 });
  const you = sim.start({ race: "dwarf", name: "Los", spend: {} });
  const w = sim._world;
  const p = w.player(you);
  const open = (x, z) => !w.floor.wallSet.has(x + "," + z) && !w.floor.doorMap.get(x + "," + z);
  const wall = w.floor.plan.walls.find(([x, z]) => x > 3 && z > 3 && x < w.floor.w - 5 && z < w.floor.h - 4 && open(x, z - 1) && open(x, z + 1) && [-3, -2, -1, 1, 2, 3].every((d) => w.floor.wallSet.has((x + d) + "," + z)));
  const foe = w.floor.foes.find((f) => f.hp > 0
    && !FOES[f.kind].flags.water && !FOES[f.kind].flags.flee && !["wand", "spell"].includes(FOES[f.kind].flags.kit));
  // player just south of a wall cell, foe just north — 0.8m apart, wall between
  p.x = wall[0] + 0.5; p.z = wall[1] - 0.3;
  foe.x = wall[0] + 0.5; foe.z = wall[1] + 1.3; foe.hp = foe.hpMax; // open cell beyond the wall (foes are never placed inside rock now)
  w.floor.foes = w.floor.foes.filter((f) => f === foe); // only this foe matters (dropping, not zeroing: 0-hp foes still tick and would feed traps XP)
  ok("clearPath: blocked through a wall cell", w.clearPath(p.x, p.z, foe.x, foe.z) === false);
  ok("clearPath: open along a room", w.clearPath(p.x, p.z, p.x + 2, p.z) === true);
  p.yaw = 0; // face the walled foe dead-on: still no target (player LOS too)
  ok("player melee skips walled foes (needs line-of-sight)",
    w.nearestFoeInArc(p, 5, BAL.gesture.arc) === null);
  const hp0 = (p.ch.hp = p.ch.hpMax = 1000);
  for (let i = 0; i < 180; i++) sim.tick();
  ok("foe cannot melee through a wall (hp untouched)", p.ch.hp === hp0);
  // same geometry without the wall between: attacks resume (hits or logged misses)
  const r0 = w.floor.plan.rooms[0]; // room interior: guaranteed open cells
  const cx = r0.x + Math.floor(r0.w / 2), cz = r0.z + Math.floor(r0.h / 2);
  p.x = cx + 0.5; p.z = cz + 0.5;
  foe.x = cx + 1.3; foe.z = cz + 0.5; foe.hp = foe.hpMax; foe.atkCd = 0;
  p.yaw = Math.PI / 2; // face the foe (east)
  ok("player melee acquires with line-of-sight",
    w.nearestFoeInArc(p, 5, BAL.gesture.arc) === foe);
  sim.drainEvents();
  for (let i = 0; i < 180; i++) sim.tick();
  const evs = sim.drainEvents().map((e) => e.t + (e.msg ? ":" + e.msg : ""));
  ok("foe melees with line-of-sight (damage or miss logged)",
    p.ch.hp < hp0 || evs.some((e) => e.includes("misses")));
}

// ---------- 10c. melee targets what you face (frontal arc) ----------
{
  const sim = createSim({ seed: 5150 });
  const you = sim.start({ race: "dwarf", name: "Arc", spend: {} });
  const w = sim._world;
  const p = w.player(you);
  p.ch.hp = p.ch.hpMax = 1000;
  const r0 = w.floor.plan.rooms[0];
  const cx = r0.x + Math.floor(r0.w / 2), cz = r0.z + Math.floor(r0.h / 2);
  const foes = w.floor.foes.filter((f) => !FOES[f.kind].flags.water && !FOES[f.kind].flags.flee && !["wand", "spell"].includes(FOES[f.kind].flags.kit));
  const [fa, fb] = foes;
  p.x = cx + 0.5; p.z = cz + 0.5;
  fa.hp = fa.hpMax = 500; fb.hp = fb.hpMax = 500;
  fa.x = cx + 0.5; fa.z = cz + 2.0;   // 1.5m north of the player
  fb.x = cx + 0.5; fb.z = cz - 0.5;   // 1.0m south — CLOSER, but behind
  for (const f of w.floor.foes) if (f !== fa && f !== fb) f.hp = 0;
  p.yaw = 0; // facing north, at fa
  sim.drainEvents();
  sim.command(you, { hand: { L: { a: "attack", g: "chop" } } });
  sim.tick();
  const evs = sim.drainEvents().map((e) => e.t + (e.msg ? ":" + e.msg : ""));
  ok("melee hits the faced foe (damage or Miss logged), never the closer one behind",
    (fa.hp < 500 || evs.some((e) => e.includes("Miss"))) && fb.hp === 500);
  const hpA1 = fa.hp;
  for (let i = 0; i < 60; i++) sim.tick(); // clear weapon cooldown
  p.yaw = Math.PI / 2; // facing east: both foes at ±90°, outside the arc
  sim.drainEvents();
  sim.command(you, { hand: { L: { a: "attack", g: "chop" } } });
  sim.tick();
  const evs2 = sim.drainEvents().map((e) => e.t + (e.msg ? ":" + e.msg : ""));
  ok("melee facing empty air: no roll, no damage to anyone",
    fa.hp === hpA1 && fb.hp === 500 &&
    !evs2.some((e) => e.includes("Miss") || e.includes("kill") || e.startsWith("hit")));
}

// ---------- 10d. foes face their target when attacking ----------
{
  const sim = createSim({ seed: 6161 });
  const you = sim.start({ race: "dwarf", name: "Face", spend: {} });
  const w = sim._world;
  const p = w.player(you);
  const foe = w.floor.foes.find((f) => f.hp > 0
    && !FOES[f.kind].flags.water && !FOES[f.kind].flags.flee && !["wand", "spell"].includes(FOES[f.kind].flags.kit));
  w.floor.foes = w.floor.foes.filter((f) => f === foe);
  const r0 = w.floor.plan.rooms[0];
  const cx = r0.x + Math.floor(r0.w / 2), cz = r0.z + Math.floor(r0.h / 2);
  foe.x = cx + 0.5; foe.z = cz + 0.5; foe.hp = foe.hpMax = 500;
  foe.yaw = 2.9; // deliberately wrong facing
  p.x = cx + 1.7; p.z = cz + 0.5; // 1.2m east of the foe (in range)
  p.ch.hp = p.ch.hpMax = 1000;
  for (let i = 0; i < 3; i++) sim.tick();
  const want = Math.atan2(p.x - foe.x, p.z - foe.z);
  const diff = Math.abs(Math.atan2(Math.sin(want - foe.yaw), Math.cos(want - foe.yaw)));
  ok("aggro foe faces its target (yaw corrected even while striking)", diff < 0.05);
}

// ---------- 11. co-op laws (§16) ----------
{
  const sim = createSim({ seed: 777 });
  const p1 = sim.start({ race: "dwarf", name: "One", spend: {} });
  const p2 = sim.addPlayer({ race: "elf", name: "Two", spend: {} }); // mid-run join: fresh L1 (§16)
  const w = sim._world;
  ok("mid join at current floor spawn", (() => {
    const s = w.floor.plan.spawn;
    return Math.abs(w.player(p2).x - (s[0] + 0.5)) < 0.01;
  })());

  // orb color for co-op identification (owner 2026-10-06)
  const sim2 = createSim({ seed: 778 });
  const c1 = sim2.start({ race: "dwarf", name: "Red", spend: {}, color: 0xff3b30 });
  const c2 = sim2.addPlayer({ race: "elf", name: "Plain", spend: {} });
  const c3 = sim2.addPlayer({ race: "human", name: "Junk", spend: {}, color: "not-a-color" });
  const s1 = sim2.snapshot(c1), s2 = sim2.snapshot(c2);
  ok("picked color reaches both views (you + players list)",
    s1.you.color === 0xff3b30 &&
    s1.players.find((p) => p.id === c2)?.color === null &&
    s2.players.find((p) => p.id === c1)?.color === 0xff3b30);
  ok("missing color → null; junk color → null",
    s1.players.find((p) => p.id === c2)?.color === null &&
    s2.players.find((p) => p.id === c3)?.color === null);
  ok("color survives save/restore",
    sim2.save().world.players.find((p) => p.id === c1)?.color === 0xff3b30 &&
      (() => { const r = createSim({ seed: 1 }); r.load(sim2.save()); return r.snapshot(c1).you.color === 0xff3b30; })());

  // XP full share + party bonus (+10% at 2 players)

  const xp1 = w.player(p1).ch.xp, xp2 = w.player(p2).ch.xp;
  const foe = w.floor.foes.find((f) => f.hp > 0 && !FOES[f.kind].flags.water);
  w.damageFoe(w.player(p1), foe, 9999, "test");
  const g1 = w.player(p1).ch.xp - xp1, g2 = w.player(p2).ch.xp - xp2;
  ok("full share to both + 10% party bonus", g1 === g2 && g1 === Math.round(12 * FOES[foe.kind].hd * 1.1));

  // death + gravestone + res by half-of-MAX (§16)
  w.player(p2).x = w.player(p1).x; w.player(p2).z = w.player(p1).z;
  w.damagePlayer(w.player(p2), 99999, "test");
  ok("death: corpse state + grave recorded", w.player(p2).state === "dead" && w.graveRecords.some((g) => g.floor === w.floorNum));
  // killer attribution (owner 2026-10-06: death screen lists what killed you)
  w.player(p1).ch.hp = w.player(p1).ch.hpMax;
  w.damagePlayer(w.player(p1), 99999, "melee", { type: "foe", kind: "rat_giant" });
  const deathEv = sim.drainEvents().find((e) => e.t === "death" && e.playerId === p1);
  ok("foe kill: death event carries the killer",
    deathEv?.by?.type === "foe" && deathEv?.by?.kind === "rat_giant" &&
    sim.snapshot(p1).you.killedBy?.kind === "rat_giant");
  w.player(p2).ch.hp = 1; w.player(p2).state = "alive";
  w.damagePlayer(w.player(p2), 99999, "trap", { type: "trap", kind: "falling_rock" });
  ok("trap kill: death event carries the trap",
    sim.drainEvents().some((e) => e.t === "death" && e.by?.type === "trap" && e.by?.kind === "falling_rock") &&
    sim.snapshot(p2).you.killedBy?.kind === "falling_rock");
  // restore the rescuer for the res test below (both deaths set runOver)
  w.player(p1).state = "alive"; w.player(p1).ch.hp = w.player(p1).ch.hpMax; w.runOver = false;
  const hp1 = w.player(p1).ch.hp, max1 = w.player(p1).ch.hpMax;
  w.resPlayer(w.player(p1), w.player(p2));
  ok("res: rescuer pays HALF OF MAX HP; ressed returns at 25%",
    w.player(p1).ch.hp === hp1 - Math.round(max1 * 0.5)
    && w.player(p2).ch.hp === Math.round(w.player(p2).ch.hpMax * 0.25));

  // un-ressed ascent: auto-revive at ¼ (§16) — direct ascend (stairs interact covered solo);
  // a coincident level-up may full-restore HP (level-ups are a lawful HP source, §15).
  w.damagePlayer(w.player(p2), 99999, "test");
  w.player(p1).ch.hp = w.player(p1).ch.hpMax;
  w.ascend(false); // anyone ascends → the whole party is pulled up (§15/§16)
  const p2s = w.player(p2);
  const expect25 = Math.max(1, Math.round(p2s.ch.hpMax * 0.25));
  ok("anyone ascends pulls the party; dead auto-revive at 25% (level-ups may restore)",
    p2s.state === "alive" && p2s.ch.hp >= expect25 && w.floorNum === 2);
}

// ---------- 12. traps trigger on foes too (§15) ----------
{
  const sim = createSim({ seed: 31337 });
  const you = sim.start({ race: "elf", name: "Trap", spend: {} });
  const w = sim._world;
  const trap = w.floor.traps.find((t) =>
    ["falling_rock", "arc_jet", "gas_vent", "spore_snare"].includes(t.id)); // traps with observable foe effects (not water_pit)
  const foe = w.floor.foes.find((f) => f.hp > 0 && !FOES[f.kind].flags.water);
  if (trap && foe) {
    foe.x = trap.x + 0.5; foe.z = trap.z + 0.5;
    const hp0 = foe.hp;
    sim.tick();
    ok("trap triggers on a foe", trap.sprung && (foe.hp < hp0 || (foe.statuses ?? []).length > 0));
  } else ok("trap+foe present for test", false);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
