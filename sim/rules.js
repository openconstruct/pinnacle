// sim/rules.js — every formula in the game, one place (§3, §8, §15, §16).
// Pure functions only: no state, no DOM, no three.js. The sim calls these.

import { BAL } from "../balance.js";
import { RACES, ATTR_KEYS, adjacent, isFar, SCHOOLS, oppositeOf } from "./schools.js";

const { attrs, thac0, leveling, mr, xp, magic, wear } = BAL;

// ---------- Characters ----------

export function createCharacter({ race, name, spend = {}, rng }) {
  race = RACES[race] ? race : "human";
  const mods = RACES[race]?.mods ?? {};
  let remaining = attrs.spend;
  const a = {};
  for (const k of ATTR_KEYS) {
    const value = spend?.[k];
    const points = Number.isInteger(value) ? Math.max(0, Math.min(remaining, attrs.spendCap - attrs.base, value)) : 0;
    remaining -= points;
    a[k] = attrs.base + points;        // base 9 + creation spend
    if (a[k] > attrs.spendCap) a[k] = attrs.spendCap; // spending caps at 12
    a[k] += mods[k] ?? 0;                       // racials apply on top (may exceed the caps)
  }
  // Birth school (§3a): fixed for dwarf (Ballista) / elf (Plasma). Human has
  // NO fixed school (owner ruling 2026-10-04): roll one at random from the
  // hexagon with the run's seeded RNG. The ?? short-circuits, so dwarf/elf
  // creation never consumes the RNG stream (determinism preserved).
  const birth = RACES[race]?.birth ?? (rng ? rng.pick(SCHOOLS) : SCHOOLS[0]);
  return {
    race, name: name ?? ({ dwarf: "Urist", elf: "Ael", human: "Theron" }[race] ?? "Hero"),
    birth,
    attrs: a,
    level: 1, xp: 0, attrPoints: 0,
    hp: l1Hp(a), hpMax: l1Hp(a),
    mp: l1Mp(a), mpMax: l1Mp(a),
    mr: initialMr(a, birth),
    inventory: [],
  };
}

// L1 baselines (owner 2026-10-05 attribute rework): HP = 12+CON; MP = 10+INT
export const l1Hp = (a) => attrs.l1.hpBase + a.con;
export const l1Mp = (a) => attrs.l1.mpBase + a.int;

// MR starts equal to the linked attribute per school; opposing school locked at 0 (§3/§16).
export function initialMr(a, birth) {
  const m = {};
  for (const s of SCHOOLS) m[s] = a[SCHOOL_ATTR[s]];
  m[oppositeOf(birth)] = 0;
  return m;
}
const SCHOOL_ATTR = { ballista: "str", viscus: "kno", miasma: "agi", plasma: "con", pneuma: "int", vita: "vit" };

// ---------- THAC0 (§8 approved ladder; floor 0) ----------

// THAC0(L) = max(0, 20 − floor((L−1)/N)) — improvement continues past 1 down to 0.
export const thac0At = (level, school) =>
  Math.max(thac0.floor, thac0.start - Math.floor((level - 1) / thac0.rates[school]));

// Melee accuracy uses the BIRTH school's ladder; spells use the CAST SPELL's
// school ladder (§16 "school ladder" ruling).
export const meleeThac0 = (ch) => thac0At(ch.level, ch.birth);
export const spellThac0 = (ch, school) => thac0At(ch.level, school);

// Needed d20 roll to hit a target AC (2E descending): needed = THAC0 − AC.
// Natural 20 always hits; natural 1 always misses (§7).
export function toHitRoll(rng, thac0Value, ac, rollBonus = 0) {
  const d = rng.int(1, 20);
  const needed = thac0Value - ac; // negative AC raises the number
  const hit = d === 20 ? true : d === 1 ? false : d + rollBonus >= needed;
  return { d, hit };
}

// Spell to-hit: MR as spell-AC (§9/§16): threshold = 10 + floor(MR/10);
// the caster's spell accuracy uses the SPELL's school ladder (converted to a
// bonus: spellBonus = 20 − thac0 — i.e., the ladder inverted onto the d20).
export function spellToHit(rng, ch, school, targetMr) {
  const th = spellThac0(ch, school);
  const bonus = thac0.start - th; // 0 at L1 … 20 at floor-0 masters
  const threshold = mr.spellACBase + Math.floor(Math.max(0, targetMr) / mr.spellACDivisor);
  const d = rng.int(1, 20);
  const hit = d === 20 ? true : d === 1 ? false : d + bonus >= threshold;
  return { d, hit, threshold };
}

// ---------- Attribute effects (×2 rescale of 2E; §3/§8) ----------

export const strMeleeDmg = (v) => Math.floor((v - 8) / 5);    // +0…+5
export const agiAcBonus = (v) => -Math.floor((v - 8) / 7);   // AGI also lowers AC (descending): −0…−4
export const agiHit = (v) => Math.floor((v - 12) / 8);  // AGI = to-hit (melee AND missile) and AC: +0…+3 (+6 at the 60 cap)
export const conHpPerLevel = (v) => Math.floor((v - 9) / 9); // +0…+3
export const intMpPerLevel = (v) => Math.floor((v - 10) / 12); // +0…+2
export const vitHpRegen = (v) => attrs.hpRegenPerVit * v;      // VIT = HP regen per second
export const knoMpRegen = (v) => magic.regenPerKno * v;         // KNO = MP regen per second (on top of the base)
export const missileStrDmg = (weaponType, v) =>
  Math.floor(strMeleeDmg(v) * (attrs.missileStr[weaponType] ?? 0));

// ---------- Leveling (cap 144; smooth gain curve; §3/§15) ----------

// Roll max shrinks smoothly from 4 at L1 to 1 at L100, flat 1 after:
// M(L) = 4 − 3·(L−1)/99 for L ≤ 100; each gain = 1 + floor(rand × M(L)).
export function gainMax(level) {
  if (level >= leveling.gainMinFrom) return 1;
  return 4 - (3 * (level - 1)) / 99;
}
export function rollGain(rng, level) {
  return 1 + Math.floor(rng.float() * gainMax(level));
}

// Per-level growth applied on level-up: HP/MP gain rolls (+ attribute per-level
// bonuses), MR affinity-weighted rolls, opposing school locked at 0 forever.
export function applyLevelGains(ch, rng) {
  const a = ch.attrs;
  ch.hpMax += rollGain(rng, ch.level) + conHpPerLevel(a.con);
  ch.mpMax += rollGain(rng, ch.level) + intMpPerLevel(a.int);
  ch.hp = ch.hpMax; ch.mp = ch.mpMax; // level-up fully restores (Vita scarcity rule)
  for (const s of SCHOOLS) {
    const w = ch.birth === s ? mr.growth.birth
      : adjacent(ch.birth, s) ? mr.growth.adjacent
      : isFar(ch.birth, s) ? mr.growth.far : 0;
    if (w === 0) continue; // opposing never rises
    ch.mr[s] += Math.max(mr.growthMin, Math.floor(rollGain(rng, ch.level) * w));
  }
  ch.mr[oppositeOf(ch.birth)] = 0;
  if (ch.level % leveling.attrPointEvery === 0) ch.attrPoints += 1;
}

// Spend a queued attribute point (adds to raw attr; racials stay applied).
export function spendAttrPoint(ch, key) {
  if (ch.attrPoints <= 0 || !ATTR_KEYS.includes(key)) return false;
  if (ch.attrs[key] >= attrs.hardCap) return false; // level-up spending caps at hardCap (60)
  ch.attrPoints -= 1; ch.attrs[key] += 1;
  return true;
}

// ---------- XP (§15) ----------

export const xpThreshold = (level) => xp.base * level ** xp.exp * (1 + xp.growth * level);
export const killXp = (foeLevel) => xp.perFoeLevel * foeLevel;
export const clearBonusPct = (floor) =>
  Math.min(xp.clearCapPct, xp.clearBasePct + xp.clearPerFloor * floor) / 100;
export const entryBonus = (floor) => xp.entryPerFloor * floor;
export const partyBonusPct = (n) => xp.partyBonus[Math.min(BAL.coop.maxPlayers, Math.max(1, n))] ?? 0;

export function grantXp(ch, amount, rng, partySize = 1) {
  const amt = Math.round(amount * (1 + partyBonusPct(partySize)));
  ch.xp += amt;
  let ups = 0;
  while (ch.level < leveling.cap && ch.xp >= xpThreshold(ch.level)) {
    ch.level += 1; applyLevelGains(ch, rng); ups += 1;
  }
  return { amount: amt, levelUps: ups };
}

// ---------- Mana & spells (§9/§10/§16) ----------

export const spellCost = (costClass, level) =>
  Math.round(magic.costBase[costClass] * (1 + magic.costGrowth * level));
export const spellPower = (base, level, aff) =>
  base * (1 + magic.powerGrowth * level) * aff;
export const manaRegenPerSec = (kno) => magic.regenBase + knoMpRegen(kno);
export const hpRegenPerSec = (vit) => vitHpRegen(vit);

// base move speed + level bonus (owner 2026-10-06: walk +20%, +levelStep m/s
// every 2 levels). Single source — world.js tickPlayer reads this.
export const moveSpeed = (ch, crouch) =>
  (crouch ? BAL.movement.crouch : BAL.movement.walk)
  + BAL.movement.levelStep * Math.floor(((ch.level ?? 1) - 1) / 2);

// ---------- Wear (§12) ----------

export const effectiveness = (item) =>
  item.durMax > 0 ? Math.max(0, item.dur / item.durMax) : 1; // linear decline

export function applyWear(item, amount, enchanted) {
  item.dur -= amount * (enchanted ? wear.enchantedMult : 1);
  if (item.dur <= wear.destroyAt) { item.dur = 0; return "destroyed"; }
  return "ok";
}

// ---------- Equipment math ----------

// Descending AC from 10: armor pieces reduce by round(materialAC × slotWeight);
// Agility adds its bonus; blocking with a shield adds the shield's AC.
// Pieces are summed UNROUNDED and scaled by wear (§12 linear effectiveness),
// then rounded once — per-piece rounding zeroed every wood/stone piece and
// every pair of gloves (review 2026-10-05 #4).
export function computeAc(ch, gear) {
  let reduction = 0;
  for (const [slot, item] of Object.entries(gear ?? {})) {
    if (!item || item.kind !== "armor") continue;
    reduction += (BAL.materials[item.material]?.ac ?? 0) *
      (BAL.armor.slots[slot] ?? 0) * effectiveness(item);
  }
  return { base: BAL.armor.base, ac: BAL.armor.base - Math.round(reduction) + agiAcBonus(ch.attrs.agi) };
}
