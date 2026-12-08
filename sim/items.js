// sim/items.js — item model, generation, jewelry effects, the 12 enchantments, wear.
// Every item is data; effects resolve in sim/world.js. Icons per ART-MANIFEST naming.
// Materials decide durability and power (§4); enchantments are fixed at roll (§11);
// jewelry rolls exactly ONE of MR / elemental bonus / school effect (§4).

import { BAL } from "../balance.js";
import { SCHOOLS, neighbors, oppositeOf } from "./schools.js";
import { SPELLS, spellsOfSchool, offensiveOfSchool } from "./spells.js";

const MATS = Object.keys(BAL.materials);

const FOOD_NAME = { small: "Small dungeon meat", medium: "Dungeon meat", large: "Large dungeon meat", ration: "Dungeon ration" };
// Readable name for UI/logs (icons like "ui_ring_stone" are art ids, not names).
const cap = (s) => String(s).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export function itemName(it) {
  if (!it) return "";
  const sp = it.spell && SPELLS[it.spell] ? SPELLS[it.spell].name : null;
  if (it.kind === "wand") return sp ? `Wand of ${sp}` : `${cap(it.school ?? "")} wand`.trim();
  if (it.kind === "scroll") return sp ? `Scroll of ${sp}` : "Scroll";
  if (it.kind === "spellbook") return sp ? `Book of ${sp}` : "Spellbook";
  if (it.kind === "food") return FOOD_NAME[it.size] ?? "Dungeon meat";
  const base = it.type ?? it.jewelry ?? it.slot ?? it.kind;
  return cap(it.material ? `${it.material} ${base}` : base);
}
const { maxDur } = BAL.mat;

// Weapon types players can find (wands generate separately).
export const WEAPON_TYPES = ["dagger", "knuckles", "mace", "axe1h", "sword1h",
  "spear2h", "axe2h", "sword2h", "bow", "longbow", "crossbow"];
export const ARMOR_SLOTS = ["head", "chest", "arms", "hands", "legs", "feet"];

// The 12 enchantments (§11 approved): weapon=attack, armor=protect/heal, STRICT pairing.
export const ENCHANTS = {
  weapon: {
    ballista: { id: "shatter", on: "hit", desc: "cracks target armor (defense debuff) + bonus vs armored" },
    viscus:   { id: "drench", on: "hit", desc: "soaks target (slow) + small splash" },
    miasma:   { id: "gale_force", on: "hit", desc: "gust knockback + stagger" },
    plasma:   { id: "ember_edge", on: "hit", desc: "target burns (DoT)" },
    pneuma:   { id: "soul_rend", on: "hit", desc: "bonus spirit damage ignoring armor (vs MR)" },
    vita:     { id: "vital_thirst", on: "hit", desc: "lifesteal % of damage dealt" },
  },
  armor: {
    ballista: { id: "fortification", on: "worn", desc: "flat damage absorb per hit" },
    viscus:   { id: "tidewoven", on: "worn", desc: "periodic wave pushes adjacent foes" },
    miasma:   { id: "windward", on: "worn", desc: "incoming ranged damage reduced" },
    plasma:   { id: "searing_hide", on: "worn", desc: "melee attackers burn" },
    pneuma:   { id: "phase_weave", on: "worn", desc: "chance any attack phases through" },
    vita:     { id: "living_mail", on: "worn", desc: "slowly regrows own durability (SOLE repair in the game) + minor HP regen" },
  },
};

// Jewelry school effects (§4) — values resolve in world.js.
export const JEWELRY_EFFECTS = {
  ballista: { id: "stoneskin", kind: "buffDef", desc: "defense buff" },
  viscus:   { id: "tidal", kind: "tidalCycle", desc: "cycles nothing→defense→attack over time" },
  miasma:   { id: "deflection", kind: "deflect", desc: "chance to deflect magic/ranged" },
  plasma:   { id: "flame_shield", kind: "aura", desc: "damaging circle; range grows with power, not damage" },
  pneuma:   { id: "ancestor", kind: "orb", desc: "orbiting spirit orb damaging foes it touches" },
  vita:     { id: "regeneration", kind: "regen", desc: "health regeneration" },
};

// ---- generation helpers ----

// Material pick weighted toward a target tier that climbs with floor depth.
function pickMaterial(rng, floor, bump = 0) {
  const target = Math.min(8, Math.max(1, Math.round(1 + floor / 10) + bump));
  const entries = MATS.map((m) => {
    const d = Math.abs(BAL.materials[m].tier - target);
    return [m, 1 / (1 + d * d)];
  });
  return rng.weighted(entries);
}

function rollEnchants(rng, kind, floor) {
  // Low chance, 1–3 enchantments, ONE contiguous neighborhood (§2 rule 5).
  if (!rng.chance(0.06 + floor * 0.0008)) return [];
  const n = rng.weighted([[1, 70], [2, 25], [3, 5]]);
  const center = rng.pick(SCHOOLS);
  const pool = n === 1 ? [center]
    : n === 2 ? rng.shuffle([center, rng.pick(neighbors(center))])
    : [neighbors(center)[0], center, neighbors(center)[1]];
  return pool.map((school) => ({
    school,
    id: ENCHANTS[kind][school].id,
    power: rng.int(1, 3), // fixed at roll; wearer affinity scales effect at use (§11)
  }));
}

let NEXT_ID = 1000;
export const newId = () => ++NEXT_ID;
export const itemIdCounter = () => NEXT_ID;
// Dungeon meat (owner 2026-10-08): small 1 unit/10 HP, regular 2/20, large 3/30; a ration is 4 units → 80 HP.
export function makeFood(size) {
  const f = BAL.food[size];
  return { id: newId(), kind: "food", size, units: f.units, heal: f.heal, icon: `ui_meat_${size}`, enchants: [], dur: 0, durMax: 0 };
}
export const meatSizeFor = (hd) => hd >= BAL.food.hdLarge ? "large" : hd >= BAL.food.hdMedium ? "medium" : "small";
// the item ids to consume for a ration: exactly rationUnits units from raw meat, any mix; null if the bag can't
export function rationRecipe(inventory) {
  const by = { small: [], medium: [], large: [] };
  for (const it of inventory) if (it.kind === "food" && by[it.size]) by[it.size].push(it);
  const need = BAL.food.rationUnits;
  // try the fewest-pieces mixes first: L+S, M+M, M+S+S, S×4 (generic search so retuning units still works)
  const sizes = ["large", "medium", "small"], u = (s) => BAL.food[s].units;
  let best = null;
  const walk = (k, left, pick) => {
    if (left === 0) { const got = [0, 1, 2].map((j) => (j < k ? pick[j] : 0)); const n = got.reduce((a, b) => a + b, 0); if (!best || n < best.n) best = { n, pick: got }; return; }
    if (k >= sizes.length) return;
    const s = sizes[k];
    for (let c = Math.min(by[s].length, Math.floor(left / u(s))); c >= 0; c--) { pick[k] = c; walk(k + 1, left - c * u(s), pick); }
    pick[k] = 0;
  };
  walk(0, need, [0, 0, 0]);
  if (!best) return null;
  return sizes.flatMap((s, k) => by[s].slice(0, best.pick[k] ?? 0).map((x) => x.id));
}

export function reserveItemIds(id) { if (Number.isSafeInteger(id)) NEXT_ID = Math.max(NEXT_ID, id); }

function baseItem(rng, kind, material, floor) {
  const mdef = BAL.materials[material];
  return {
    id: newId(), kind, material,
    // Scrolls/books are "paper" — not a gear material; fixed small pool, no use-wear.
    durMax: mdef ? Math.round(maxDur(mdef.tier) * (0.6 + rng.float() * 0.4)) : 40,
    enchants: [], floorFound: floor,
  };
}

export function makeWeapon(rng, floor, type = null, material = null) {
  const t = type ?? rng.weighted([
    ["dagger", 16], ["knuckles", 8], ["mace", 12], ["axe1h", 12], ["sword1h", 16],
    ["spear2h", 9], ["axe2h", 7], ["sword2h", 8], ["bow", 6], ["longbow", 3], ["crossbow", 3],
  ]);
  const m = material ?? pickMaterial(rng, floor);
  const it = baseItem(rng, "weapon", m, floor);
  it.type = t;
  it.dice = BAL.weapons[t].dice;
  it.enchants = rollEnchants(rng, "weapon", floor);
  it.dur = it.durMax;
  it.icon = `ui_wpn_${t}_${m}`;
  return it;
}

export function makeShield(rng, floor, material = null) {
  const m = material ?? pickMaterial(rng, floor);
  const it = baseItem(rng, "shield", m, floor);
  it.style = rng.pick(["plank", "paneled", "barred"]);
  it.enchants = rollEnchants(rng, "armor", floor); // shields take armor-family enchants
  it.dur = it.durMax;
  it.icon = `ui_shield_${m}`;
  return it;
}

export function makeArmor(rng, floor, slot = null, material = null) {
  const s = slot ?? rng.pick(ARMOR_SLOTS);
  const m = material ?? pickMaterial(rng, floor);
  const it = baseItem(rng, "armor", m, floor);
  it.slot = s;
  it.enchants = rollEnchants(rng, "armor", floor);
  it.dur = it.durMax;
  it.icon = `ui_arm_${s}_${m}`;
  return it;
}

export function makeJewelry(rng, floor, kind = null) {
  const k = kind ?? rng.pick(["ring", "ring", "amulet"]); // 2 ring slots, 1 amulet
  const m = pickMaterial(rng, floor);
  const it = baseItem(rng, "jewelry", m, floor);
  it.jewelry = k;
  // Exactly ONE of: MR (1–3 schools) / elemental bonus / school effect (§4).
  const roll = rng.weighted([["mr", 40], ["elemental", 30], ["effect", 30]]);
  if (roll === "mr") {
    const n = rng.int(1, 3);
    it.mr = {};
    for (const s of rng.shuffle(SCHOOLS).slice(0, n)) it.mr[s] = rng.int(5, 15);
    it.effectDesc = `${n} school resistance${n > 1 ? "s" : ""}`;
  } else if (roll === "elemental") {
    it.elemental = { school: rng.pick(SCHOOLS), pct: rng.int(10, 25) };
    it.effectDesc = `${it.elemental.school} damage +${it.elemental.pct}%`;
  } else {
    const school = rng.pick(SCHOOLS);
    it.effect = { ...JEWELRY_EFFECTS[school], school, power: rng.int(1, 3) };
    it.effectDesc = it.effect.desc;
  }
  it.dur = it.durMax;
  it.icon = k === "ring" ? `ui_ring_${m}` : `ui_amulet_${m}`;
  return it;
}

export function makeWand(rng, floor, school = null) {
  const s = school ?? rng.pick(SCHOOLS);
  const m = pickMaterial(rng, floor);
  const it = baseItem(rng, "wand", m, floor);
  it.school = s;
  // every wand holds one OFFENSIVE spell of its school (owner 2026-10-05)
  it.spell = rng.pick(offensiveOfSchool(s));
  it.charges = Math.round((10 + rng.int(0, 20)) * (1 + floor / 40));
  it.dur = it.durMax;
  it.icon = `ui_wand_${s}`;
  return it;
}

export function makeScroll(rng, floor, spellId = null, school = null) {
  const s = school ?? rng.pick(SCHOOLS);
  const it = baseItem(rng, "scroll", "paper", floor);
  it.school = s;
  it.spell = spellId ?? rng.pick(spellsOfSchool(s)).id;
  it.icon = `ui_scroll_${s}`;
  return it;
}

export function makeSpellbook(rng, floor, spellId = null, school = null) {
  const s = school ?? rng.pick(SCHOOLS);
  const it = baseItem(rng, "spellbook", "paper", floor);
  it.school = s;
  it.spell = spellId ?? rng.pick(spellsOfSchool(s)).id;
  it.icon = `ui_book_${s}`;
  return it;
}

// ---- loot packages (§15 loot trifecta: containers, hidden caches, foe hoards) ----

// Thin a loot package by BAL.loot.mult; containers keep at least one item so opening one is never empty.
function thin(rng, out) {
  const kept = out.filter(() => rng.chance(BAL.loot.mult));
  return kept.length ? kept : out.slice(0, 1);
}

export function chestLoot(rng, floor) {
  const n = rng.int(1, 3);
  const out = [];
  // early floors bias toward gear so new heroes arm up fast (§15/owner 2026-10-06)
  const gear = floor <= BAL.floors.earlyGearFloors ? BAL.floors.earlyGearMult : 1;
  for (let i = 0; i < n; i++) {
    out.push(rng.weighted([
      [() => makeWeapon(rng, floor), 26 * gear],
      [() => makeArmor(rng, floor), 26 * gear],
      [() => makeShield(rng, floor), 10],
      [() => makeJewelry(rng, floor), 16],
      [() => makeScroll(rng, floor), 16],
      [() => makeSpellbook(rng, floor), 3], // rarest item in the game (§9)
      [() => makeWand(rng, floor), 3],
    ])());
  }
  return thin(rng, out);
}

export function cacheLoot(rng, floor) {
  // Hidden caches: fewer items, better materials (+1 tier bump).
  const n = rng.int(1, 2);
  const out = [];
  const gear = floor <= BAL.floors.earlyGearFloors ? BAL.floors.earlyGearMult : 1;
  for (let i = 0; i < n; i++) {
    out.push(rng.weighted([
      [() => makeWeapon(rng, floor, null, pickMaterial(rng, floor, 1)), 30 * gear],
      [() => makeArmor(rng, floor, null, pickMaterial(rng, floor, 1)), 30 * gear],
      [() => makeJewelry(rng, floor), 20],
      [() => makeSpellbook(rng, floor), 8],
      [() => makeScroll(rng, floor), 12],
    ])());
  }
  return thin(rng, out);
}

export function hoardLoot(rng, floor) {
  // Foe hoards — tiny: rats steal rings, magpies hoard trinkets.
  return [rng.weighted([
    [() => makeJewelry(rng, Math.max(1, floor - 2)), 50],
    [() => makeScroll(rng, Math.max(1, floor - 2)), 30],
    [() => makeWand(rng, Math.max(1, floor - 2)), 20],
  ])()];
}

export function graveLoot(rng, floor) {
  // Gravestones: a tiny bit of RANDOM loot — never the dead hero's actual gear (§15).
  const n = rng.int(...BAL.floors.graveLootCount);
  const out = [];
  for (let i = 0; i < n; i++) out.push(hoardLoot(rng, floor)[0]);
  return thin(rng, out);
}

// ---- usability (§2) ----

export const usableBy = (item, birth) => {
  if (!item) return false;
  const schools = new Set();
  if (item.enchants) for (const e of item.enchants) schools.add(e.school);
  if (item.kind === "wand" || item.kind === "scroll" || item.kind === "spellbook") {
    if (item.school) schools.add(item.school);
    // Non-enchanted mundane gear of no school is usable by everyone.
    if (schools.size === 0) return true;
  }
  for (const s of schools) if (s === oppositeOf(birth)) return false;
  return true;
};
