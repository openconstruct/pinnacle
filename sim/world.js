// sim/world.js — the run executor: entities, commands, combat, spells, traps, wear,
// loot, gravestones, traders, XP flow, death and resurrection. All §refs = decisions-log.
// Pure logic: no DOM, no three.js, no timers — sim.js drives tick() at fixed 60 Hz.

import { BAL } from "../balance.js";
import { Rng } from "./rng.js";
import { wallBlock, movementIntent, stepMovement } from "./movement.js";
import {safeGroundPosition} from './ground-items.js';
import {FoeCrowd,foeBodyRadius,playerFoeGap} from './foe-crowd.js';
import {smallFoeBody,smallFoeProjectileContact} from './foe-size.js';
import { SCHOOLS, adjacent, isFar, affinity, oppositeOf, birthSchoolOf, neighbors } from "./schools.js";
import {
  createCharacter, meleeThac0, spellThac0, toHitRoll, spellToHit,
  strMeleeDmg, agiHit, missileStrDmg, hpRegenPerSec,
  computeAc, spellCost, spellPower, manaRegenPerSec, moveSpeed, xpThreshold, killXp,
  clearBonusPct, entryBonus, grantXp, applyWear, effectiveness, spendAttrPoint,
} from "./rules.js";
import { SPELLS, spellsOfSchool, STARTING_SPELL } from "./spells.js";
import { FOES, foeLevel, foeMr, schoolDamageMod } from "./foes.js";
import { generateFloor } from "./floorgen.js";
import {
  makeWeapon, makeShield, makeScroll, chestLoot, cacheLoot, hoardLoot, graveLoot,
  usableBy, itemIdCounter, reserveItemIds, ENCHANTS, itemName, makeFood, meatSizeFor, rationRecipe,
} from "./items.js";

const DT = 1 / 60;
const ENCHANT_DESC = Object.fromEntries(
  ["weapon", "armor"].flatMap((k) => Object.values(ENCHANTS[k]).map((e) => [e.id, e.desc])));
// One range for opening the trade window AND completing a trade (review
// 2026-10-05 #6: the window opened at 2.2 m but trades needed < 1.8 m).
const TRADE_RANGE = 2.2;
const RES_RANGE = 2.4; // a bit wider than the client prompt (1.8): prediction drift must not make E fail
const dist2d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class World {
  constructor({ seed, gravestones = [] }) {
    this.seed = seed;
    this.rng = new Rng(seed);
    this.graveRecords = gravestones;   // cross-run: [{ name, floor }]
    this.players = new Map();
    this.floor = null;
    this.floorNum = 0;
    this.items = [];                   // ground items: { ...item, x, z, owner|null }
    this.projectiles = [];
    this.walls = [];                   // spell walls (Bulwark)
    this.events = [];
    this.projectileId = 1;
    this.runOver = false;
    this.tickCount = 0;
  }

  emit(e) { this.events.push(e); }

  // ---------- status readers (review #7: statuses that were applied but never read) ----------
  statusPower(ent, id) { return (ent.statuses ?? []).find((s) => s.id === id)?.power ?? 0; }
  // Tidal Cycle: phase 0 nothing → 1 defense → 2 attack (§4 jewelry / §10 spell)
  tidalPhase(p) { return (p.statuses ?? []).find((s) => s.id === "tidalCycle")?.phase ?? 0; }
  tidalPower(p) { return this.statusPower(p, "tidalCycle"); }
  playerAc(p) {
    const B = BAL.buffs;
    const def = this.statusPower(p, "defUp") + (this.tidalPhase(p) === 1 ? this.tidalPower(p) : 0);
    const bonus = Math.round(Math.min(B.defAcCap, def * B.defAcPerPower));
    return computeAc(p.ch, this.equippedArmor(p)).ac - bonus; // descending AC: lower is better
  }
  playerHitBonus(p) {
    const B = BAL.buffs;
    const atk = this.statusPower(p, "atkUp") + (this.tidalPhase(p) === 2 ? this.tidalPower(p) : 0);
    return Math.round(Math.min(B.atkHitCap, atk * B.atkHitPerPower));
  }
  foeAc(f) { // foe AC vs player attacks: base + owner nerf + Shatter's defDown
    return FOES[f.kind].ac + (BAL.foes.acAdjust ?? 0)
      + this.statusPower(f, "defDown") * BAL.buffs.shatterAcPerPower;
  }
  blindMiss(ent) { return this.statusPower(ent, "blinded") > 0 && this.rng.chance(BAL.buffs.blindMissChance); }
  // jewelry "elemental" rolls: +pct% damage for that school's magic
  elementalMult(p, school) {
    let m = 1;
    for (const it of p?.ch?.inventory ?? []) {
      if (it.kind === "jewelry" && it.equipped && it.elemental?.school === school) m *= 1 + it.elemental.pct / 100;
    }
    return m;
  }
  spellDamage(p, f, power, school) {
    return Math.max(1, Math.round(power * schoolDamageMod(f.kind, school, f.school) * this.elementalMult(p, school)));
  }
  // Player MR used against crew magic: base MR + worn jewelry MR rolls;
  // the opposing school stays 0 forever (§3: "that's your weakness").
  playerMr(p, school) {
    if (school === oppositeOf(p.ch.birth)) return 0;
    let mr = p.ch.mr[school] ?? 0;
    for (const it of p.ch.inventory) if (it.kind === "jewelry" && it.equipped && it.mr?.[school]) mr += it.mr[school];
    return mr;
  }
  deflectChance(p) { return Math.min(BAL.buffs.deflectCap, this.statusPower(p, "deflect") * BAL.buffs.deflectPerPower); }
  windwardCut(p) { // Windward armor enchant: less damage from bolts
    let cut = 0;
    for (const it of p.ch.inventory) {
      if (it.kind !== "armor" || !it.equipped) continue;
      for (const e of it.enchants ?? []) if (e.id === "windward") cut += BAL.buffs.windwardPerPower * affinity(p.ch.birth, e.school) * e.power;
    }
    return Math.min(BAL.buffs.windwardCap, cut);
  }

  // Bulwark: a wall segment perpendicular to the caster's facing, ~1 m thick
  bulwarkAt(x, z) {
    return this.walls.find((w) => {
      const dx = x - w.x, dz = z - w.z;
      const along = dx * Math.cos(w.yaw) - dz * Math.sin(w.yaw);
      const depth = dx * Math.sin(w.yaw) + dz * Math.cos(w.yaw);
      return Math.abs(along) <= w.width / 2 && Math.abs(depth) < 0.5;
    }) ?? null;
  }
  bulwarkBlocks(x, z) { return !!this.bulwarkAt(x, z); }

  // ---------- players ----------

  addPlayer(id, spec, existing = null) {
    const ch = existing ?? createCharacter({ ...(spec ?? {}), rng: this.rng });
    const p = {
      id, ch, x: 0, z: 0, y: 0, vy: 0, yaw: 0, pitch: 0,
      crouch: false, state: "alive", // alive | dead
      corpseT: 0, anim: "idle",
      // orb color for co-op identification (owner 2026-10-06): picked on the
      // title screen, validated to a 24-bit number or null (birth hue fallback)
      color: Number.isFinite(spec?.color) ? Math.floor(spec.color) & 0xffffff : null,
      moveIntent: [0, 0],
      bars: { L: new Array(6).fill(null), R: new Array(6).fill(null) },
      cooldowns: { L: 0, R: 0 }, blocking: false, statuses: [],
      knownSpells: [],
    };
    // Starting kit (owner ruling 2026-10-04): a wooden dagger and a wood shield.
    const wep = makeWeapon(this.rng, 1, "dagger", "wood");
    const shd = makeShield(this.rng, 1, "wood");
    ch.inventory = [wep, shd];
    p.bars.L[0] = { kind: "item", itemId: wep.id };
    p.bars.R[0] = { kind: "item", itemId: shd.id };
    // owner 2026-10-05: every hero starts with ONE spell — their birth school's
    // attack, known and loaded on the left bar (press 2 to cycle to it)
    if (!existing) {
      const spellId = STARTING_SPELL[ch.birth];
      if (spellId) { p.knownSpells = [spellId]; p.bars.L[1] = { kind: "spell", spellId }; }
    }
    this.players.set(id, p);
    return p;
  }

  player(id) { return this.players.get(id); }
  alivePlayers() { return [...this.players.values()].filter((p) => p.state === "alive"); }
  partySize() { return Math.max(1, this.alivePlayers().length); }

  // ---------- floors ----------

  fstat(p) {
    this.fstats ??= new Map();
    let r = this.fstats.get(p.id);
    if (!r) { r = { kills: 0, dealt: 0, taken: 0 }; this.fstats.set(p.id, r); }
    return r;
  }

  // whole-run totals (recap screen); plain object so it saves with the run
  rstat(p) {
    this.runStats ??= {};
    return (this.runStats[p.id] ??= { name: p.ch.name, kills: 0, dealt: 0, taken: 0 });
  }

  recap() {
    return { floor: this.floorNum, secs: Math.round(this.tickCount / 60), rows: Object.values(this.runStats ?? {}) };
  }

  floorSummary() {
    const rows = [...this.players.values()].map((p) => ({ name: p.ch.name, ...this.fstat(p) }));
    return { floor: this.floorNum, secs: Math.round((this.tickCount - (this.floorStartTick ?? 0)) / 60), rows };
  }

  enterFloor(n, viaShaft = false) {
    if (this.floor) this.emit({ t: "floorsummary", ...this.floorSummary() });
    this.fstats = new Map(); this.floorStartTick = this.tickCount;
    this.floorNum = n;
    const rec = this.graveRecords.find((r) => r.floor === n) ?? null;
    this.floor = generateFloor(this.rng.child("floor" + n), n, rec);
    this.items = []; this.projectiles = []; this.walls = [];
    for (const p of this.players.values()) {
      p.discoveryCell = null;
      const s = this.floor.plan.spawn;
      p.x = s[0] + 0.5; p.z = s[1] + 0.5; p.y = 0; p.vy = 0;
      if (p.state === "dead") { // everyone dead comes along — even bodies already lost — and rises at 25% (owner 2026-10-07)
          this.revivePlayer(p, BAL.coop.autoRevivePct);
          this.emit({ t: "resurrect", playerId: p.id, auto: true });
      }
      // New-floor entry bonus scales with floor (§15).
      const bonus = entryBonus(n);
      const r = grantXp(p.ch, bonus, this.rng, this.partySize());
      this.floor.xpEarnedOnFloor += r.amount;
      this.emit({ t: "log", msg: `Floor ${n}. Entry bonus +${r.amount} XP.` });
      if (r.levelUps > 0) this.emit({ t: "levelup", playerId: p.id, level: p.ch.level });
    }
    this.updateDiscovery();
    this.emit({ t: "newfloor", floor: n });
    this.emit({ t: "floorplan", plan: this.floor.plan });
    // Boss floors (§17) are post-slice: constants live in balance.js only.
  }

  ascend(viaShaft = false) {
    const skip = viaShaft ? (this.floor.plan.shaft?.to ?? this.floorNum + 1) : this.floorNum + 1;
    this.enterFloor(skip, viaShaft);
  }

  floorClearedNow() {
    return this.floor && this.floor.foes.every((f) => f.hp <= 0);
  }

  // ---------- commands ----------

  command(id, cmd) {
    const p = this.player(id);
    if (!p || this.runOver) return;
    if (!cmd || typeof cmd !== "object" || Array.isArray(cmd)) return;
    if (cmd.move !== undefined) p.moveIntent = movementIntent(cmd.move);
    if (cmd.look) {
      if (Number.isFinite(cmd.look.yaw)) p.yaw = Math.atan2(Math.sin(cmd.look.yaw), Math.cos(cmd.look.yaw));
      if (Number.isFinite(cmd.look.pitch)) p.pitch = Math.max(-1.45, Math.min(1.45, cmd.look.pitch));
    }
    if (cmd.block !== undefined) p.blocking = !!cmd.block && this.slotContent(p, "R")?.kind === "shield";
    if (cmd.jump && p.y <= 0.01) p.vy = BAL.movement.jumpVel; // grounded-only jump; client edge-triggers (owner ruling 2026-10-04)
    if (cmd.crouch !== undefined) p.crouch = !!cmd.crouch;
    if (cmd.sel) {
      for (const hand of ["L", "R"]) {
        const s = cmd.sel[hand];
        if (!Number.isInteger(s) || s < 0 || s > 5) continue;
        const cur = p.bars[hand][s];
        p.bars[hand].splice(s, 1);
        p.bars[hand].unshift(cur);
      }
    }
    if(cmd.cycle){
      for(const hand of ['L','R']){
        const steps=cmd.cycle[hand];if(!Number.isInteger(steps))continue;
        const bar=p.bars[hand],shift=((steps%bar.length)+bar.length)%bar.length;
        p.bars[hand]=bar.slice(shift).concat(bar.slice(0,shift));
      }
    }
    if (cmd.spend && p.ch.attrPoints > 0 && spendAttrPoint(p.ch, cmd.spend.attr)) {
      this.emit({ t: "log", msg: `Attribute up: ${cmd.spend.attr} ${p.ch.attrs[cmd.spend.attr]}` });
    }
    if (cmd.assign) this.assign(id, cmd.assign);
    if (cmd.unbind) this.unbind(id, cmd.unbind);
    if (cmd.bind) this.bindSpell(id, cmd.bind);
    if (cmd.trade) this.trade(id, cmd.trade);
    if (cmd.drop) this.discard(id, cmd.drop.itemId, "drop");
    if (cmd.destroy) this.discard(id, cmd.destroy.itemId, "destroy");
    if (p.state !== "alive" || p.statuses.some(s => s.id === "stunned")) return;
    if (cmd.hand && p.statuses.some((s) => s.id === "feared")
      && Object.values(cmd.hand).some((a) => a?.a === "attack" || a?.a === "cast")) {
      this.emit({ t: "log", msg: "You are too frightened to fight." }); // Wailing Rune (review #7)
      delete cmd.hand;
    }
    if (cmd.hand) {
      for (const hand of ["L", "R"]) {
        const a = cmd.hand[hand];
        if (!a) continue;
        if (a.a === "attack" && p.cooldowns[hand] <= 0) this.attack(id, hand);
        else if (a.a === "cast" && p.cooldowns[hand] <= 0) this.cast(id, hand);
        else if (a.a === "block" && hand === "R") p.blocking = !!a.on && this.slotContent(p, "R")?.kind === "shield";
      }
    }
    if (cmd.eat) this.eat(id, cmd.eat.itemId);
    if (cmd.read) this.readSpellbook(id, cmd.read.itemId);
    if (cmd.craft) this.craftRation(id);
    if (cmd.interact) this.interact(id);
  }

  slotContent(p, hand) {
    const s = p.bars[hand][0];
    if (!s) return null;
    if (s.kind === "item") {
      const it = p.ch.inventory.find((i) => i.id === s.itemId);
      return it ? { kind: it.kind, item: it } : null;
    }
    if (s.kind === "spell") return { kind: "spell", spell: SPELLS[s.spellId] };
    return null;
  }

  // ---------- combat (§5/§7/§8) ----------

  // Resolve the attack: the WEAPON picks the swing (owner: one attack per
  // weapon, condensed to "make it perfect"). No mouse flick involved.
  attack(id, hand) {
    const p = this.player(id); if (!p) return;
    const slot = this.slotContent(p, hand);
    if (!slot) return; // bare hand = no attack this cut (knuckles are an item)
    if (slot.kind === "weapon" && !BAL.weapons[slot.item.type].ranged) {
      const g = BAL.gesture.weaponSwing[slot.item.type] ?? BAL.gesture.defaultSwing;
      const gm = BAL.gesture.swingMult[g] ?? 1;
      this.meleeAttack(p, slot.item, g, gm);
      p.cooldowns[hand] = BAL.weapons[slot.item.type].cd;
      this.wearItem(p, slot.item, BAL.wear.perSwing);
    } else if (slot.kind === "weapon" && BAL.weapons[slot.item.type].ranged) {
      this.fireArrow(p, slot.item, hand);
      p.cooldowns[hand] = BAL.weapons[slot.item.type].cd;
      this.wearItem(p, slot.item, BAL.wear.perSwing);
    } else if (slot.kind === "wand") {
      if (!this.fireWand(p, slot.item, hand)) return; // spent: no cooldown, no wear (review #20)
      p.cooldowns[hand] = BAL.weapons.wand.cd;
      this.wearItem(p, slot.item, BAL.wear.perWandCharge);
    } else if (slot.kind === "spell") {
      this.cast(id, hand);
    } else if (slot.kind === "food") {
      if (this.eat(id, slot.item.id)) p.cooldowns[hand] = BAL.food.eatCd;
    } else if (slot.kind === "scroll") {
      this.useScroll(p, slot.item, hand);
    } else if (slot.kind === "shield") {
      // shield as an active action: brace (brief absorb pulse)
      // cooldown: without one, every RMB press re-armed it — near-permanent immunity
      this.applyStatus(p, { id: "absorb", dur: 0.5, power: 4 * BAL.materials[slot.item.material].ac });
      p.cooldowns[hand] = BAL.armor.braceCd;
    }
  }

  nearestFoe(p, reach) {
    let best = null, bd = reach;
    for (const f of this.floor.foes) {
      if (f.hp <= 0) continue;
      const d = dist2d(p, f);
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  // facing-gated target: nearest live foe within reach AND inside the frontal
  // arc (owner fix: melee used to hit the nearest foe in ANY direction, so
  // aiming at the crosshair foe did nothing when another stood closer behind).
  // Walled-off foes are skipped: like foe melee, player melee needs
  // line-of-sight (no stabbing through walls at 3 m).
  nearestFoeInArc(p, reach, halfArc) {
    let best = null, bd = reach;
    for (const f of this.floor.foes) {
      if (f.hp <= 0) continue;
      const d = dist2d(p, f);
      if (d >= bd) continue;
      const yawTo = Math.atan2(f.x - p.x, f.z - p.z);
      const ang = Math.abs(Math.atan2(Math.sin(yawTo - p.yaw), Math.cos(yawTo - p.yaw)));
      if (ang > halfArc) continue;
      if (!this.clearPath(p.x, p.z, f.x, f.z)) continue;
      bd = d; best = f;
    }
    return best;
  }

  meleeAttack(p, item, gesture, gm) {
    const eff = effectiveness(item);
    const reach = 3.8 + (gesture === "thrust" ? BAL.gesture.thrustReach : 0);
    const target = this.nearestFoeInArc(p, reach, BAL.gesture.arc);
    this.emit({ t: "sound", s: "swing", pos: [p.x, 0, p.z] });
    if (!target) return;
    if (this.blindMiss(p)) { this.emit({ t: "log", msg: "You swing blindly — miss." }); return; }
    const hit = toHitRoll(this.rng, meleeThac0(p.ch), this.foeAc(target),
      agiHit(p.ch.attrs.agi) + this.playerHitBonus(p));
    if (!hit.hit) { this.emit({ t: "log", msg: "Miss." }); return; }
    let dmg = this.rng.roll(item.dice ?? [1, 3])
      + BAL.mat.dmgBonus(BAL.materials[item.material].tier)
      + strMeleeDmg(p.ch.attrs.str);
    dmg = Math.max(1, Math.round(dmg * gm * eff));
    this.damageFoe(p, target, dmg, "melee");
    // Weapon-attack enchantments fire on hit (§11), scaled by wearer affinity.
    for (const e of item.enchants ?? []) {
      const mult = affinity(p.ch.birth, e.school) * e.power;
      this.weaponEnchantHit(p, target, e, mult);
    }
  }

  weaponEnchantHit(p, target, e, mult) {
    switch (e.id) {
      case "shatter":
        this.applyStatus(target, { id: "defDown", dur: 4, power: 2 * mult }); break;
      case "drench":
        this.applyStatus(target, { id: "slowed", dur: 3, power: Math.min(0.7, 0.2 * mult) }); break;
      case "gale_force":
        this.knockback(target, p, 2 * mult); this.applyStatus(target, { id: "stunned", dur: 0.4 * mult }); break;
      case "ember_edge":
        this.applyStatus(target, { id: "burn", dur: 3, power: Math.max(1, Math.round(1.5 * mult)) }); break;
      case "soul_rend": {
        const d = Math.max(1, Math.round(3 * mult));
        this.damageFoe(p, target, d, "spirit"); break;
      }
      case "vital_thirst": {
        const heal = Math.max(1, Math.round(2 * mult));
        this.healPlayer(p, heal); break;
      }
    }
  }

  fireArrow(p, item, hand) {
    const wt = item.type;
    this.projectiles.push({
      id: this.projectileId++, owner: p.id, kind: "arrow",
      x: p.x, z: p.z, y: 1.5,
      vx: Math.sin(p.yaw) * 28, vz: Math.cos(p.yaw) * 28,
      dice: item.dice, material: item.material, wt,
      strDmg: missileStrDmg(wt, p.ch.attrs.str),
      agiHit: agiHit(p.ch.attrs.agi) + this.playerHitBonus(p),
      eff: effectiveness(item), life: 2.5,
    });
    this.emit({ t: "sound", s: "bow", pos: [p.x, 0, p.z] });
  }

  fireWand(p, item, hand) {
    if (item.charges <= 0) { this.emit({ t: "log", msg: "The wand is spent." }); return false; }
    item.charges -= 1;
    if (item.spell && SPELLS[item.spell]) { // a spell wand: casts its spell, no mana, scaled by wear
      this.castSpell(p, { ...SPELLS[item.spell], id: item.spell }, effectiveness(item)); // castSpell plays the spell's own sound
      return true;
    }
    const power = spellPower(8, p.ch.level, affinity(p.ch.birth, item.school)) * effectiveness(item);
    this.projectiles.push({
      id: this.projectileId++, owner: p.id, kind: "bolt", school: item.school,
      x: p.x, z: p.z, y: 1.5,
      vx: Math.sin(p.yaw) * 24, vz: Math.cos(p.yaw) * 24,
      power, life: 2.5, spellAttack: spellThac0(p.ch, item.school),
    });
    this.emit({ t: "sound", s: "wand", school: item.school, pos: [p.x, 0, p.z] });
    return true;
  }

  useScroll(p, scroll, hand) {
    // Scrolls work like NetHack: single-use, no mana, same bonus structure (§9).
    const spell = SPELLS[scroll.spell] ?? spellsOfSchool(scroll.school)[0];
    if (!spell) return;
    if (spell.school === oppositeOf(p.ch.birth)) {
      this.emit({ t: "log", msg: "The scroll crumbles to dust." }); // opposing never works
      p.ch.inventory = p.ch.inventory.filter((i) => i.id !== scroll.id);
      return;
    }
    this.castSpell(p, spell); // free: scrolls cost no mana (cast() charges mana, castSpell never does)
    p.ch.inventory = p.ch.inventory.filter((i) => i.id !== scroll.id);
  }

  // ---------- spells (§9/§10/§16) ----------

  cast(id, hand) {
    const p = this.player(id); if (!p) return;
    const slot = this.slotContent(p, hand);
    if (!slot || slot.kind !== "spell") return;
    const spell = slot.spell;
    const cost = spellCost(spell.costClass, p.ch.level);
    if (p.ch.mp < cost) { this.emit({ t: "log", msg: "Not enough mana." }); return; }
    p.ch.mp -= cost;
    this.castSpell(p, spell);
    p.cooldowns[hand] = 0.6;
  }

  castSpell(p, spell, mult = 1) {
    const aff = affinity(p.ch.birth, spell.school);
    const power = spellPower(spell.power, p.ch.level, aff) * mult;
    this.emit({ t: "fx", kind: `${spell.school}_projectile`, school: spell.school, pos: [p.x, 1.2, p.z] });
    const sid = spell.id ?? Object.keys(SPELLS).find((k) => SPELLS[k].name === spell.name);
    this.emit({ t: "sound", s: "spell", spell: sid, school: spell.school, pos: [p.x, 0, p.z] }); // each spell has its own cue
    const foes = () => this.floor.foes.filter((f) => f.hp > 0);
    switch (spell.kind) {
      case "volley":
      case "projectile": {
        const n = spell.kind === "volley" ? spell.count : 1;
        for (let i = 0; i < n; i++) {
          const spread = (i - (n - 1) / 2) * 0.06;
          this.projectiles.push({
            id: this.projectileId++, owner: p.id, kind: "spellbolt", school: spell.school,
            x: p.x, z: p.z, y: 1.4,
            vx: Math.sin(p.yaw + spread) * (spell.speed ?? 26),
            vz: Math.cos(p.yaw + spread) * (spell.speed ?? 26),
            power, splash: spell.splash ?? 0, pierce: spell.pierce ? 2 : 1,
            life: 2.5, spellAttack: spellThac0(p.ch, spell.school), vsMR: false,
          });
        }
        break;
      }
      case "meleeSpell": { // Phantasmal Blade: resolved directly vs MR (§10)
        const target = this.nearestFoeInArc(p, 3.2, BAL.gesture.arc);
        if (!target) { this.emit({ t: "log", msg: "The blade passes through empty air." }); break; }
        const mr = foeMr(target.kind, target.school)[spell.school] ?? 0;
        const roll = spellToHit(this.rng, p.ch, spell.school, mr);
        if (roll.hit) this.damageFoe(p, target, this.spellDamage(p, target, power, spell.school), "spell", spell.school);
        else this.emit({ t: "log", msg: "The spirit blade is repelled." });
        break;
      }
      case "line": { // Razor Gale
        for (const f of foes()) {
          const dx = f.x - p.x, dz = f.z - p.z;
          const d = Math.hypot(dx, dz);
          if (d > spell.range) continue;
          const ang = Math.abs(Math.atan2(dx, dz) - p.yaw);
          if ((ang < 0.5 || ang > Math.PI * 2 - 0.5) && d < spell.range && this.clearPath(p.x, p.z, f.x, f.z)) {
            const roll = spellToHit(this.rng, p.ch, spell.school, foeMr(f.kind, f.school)[spell.school] ?? 0);
            if (roll.hit) this.damageFoe(p, f, this.spellDamage(p, f, power, spell.school), "spell", spell.school);
          }
        }
        break;
      }
      case "aoeControl": { // Blinding Flash
        for (const f of foes()) {
          if (dist2d(p, f) < spell.radius && this.clearPath(p.x, p.z, f.x, f.z)) {
            this.applyStatus(f, { id: "blinded", dur: spell.dur, power: 0.5 });
            this.applyStatus(f, { id: "stunned", dur: Math.min(2, spell.dur * 0.5), power: 1 });
          }
        }
        break;
      }
      case "wall": { // Bulwark
        this.walls.push({
          x: p.x + Math.sin(p.yaw) * 2.5, z: p.z + Math.cos(p.yaw) * 2.5,
          yaw: p.yaw, hp: Math.round(power * 6), hpMax: Math.round(power * 6),
          width: spell.width, dur: spell.dur,
        });
        break;
      }
      case "geyser": {
        const target = this.nearestFoeInArc(p, 8, BAL.gesture.arc);
        if (target) {
          this.damageFoe(p, target, this.spellDamage(p, target, power, spell.school), "spell", spell.school);
          this.knockback(target, p, spell.knockup, true);
        }
        break;
      }
      case "knockback": { // Spirit Push
        const target = this.nearestFoeInArc(p, 12, BAL.gesture.arc);
        if (target) {
          this.damageFoe(p, target, Math.max(1, Math.round(power * 0.5 * this.elementalMult(p, spell.school))), "spell", spell.school);
          this.knockback(target, p, spell.force);
        }
        break;
      }
      case "vines": {
        const target = this.nearestFoeInArc(p, 12, BAL.gesture.arc);
        if (target) {
          const slow = Math.min(spell.slowMax, 0.2 + p.ch.level * 0.005);
          this.applyStatus(target, { id: "slowed", dur: 4, power: slow });
          this.damageFoe(p, target, Math.max(1, Math.round(power * 0.4 * this.elementalMult(p, spell.school))), "spell", spell.school);
        }
        break;
      }
      case "heal":
        this.healPlayer(p, Math.max(1, Math.round(power)), true, spell.school);
        break;
      case "cloud": { // Fog Cloud — foes' accuracy drops inside
        this.applyStatus(p, { id: "evade", dur: spell.dur, power: 0.25 });
        break;
      }
      case "shieldBuff": // Bastion
        this.applyStatus(p, { id: "absorb", dur: spell.dur, power });
        break;
      case "riptide":
        this.applyStatus(p, { id: "riptide", dur: spell.dur, power });
        break;
      default: { // buffs: def/haste/deflect/regen, tidalCycle, rider, aura, orb
        const kindMap = { aura: "auraBurn", orb: "spiritOrb", rider: "burnRider", tidalCycle: "tidalCycle" };
        const statMap = { def: "defUp", haste: "haste", deflect: "deflect", regen: "regen" };
        const sid = kindMap[spell.kind] ?? statMap[spell.stat] ?? spell.id;
        this.applyStatus(p, { id: sid, dur: spell.dur, power, school: spell.school });
        break;
      }
    }
  }

  // ---------- damage / death / XP ----------

  damageFoe(by, foe, dmg, source, school = null) {
    if (by?.ch && dmg > 0) dmg = Math.max(1, Math.round(dmg * BAL.player.damageMult));
    const wasAlive = foe.hp > 0;
    foe.hp -= dmg;
    if (by?.ch && wasAlive) { const dd = Math.min(dmg, dmg + Math.min(0, foe.hp)), k = foe.hp <= 0 && !foe.dead ? 1 : 0; for (const st of [this.fstat(by), this.rstat(by)]) { st.dealt += dd; st.kills += k; } }
    foe.anim = "hit";
    // pos + by: the client floats numbers over the foe, not at your crosshair (review #17)
    this.emit({ t: "hit", foeId: foe.id, by: by?.id ?? null, amount: dmg, source, ...(school ? { school } : {}), pos: [+foe.x.toFixed(2), 0.8, +foe.z.toFixed(2)] });
    this.emit({ t: "fx", kind: "impact", source, amount: dmg, ...(school ? { school } : {}), pos: [foe.x, 0.8, foe.z] });
    const def = FOES[foe.kind];
    if (def.cat === "humanoid") this.emit({ t: "sound", s: "voice", v: foe.hp <= 0 ? "die" : "hurt", race: foe.race, seed: foe.id, pos: [foe.x, 0, foe.z] });
    if (foe.hp <= 0 && !foe.dead) {
      foe.dead = true; foe.anim = "death"; foe.deadT = 2.0;
      // XP: kill = 12 × foe level; full share + party bonus (§15/§16).
      const xp = killXp(foeLevel(def));
      for (const p of this.alivePlayers()) {
        const r = grantXp(p.ch, xp, this.rng, this.partySize());
        this.floor.xpEarnedOnFloor += r.amount;
        this.emit({ t: "kill", playerId: p.id, foeId: foe.kind, xp: r.amount, pos: [+foe.x.toFixed(2), 0.8, +foe.z.toFixed(2)] });
        if (r.levelUps > 0) this.emit({ t: "levelup", playerId: p.id, level: p.ch.level, attrPoint: p.ch.attrPoints });
      }
      // Foe hoards (§15): tiny, INSTANCED per player.
      const creature = def.cat !== "humanoid" && def.cat !== "robot";
      for (const p of this.players.values()) {
        if (p.state !== "alive") continue;
        if (!this.rng.chance(creature ? BAL.food.animalHoardChance * BAL.loot.mult : BAL.loot.mult)) continue; // fewer trinkets; animals mostly drop meat instead
        for (const it of hoardLoot(this.rng, this.floorNum)) {
          it.owner = p.id;
          this.placeGroundItem(it,foe.x,foe.z);
        }
      }
      // Dungeon meat (owner 2026-10-08): creature foes only — never crew or robots; instanced like hoards
      if (creature) {
        for (const p of this.players.values()) {
          if (p.state !== "alive" || !this.rng.chance(BAL.food.dropChance)) continue;
          const meat = makeFood(meatSizeFor(def.hd));
          meat.x = foe.x + (this.rng.float() - 0.5) * 0.4; meat.z = foe.z + (this.rng.float() - 0.5) * 0.4; meat.owner = p.id;
          this.placeGroundItem(meat,meat.x,meat.z,{x:foe.x,z:foe.z});
        }
      }
      if (this.floorClearedNow()) this.clearFloor();
    }
  }

  clearFloor() {
    if (this.floor.cleared) return;
    this.floor.cleared = true;
    const pct = clearBonusPct(this.floorNum);
    for (const p of this.alivePlayers()) {
      const bonus = Math.round(this.floor.xpEarnedOnFloor * pct);
      const r = grantXp(p.ch, bonus, this.rng, this.partySize());
      this.emit({ t: "floorclear", playerId: p.id, bonus: r.amount, pct: Math.round(pct * 100) });
      if (r.levelUps > 0) this.emit({ t: "levelup", playerId: p.id, level: p.ch.level, attrPoint: p.ch.attrPoints });
    }
  }

  healPlayer(p, amount, visual = true, school = "vita") {
    if (amount <= 0 || p.state !== "alive") return;
    p.ch.hp = Math.min(p.ch.hpMax, p.ch.hp + amount);
    if (visual) this.emit({ t: "fx", kind: "heal", school, pos: [p.x, 1, p.z] });
  }

  damagePlayer(p, dmg, cause, killer = null) {
    if (p.state !== "alive") return;
    // Phase Weave / evade-style dodges first.
    for (const s of p.statuses) {
      if (s.id === "phaseWeave" && this.rng.chance(0.05 * s.power)) {
        this.emit({ t: "log", msg: "The attack phases through you." }); return;
      }
    }
    let d = dmg;
    for (const s of p.statuses) if (s.id === "absorb") d = Math.max(0, d - s.power);
    // Blocking with a shield: reduce by shield AC, wear the shield.
    if (p.blocking) {
      const slot = this.slotContent(p, "R");
      if (slot && slot.kind === "shield") {
        d = Math.max(0, d - BAL.armor.shieldAc(BAL.materials[slot.item.material].ac));
        this.wearItem(p, slot.item, BAL.wear.perBlock);
      }
    }
    // Armor wear: a random worn armor slot takes 1 wear per hit taken (§12).
    const worn = p.ch.inventory.filter((i) => i.kind === "armor" && i.equipped);
    if (worn.length) this.wearItem(p, this.rng.pick(worn), BAL.wear.perHitTaken);
    // Searing Hide retaliation.
    for (const w of worn) for (const e of w.enchants ?? []) {
      if (e.id === "searing_hide" && cause === "melee") {
        const near = this.nearestFoe(p, 2.2);
        if (near) this.damageFoe(p, near, Math.max(1, Math.round(2 * e.power * affinity(p.ch.birth, e.school))), "retaliate");
      }
    }
    p.ch.hp -= d;
    this.fstat(p).taken += d; this.rstat(p).taken += d;
    this.emit({ t: "damage", playerId: p.id, amount: d, cause });
    if (p.ch.hp <= 0) this.killPlayer(p, cause, killer);
  }

  killPlayer(p, cause, killer = null) {
    p.state = "dead"; p.corpseT = BAL.coop.corpseWindow; p.anim = "death";
    p.killedBy = killer; // owner 2026-10-06: the death screen lists what killed you
    this.emit({ t: "death", playerId: p.id, cause, by: killer });
    this.emit({ t: "log", msg: `${p.ch.name} has fallen on floor ${this.floorNum}.` });
    // Grave record (§15): name + floor; future runs get a gravestone here.
    this.graveRecords.push({ name: p.ch.name, floor: this.floorNum, at: Date.now() });
    if (this.alivePlayers().length === 0) this.runOver = true;
  }

  revivePlayer(p, pct) {
    p.state = "alive"; p.corpseT = 0; p.out = false; p.anim = "idle";
    p.statuses = []; p.blocking = false;
    p.ch.hp = Math.max(1, Math.round(p.ch.hpMax * pct));
  }

  resPlayer(rescuer, corpse) {
    if (rescuer.state !== "alive" || corpse.state !== "dead") return;
    if (corpse.out) { this.emit({ t: "log", msg: `${corpse.ch.name}'s remains are lost.` }); return; } // out for good (§16)
    const cost = Math.round(rescuer.ch.hpMax * BAL.coop.resCostPct); // half of MAX (§16)
    if (rescuer.ch.hp <= cost) { this.emit({ t: "log", msg: "You are too weak to give half a life." }); return; }
    rescuer.ch.hp -= cost;
    this.revivePlayer(corpse, BAL.coop.resReturnPct); // 25% like auto (§16)
    this.emit({ t: "resurrect", playerId: corpse.id, byId: rescuer.id });
  }

  wearItem(p, item, amount) {
    const r = applyWear(item, amount, (item.enchants ?? []).length > 0);
    if (r === "destroyed") {
      p.ch.inventory = p.ch.inventory.filter((i) => i.id !== item.id);
      for (const hand of ["L", "R"]) p.bars[hand] = p.bars[hand].map((s) =>
        s && s.kind === "item" && s.itemId === item.id ? null : s);
      this.emit({ t: "wear", playerId: p.id, item: item.icon, destroyed: true });
    } else this.emit({ t: "wear", playerId: p.id, item: item.icon, dur: item.dur, durMax: item.durMax });
  }

  // ---------- statuses / buffs ----------

  applyStatus(ent, status) {
    ent.statuses = ent.statuses ?? [];
    const ex = ent.statuses.find((s) => s.id === status.id);
    if (ex) { ex.dur = Math.max(ex.dur, status.dur); ex.power = Math.max(ex.power, status.power); }
    else ent.statuses.push({ ...status });
  }

  tickStatusesPlayer(p, dt) {
    for (const s of p.statuses ?? []) {
      const activeDt = Math.min(dt, Math.max(0, s.dur));
      s.dur -= dt;
      if (s.id === "regen") this.healPlayer(p, s.power * activeDt, false);
      if (s.id === "poison" || s.id === "burn") {
        s.damageRemainder = (s.damageRemainder ?? 0) + s.power * activeDt;
        if (s.damageRemainder >= 1 - 1e-9) {
          const amount = Math.floor(s.damageRemainder + 1e-9);
          s.damageRemainder -= amount;
          this.damagePlayer(p, amount, s.id, s.killer ?? null);
        }
      }
      if (s.id === "burnRider") { /* applied on Plasma hits in damageFoe path */ }
      if (s.id === "tidalCycle") {
        // cycles nothing → defUp → atkUp every `cycle` seconds (§4 jewelry)
        // jewelry re-applies this status every tick (dur 0.2), so phase must
        // come from accumulated time, not remaining duration (review #7)
        s.t = (s.t ?? 0) + dt;
        s.phase = Math.floor(s.t / 4) % 3;
      }
      if (s.id === "riptide") {
        for (const f of this.floor.foes) {
          if (f.hp > 0 && dist2d(p, f) < 4) this.knockback(f, p, s.power * dt * 3);
        }
      }
      if (s.id === "spiritOrb") {
        s.angle = (s.angle ?? 0) + dt * 3;
        const ox = p.x + Math.sin(s.angle) * 1.6, oz = p.z + Math.cos(s.angle) * 1.6;
        for (const f of this.floor.foes) {
          if (f.hp > 0 && Math.hypot(f.x - ox, f.z - oz) < 0.8) {
            this.damageOverTime(p, f, s, s.power * 5 * activeDt, "orb");
          }
        }
      }
      if (s.id === "auraBurn") { // Flame Shield: range grows with power, not damage (§4)
        const radius = 2 + s.power * 0.2;
        for (const f of this.floor.foes) {
          if (f.hp > 0 && dist2d(p, f) < radius) {
            this.damageOverTime(p, f, s, 2 * activeDt, "aura");
          }
        }
      }
    }
    p.statuses = (p.statuses ?? []).filter((s) => s.dur > 0);
  }

  damageOverTime(p, f, status, amount, source) {
    status.remainders ??= {};
    const key = f.id;
    const value = (status.remainders[key] ?? 0) + amount;
    const whole = Math.floor(value + 1e-9);
    status.remainders[key] = value - whole;
    if (whole > 0) this.damageFoe(p, f, whole, source, status.school ?? (source === "orb" ? "pneuma" : source === "aura" ? "plasma" : null));
  }

  tickStatusesFoe(f, dt) {
    f.slow = 1;
    for (const s of f.statuses ?? []) {
      const activeDt = Math.min(dt, Math.max(0, s.dur));
      s.dur -= dt;
      if (s.id === "burn" || s.id === "poison") f.hp -= s.power * activeDt;
      if (s.id === "slowed" && s.dur > 0) f.slow = Math.max(0, 1 - s.power);
    }
    f.statuses = (f.statuses ?? []).filter((s) => s.dur > 0);
    if (f.hp <= 0 && !f.dead) this.damageFoe(this.players.values().next().value ?? { ch: { birth: "ballista", level: 1 }, x: f.x, z: f.z }, f, 0, "dot");
  }

  // ---------- jewelry & armor passives (§4/§11/§12) ----------

  tickPassives(p, dt) {
    const worn = p.ch.inventory.filter((i) => i.equipped);
    for (const it of worn) {
      if (it.kind === "jewelry") {
        // Jewelry wears from being worn over time — slowest rate in the game (§12).
        it.wornT = (it.wornT ?? 0) + dt;
        if (it.wornT >= BAL.wear.jewelrySeconds) { it.wornT = 0; this.wearItem(p, it, 1); }
        if (it.effect) {
          const mult = affinity(p.ch.birth, it.effect.school) * it.effect.power;
          switch (it.effect.kind) {
            case "regen": this.healPlayer(p, Math.max(0.2, 0.5 * mult) * dt, false); break;
            case "aura": this.applyStatus(p, { id: "auraBurn", dur: 0.2, power: 4 * mult }); break;
            case "orb": this.applyStatus(p, { id: "spiritOrb", dur: 0.2, power: 4 * mult }); break;
            case "buffDef": this.applyStatus(p, { id: "defUp", dur: 0.2, power: 2 * mult }); break;
            case "deflect": this.applyStatus(p, { id: "deflect", dur: 0.2, power: mult }); break; // chance = power × deflectPerPower
            case "tidalCycle": this.applyStatus(p, { id: "tidalCycle", dur: 0.2, power: 2 * mult }); break;
          }
        }
      }
      if (it.kind === "armor") {
        for (const e of it.enchants ?? []) {
          const mult = affinity(p.ch.birth, e.school) * e.power;
          if (e.id === "fortification") this.applyStatus(p, { id: "absorb", dur: 0.2, power: 2 * mult });
          if (e.id === "living_mail") {
            it.dur = Math.min(it.durMax, it.dur + BAL.wear.livingMailRepairPerSec * mult * dt);
            this.healPlayer(p, 0.2 * mult * dt, false);
          }
          if (e.id === "phase_weave") this.applyStatus(p, { id: "phaseWeave", dur: 0.2, power: mult });
          if (e.id === "tidewoven") { // periodic wave pushes adjacent foes back (§11)
            it.waveT = (it.waveT ?? 0) + dt;
            if (it.waveT >= BAL.buffs.tidewovenEvery) {
              it.waveT = 0;
              for (const f of this.floor.foes) {
                if (f.hp > 0 && dist2d(p, f) < BAL.buffs.tidewovenRadius) this.knockback(f, p, BAL.buffs.tidewovenForce * mult);
              }
            }
          }
        }
      }
    }
  }

  // ---------- foe AI ----------

  // line of sight between two points (closed doors block sight; ajar/open pass).
  // Used so foes can't melee through walls — "invisible attackers" (owner report).
  clearPath(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const d = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(d / 0.3));
    for (let i = 1; i < steps; i++) {
      if (wallBlock(this.floor, ax + (dx * i) / steps, az + (dz * i) / steps)) return false;
    }
    return true;
  }

  // ---------- foe pathfinding (owner 2026-10-05) ----------
  // Breadth-first search over wall/closed-door cells (8-way, no corner cutting),
  // capped by node count so a foe with no route never costs more than a few
  // hundred lookups. Returns the cells AFTER the start, or null.
  findPath(sx, sz, tx, tz, maxNodes = 1800) {
    const fl = this.floor, W = fl.w, H = fl.h;
    const size = W * H;
    if (!this._pf || this._pf.size !== size) this._pf = { size, stamp: new Int32Array(size), prev: new Int32Array(size), gen: 0, q: new Int32Array(size) };
    const pf = this._pf; pf.gen++;
    const ok = (x, z) => x >= 0 && z >= 0 && x < W && z < H && !wallBlock(fl, x + 0.5, z + 0.5);
    const s = sz * W + sx, g = tz * W + tx;
    if (s === g) return [];
    let qh = 0, qt = 0; pf.q[qt++] = s; pf.stamp[s] = pf.gen; pf.prev[s] = -1;
    let found = false, nodes = 0;
    while (qh < qt && nodes++ < maxNodes) {
      const c = pf.q[qh++], cx = c % W, cz = (c / W) | 0;
      for (let dx = -1; dx <= 1 && !found; dx++) for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue;
        const nx = cx + dx, nz = cz + dz;
        if (!ok(nx, nz)) continue;
        if (dx && dz && (!ok(cx + dx, cz) || !ok(cx, cz + dz))) continue; // no squeezing past corners
        const n = nz * W + nx;
        if (pf.stamp[n] === pf.gen) continue;
        pf.stamp[n] = pf.gen; pf.prev[n] = c; pf.q[qt++] = n;
        if (n === g) { found = true; break; }
      }
      if (found) break;
    }
    if (!found) return null;
    const out = [];
    for (let c = g; c !== s; c = pf.prev[c]) out.push([(c % W) + 0.5, ((c / W) | 0) + 0.5]);
    return out.reverse();
  }

  // Direction a chasing foe should walk: straight when it can see the target,
  // otherwise along a cached route (refreshed every 0.4 s). Null = no route.
  chaseDir(f, target, dt) {
    if (this.clearPath(f.x, f.z, target.x, target.z)) { f.path = null; return [target.x - f.x, target.z - f.z]; }
    f.pathT = (f.pathT ?? 0) - dt;
    if (!f.path || f.pathT <= 0) {
      f.pathT = 0.4;
      f.path = this.findPath(Math.floor(f.x), Math.floor(f.z), Math.floor(target.x), Math.floor(target.z));
    }
    if (!f.path) return null;
    while (f.path.length && Math.hypot(f.path[0][0] - f.x, f.path[0][1] - f.z) < 0.35) f.path.shift();
    const wp = f.path[0] ?? [target.x, target.z];
    return [wp[0] - f.x, wp[1] - f.z];
  }

  // Foes have a body: all four corners (radius 0.3) must be out of walls, not just
  // the centre point (owner 2026-10-05: mobs got stuck in / clipped into walls).
  // A foe already touching a wall may still move wherever its centre is free.
  foeWallBlock(f, x, z) {
    const fl = this.floor, r = foeBodyRadius(f);
    const hit = (a, b) => wallBlock(fl, a, b);
    const body = (a, b) => hit(a - r, b - r) || hit(a + r, b - r) || hit(a - r, b + r) || hit(a + r, b + r);
    if (!body(x, z)) return false;
    if (hit(x, z)) return true;
    return !body(f.x, f.z);
  }

  foePlayerBlock(f,x,z){
    for(const p of this._alive??[]){const gap=playerFoeGap(f,p),next=Math.hypot(x-p.x,z-p.z),current=Math.hypot(f.x-p.x,f.z-p.z);if(next<gap-1e-5&&next<=current+1e-5)return true;}
    return false;
  }
  foeBlock(f,x,z){return this.foeWallBlock(f,x,z)||this.foePlayerBlock(f,x,z)||!!this._crowd?.blocks(f,x,z);}

  moveFoe(f,dx,dz,distance){
    if(distance<=0)return;
    const length=Math.hypot(dx,dz)||1;dx/=length;dz/=length;
    // A blocked chase tries side lanes in a stable per-foe order, rather than
    // pressing through the same body toward an identical target position.
    const turn=f.id%2?1:-1,angles=[0,turn*.55,-turn*.55,turn*1.05,-turn*1.05,turn*1.55,-turn*1.55];
    for(const a of angles){
      const x=dx*Math.cos(a)-dz*Math.sin(a),z=dx*Math.sin(a)+dz*Math.cos(a);
      const nx=f.x+x*distance,nz=f.z+z*distance;
      if(this.foeBlock(f,nx,nz)||this.bulwarkBlocks(nx,nz))continue;
      f.x=nx;f.z=nz;this._crowd?.update(f);return;
    }
    // Wall sliding is allowed only with body clearance on each axis.
    const nx=f.x+dx*distance,nz=f.z+dz*distance;
    if(!this.foeBlock(f,nx,f.z)&&!this.bulwarkBlocks(nx,f.z))f.x=nx;
    if(!this.foeBlock(f,f.x,nz)&&!this.bulwarkBlocks(f.x,nz))f.z=nz;
    this._crowd?.update(f);
  }

  // A foe whose centre ended up in rock (door shut on it, knockback, old save):
  // put it on the nearest open cell centre.
  unstickFoe(f) {
    const fl = this.floor;
    if (!wallBlock(fl, f.x, f.z)) return;
    const cx = Math.floor(f.x), cz = Math.floor(f.z);
    let best = null, bd = Infinity;
    for (let k = 1; k <= 4 && !best; k++) {
      for (let dx = -k; dx <= k; dx++) for (let dz = -k; dz <= k; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== k) continue;
        const x = cx + dx + 0.5, z = cz + dz + 0.5;
        if (wallBlock(fl, x, z)) continue;
        const d = Math.hypot(x - f.x, z - f.z);
        if (d < bd) { bd = d; best = [x, z]; }
      }
    }
    if (best) { f.x = best[0]; f.z = best[1]; }
  }

  tickFoe(f, dt) {
    if (f.dead) { f.deadT -= dt; if (f.deadT <= 0) f.gone = true; return; }
    this.unstickFoe(f);
    const def = FOES[f.kind];
    const statuses = f.statuses ?? [];
    const stunned = statuses.some((s) => s.id === "stunned");
    const rooted = statuses.some((s) => s.id === "rooted");
    const feared = statuses.some((s) => s.id === "feared");
    // pick nearest alive player
    let target = null, td = Infinity;
    for (const p of this._alive ?? this.alivePlayers()) { // per-tick list (P7: was rebuilt per foe)
      if (p.state !== "alive") continue;
      const d = dist2d(f, p);
      if (d < td) { td = d; target = p; }
    }
    if (!target) { f.anim = "idle"; return; }
    if (f.state === "aggro" && td > BAL.foes.leashRadius) { f.state = "idle"; f.path = null; } // lost track of you
    const aggro = f.state === "aggro" || td < BAL.foes.aggroRadius;
    if (aggro && f.state !== "aggro" && def.cat === "humanoid") this.emit({ t: "sound", s: "voice", v: "shout", race: f.race, seed: f.id, pos: [f.x, 0, f.z] });
    if (aggro) f.state = "aggro";
    const fleeing = (def.flags.flee && f.hp < f.hpMax * BAL.foes.fleeBelowPct) || feared;
    let speed = def.speed * (f.slow ?? 1) * (stunned || rooted ? 0 : 1);
    if (aggro && !fleeing && !stunned && this.foeCasterTurn(f, def, target, td, speed, dt)) { return; }
    if (aggro && speed > 0) {
      const dir = fleeing ? -1 : 1;
      let dx = (target.x - f.x) * dir, dz = (target.z - f.z) * dir;
      if (!fleeing && td >= BAL.foes.attackRange) { // go AROUND walls, through doorways
        const route = this.chaseDir(f, target, dt);
        if (route) { dx = route[0]; dz = route[1]; }
      }
      const d = Math.hypot(dx, dz) || 1;
      dx /= d; dz /= d;
      f.yaw = Math.atan2(dx, dz); // face travel direction EVERY aggro tick — the old
      // code only set yaw while walking, so attackers kept a stale (often
      // backwards) facing whenever they stood still to strike
      if (!fleeing && td < BAL.foes.attackRange && this.clearPath(f.x, f.z, target.x, target.z) && !this._crowd?.blocksLane(f,target)) {
        f.anim = "attack"; f.atkCd -= dt;
        if (f.atkCd <= 0) {
          f.atkCd = 1.5;
          const foeThac0 = Math.max(0, 20 - def.hd + (BAL.foes.toHitAdjust ?? 0)); // +adjust: worse aim (owner nerf)
          const evade = this.statusPower(target, "evade"); // Fog Cloud (review #7)
          const dodged = this.blindMiss(f) || (evade > 0 && this.rng.chance(evade));
          const roll = dodged ? { hit: false } : toHitRoll(this.rng, foeThac0, this.playerAc(target), 0);
          if (roll.hit) {
            const dmg = Math.max(1, Math.round(this.rng.roll(def.dice) * (BAL.foes.dmgMult ?? 1)));
            this.damagePlayer(target, Math.max(1, dmg), "melee", { type: "foe", kind: f.kind });
          } else this.emit({ t: "log", msg: `${f.kind} misses.` });
        }
      } else {
        f.anim = "walk";
        this.moveFoe(f,dx,dz,speed*dt);
      }
    } else {
      // idle wander
      f.anim = "idle";
      if (this.rng.chance(0.005)) { f.wx = this.rng.float() * 2 - 1; f.wz = this.rng.float() * 2 - 1; }
      if (f.wx !== undefined) {
        this.moveFoe(f,f.wx,f.wz,Math.hypot(f.wx,f.wz)*speed*.3*dt);
      }
    }
  }

  // Tower crew with a wand (charges left) or spells: hold at range with line of
  // sight and shoot dodgeable bolts; back off when crowded. Returns false when
  // the foe should fall back to normal chase/melee (no LOS, out of range, spent wand).
  foeCasterTurn(f, def, target, td, speed, dt) {
    const kit = def.flags.kit;
    if (!(kit === "spell" || (kit === "wand" && (f.charges ?? 0) > 0))) return false;
    const M = BAL.foes.magic;
    if (td > M.range || !this.clearPath(f.x, f.z, target.x, target.z)) return false;
    const dx = target.x - f.x, dz = target.z - f.z, d = Math.hypot(dx, dz) || 1;
    f.yaw = Math.atan2(dx, dz);
    f.castCd = (f.castCd ?? 0) - dt;
    f.anim = "idle";
    if (f.castCd <= 0) {
      f.castCd = kit === "wand" ? M.wandCd : M.spellCd;
      f.anim = "attack";
      if (this.blindMiss(f)) this.emit({ t: "log", msg: `The ${f.kind.replace(/_/g, " ")} casts wildly.` });
      else this.foeCast(f, def, target);
    }
    if (td < M.keepAway && speed > 0) { // step back, keeping the shot
      this.moveFoe(f,-dx/d,-dz/d,speed*dt);
      f.anim = "walk";
    }
    return true;
  }

  foeCast(f, def, target) {
    const M = BAL.foes.magic;
    const kit = def.flags.kit;
    if (kit === "wand") f.charges -= 1;
    // per-school flavor for casters; wands fire one plain bolt of their school
    const SPELL = { ballista: [3, 0.5, 1], viscus: [1, 1.0, 1.15], miasma: [1, 0.9, 1.4],
      plasma: [1, 1.1, 1], pneuma: [1, 1.0, 1], vita: [4, 0.4, 0.9] };
    const [count, mult, speedMult] = kit === "spell" ? SPELL[f.school] : [1, 1, 1];
    const power = spellPower(M.boltPower * mult, def.hd, 1) * (BAL.foes.dmgMult ?? 1);
    const speed = M.boltSpeed * speedMult;
    const aim = Math.atan2(target.x - f.x, target.z - f.z);
    for (let i = 0; i < count; i++) {
      const a = aim + (i - (count - 1) / 2) * 0.09;
      this.projectiles.push({
        id: this.projectileId++, owner: null, foe: true, kind: "foebolt", school: f.school,
        x: f.x, z: f.z, y: 1.3, vx: Math.sin(a) * speed, vz: Math.cos(a) * speed,
        power, life: (M.range + 2) / speed, casterLevel: def.hd, killer: { type: "foe", kind: f.kind },
      });
    }
    this.emit({ t: "sound", s: "voice", v: "chant", race: f.race, seed: f.id, pos: [f.x, 0, f.z] }); // crew sing their casts
  }

  // a crew bolt reaching a player: Deflection → spell-AC vs the player's MR → Windward
  foeBoltHits(pr, p) {
    if (this.rng.chance(this.deflectChance(p))) { this.emit({ t: "log", msg: "You deflect the bolt." }); return; }
    const roll = spellToHit(this.rng, { level: pr.casterLevel ?? 1 }, pr.school, this.playerMr(p, pr.school));
    if (!roll.hit) { this.emit({ t: "log", msg: "The bolt fizzles against you." }); return; }
    const dmg = Math.max(1, Math.round(pr.power * (1 - this.windwardCut(p))));
    this.damagePlayer(p, dmg, "spell", pr.killer ?? null);
  }

  equippedArmor(p) {
    const gear = {};
    for (const it of p.ch.inventory) {
      if (it.kind === "armor" && it.equipped) gear[it.slot] = it;
    }
    return gear;
  }

  knockback(f, from, force, up = false) {
    const dx = f.x - from.x, dz = f.z - from.z;
    const d = Math.hypot(dx, dz) || 1;
    // step in increments so foes slide along walls instead of landing inside
    // them (a foe knocked into rock could strike from "inside the wall")
    const steps = Math.max(1, Math.ceil(force / 0.2));
    for (let i = 0; i < steps; i++) {
      const nx = f.x + (dx / d) * (force / steps);
      if (!this.foeBlock(f, nx, f.z)) f.x = nx;
      const nz = f.z + (dz / d) * (force / steps);
      if (!this.foeBlock(f, f.x, nz)) f.z = nz;
    }
    f.x = Math.min(this.floor.w - 1, Math.max(1, f.x));
    f.z = Math.min(this.floor.h - 1, Math.max(1, f.z));
  }

  // ---------- projectiles / walls / traps ----------

  tickProjectiles(dt) {
    for (const pr of this.projectiles) {
      const fromX=pr.x,fromZ=pr.z;
      pr.x += pr.vx * dt; pr.z += pr.vz * dt; pr.life -= dt;
      if (wallBlock(this.floor, pr.x, pr.z)) { pr.life = 0; continue; }
      if (pr.foe) { // crew bolt: Bulwark soaks it, else it hits the first player it touches
        const w = this.bulwarkAt(pr.x, pr.z);
        if (w) { w.hp -= pr.power; pr.life = 0; continue; }
        for (const p of this.players.values()) {
          if (p.state !== "alive" || pr.life <= 0) continue;
          if (Math.hypot(p.x - pr.x, p.z - pr.z) < 0.6) { pr.life = 0; this.foeBoltHits(pr, p); }
        }
        continue;
      }
      for (const f of this.floor.foes) {
        if (f.hp <= 0 || pr.life <= 0) continue;
        const sized=smallFoeBody(f.kind)||f.kind==='cat_kitten'||f.kind==='dog_little';
        if (sized ? smallFoeProjectileContact(f,fromX,fromZ,pr.x,pr.z)&&this.clearPath(fromX,fromZ,f.x,f.z)
          : Math.hypot(f.x - pr.x, f.z - pr.z) < 0.7) {
          const def = FOES[f.kind];
          if (pr.kind === "arrow") {
            const shooter = this.player(pr.owner);
            const hit = !shooter || this.blindMiss(shooter) ? { hit: false }
              : toHitRoll(this.rng, meleeThac0(shooter.ch), this.foeAc(f), pr.agiHit);
            if (hit.hit) {
              const dmg = Math.max(1, Math.round((this.rng.roll(pr.dice) + pr.strDmg) * pr.eff));
              this.damageFoe(this.player(pr.owner), f, dmg, "ranged");
            }
          } else { // spellbolt / wand bolt — MR as spell-AC (§9/§16)
            const mr = foeMr(f.kind, f.school)[pr.school] ?? 0;
            const roll = spellToHit(this.rng, this.player(pr.owner).ch, pr.school, mr);
            if (roll.hit) {
              const owner0 = this.player(pr.owner);
              const dmg = this.spellDamage(owner0, f, pr.power, pr.school);
              this.damageFoe(owner0, f, dmg, "spell", pr.school);
              if (pr.splash > 0) { // Firebolt splash (review #7): a share of the hit to foes nearby, no roll
                for (const o of this.floor.foes) {
                  if (o !== f && o.hp > 0 && Math.hypot(o.x - pr.x, o.z - pr.z) < pr.splash) {
                    this.damageFoe(owner0, o, Math.max(1, Math.round(dmg * BAL.buffs.splashPct)), "spell", pr.school);
                  }
                }
              }
              // Burn rider (Plasma, §10): Plasma hits apply burn while the buff runs.
              const owner = this.player(pr.owner);
              if (pr.school === "plasma" && owner?.statuses?.some((s) => s.id === "burnRider")) {
                this.applyStatus(f, { id: "burn", dur: 3, power: Math.max(1, Math.round(1.5)) });
              }
            }
          }
          pr.pierce = (pr.pierce ?? 1) - 1;
          if (pr.pierce <= 0) pr.life = 0;
        }
      }
      // Bulwark no longer eats projectiles: every projectile is a player's, so
      // it only ever blocked the caster's own shots (review #8). It blocks foes.
    }
    this.projectiles = this.projectiles.filter((p) => p.life > 0);
    this.walls = this.walls.filter((w) => w.hp > 0 && (w.dur -= dt) > 0);
  }

  tickTraps() {
    for (const p of this.players.values()) if (p.state === "alive") this.triggerTrap(p, true);
    for (const f of this.floor.foes) if (f.hp > 0) this.triggerTrap(f, false);
  }

  triggerTrap(ent, isPlayer) {
    const trap = this.floor.trapMap.get(Math.floor(ent.x) + "," + Math.floor(ent.z));
    if (!trap || trap.sprung) return;
        trap.sprung = true;
        this.emit({ t: "sound", s: `trap_${trap.school}`, pos: [trap.x, 0, trap.z] });
        this.emit({ t: "fx", kind: `trap_${trap.id}`, school: trap.school, pos: [trap.x, 0.5, trap.z] });
        const scale = 1 + this.floorNum * 0.1; // trap damage scales with floor (tunable)
        if (isPlayer) {
          switch (trap.id) {
            case "falling_rock": this.damagePlayer(ent, Math.round(8 * scale), "trap", { type: "trap", kind: trap.id }); this.applyStatus(ent, { id: "stunned", dur: 1, power: 1 }); break;
            case "water_pit": ent.trapT = 1.0; this.emit({ t: "log", msg: "You fall into a water pit — climbing out!" }); break;
            case "gas_vent": this.applyStatus(ent, { id: "blinded", dur: 4, power: 0.5 }); this.applyStatus(ent, { id: "slowed", dur: 4, power: 0.3 }); break;
            case "arc_jet": this.damagePlayer(ent, Math.round(6 * scale), "trap", { type: "trap", kind: trap.id }); this.applyStatus(ent, { id: "stunned", dur: 0.8, power: 1 }); break;
            case "wailing_rune": this.applyStatus(ent, { id: "feared", dur: 3, power: 1 }); ent.ch.mp = Math.max(0, ent.ch.mp - 5); break;
            case "spore_snare": this.applyStatus(ent, { id: "poison", dur: 5, power: Math.max(1, Math.round(scale)), killer: { type: "trap", kind: trap.id } }); this.applyStatus(ent, { id: "rooted", dur: 1.2, power: 1 }); break;
          }
        } else { // traps trigger on FOES too (§15 ruling)
          switch (trap.id) {
            case "falling_rock": this.damageFoe(this.players.values().next().value, ent, Math.round(8 * scale), "trap"); this.applyStatus(ent, { id: "stunned", dur: 1, power: 1 }); break;
            case "gas_vent": this.applyStatus(ent, { id: "blinded", dur: 4, power: 0.5 }); this.applyStatus(ent, { id: "slowed", dur: 4, power: 0.3 }); break;
            case "arc_jet": this.damageFoe(this.players.values().next().value, ent, Math.round(6 * scale), "trap"); break;
            case "spore_snare": this.applyStatus(ent, { id: "poison", dur: 5, power: Math.max(1, Math.round(scale)), killer: { type: "trap", kind: trap.id } }); this.applyStatus(ent, { id: "rooted", dur: 1.2, power: 1 }); break;
            case "wailing_rune": this.applyStatus(ent, { id: "feared", dur: 3, power: 1 }); break;
            case "water_pit": ent.trapT = 1.0; break;
          }
        }
  }

  // ---------- interaction ----------

  nearestClosedDoor(p) {
    let best = null, bd = BAL.floors.doorOpenRange;
    for (const d of this.floor.plan.doors) {
      if (d.open) continue;
      const dist = Math.hypot(d.x + 0.5 - p.x, d.z + 0.5 - p.z);
      if (dist < bd) { bd = dist; best = d; }
    }
    return best;
  }

  // Bag slots in use: everything except armor/jewelry on the paper doll.
  bagUsed(p) { return p.ch.inventory.filter((i) => !(i.equipped && (i.kind === "armor" || i.kind === "jewelry"))).length; }
  bagFull(p) { return BAL.bag.size > 0 && this.bagUsed(p) >= BAL.bag.size; }

  nearestOpenDoor(p) {
    let best = null, bd = BAL.floors.doorOpenRange;
    for (const d of this.floor.plan.doors) {
      if (!d.open) continue;
      const dist = Math.hypot(d.x + 0.5 - p.x, d.z + 0.5 - p.z);
      if (dist < bd) { bd = dist; best = d; }
    }
    return best;
  }

  interact(id) {
    const p = this.player(id); if (!p) return;
    // Cell-placed things (chests, caches, grave, trader, stairs, shaft) are
    // measured from their CELL CENTER — they're drawn there; distances used to
    // run from the cell corner, ~0.7 m off (review 2026-10-05, found in the fix pass).
    // 1) res a corpse (§16)
    for (const q of this.players.values()) {
      if (q.state === "dead" && q.id !== id && dist2d(p, q) < RES_RANGE) { this.resPlayer(p, q); return; }
    }
    // 2) ground items (own drops only — instanced loot §16)
    const it = this.items.find((i) => i.owner === null || i.owner === id
      ? Math.hypot(i.x - p.x, i.z - p.z) < 1.6 : false);
    if (it) {
      if (this.bagFull(p)) { // leave the complete item where it lies
        this.emit({ t: "log", msg: `Your bag is full (${this.bagUsed(p)}/${BAL.bag.size}) — drop or destroy something.` });
        this.emit({ t: "bagfull", playerId: id, used: this.bagUsed(p), size: BAL.bag.size });
        return;
      }
      this.items = this.items.filter((i) => i !== it);
      p.ch.inventory.push(it);
      this.emit({ t: "loot", playerId: id, item: it });
      if (it.kind === "spellbook") this.emit({t:"log",msg:`Picked up ${itemName(it)} — read it from your inventory.`});
      const used = this.bagUsed(p), warnAt = Math.ceil(BAL.bag.size * BAL.bag.warnAt);
      if (BAL.bag.size && (used === warnAt || used === BAL.bag.size)) this.emit({ t: "bagwarn", playerId: id, used, size: BAL.bag.size });
      return;
    }
    // 3) containers / caches / graves
    const fl = this.floor;
    for (const c of fl.containers) {
      if (!c.opened && Math.hypot(c.x + 0.5 - p.x, c.z + 0.5 - p.z) < 1.6) {
        c.opened = true;
        for (const item of chestLoot(this.rng, this.floorNum)) {
          item.x = c.x + 0.5; item.z = c.z + 0.5; item.owner = id;
          this.placeGroundItem(item,item.x,item.z);
        }
        this.emit({ t: "sound", s: "chest", pos: [c.x, 0, c.z] });
        return;
      }
    }
    for (const c of fl.caches) {
      if (!c.opened && Math.hypot(c.x + 0.5 - p.x, c.z + 0.5 - p.z) < 1.6) {
        c.opened = true;
        for (const item of cacheLoot(this.rng, this.floorNum)) {
          item.x = c.x + 0.5; item.z = c.z + 0.5; item.owner = id;
          this.placeGroundItem(item,item.x,item.z);
        }
        this.emit({ t: "log", msg: "You find a hidden cache." });
        return;
      }
    }
    if (fl.grave && !fl.grave.looted && Math.hypot(fl.grave.x + 0.5 - p.x, fl.grave.z + 0.5 - p.z) < 1.6) {
      fl.grave.looted = true;
      for (const item of graveLoot(this.rng, this.floorNum)) {
        item.x = fl.grave.x + 0.5; item.z = fl.grave.z + 0.5; item.owner = id;
        this.placeGroundItem(item,item.x,item.z);
      }
      this.emit({ t: "grave", name: fl.grave.name, floor: fl.grave.floor });
      return;
    }
    // 4) stairs / shaft — anyone ascends, the whole party is pulled up (§15/§16).
    // Checked BEFORE the trader (review 2026-10-05 #2): a trader beside the
    // stairs used to swallow every E press, leaving no way up.
    const st = fl.plan.stairs;
    if (Math.hypot(st.x + 0.5 - p.x, st.z + 0.5 - p.z) < 1.8) { this.ascend(false); return; }
    if (fl.plan.shaft && Math.hypot(fl.plan.shaft.x + 0.5 - p.x, fl.plan.shaft.z + 0.5 - p.z) < 1.8) {
      this.ascend(true); return;
    }
    // 4.2) trader (§15: school-driven wants)
    if (fl.trader && Math.hypot(fl.trader.x + 0.5 - p.x, fl.trader.z + 0.5 - p.z) < TRADE_RANGE) {
      this.openTrade(p, fl.trader);
      return;
    }
    // 4.5) doors (owner ruling 2026-10-04: E opens; some start ajar; no locks)
    const door = this.nearestClosedDoor(p);
    if (door) {
      door.open = true;
      this.emit({ t: "sound", s: "door", pos: [door.x, 0, door.z] });
      this.emit({ t: "log", msg: "The door swings open." });
      return;
    }
    // an open door can be shut again — unless someone is standing in the way
    const open = this.nearestOpenDoor(p);
    if (open) {
      const inWay = (e) => Math.abs(e.x - (open.x + 0.5)) < 0.95 && Math.abs(e.z - (open.z + 0.5)) < 0.95;
      if ([...this.players.values()].some((q) => q.state === "alive" && inWay(q)) || this.floor.foes.some((f) => f.hp > 0 && inWay(f))) {
        this.emit({ t: "log", msg: "Something is in the doorway." });
        return;
      }
      open.open = false;
      this.emit({ t: "sound", s: "door", pos: [open.x, 0, open.z] });
      this.emit({ t: "log", msg: "You close the door." });
      return;
    }
  }

  // ---------- trader barter (§15: school-driven wants; no currency) ----------

  openTrade(p, trader) {
    if (!trader.stock) {
      const tSchool = birthSchoolOf(trader.race);
      const cSchool = oppositeOf(tSchool);
      trader.stock = [];
      for (let i = 0; i < 4; i++) {
        const it = this.rng.chance(0.5)
          ? makeWeapon(this.rng, this.floorNum) // traders carry gear…
          : makeScroll(this.rng, this.floorNum, undefined, this.rng.chance(0.4) ? cSchool : undefined);
        it.value = this.itemValue(it, tSchool);
        trader.stock.push(it);
      }
      if (this.rng.chance(BAL.food.traderRationChance)) { // traders sell rations (owner 2026-10-08)
        const ration = makeFood("ration"); ration.value = this.itemValue(ration, tSchool);
        trader.stock.push(ration);
      }
    }
    // Offers: for each of your items the trader values (own-school ×1.5), they propose
    // stock worth MORE in your favor (§15 "usually in the player's benefit").
    const tSchool = birthSchoolOf(trader.race);
    trader.offers = p.ch.inventory
      .filter((i) => i.kind !== "spellbook")
      .map((i) => {
        const v = this.itemValue(i, tSchool);
        return { itemId: i.id, value: v };
      });
    this.emit({ t: "trade", playerId: p.id, trader: trader.race, stock: trader.stock.map((i) => this.itemView(i)), offers: trader.offers });
  }

  itemValue(item, tSchool) {
    if (item.kind === "food") return BAL.food[item.size]?.value ?? 5;
    let v = (BAL.materials[item.material]?.tier ?? 1) * 10;
    if (item.enchants?.length) v += item.enchants.length * 15;
    for (const e of item.enchants ?? []) if (e.school === tSchool) v = Math.round(v * 1.5); // they seek their school
    if (item.school === tSchool) v = Math.round(v * 1.5);
    if (item.kind === "spellbook") v = 200; // books are the rarest item in the game (§9)
    return v;
  }

  // Trades by item id (takeIndex kept for older clients). After every attempt
  // the trade event is re-sent so the panel shows the CURRENT stock — a stale
  // list made the next index-based trade take the wrong item (review #5).
  trade(id, { giveItemId, takeItemId, takeIndex } = {}) {
    const p = this.player(id);
    const trader = this.floor.trader;
    if (!p || p.state !== "alive" || !trader) return;
    if (Math.hypot(p.x - trader.x - 0.5, p.z - trader.z - 0.5) >= TRADE_RANGE) {
      this.emit({ t: "log", msg: "Step closer to the trader." }); return;
    }
    const give = p.ch.inventory.find((i) => i.id === giveItemId);
    const take = Number.isInteger(takeItemId) ? trader.stock?.find((i) => i.id === takeItemId)
      : Number.isInteger(takeIndex) && takeIndex >= 0 ? trader.stock?.[takeIndex] : null;
    if (!give || !take) { this.openTrade(p, trader); return; }
    const tSchool = birthSchoolOf(trader.race);
    const giveV = this.itemValue(give, tSchool);
    const takeV = take.value;
    if (takeV > giveV * 1.6) { this.emit({ t: "log", msg: "The trader refuses." }); this.openTrade(p, trader); return; } // roughly fair-to-favorable
    if (!usableBy(take, p.ch.birth)) { // opposing never usable (§2) — checked before anything changes hands
      this.emit({ t: "log", msg: "You cannot use that — the trade fizzles." });
      this.openTrade(p, trader); return;
    }
    p.ch.inventory = p.ch.inventory.filter((i) => i.id !== giveItemId);
    delete take.value;
    p.ch.inventory.push(take);
    for (const hand of ["L", "R"]) p.bars[hand] = p.bars[hand].map(s => s?.kind === "item" && s.itemId === giveItemId ? null : s);
    trader.stock = trader.stock.filter((i) => i !== take);
    this.emit({ t: "loot", playerId: id, item: take });
    this.emit({ t: "log", msg: "Traded." });
    this.openTrade(p, trader);
  }

  // ---------- bars / inventory ----------

  // Clear one bar slot. Items go back to the bag grid; spells stay known.
  unbind(id, { hand, slot } = {}) {
    const p = this.player(id); if (!p || !["L", "R"].includes(hand) || !Number.isInteger(slot) || slot < 0 || slot > 5) return;
    p.bars[hand][slot] = null;
  }

  assign(id, { hand, slot, itemId }) {
    const p = this.player(id); if (!p) return;
    const it = p.ch.inventory.find((i) => i.id === itemId);
    if (!it || !usableBy(it, p.ch.birth)) return;
    if (it.kind === "armor") { // armor equips to its paperdoll slot, not a bar
      if (it.equipped) { it.equipped = false; this.emit({ t: "log", msg: `Unequipped ${itemName(it)}.` }); return; }
      for (const other of p.ch.inventory) if (other.kind === "armor" && other.slot === it.slot) other.equipped = false;
      it.equipped = true;
      this.emit({ t: "log", msg: `Equipped ${itemName(it)}.` });
      return;
    }
    if (it.kind === "jewelry") { // paperdoll: 2 ring slots + 1 amulet (§4)
      if (it.equipped) { it.equipped = false; this.emit({ t: "log", msg: `Removed ${itemName(it)}.` }); return; }
      const sameKind = p.ch.inventory.filter((x) =>
        x.kind === "jewelry" && x.jewelry === it.jewelry && x.equipped);
      const max = it.jewelry === "amulet" ? 1 : 2;
      if (sameKind.length >= max) sameKind[0].equipped = false; // oldest yields the slot (FIFO)
      it.equipped = true;
      this.emit({ t: "log", msg: `Equipped ${itemName(it)}.` });
      return;
    }
    if (it.kind === "spellbook") return; // read from inventory; never bar-bound
    if (!["L", "R"].includes(hand ?? "L") || !Number.isInteger(slot ?? 0) || (slot ?? 0) < 0 || (slot ?? 0) > 5) return;
    // bars hold a REFERENCE — clear it from any other slot first (load = move,
    // else one item could live in two bars and act twice per cooldown)
    for (const h of ["L", "R"]) p.bars[h].forEach((s, i) => {
      if (s && s.kind === "item" && s.itemId === itemId) p.bars[h][i] = null;
    });
    p.bars[hand ?? "L"][slot ?? 0] = { kind: "item", itemId };
  }

  // Drop (onto the floor at your feet — anyone in the party can pick it up) or
  // destroy an item for good (owner 2026-10-05: "our bags were full").
  // Eat a piece of food: heals its amount (capped at max HP); refused at full health so it isn't wasted.
  eat(id, itemId) {
    const p = this.player(id); if (!p || p.state !== "alive") return false;
    const it = p.ch.inventory.find((i) => i.id === itemId);
    if (!it || it.kind !== "food") return false;
    if (p.ch.hp >= p.ch.hpMax) { this.emit({ t: "log", msg: "You're not hurt." }); return false; }
    const gain = Math.min(it.heal, p.ch.hpMax - p.ch.hp);
    p.ch.hp += gain;
    this.removeItem(p, it);
    this.emit({ t: "log", msg: `You eat the ${itemName(it).toLowerCase()} (+${Math.round(gain)} HP).` });
    this.emit({ t: "loot", playerId: id, item: null });
    return true;
  }

  removeItem(p, it) {
    p.ch.inventory = p.ch.inventory.filter((i) => i !== it);
    for (const hand of ["L", "R"]) p.bars[hand] = p.bars[hand].map((s) => s?.kind === "item" && s.itemId === it.id ? null : s);
  }

  // Craft a dungeon ration from exactly 4 units of raw meat (4 small, 2 regular, large + small, …).
  craftRation(id) {
    const p = this.player(id); if (!p || p.state !== "alive") return false;
    const ids = rationRecipe(p.ch.inventory);
    if (!ids) { this.emit({ t: "log", msg: "You need 4 units of meat for a ration (small 1, meat 2, large 3)." }); return false; }
    for (const iid of ids) this.removeItem(p, p.ch.inventory.find((i) => i.id === iid));
    const ration = makeFood("ration");
    p.ch.inventory.unshift(ration); // first in the bag grid so it's easy to find (owner 2026-11-21)
    this.emit({ t: "log", msg: "You craft a dungeon ration." });
    this.emit({ t: "crafted", playerId: id, itemId: ration.id });
    this.emit({ t: "loot", playerId: id, item: null });
    return true;
  }

  discard(id, itemId, how) {
    const p = this.player(id); if (!p) return;
    const it = p.ch.inventory.find((i) => i.id === itemId);
    if (!it) return;
    p.ch.inventory = p.ch.inventory.filter((i) => i !== it);
    for (const hand of ["L", "R"]) p.bars[hand] = p.bars[hand].map((s) => s?.kind === "item" && s.itemId === itemId ? null : s);
    it.equipped = false;
    if (how === "drop") {
      const a = this.rng.float() * Math.PI * 2; // slight scatter so stacked drops stay pickable
      it.owner=null;
      this.placeGroundItem(it,p.x+Math.sin(p.yaw)*.8+Math.cos(a)*.2,p.z+Math.cos(p.yaw)*.8+Math.sin(a)*.2,p);
      this.emit({ t: "log", msg: `Dropped ${itemName(it)}.` });
    } else this.emit({ t: "log", msg: `Destroyed ${itemName(it)}.` });
    this.emit({ t: "loot", playerId: id, item: null }); // refresh open panels
  }

  placeGroundItem(item,x,z,origin=null){
    Object.assign(item,safeGroundPosition(this.floor,x,z,origin));this.items.push(item);
  }

  renderPose(id,seconds=0){
    const source=this.player(id);if(!source)return null;
    const p={...source};stepMovement(p,this.floor,Math.max(0,Math.min(DT,seconds)));
    return {pos:[p.x,p.y,p.z],yaw:p.yaw,pitch:p.pitch,crouch:p.crouch};
  }

  bindSpell(id, { hand = "L", slot = 0, spellId }) {
    const p = this.player(id); if (!p || !["L", "R"].includes(hand) || !Number.isInteger(slot) || slot < 0 || slot > 5) return;
    const spell = SPELLS[spellId];
    if (!spell) return;
    if (spell.school === oppositeOf(p.ch.birth)) return; // opposing never (§2)
    if (!p.knownSpells.includes(spellId)) return; // books permanently teach (§9)
    p.bars[hand][slot] = { kind: "spell", spellId };
  }

  readSpellbook(id, itemId) {
    const p=this.player(id);if(!p || p.state!=="alive")return false;
    const book=p.ch.inventory.find(it=>it.id===itemId && it.kind==="spellbook");
    if(!book || !this.learnSpellbook(p,book))return false;
    this.removeItem(p,book);
    this.emit({t:"loot",playerId:id,item:null});
    return true;
  }

  learnSpellbook(p, book) {
    if (book.school === oppositeOf(p.ch.birth)) {
      this.emit({ t: "log", msg: "The book resists you — its school opposes yours." });
      return false;
    }
    if (!book.spell) book.spell = this.rng.pick(spellsOfSchool(book.school)).id;
    if (!SPELLS[book.spell] || SPELLS[book.spell].school!==book.school)return false;
    if (p.knownSpells.includes(book.spell)) {
      this.emit({t:"log",msg:`You already know ${SPELLS[book.spell].name}. The book stays in your inventory.`});
      return false;
    }
    p.knownSpells.push(book.spell);
    // A new spell goes straight onto the first free bar slot (left, then right)
    // so it can be cast without opening the spellbook (owner 2026-11-21).
    let placed = false;
    for (const hand of ["L", "R"]) {
      const slot = [1, 2, 3, 4, 5].find((s) => !p.bars[hand][s]);
      if (slot) { p.bars[hand][slot] = { kind: "spell", spellId: book.spell }; placed = true; break; }
    }
    this.emit({ t: "log", msg: `Learned ${SPELLS[book.spell].name}!` + (placed ? "" : " Bars are full — bind it from the spellbook (Tab).") });
    return true;
  }

  // ---------- movement ----------

  tickPlayer(p, dt) {
    if (p.state === "dead") {
      if (p.out) return;
      // corpse gnawing (§16): a foe at the body burns the window twice as fast
      // (the old foe-side check only ran once nobody was alive — dead code)
      const gnawed = this.floor.foes.some((f) => f.hp > 0 && dist2d(f, p) < 1.5);
      p.corpseT -= dt * (gnawed ? 2 : 1);
      if (p.corpseT <= 0) {
        if (this.players.size === 1) this.runOver = true; // solo: run ends (permadeath §15)
        // MP: player is out permanently once the corpse window closes (§16)
        else if (!p.out) { p.out = true; this.emit({ t: "log", msg: `${p.ch.name}'s remains are lost.` }); }
      }
      return;
    }
    stepMovement(p, this.floor, dt);
    const cdDt = dt * (p.statuses.some((s) => s.id === "haste") ? BAL.buffs.hasteCooldownMult : 1); // Tailwind swing speed
    p.cooldowns.L = Math.max(0, p.cooldowns.L - cdDt);
    p.cooldowns.R = Math.max(0, p.cooldowns.R - cdDt);
    p.ch.mp = Math.min(p.ch.mpMax, p.ch.mp + manaRegenPerSec(p.ch.attrs.kno) * dt);
    this.healPlayer(p, hpRegenPerSec(p.ch.attrs.vit) * dt, false); // VIT: passive HP regen
    this.tickStatusesPlayer(p, dt);
    this.tickPassives(p, dt);
    // Spellbooks stay in inventory until an explicit read command.
  }

  // ---------- master tick (fixed 1/60 s) ----------

  tick() {
    this.tickCount++;
    const dt = DT;
    for (const p of this.players.values()) this.tickPlayer(p, dt);
    this._alive = this.alivePlayers();
    this._crowd=new FoeCrowd(this.floor.foes);
    this._crowd.settle(this);
    for (const f of this.floor.foes) { this.tickStatusesFoe(f, dt); this.tickFoe(f, dt); this._crowd.update(f); }
    this._crowd.settle(this);
    this._crowd=null;
    this._alive = null;
    this.floor.foes = this.floor.foes.filter((f) => !f.gone);
    this.tickProjectiles(dt);
    this.tickTraps();
    this.updateDiscovery();
  }

  // ---------- snapshot (per-viewer — instanced loot §16) ----------

  snapshot(viewerId) {
    const fl = this.floor;
    const ch = (p) => {
      const { ch: c } = p;
      return {
        id: p.id, race: c.race, birth: c.birth, name: c.name, color: p.color ?? null, pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)],
        yaw: p.yaw, pitch: p.pitch, vy: p.vy ?? 0, crouch: p.crouch, state: p.state,
        hp: Math.round(c.hp), hpMax: c.hpMax, mp: Math.round(c.mp), mpMax: c.mpMax,
        level: c.level, xp: c.xp, xpNext: xpThreshold(c.level), xpPrev: c.level > 1 ? xpThreshold(c.level - 1) : 0, ac: this.playerAc(p),
        attrs: { ...c.attrs }, mr: { ...c.mr }, thac0: meleeThac0(c),
        bars: {
          L: p.bars.L.map((s) => this.barSlotView(p, s)),
          R: p.bars.R.map((s) => this.barSlotView(p, s)),
        },
        buffs: (p.statuses ?? []).map((s) => ({ id: s.id, t: +s.dur.toFixed(1), power: s.power,
          ...(s.id === "auraBurn" ? { radius: +(2 + s.power * 0.2).toFixed(2) } : {}) })), // client draws the sim's radius
        knownSpells: p.knownSpells, attrPoints: c.attrPoints,
        cooldowns: { L: +p.cooldowns.L.toFixed(2), R: +p.cooldowns.R.toFixed(2) },
        blocking: p.blocking, corpseT: p.state === "dead" ? +p.corpseT.toFixed(1) : null,
        killedBy: p.killedBy ?? null, // {type:"foe"|"trap", kind} — death screen lists it
        inventory: c.inventory.map((i) => this.itemView(i)),
        bag: { used: this.bagUsed(p), size: BAL.bag.size },
      };
    };
    const me = this.players.get(viewerId);
    return {
      tick: this.tickCount, floor: this.floorNum,
      you: me ? ch(me) : null,
      players: [...this.players.values()].filter((p) => p.id !== viewerId)
        .map((p) => ({ id: p.id, name: p.ch.name, race: p.ch.race, birth: p.ch.birth, color: p.color ?? null, pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)],
          yaw: +p.yaw.toFixed(2), hp: Math.round(p.ch.hp), hpMax: p.ch.hpMax, state: p.state, out: !!p.out })),
      foes: fl.foes.filter((f) => !f.gone).map((f) => ({
        id: f.id, kind: f.kind, tier: FOES[f.kind].tier,
        school: f.school ?? null, kit: FOES[f.kind].flags.kit ?? null, race: f.race ?? null, // Tower crew: body, tint, kit
        pos: [+f.x.toFixed(2), +(f.y ?? 0).toFixed(2), +f.z.toFixed(2)], yaw: +f.yaw.toFixed(2),
        anim: f.anim, hp: Math.max(0, Math.round(f.hp)), hpMax: f.hpMax,
        status: (f.statuses ?? []).map((s) => s.id),
      })),
      items: this.items.filter((i) => i.owner === null || i.owner === viewerId)
        .map((i) => ({ ...this.itemView(i), pos: [i.x, 0, i.z] })),
      containers: fl.containers.map((c) => ({ kind: c.kind, pos: [c.x, 0, c.z], opened: c.opened })),
      // a trap is one-shot: once fired it is gone (owner 2026-10-05)
      traps: fl.traps.filter((t) => !t.sprung && !t.hidden).map((t) => ({
        school: t.school, kind: t.id, pos: [t.x, 0, t.z], sprung: t.sprung,
      })),
      traders: fl.trader ? [{ race: fl.trader.race, pos: [fl.trader.x, 0, fl.trader.z], state: fl.trader.state }] : [],
      graves: fl.grave ? [{ name: fl.grave.name, floor: fl.grave.floor, pos: [fl.grave.x, 0, fl.grave.z] }] : [],
      projectiles: this.projectiles.map((p) => ({
        id: p.id, school: p.school ?? null, pos: [+p.x.toFixed(2), 1.2, +p.z.toFixed(2)],
      })),
      walls: this.walls.map((w) => ({ pos: [w.x, 0, w.z], yaw: w.yaw, width: w.width, hp: w.hp, hpMax: w.hpMax })),
      doors: fl.plan.doors.map((d) => ({ x: d.x, z: d.z, axis: d.axis, material: d.material, style: d.style, open: !!d.open })),
      map: { cells: this.discoveredCells(viewerId) },
      floorCleared: fl.cleared, runOver: this.runOver, recap: this.runOver ? this.recap() : null,
    };
  }

  barSlotView(p, s) {
    if (!s) return null;
    if (s.kind === "item") {
      const it = p.ch.inventory.find((i) => i.id === s.itemId);
      return it ? this.itemView(it) : null;
    }
    if (s.kind === "spell") {
      const sp = SPELLS[s.spellId];
      return { kind: "spell", spell: s.spellId, name: sp.name, school: sp.school, icon: `ui_sigil_${sp.school}` };
    }
    return null;
  }

  itemView(it) {
    return {
      heal: it.heal ?? null, units: it.units ?? null, size: it.size ?? null,
      id: it.id, name: itemName(it), kind: it.kind, type: it.type ?? it.jewelry ?? null, jewelry: it.jewelry ?? null,
      slot: it.slot ?? null,
      material: it.material, school: it.school ?? null, spell: it.spell ?? null,
      enchants: (it.enchants ?? []).map((e) => ({ school: e.school, id: e.id, power: e.power })),
      dur: Number.isFinite(it.dur) ? Math.round(it.dur) : null,
      durMax: Number.isFinite(it.dur) ? it.durMax : null, charges: it.charges ?? null,
      equipped: !!it.equipped, icon: it.icon, effectDesc: it.effectDesc ?? null,
      dice: it.dice ?? null, // weapons: [n, m(, k)] for the compare readout
      ac: (it.kind === "armor" || it.kind === "shield") && it.material != null
        ? (BAL.materials[it.material]?.ac ?? null) : null, // material AC for the compare readout
      stats: this.itemStats(it), // owner 2026-10-05: inventory shows attack/defense + enchants
      enchantInfo: (it.enchants ?? []).map((e) => ({ id: e.id, school: e.school, power: e.power, desc: ENCHANT_DESC[e.id] ?? "" })),
      mr: it.mr ?? null, elemental: it.elemental ?? null,
      spellName: it.spell && SPELLS[it.spell] ? SPELLS[it.spell].name : null,
    };
  }

  // Readable numbers for the inventory panel, computed here so the client does no game math.
  itemStats(it) {
    const mat = BAL.materials[it.material];
    const eff = effectiveness(it);
    const pct = Math.round(eff * 100);
    if (it.kind === "weapon") {
      const w = BAL.weapons[it.type] ?? {};
      const [n, m, k = 0] = it.dice ?? [1, 3];
      const bonus = (mat ? BAL.mat.dmgBonus(mat.tier) : 0) + k;
      const lo = Math.max(1, Math.round((n + bonus) * eff)), hi = Math.max(1, Math.round((n * m + bonus) * eff));
      return { damage: `${n}d${m}${bonus ? "+" + bonus : ""}`, range: `${lo}–${hi}`, speed: w.cd ?? null,
        swing: w.ranged ? "ranged" : (BAL.gesture.weaponSwing[it.type] ?? BAL.gesture.defaultSwing), condition: pct };
    }
    if (it.kind === "armor") {
      const ac = (mat?.ac ?? 0) * (BAL.armor.slots[it.slot] ?? 0) * eff;
      return { armor: +ac.toFixed(2), condition: pct };
    }
    if (it.kind === "shield") {
      return { block: Math.round(BAL.armor.shieldAc(mat?.ac ?? 0) * eff), brace: 4 * (mat?.ac ?? 0), condition: pct };
    }
    if (it.kind === "wand") return { charges: it.charges ?? 0, condition: pct };
    if (it.kind === "jewelry") return { condition: pct };
    return null;
  }

  updateDiscovery() {
    const fl = this.floor;
    fl.discovered ??= new Set();
    for (const p of this.players.values()) {
      const px = Math.floor(p.x), pz = Math.floor(p.z);
      if (p.discoveryCell === `${px},${pz}` || p.out) continue;
      p.discoveryCell = `${px},${pz}`;
      for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) {
        const x = px + dx, z = pz + dz;
        if (dx*dx + dz*dz <= 64 && x >= 0 && z >= 0 && x < fl.w && z < fl.h) fl.discovered.add(`${x},${z}`);
      }
    }
  }

  discoveredCells() {
    const fl = this.floor;
    if (fl.discoverySize !== fl.discovered.size) {
      fl.discoveryCells = [...fl.discovered].map(key => key.split(",").map(Number));
      fl.discoverySize = fl.discovered.size;
    }
    return fl.discoveryCells;
  }

  motionSnapshot() {
    const pos = p => [+p.x.toFixed(2), +(p.y ?? 0).toFixed(2), +p.z.toFixed(2)];
    return { tick: this.tickCount, floor: this.floorNum,
      players: [...this.players.values()].map(p => ({ id: p.id, pos: pos(p), yaw: p.yaw, pitch: p.pitch, vy: p.vy, hp: Math.round(p.ch.hp), mp: Math.round(p.ch.mp), state: p.state, crouch: p.crouch, blocking: p.blocking })),
      foes: this.floor.foes.filter(f => !f.gone).map(f => ({ id: f.id, pos: pos(f), yaw: f.yaw, anim: f.anim, hp: Math.max(0, Math.round(f.hp)) })),
      projectiles: this.projectiles.map(p => ({ id: p.id, school: p.school ?? null, pos: pos(p) })) };
  }

  // ---------- save / load ----------

  save() {
    return {
      seed: this.seed, rng: this.rng.save(), itemIdCounter: itemIdCounter(), projectileId: this.projectileId, floorNum: this.floorNum,
      graveRecords: this.graveRecords, runStats: this.runStats ?? {}, runOver: this.runOver, tickCount: this.tickCount,
      players: [...this.players.values()].map((p) => ({
        id: p.id, ch: p.ch, x: p.x, z: p.z, y: p.y, vy: p.vy, yaw: p.yaw, pitch: p.pitch,
        color: p.color ?? null,
        crouch: p.crouch, state: p.state, corpseT: p.corpseT, out: !!p.out,
        cooldowns: p.cooldowns, trapT: p.trapT ?? 0, bars: p.bars, knownSpells: p.knownSpells, statuses: p.statuses ?? [],
      })),
      // The floor is NOT serialized — deterministic regen from (seed, floorNum)
      // would desync on kill/loot state, so we store the live floor state instead.
      floor: {
        plan: this.floor.plan, traps: this.floor.traps, containers: this.floor.containers,
        caches: this.floor.caches, foes: this.floor.foes,
        trader: this.floor.trader, grave: this.floor.grave, cleared: this.floor.cleared,
        xpEarnedOnFloor: this.floor.xpEarnedOnFloor, w: this.floor.w, h: this.floor.h,
        discovered: [...(this.floor.discovered ?? [])],
      },
      items: this.items, projectiles: this.projectiles, walls: this.walls,
    };
  }

  static restore(data) {
    const w = new World({ seed: data.seed, gravestones: data.graveRecords ?? [] });
    w.rng = Rng.restore(data.rng);
    w.floorNum = data.floorNum;
    w.runOver = !!data.runOver; w.runStats = data.runStats ?? {};
    w.tickCount = data.tickCount ?? 0;
    for (const pd of data.players) {
      const p = { ...pd, vy: pd.vy ?? 0, moveIntent: [0, 0], cooldowns: pd.cooldowns ?? { L: 0, R: 0 }, blocking: false, statuses: pd.statuses ?? [] };
      w.players.set(p.id, p);
    }
    // Retired water-room fields and removed foe kinds may survive in old saves.
    // Preserve room/door/loot/kill state while dropping those retired entries.
    const { water: legacyWater, waterSet: legacyWaterSet, foes: savedFoes, ...fl } = data.floor;
    w.floor = { ...fl,
      foes: (savedFoes ?? []).filter(f => FOES[f.kind]).map(({lastWater, ...f}) => f),
      wallSet: new Set(fl.plan.walls.map(([x,z]) => `${x},${z}`)),
      trapMap: new Map(fl.traps.map(t => [`${t.x},${t.z}`, t])), discovered: new Set(fl.discovered ?? []) };
    w.floor.foes.forEach((f, i) => { f.id ??= i + 1; });
    // rebuild the sim-side closed-door lookup (Map doesn't survive JSON)
    w.floor.doorMap = new Map((w.floor.plan?.doors ?? []).map((d) => [`${d.x},${d.z}`, d]));
    w.items = data.items ?? [];
    for(const item of w.items)Object.assign(item,safeGroundPosition(w.floor,item.x,item.z));
    w.projectiles = data.projectiles ?? [];
    w.walls = data.walls ?? [];
    w.projectileId = Math.max(data.projectileId ?? 1, ...w.projectiles.map(p => p.id + 1));
    const savedItems = [...w.items, ...(fl.trader?.stock ?? []), ...[...w.players.values()].flatMap(p => p.ch.inventory)];
    reserveItemIds(Math.max(data.itemIdCounter ?? 1000, ...savedItems.map(i => i.id)));
    w.updateDiscovery();
    return w;
  }
}
