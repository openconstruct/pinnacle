// sim/foes.js — the real-animal roster (51 animal kinds from 25 unique meshes; ART-MANIFEST §5).
// Stats are port-and-converted NetHack-flavored values (HD-based; tunable in balance).
// Variant kinds encode the engine scale/tint ops directly (mesh + scale + tint).
// Category resistances per the approved §8 sketch + species exceptions.

import { BAL } from "../balance.js";
import { SCHOOLS, oppositeOf } from "./schools.js";

// kind: [mesh, scale, tier, cat, hd, dice, ac, speed, flags]
// cat ∈ rodent|canine|feline|insect|bat|bird|reptile|hoofed|ape|humanoid|robot
// flags: { flee, rare, neverFlee, kit } — kit (humanoids only): melee|wand|spell
const R = (mesh, scale, tier, cat, hd, dice, ac, speed, flags = {}) =>
  ({ mesh, scale, tier, cat, hd, dice, ac, speed, flags });

export const FOES = {
  // ---- Tier 1 — floors 1–8 ----
  rat:            R("rat", 1.0, 1, "rodent", 1, [1, 3], 7, 3.4),
  rat_giant:      R("rat", 1.8, 1, "rodent", 2, [1, 4], 7, 3.4),
  rat_rabid:      R("rat", 1.0, 1, "rodent", 2, [1, 4], 7, 4.2, { neverFlee: true }),
  bat:            R("bat", 1.0, 1, "bat", 1, [1, 3], 6, 5.0, { flee: true }),
  bat_giant:      R("bat", 1.8, 1, "bat", 3, [1, 6], 6, 4.6, { flee: true }),
  bat_vampire:    R("bat", 1.1, 1, "bat", 3, [1, 4, 1], 5, 5.2, { rare: true, neverFlee: true }),
  newt:           R("newt", 1.0, 1, "reptile", 1, [1, 2], 8, 2.6, { flee: true }),
  gecko:          R("gecko", 1.0, 1, "reptile", 1, [1, 3], 7, 3.0),
  cat:            R("cat", 1.0, 1, "feline", 2, [1, 4], 6, 4.8, { flee: true }),
  cat_kitten:     R("cat", 0.6, 1, "feline", 1, [1, 2], 7, 4.2),
  cat_large:      R("cat", 1.5, 1, "feline", 3, [1, 6], 5, 4.8, { flee: true }),
  cat_lynx:       R("cat", 1.3, 1, "feline", 3, [1, 6], 5, 5.0),
  jackal:         R("jackal", 1.0, 1, "canine", 1, [1, 4], 6, 4.6),
  jackal_coyote:  R("jackal", 1.1, 1, "canine", 2, [1, 4], 6, 4.8),
  fox:            R("fox", 1.0, 1, "canine", 2, [1, 4], 6, 4.8, { flee: true }),
  centipede:      R("centipede", 1.0, 1, "insect", 1, [1, 2], 8, 2.8),

  // ---- Tier 2 — floors ~6–20 ----
  dog:            R("dog", 1.0, 2, "canine", 2, [1, 6], 6, 4.4),
  dog_little:     R("dog", 0.7, 2, "canine", 1, [1, 4], 6, 4.2, { flee: true }),
  dog_large:      R("dog", 1.5, 2, "canine", 4, [1, 8], 5, 4.6),
  dog_dingo:      R("dog", 1.0, 2, "canine", 2, [1, 6], 6, 4.8),
  wolf:           R("wolf", 1.0, 2, "canine", 4, [2, 4], 5, 5.0),
  wolf_winter:    R("wolf", 1.15, 2, "canine", 6, [2, 4, 2], 4, 5.0, { rare: true, neverFlee: true }),
  snake:          R("snake", 1.0, 2, "reptile", 2, [1, 4], 6, 3.6),
  snake_garter:   R("snake", 0.9, 2, "reptile", 1, [1, 3], 6, 3.6),
  snake_moccasin: R("snake", 1.0, 2, "reptile", 3, [1, 6], 6, 3.8),
  snake_python:   R("snake", 1.8, 2, "reptile", 5, [2, 4], 5, 3.2),
  snake_viper:    R("snake", 1.15, 2, "reptile", 4, [1, 6, 2], 5, 4.0),
  iguana:         R("iguana", 1.0, 2, "reptile", 2, [1, 4], 7, 3.2),
  iguana_lizard:  R("iguana", 0.9, 2, "reptile", 1, [1, 3], 7, 3.4),
  iguana_chameleon: R("iguana", 1.0, 2, "reptile", 2, [1, 4], 6, 3.4),
  spider:         R("spider", 1.0, 2, "insect", 2, [1, 4], 6, 4.0),
  spider_giant:   R("spider", 2.2, 2, "insect", 5, [2, 4], 4, 4.4),
  raven:          R("raven", 1.0, 2, "bird", 1, [1, 3], 6, 5.2, { flee: true }),
  horse:          R("horse", 1.0, 2, "hoofed", 5, [1, 8], 5, 5.4, { flee: true }),
  horse_pony:     R("horse", 0.8, 2, "hoofed", 3, [1, 6], 6, 5.0, { flee: true }),
  horse_warhorse: R("horse", 1.2, 2, "hoofed", 6, [2, 4], 4, 5.6, { neverFlee: true }),
  monkey:         R("monkey", 1.0, 2, "ape", 1, [1, 3], 6, 4.8, { flee: true }),
  scorpion:       R("scorpion", 1.0, 2, "insect", 3, [1, 4, 1], 5, 3.4),

  // ---- Tier 3 — floors ~15–35 ----
  jaguar:         R("jaguar", 1.0, 3, "feline", 5, [2, 4], 5, 5.6),
  jaguar_panther: R("jaguar", 1.0, 3, "feline", 5, [2, 4], 5, 5.8),
  tiger:          R("tiger", 1.0, 3, "feline", 7, [2, 6], 4, 6.0),
  cobra:          R("cobra", 1.0, 3, "reptile", 4, [1, 6, 1], 5, 4.2),
  crocodile:      R("crocodile", 1.0, 3, "reptile", 6, [2, 4, 2], 4, 3.8),
  crocodile_baby: R("crocodile", 0.5, 3, "reptile", 3, [1, 6], 6, 4.0),
  ant:            R("ant", 1.0, 3, "insect", 2, [1, 4], 5, 4.6),
  ant_fire:       R("ant", 1.0, 3, "insect", 3, [1, 4, 1], 5, 4.8, { rare: true }),
  ant_soldier:    R("ant", 1.1, 3, "insect", 3, [1, 6], 5, 4.6, { neverFlee: true }),
  bee:            R("bee", 1.0, 3, "insect", 2, [1, 4], 6, 5.8),
  bee_queen:      R("bee", 1.6, 3, "insect", 5, [2, 4], 5, 4.6, { neverFlee: true }),
  ape:            R("ape", 1.0, 3, "ape", 5, [2, 4], 5, 4.8),

  // ---- Tier 4 — floors 30+ ----
  beetle_giant:   R("giantbeetle", 1.0, 4, "insect", 6, [2, 6], 3, 3.6),

  // ---- Tower crew (owner 2026-10-05): the invader's humanoid horrors, made from
  // theraticytes aboard the ship. One school each, rolled at spawn. Three roles
  // per tier: melee, wand (limited charges, then melee), spell (no charges).
  // Spawn share follows BAL.foes.humanoid (ramps up, holds, fades out by 100).
  crew_husk:       R("crew", 1.0, 1, "humanoid", 1, [1, 4], 7, 3.8, { kit: "melee" }),
  crew_acolyte:    R("crew", 1.0, 1, "humanoid", 1, [1, 3], 8, 3.4, { kit: "spell", flee: true }),
  crew_wandbearer: R("crew", 1.0, 1, "humanoid", 2, [1, 3], 7, 3.6, { kit: "wand" }),
  crew_brute:      R("crew", 1.15, 2, "humanoid", 3, [1, 8], 6, 4.0, { kit: "melee", neverFlee: true }),
  crew_magus:      R("crew", 1.0, 2, "humanoid", 3, [1, 4], 7, 3.6, { kit: "spell", flee: true }),
  crew_warden:     R("crew", 1.05, 2, "humanoid", 4, [1, 6], 6, 3.8, { kit: "wand" }),
  crew_reaver:     R("crew", 1.1, 3, "humanoid", 5, [2, 4], 5, 4.4, { kit: "melee", neverFlee: true }),
  crew_hierophant: R("crew", 1.05, 3, "humanoid", 5, [1, 6], 6, 3.8, { kit: "spell" }),
  crew_marshal:    R("crew", 1.1, 3, "humanoid", 6, [1, 8], 5, 4.0, { kit: "wand" }),
  crew_juggernaut: R("crew", 1.3, 4, "humanoid", 7, [2, 6], 3, 3.8, { kit: "melee", neverFlee: true }),
  crew_archon:     R("crew", 1.1, 4, "humanoid", 7, [2, 4], 5, 4.0, { kit: "spell" }),
  crew_overseer:   R("crew", 1.15, 4, "humanoid", 8, [2, 4], 4, 4.2, { kit: "wand" }),

  // ---- Tower robots (owner 2026-10-05): light bots from floor 80, heavies from 98.
  // Mesh names are mesh_foe_bot_<slug>; the kind key is bot_<slug>.
  bot_spherebot: R("bot_spherebot", 1.0, 3, "robot", 7, [2, 4], 4, 5.0, { neverFlee: true }),
  bot_driod:     R("bot_driod", 1.0, 3, "robot", 7, [2, 4], 4, 4.4, { neverFlee: true }),
  bot_chopper:   R("bot_chopper", 1.0, 3, "robot", 8, [2, 4, 1], 3, 3.8, { neverFlee: true }),
  bot_walkrobot: R("bot_walkrobot", 1.0, 3, "robot", 8, [2, 6], 4, 4.0, { neverFlee: true }),
  bot_scorpion:  R("bot_scorpion", 1.0, 3, "robot", 8, [2, 6, 1], 3, 4.4, { neverFlee: true }),
  bot_insect:    R("bot_insect", 1.0, 4, "robot", 10, [2, 6, 1], 3, 4.8, { neverFlee: true, heavy: true }),
  bot_hexapod:   R("bot_hexapod", 1.0, 4, "robot", 11, [2, 8], 2, 4.2, { neverFlee: true, heavy: true }),
  bot_mainmodel: R("bot_mainmodel", 1.0, 4, "robot", 11, [3, 6], 2, 4.4, { neverFlee: true, heavy: true }),
  bot_zruz:      R("bot_zruz", 1.0, 4, "robot", 12, [3, 6, 1], 2, 3.6, { neverFlee: true, heavy: true }),
  bot_spider:    R("bot_spider", 1.0, 4, "robot", 12, [3, 6, 2], 2, 4.6, { neverFlee: true, heavy: true }),
  bot_mechf432:  R("bot_mechf432", 1.0, 4, "robot", 13, [3, 8], 1, 3.4, { neverFlee: true, heavy: true }),
};

export const isHumanoid = (kind) => FOES[kind]?.cat === "humanoid";

// Foe-type mix at a floor: {robot, humanoid, animal} fractions (BAL.foes.mix waypoints, linear between).
export function foeMix(floor) {
  const W = BAL.foes.mix;
  let r = 0, h = 0;
  if (floor <= W[0][0]) { r = W[0][1]; h = W[0][2]; }
  else if (floor >= W[W.length - 1][0]) { r = W[W.length - 1][1]; h = W[W.length - 1][2]; }
  else for (let k = 1; k < W.length; k++) if (floor <= W[k][0]) {
    const t = (floor - W[k - 1][0]) / (W[k][0] - W[k - 1][0]);
    r = W[k - 1][1] + (W[k][1] - W[k - 1][1]) * t; h = W[k - 1][2] + (W[k][2] - W[k - 1][2]) * t; break;
  }
  return { robot: r, humanoid: h, animal: 1 - r - h };
}
export const humanoidShare = (floor) => foeMix(floor).humanoid;

// Category resistance rules (approved §8 sketch) — foe MR contributions per school
// (+resist / −weak), used for MR-as-spell-AC and school damage scaling.
export const CATEGORY_MR = {
  rodent: { resist: "miasma", weak: "plasma" },
  canine: { resist: "miasma", weak: "plasma" },
  feline: { resist: "miasma", weak: "plasma" },
  ape:    { resist: "miasma", weak: "plasma" },
  insect: { resist: "miasma", weak: "plasma" },
  bat:    { resist: "miasma", weak: "ballista" },
  bird:   { resist: "miasma", weak: "ballista" },
  reptile:{ resist: "viscus", weak: "miasma" },
  hoofed: { resist: "ballista", weak: "pneuma" },
  robot:  { resist: "miasma", weak: "plasma" }, // no lungs to poison; shock fries circuits
};

// Species exceptions (§8): fire ant and winter wolf.
export const SPECIES_MR = {
  ant_fire:     { resist: "plasma", weak: "viscus" },
  wolf_winter:  { resist: "miasma", bonus: 20 },
};

// Humanoid crew carry a school (rolled at spawn): they resist their own and are
// weak to its opposite — the hexagon law applies to them like everyone else.
export function foeMr(kind, school = null) {
  const def = FOES[kind]; if (!def) return {};
  const mr = {};
  const rule = def.cat === "humanoid"
    ? (school ? { resist: school, weak: oppositeOf(school) } : {})
    : SPECIES_MR[kind] ?? CATEGORY_MR[def.cat] ?? {};
  if (rule.resist) mr[rule.resist] = 40 + (rule.bonus ?? 0);
  if (rule.weak) mr[rule.weak] = -30;
  return mr;
}

// School damage multiplier vs a foe (resist ×0.6, weak ×1.4) — applied after to-hit.
export function schoolDamageMod(kind, school, foeSchool = null) {
  const mr = foeMr(kind, foeSchool);
  const v = mr[school] ?? 0;
  if (v > 0) return 0.6;
  if (v < 0) return 1.4;
  return 1.0;
}

// Foe level ≈ HD (kill XP = 12 × level; §15). HP = 4 + 4×HD (NetHack-flavored).
export const foeHp = (def) => 4 + 4 * def.hd;
export const foeLevel = (def) => def.hd;

// Spawn tables by floor band (difficulty scales by foe LEVEL and AMOUNT, mixed — §15).
export function tierWeights(floor) {
  if (floor <= 5)  return [[1, 88], [2, 12], [3, 0], [4, 0]];
  if (floor <= 10) return [[1, 45], [2, 48], [3, 7], [4, 0]];
  if (floor <= 18) return [[1, 18], [2, 55], [3, 25], [4, 2]];
  if (floor <= 28) return [[1, 4], [2, 42], [3, 46], [4, 8]];
  if (floor <= 40) return [[2, 18], [3, 58], [4, 24]];
  return [[3, 32], [4, 68]];
}

// Pick a foe kind for a floor from the active land/air roster.
export function pickFoeKind(rng, floor) {
  const m = foeMix(floor), roll = rng.float();
  if (roll < m.robot) {
    const R_ = BAL.foes.robots;
    const bots = Object.entries(FOES).filter(([, d]) => d.cat === "robot" && floor >= (d.flags.heavy ? R_.heavyFrom : R_.lightFrom));
    return rng.weighted(bots.map(([k]) => [k, 1]));
  }
  const crew = roll < m.robot + m.humanoid;
  const tier = rng.weighted(tierWeights(floor).filter(([, w]) => w > 0));
  const kinds = Object.entries(FOES)
    .filter(([k, d]) => d.tier === tier && d.cat !== "robot" && (d.cat === "humanoid") === crew);
  const entries = kinds.map(([k, d]) =>
    [k, d.flags.rare ? BAL.foes.rareWeight : 1]);
  return rng.weighted(entries);
}

// Spawn population for a floor (amount scaling: area/90 ± 30%).
// Difficulty multipliers (1–10, 5 = normal). Applied to foe hp, damage and count.
export function difficultyMults(d = BAL.difficulty.default) {
  const D = BAL.difficulty, k = Math.max(D.min, Math.min(D.max, Math.round(Number(d) || D.default))) - D.default;
  return { hp: 1 + D.hpStep * k, dmg: 1 + D.dmgStep * k, count: 1 + D.countStep * k };
}

export function populationFor(rng, floor, area) {
  const base = area * BAL.foes.popPerArea;
  const jitter = 1 + (rng.float() * 2 - 1) * BAL.foes.popJitter;
  return Math.max(3, Math.round(base * jitter));
}
