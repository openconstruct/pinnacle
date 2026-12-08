#!/usr/bin/env node
// tools/review-regressions.mjs — checks for the fixes in report.md (review 2026-10-05).
// Usage: node tools/review-regressions.mjs  → PASS/FAIL per check, exit 1 on any FAIL.

import { Rng } from "../sim/rng.js";
import { generateFloor } from "../sim/floorgen.js";
import { createSim } from "../sim/sim.js";
import { computeAc } from "../sim/rules.js";
import { makeArmor } from "../sim/items.js";
import { BAL } from "../balance.js";
import { FOES, humanoidShare, isHumanoid, schoolDamageMod } from "../sim/foes.js";
import { oppositeOf } from "../sim/schools.js";
import { wallBlock } from "../sim/movement.js";
import { SPELLS } from "../sim/spells.js";

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${extra ? " — " + extra : ""}`); }
};

// ---------- #1 dead runs never come back as a save ----------
{
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  let rafCb = null, now = 0;
  globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
  globalThis.cancelAnimationFrame = () => { rafCb = null; };
  const step = (n = 1) => { for (let i = 0; i < n && rafCb; i++) { now += 1000 / 60; const cb = rafCb; rafCb = null; cb(now); } };
  const { createLocalAdapter } = await import("../client/net/localadapter.js");

  const a = createLocalAdapter({ race: "dwarf", name: "Doomed", spend: {} });
  a.save();
  ok("live run saves", store.has("pinnacle-save"));
  const scoresOf = () => JSON.parse(store.get("pinnacle-scores") ?? "[]").length;
  // the state an older build left behind: a dead run written back on unload
  const deadSave = JSON.parse(store.get("pinnacle-save"));
  const p = deadSave.world.players[0];
  p.ch.hp = 0; p.state = "dead"; deadSave.world.runOver = true;
  store.set("pinnacle-save", JSON.stringify(deadSave));
  a.close();

  const before = scoresOf();
  const b = createLocalAdapter(null, deadSave);
  let snap = null; b.onSnapshot((s) => { snap = s; });
  step(30);
  ok("loading a dead save shows the run as over", snap?.runOver === true && b.runOver === true);
  ok("loading a dead save does not post another highscore", scoresOf() === before, `scores ${before} → ${scoresOf()}`);
  ok("loading a dead save deletes it", !store.has("pinnacle-save"));
  b.save(); // what beforeunload does
  ok("saving a finished run writes nothing back", !store.has("pinnacle-save"));
}

// ---------- #2 trader / shaft never sit on the stairs ----------
{
  let traders = 0, tooClose = 0, onStairs = 0, shafts = 0, shaftOnStairs = 0;
  for (let floor = 2; floor <= 40; floor++) {
    for (let seed = 1; seed <= 150; seed++) {
      const f = generateFloor(new Rng(seed * 7919 + floor).child("floor" + floor), floor, null);
      const st = f.plan.stairs;
      if (f.trader) {
        traders++;
        const d = Math.hypot(f.trader.x - st.x, f.trader.z - st.z);
        if (d < 4.1) tooClose++;
        if (d === 0) onStairs++;
      }
      if (f.plan.shaft) {
        shafts++;
        if (f.plan.shaft.x === st.x && f.plan.shaft.z === st.z) shaftOnStairs++;
      }
    }
  }
  ok(`trader never on the stairs cell (${traders} traders sampled)`, traders > 0 && onStairs === 0, `${onStairs} on stairs`);
  // tiny rooms holding stairs + shaft can't always fit 4.1 m; stairs-first E covers those
  ok(`trader ≥4.1 m from the stairs in ≥99% of floors`, tooClose <= traders * 0.01, `${tooClose} close`);
  ok(`shaft never on the stairs cell (${shafts} shafts sampled)`, shafts > 0 && shaftOnStairs === 0, `${shaftOnStairs} overlaps`);
}

// ---------- #2b stairs still reachable by E when a trader exists ----------
{
  let checked = 0, blocked = 0;
  for (let seed = 1; seed <= 400 && checked < 40; seed++) {
    const sim = createSim({ seed });
    const id = sim.start({ race: "elf", name: "Climber", spend: {} });
    const w = sim._world;
    for (let n = 2; n <= 6 && checked < 40; n++) {
      w.enterFloor(n);
      if (!w.floor.trader) continue;
      checked++;
      const p = w.player(id);
      const st = w.floor.plan.stairs;
      p.x = st.x + 0.5; p.z = st.z + 0.5;
      w.floor.containers.length = 0; w.floor.caches.length = 0; w.floor.grave = null; w.items = [];
      for (const d of w.floor.plan.doors) d.open = true;
      const before = w.floorNum;
      w.interact(id);
      if (w.floorNum === before) blocked++;
    }
  }
  ok(`E on the stairs ascends even with a trader on the floor (${checked} floors)`, checked > 0 && blocked === 0, `${blocked} blocked`);
}

// ---------- #3 shield brace has a cooldown ----------
{
  const sim = createSim({ seed: 42 });
  const id = sim.start({ race: "dwarf", name: "Brace", spend: {} });
  const w = sim._world;
  const p = w.player(id);
  // starting kit: wood shield on the right bar
  sim.command(id, { hand: { R: { a: "attack" } } });
  const first = p.statuses.find((s) => s.id === "absorb");
  ok("brace applies absorb", !!first);
  ok("brace sets a cooldown", p.cooldowns.R >= BAL.armor.braceCd - 1e-9);
  for (let i = 0; i < 40; i++) { sim.tick(); sim.command(id, { hand: { R: { a: "attack" } } }); } // spam for ~0.67 s
  ok("spamming the brace cannot keep absorb up", !p.statuses.some((s) => s.id === "absorb"));
}

// ---------- #4 armor AC sums before rounding and follows wear ----------
{
  const ch = { attrs: { agi: 9 } }; // agi 9 → no AC bonus
  const rng = new Rng(5);
  const set = (mat) => Object.fromEntries(["head", "chest", "arms", "hands", "legs", "feet"]
    .map((s) => [s, makeArmor(rng, 1, s, mat)]));
  const wood = set("wood");
  ok("full wood set improves AC (10 → 9)", computeAc(ch, wood).ac === 9, `got ${computeAc(ch, wood).ac}`);
  ok("full bronze set gives 2", computeAc(ch, set("bronze")).ac === 8, `got ${computeAc(ch, set("bronze")).ac}`);
  ok("full mithril set gives 5", computeAc(ch, set("mithril")).ac === 5, `got ${computeAc(ch, set("mithril")).ac}`);
  const iron = set("iron");
  for (const it of Object.values(iron)) it.dur = it.durMax / 2;
  ok("half-worn iron set gives half the AC (3 → 2 after rounding)", computeAc(ch, iron).ac === 8, `got ${computeAc(ch, iron).ac}`);
  for (const it of Object.values(iron)) it.dur = 0;
  ok("broken-out armor gives no AC", computeAc(ch, iron).ac === 10);
}

// ---------- helpers for sim-level checks ----------
const fresh = (seed = 7, race = "dwarf") => {
  const sim = createSim({ seed });
  const id = sim.start({ race, name: "T", spend: {} });
  const w = sim._world;
  return { sim, id, w, p: w.player(id) };
};
const liveFoe = (w) => w.floor.foes.find((f) => f.hp > 0 && !FOES[f.kind].flags.water);
const drain = (w) => { const e = w.events; w.events = []; return e; };

// ---------- #5/#6 trade by id, fresh stock after each trade, one range ----------
{
  const { w, id, p } = fresh(11);
  // trader cell CENTER 2.0 m away (cells are measured from their centers)
  w.floor.trader = { race: "elf", x: p.x + 1.5, z: p.z - 0.5, state: "idle", stock: null, offers: null };
  w.floor.containers.length = 0; w.floor.caches.length = 0; w.floor.grave = null; w.items = [];
  w.floor.plan.stairs = { x: -50, z: -50 }; w.floor.plan.shaft = null;
  w.interact(id);
  const open = drain(w).find((e) => e.t === "trade");
  ok("trade window opens at 2.0 m", !!open);
  // give the hero cheap fodder and make every stock item affordable
  for (const it of w.floor.trader.stock) it.value = 1;
  const first = w.floor.trader.stock[0], second = w.floor.trader.stock[1];
  p.ch.inventory.push(...[1, 2].map(() => makeArmor(new Rng(9), 1, "feet", "wood")));
  const [g1, g2] = p.ch.inventory.slice(-2);
  w.trade(id, { giveItemId: g1.id, takeItemId: first.id });
  const after = drain(w).filter((e) => e.t === "trade").at(-1);
  ok("trade at 2.0 m completes", p.ch.inventory.some((i) => i.id === first.id) || first.kind === "spellbook");
  ok("a fresh trade event follows each trade, without the taken item", !!after && !after.stock.some((i) => i.id === first.id));
  w.trade(id, { giveItemId: g2.id, takeItemId: second.id });
  ok("second trade takes exactly the item clicked", p.ch.inventory.some((i) => i.id === second.id) || second.kind === "spellbook");
  p.x -= 5;
  w.trade(id, { giveItemId: p.ch.inventory[0].id, takeItemId: w.floor.trader.stock[0]?.id });
  ok("too far: trade refused with a message", drain(w).some((e) => e.t === "log" && /closer/.test(e.msg)));
}

// ---------- #7 effects that used to be inert ----------
{
  const { w, p } = fresh(12);
  const f = liveFoe(w);
  const ac0 = w.foeAc(f);
  w.applyStatus(f, { id: "defDown", dur: 4, power: 2 });
  ok("Shatter's defDown makes the foe easier to hit", w.foeAc(f) === ac0 + 2);
  const pac0 = w.playerAc(p);
  w.applyStatus(p, { id: "defUp", dur: 4, power: 4 });
  ok("Stoneskin's defUp improves player AC", w.playerAc(p) === pac0 - 2);
  p.statuses = [];
  // jewelry re-applies Tidal Cycle every tick: phase must still advance
  for (let i = 0; i < 60 * 5; i++) { w.applyStatus(p, { id: "tidalCycle", dur: 0.2, power: 4 }); w.tickStatusesPlayer(p, 1 / 60); }
  ok("Tidal Cycle advances to its defense phase while worn", w.tidalPhase(p) === 1 && w.playerAc(p) === pac0 - 2);
  p.statuses = [];
  // Fog Cloud: evade 1.0 → foes can never land a hit
  w.applyStatus(p, { id: "evade", dur: 99, power: 1 });
  f.x = p.x + 1; f.z = p.z; f.state = "aggro"; f.atkCd = 0;
  const hp0 = p.ch.hp;
  for (let i = 0; i < 600; i++) { f.x = p.x + 1; f.z = p.z; w.tickFoe(f, 1 / 60); }
  ok("Fog Cloud's evade makes foes miss", p.ch.hp === hp0);
  p.statuses = [];
  // fear blocks attacks
  w.applyStatus(p, { id: "feared", dur: 3, power: 1 });
  p.cooldowns.L = 0;
  w.command(p.id, { hand: { L: { a: "attack" } } });
  ok("Wailing Rune's fear blocks attacks", p.cooldowns.L === 0);
  p.statuses = [];
  // haste speeds cooldown recovery
  p.cooldowns.L = 1; w.applyStatus(p, { id: "haste", dur: 9, power: 1 });
  for (let i = 0; i < 30; i++) w.tickPlayer(p, 1 / 60);
  ok("Tailwind haste recovers cooldowns faster", p.cooldowns.L < 1 - 0.5 - 0.1);
  p.statuses = [];
  // elemental jewelry boosts its school
  p.ch.inventory.push({ id: 99999, kind: "jewelry", jewelry: "ring", equipped: true, elemental: { school: "plasma", pct: 20 }, dur: 10, durMax: 10 });
  ok("elemental jewelry adds its % to its school", Math.abs(w.elementalMult(p, "plasma") - 1.2) < 1e-9 && w.elementalMult(p, "vita") === 1);
}
{ // Firebolt splash
  const { w, p } = fresh(13);
  const [a, b] = w.floor.foes.filter((f) => f.hp > 0 && !FOES[f.kind].flags.water);
  w.floor.foes = [a, b];
  a.x = p.x; a.z = p.z; b.x = p.x + 0.8; b.z = p.z;
  const bHp = b.hp;
  let tries = 0;
  while (a.hp > 0 && b.hp === bHp && tries++ < 200) {
    a.hp = a.hpMax; a.x = p.x; b.x = p.x + 0.8;
    w.projectiles = [{ id: 1, owner: p.id, kind: "spellbolt", school: "plasma", x: a.x, z: a.z, vx: 0, vz: 0, power: 3, splash: 1.5, pierce: 1, life: 1 }];
    w.tickProjectiles(1 / 60);
  }
  ok("Firebolt splash hurts a second foe nearby", b.hp < bHp);
}
{ // Tidewoven armor pushes adjacent foes
  const { w, p } = fresh(14);
  const f = liveFoe(w);
  const arm = makeArmor(new Rng(3), 1, "chest", "wood");
  arm.enchants = [{ school: "viscus", id: "tidewoven", power: 2 }]; arm.equipped = true;
  p.ch.inventory.push(arm);
  w.floor.foes = [f]; f.x = p.x + 1; f.z = p.z;
  const d0 = Math.hypot(f.x - p.x, f.z - p.z);
  for (let i = 0; i < 60 * BAL.buffs.tidewovenEvery + 2; i++) w.tickPassives(p, 1 / 60);
  ok("Tidewoven armor pushes adjacent foes back", Math.hypot(f.x - p.x, f.z - p.z) > d0 + 0.3);
}

// ---------- #8 Bulwark blocks foes, not your own shots ----------
{
  const { w, p } = fresh(15);
  w.walls = [{ x: p.x, z: p.z + 2.5, yaw: 0, hp: 100, hpMax: 100, width: 3, dur: 20 }];
  ok("Bulwark segment blocks its own footprint", w.bulwarkBlocks(p.x + 1, p.z + 2.5) && !w.bulwarkBlocks(p.x, p.z + 4));
  w.projectiles = [{ id: 1, owner: p.id, kind: "spellbolt", school: "ballista", x: p.x, z: p.z + 2.4, vx: 0, vz: 10, power: 3, splash: 0, pierce: 1, life: 1 }];
  w.tickProjectiles(1 / 60);
  ok("your own projectiles pass through Bulwark", w.projectiles.length === 1);
}

// #9 water confinement retired with aquatic enemies (2026-10-14).

// ---------- #10 co-op: "out" means out ----------
{
  const sim = createSim({ seed: 16 });
  const a = sim.start({ race: "dwarf", name: "A", spend: {} });
  const b = sim.addPlayer({ race: "elf", name: "B", spend: {} });
  const w = sim._world; const pb = w.player(b), pa = w.player(a);
  w.killPlayer(pb, "test");
  pb.corpseT = 0.001; w.tickPlayer(pb, 1 / 60);
  ok("corpse window closes → player is out", pb.out === true);
  pa.x = pb.x; pa.z = pb.z; w.resPlayer(pa, pb);
  ok("an out player can't be resurrected", pb.state === "dead");
  w.enterFloor(2);
  ok("ascent raises even an out player (owner 2026-10-07)", pb.state === "alive" && !pb.out);
}

// ---------- #11 the body keeps its radius from walls ----------
{
  const { w, p } = fresh(17);
  p.statuses = []; w.floor.foes = [];
  p.yaw = Math.PI / 2; // facing +x
  p.moveIntent = [0, -1]; // forward
  for (let i = 0; i < 600; i++) w.tickPlayer(p, 1 / 60);
  const x0 = p.x; w.tickPlayer(p, 1 / 60);
  const r = BAL.movement.radius;
  ok("walking into a wall stops a body-radius short of it",
    p.x === x0 && !wallBlock(w.floor, p.x + r - 1e-3, p.z) && wallBlock(w.floor, p.x + r + 0.2, p.z), `x ${p.x.toFixed(3)}`);
}

// ---------- #12 spells respect walls and facing ----------
{
  const { w, p } = fresh(18);
  const f = liveFoe(w);
  w.floor.foes = [f];
  f.x = p.x - 4; f.z = p.z; p.yaw = Math.PI / 2; // foe directly BEHIND
  const hp0 = f.hp;
  w.castSpell(p, { ...SPELLS.geyser, id: "geyser" });
  ok("Geyser doesn't hit a foe behind you", f.hp === hp0);
  f.x = p.x + 4; // in front
  w.castSpell(p, { ...SPELLS.geyser, id: "geyser" });
  ok("Geyser hits the foe you face", f.hp < hp0);
}

// ---------- Tower crew (owner 2026-10-05) ----------
{
  ok("crew share (owner 2026-10-05 19:43): none before 10, 5% at 10, 80% at 80",
    humanoidShare(1) === 0 && humanoidShare(9) === 0 && Math.abs(humanoidShare(10) - 0.05) < 1e-9 && Math.abs(humanoidShare(80) - 0.8) < 1e-9);
  ok("crew share falls to 60% at 100 and 45% from floor 120 on",
    Math.abs(humanoidShare(100) - 0.6) < 1e-9 && Math.abs(humanoidShare(120) - 0.45) < 1e-9 && Math.abs(humanoidShare(300) - 0.45) < 1e-9);
  let mid = 0, midCrew = 0, high = 0, highCrew = 0, inWalls = 0, total = 0, noSchool = 0, badCharges = 0;
  for (let seed = 1; seed <= 120; seed++) for (const floor of [26, 30, 34, 102, 110]) {
    const f = generateFloor(new Rng(seed * 31 + floor).child("floor" + floor), floor, null);
    for (const o of f.foes) {
      total++;
      if (wallBlock(f, o.x, o.z)) inWalls++;
      const crew = isHumanoid(o.kind);
      if (floor < 100) { mid++; if (crew) midCrew++; } else { high++; if (crew) highCrew++; }
      if (crew && !o.school) noSchool++;
      const kit = FOES[o.kind].flags.kit;
      if (kit === "wand" && !(o.charges >= BAL.foes.magic.wandCharges[0] && o.charges <= BAL.foes.magic.wandCharges[1])) badCharges++;
    }
  }
  ok(`crew are ~26% of foes around floor 30 (${(100 * midCrew / mid).toFixed(1)}%)`, midCrew / mid > 0.2 && midCrew / mid < 0.32);
  ok("past floor 100 the tower holds crew and robots together", highCrew > 0 && high > 0);
  ok("every crew member has a school; wand users carry charges", noSchool === 0 && badCharges === 0);
  ok(`no foe spawns inside a wall (${total} foes)`, inWalls === 0, `${inWalls} in walls`);
  ok("crew resist their own school and are weak to its opposite",
    schoolDamageMod("crew_magus", "plasma", "plasma") < 1 && schoolDamageMod("crew_magus", "ballista", "plasma") > 1
    && schoolDamageMod("crew_magus", "vita", "plasma") === 1);
}

// helpers: a clean floor with one crew foe facing the player down an open line
const crewDuel = (kind, school = "plasma", seed = 21) => {
  const { w, id, p } = fresh(seed, "dwarf");
  w.floor.foes = []; w.floor.traps = []; w.floor.trapMap = new Map(); w.walls = [];
  p.ch.hp = p.ch.hpMax = 100000;
  // find an open 7-cell horizontal run with nothing in it
  for (let z = 1; z < w.floor.h - 1; z++) for (let x = 1; x < w.floor.w - 8; x++) {
    let open = true;
    for (let k = 0; k < 8; k++) if (wallBlock(w.floor, x + k + 0.5, z + 0.5)) { open = false; break; }
    if (open) {
      p.x = x + 0.5; p.z = z + 0.5;
      const f = { id: 900, kind, school, x: x + 6.5, z: z + 0.5, yaw: 0, hp: 999, hpMax: 999, state: "aggro", anim: "idle", atkCd: 0,
        ...(FOES[kind].flags.kit === "wand" ? { charges: 6 } : {}) };
      w.floor.foes = [f];
      return { w, id, p, f };
    }
  }
  throw new Error("no open line");
};
const runTicks = (w, n, pin) => { for (let i = 0; i < n; i++) { pin?.(); w.tick(); } };

{ // casters shoot bolts that resolve against the player
  const { w, p, f } = crewDuel("crew_magus", "plasma");
  const pin = () => { p.x = f.x - 6; p.z = f.z; }; // stand still at 6 m
  let bolts = 0, outcomes = 0;
  for (let i = 0; i < 60 * 12; i++) {
    pin(); w.tick();
    bolts = Math.max(bolts, w.projectiles.filter((q) => q.foe).length ? bolts + 0 : bolts);
    for (const e of drain(w)) if (e.t === "damage" && e.cause === "spell" || e.t === "log" && /fizzles/.test(e.msg)) outcomes++;
  }
  ok("a crew caster in range with line of sight lands bolt outcomes (hits or fizzles)", outcomes >= 3, `${outcomes} outcomes in 12 s`);
  ok("crew bolts are snapshot projectiles with the caster's school",
    (() => { w.foeCast(f, FOES[f.kind], p); const s = w.snapshot(p.id); return s.projectiles.some((q) => q.school === "plasma"); })());
  const s = w.snapshot(p.id);
  ok("snapshot carries crew school + kit", s.foes[0].school === "plasma" && s.foes[0].kit === "spell");
}
{ // no line of sight → no shots
  const { w, p, f } = crewDuel("crew_magus", "plasma", 22);
  w.floor.wallSet.add(`${Math.floor(f.x - 3)},${Math.floor(f.z)}`); // a wall between them
  let shots = 0;
  for (let i = 0; i < 60 * 6; i++) { p.x = f.x - 6; p.z = f.z; w.tick(); shots += w.projectiles.filter((q) => q.foe).length ? 1 : 0; w.projectiles = []; }
  ok("crew can't shoot through walls", shots === 0, `${shots} shots`);
}
{ // wands run dry, then the wielder closes to melee
  const { w, p, f } = crewDuel("crew_wandbearer", "vita", 23);
  const px = p.x, pz = p.z;
  for (let i = 0; i < 60 * 20; i++) { p.x = px; p.z = pz; f.x = px + 6; f.z = pz; w.tick(); w.projectiles = []; }
  ok("wand charges run out", f.charges === 0);
  const x0 = f.x;
  for (let i = 0; i < 60; i++) { w.tick(); }
  ok("a spent wand-bearer closes in to melee", Math.hypot(f.x - p.x, f.z - p.z) < Math.hypot(x0 - p.x, f.z - p.z) - 0.5);
}
{ // player defences against crew bolts
  const bolt = (w, school = "plasma", level = 8) => ({ id: 1, foe: true, kind: "foebolt", school, power: 10, casterLevel: level, killer: { type: "foe", kind: "crew_magus" } });
  const { w, p } = fresh(24);
  p.ch.hp = p.ch.hpMax = 100000;
  w.applyStatus(p, { id: "deflect", dur: 999, power: 999 }); // cap 50%
  let hp0 = p.ch.hp, deflected = 0;
  for (let i = 0; i < 400; i++) { w.foeBoltHits(bolt(w), p); }
  deflected = drain(w).filter((e) => e.t === "log" && /deflect/.test(e.msg)).length;
  ok(`Deflection turns bolts aside, capped at 50% (${deflected}/400)`, deflected > 150 && deflected < 250);
  p.statuses = [];
  // MR decides hits: the opposing school (MR 0) is hit far more than a school with huge MR
  const opp = oppositeOf(p.ch.birth), own = p.ch.birth;
  p.ch.mr[own] = 200;
  const hitsVs = (school) => { let n = 0; for (let i = 0; i < 400; i++) { const h = p.ch.hp; w.foeBoltHits(bolt(w, school, 1), p); if (p.ch.hp < h) n++; } drain(w); return n; };
  const hOpp = hitsVs(opp), hOwn = hitsVs(own);
  ok(`player MR is the bolt's spell-AC (hits: opposing ${hOpp}, MR 200 ${hOwn})`, hOpp > hOwn * 2);
  // jewelry MR adds; opposing stays 0
  p.ch.inventory.push({ id: 77001, kind: "jewelry", jewelry: "ring", equipped: true, mr: { [own]: 15, [opp]: 15 }, dur: 9, durMax: 9 });
  ok("jewelry MR adds to the player's MR; the opposing school stays 0",
    w.playerMr(p, own) === 215 && w.playerMr(p, opp) === 0);
  // Windward cuts bolt damage
  const arm = makeArmor(new Rng(4), 1, "chest", "wood"); arm.equipped = true;
  arm.enchants = [{ school: "miasma", id: "windward", power: 3 }];
  p.ch.inventory.push(arm);
  ok("Windward armor reduces bolt damage", w.windwardCut(p) > 0 && w.windwardCut(p) <= BAL.buffs.windwardCap);
}
{ // Bulwark soaks crew bolts
  const { w, p, f } = crewDuel("crew_magus", "plasma", 25);
  w.walls = [{ x: p.x + 3, z: p.z, yaw: Math.PI / 2, hp: 500, hpMax: 500, width: 3, dur: 99 }];
  const hp0 = p.ch.hp;
  for (let i = 0; i < 60 * 8; i++) { p.x = f.x - 6; p.z = f.z; w.tick(); }
  ok("Bulwark stops crew bolts", p.ch.hp === hp0 && w.walls[0]?.hp < 500);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
