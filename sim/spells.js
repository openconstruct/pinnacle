// sim/spells.js — the 24 spells (4 per school: 3 new + the jewelry effect), pure data.
// Executors (projectiles, walls, orbs, auras, buffs) live in sim/world.js.
// All spells are FINITE in timing (§16); power scales with level × affinity (§9/§10).

export const SPELLS = {
  // ---- Ballista (stone/metal) ----
  shard_volley: { school: "ballista", name: "Shard Volley", role: "attack",
    costClass: "attack", power: 7, kind: "volley", count: 3, speed: 26,
    desc: "Spread of stone shard projectiles; count + damage scale with level" },
  bulwark: { school: "ballista", name: "Bulwark", role: "defense",
    costClass: "big", power: 26, kind: "wall", width: 3, dur: 20,
    desc: "Conjured stone wall blocking movement and shots; HP scales" },
  bastion: { school: "ballista", name: "Bastion", role: "defense",
    costClass: "big", power: 12, kind: "shieldBuff", dur: 12,
    desc: "Rocks and dust form a shield — stronger than other shields, bronze-equivalent, scales numerically" },
  stoneskin: { school: "ballista", name: "Stoneskin", role: "defense",
    costClass: "utility", power: 5, kind: "buff", stat: "def", dur: 24,
    desc: "Jewelry effect as spell: defense buff" },

  // ---- Viscus (water) ----
  hydro_lance: { school: "viscus", name: "Hydro Lance", role: "attack",
    costClass: "attack", power: 10, kind: "projectile", speed: 30, pierce: true,
    desc: "Piercing high-pressure water bolt; pierce count scales" },
  geyser: { school: "viscus", name: "Geyser", role: "attack",
    costClass: "attack", power: 8, kind: "geyser", knockup: 6,
    desc: "Water erupts beneath a foe, launching them; force + damage scale" },
  riptide: { school: "viscus", name: "Riptide", role: "defense",
    costClass: "utility", power: 9, kind: "riptide", dur: 8, interval: 1.2,
    desc: "Recurring waves push enemies back from the caster" },
  tidal: { school: "viscus", name: "Tidal Cycle", role: "buff",
    costClass: "utility", power: 4, kind: "tidalCycle", dur: 30, cycle: 4,
    desc: "Jewelry effect as spell: cycles nothing → defense → attack over time" },

  // ---- Miasma (air) ----
  razor_gale: { school: "miasma", name: "Razor Gale", role: "attack",
    costClass: "attack", power: 9, kind: "line", range: 12, width: 2.4,
    desc: "Cutting wind in a line; length/width scale" },
  fog_cloud: { school: "miasma", name: "Fog Cloud", role: "defense",
    costClass: "utility", power: 5, kind: "cloud", radius: 6, dur: 18,
    desc: "Concealing mist; foes' accuracy drops inside" },
  tailwind: { school: "miasma", name: "Tailwind", role: "buff",
    costClass: "utility", power: 4, kind: "buff", stat: "haste", dur: 16,
    desc: "Haste: movement + swing speed" },
  deflection: { school: "miasma", name: "Deflection", role: "defense",
    costClass: "utility", power: 4, kind: "buff", stat: "deflect", dur: 20,
    desc: "Jewelry effect as spell: chance to deflect magic/ranged" },

  // ---- Plasma (fire/lightning) ----
  firebolt: { school: "plasma", name: "Firebolt", role: "attack",
    costClass: "attack", power: 11, kind: "projectile", speed: 28, splash: 1.5,
    desc: "Fire projectile with splash; splash radius scales" },
  blinding_flash: { school: "plasma", name: "Blinding Flash", role: "control",
    costClass: "attack", power: 6, kind: "aoeControl", radius: 7, dur: 3,
    desc: "Blinds/stuns nearby foes" },
  burn: { school: "plasma", name: "Burn", role: "rider",
    costClass: "utility", power: 5, kind: "rider", stat: "burnRider", dur: 30,
    desc: "Castable self-buff: while active, foes hit by your Plasma spells burn (DoT)" },
  flame_shield: { school: "plasma", name: "Flame Shield", role: "defense",
    costClass: "big", power: 6, kind: "aura", dur: 20, interval: 1.0,
    desc: "Jewelry effect as spell: damaging aura; RANGE scales strongly, damage only with level" },

  // ---- Pneuma (spirit) ----
  phantasmal_blade: { school: "pneuma", name: "Phantasmal Blade", role: "attack",
    costClass: "attack", power: 12, kind: "meleeSpell", vsMR: true,
    desc: "Spirit strike ignoring armor — resolved directly against MR-derived spell-AC" },
  soul_mend: { school: "pneuma", name: "Soul Mend", role: "healing",
    costClass: "utility", power: 14, kind: "heal", self: true,
    desc: "Heals the caster; amount scales" },
  spirit_push: { school: "pneuma", name: "Spirit Push", role: "control",
    costClass: "utility", power: 6, kind: "knockback", force: 8,
    desc: "Single-foe knockback + minor damage; force scales" },
  ancestor: { school: "pneuma", name: "Ancestor", role: "attack",
    costClass: "big", power: 8, kind: "orb", dur: 24,
    desc: "Jewelry effect as spell: orbiting spirit orb damaging foes it touches" },

  // ---- Vita (healing/growth) ----
  thorn_volley: { school: "vita", name: "Thorn Volley", role: "attack",
    costClass: "attack", power: 7, kind: "volley", count: 4, speed: 24,
    desc: "Spray of thorns; count + damage scale" },
  bloom: { school: "vita", name: "Bloom", role: "healing",
    costClass: "utility", power: 16, kind: "heal", self: true,
    desc: "Burst heal; amount scales" },
  vines: { school: "vita", name: "Vines", role: "control",
    costClass: "attack", power: 5, kind: "vines", slowMax: 0.9,
    desc: "Single target: slowed (nearly stopped at high level) + minor damage" },
  regeneration: { school: "vita", name: "Regeneration", role: "healing",
    costClass: "utility", power: 4, kind: "buff", stat: "regen", dur: 30,
    desc: "Jewelry effect as spell: health regeneration over time" },
};

// Offensive spells (attack + control roles) — what wands are made to cast, and
// the pool for each hero's starting spell (owner 2026-10-05).
export const OFFENSIVE = Object.entries(SPELLS)
  .filter(([, s]) => s.role === "attack" || s.role === "control").map(([id]) => id);
export const offensiveOfSchool = (school) => OFFENSIVE.filter((id) => SPELLS[id].school === school);
// every hero starts knowing their birth school's signature attack
export const STARTING_SPELL = {
  ballista: "shard_volley", viscus: "hydro_lance", miasma: "razor_gale",
  plasma: "firebolt", pneuma: "phantasmal_blade", vita: "thorn_volley",
};

export const spellsOfSchool = (school) =>
  Object.entries(SPELLS).filter(([, s]) => s.school === school).map(([id, s]) => ({ ...s, id }));

export const schoolOfSpell = (id) => SPELLS[id]?.school ?? null;

// Status vocabulary the executors apply (durations in s; power computed at cast).
export const STATUS_DEFS = {
  stunned:   { debuff: true, desc: "cannot act" },
  slowed:    { debuff: true, desc: "movement/attack speed reduced by value 0..1" },
  blinded:   { debuff: true, desc: "accuracy heavily reduced" },
  feared:    { debuff: true, desc: "flees from caster" },
  rooted:    { debuff: true, desc: "cannot move" },
  poison:    { debuff: true, dot: true, desc: "Vita toxin damage over time" },
  burn:      { debuff: true, dot: true, desc: "Plasma burn damage over time" },
  defDown:   { debuff: true, desc: "defense reduced (Shatter)" },
  defUp:     { buff: true, desc: "defense raised (Stoneskin)" },
  atkUp:     { buff: true, desc: "attack raised (Tidal cycle)" },
  haste:     { buff: true, desc: "movement + swing speed (Tailwind)" },
  deflect:   { buff: true, desc: "chance to deflect magic/ranged" },
  absorb:    { buff: true, desc: "flat damage absorb (Bastion/Fortification)" },
  evade:     { buff: true, desc: "chance to be missed (mist-like)" },
  regen:     { buff: true, dot: true, desc: "HP regen over time" },
  burnRider: { buff: true, desc: "your Plasma hits apply burn" },
  tidalCycle:{ buff: true, desc: "cycles nothing→defUp→atkUp" },
  phaseWeave:{ buff: true, desc: "chance any attack phases through harmlessly" },
  spiritOrb: { buff: true, desc: "ancestor orb active" },
  auraBurn:  { buff: true, desc: "flame shield aura active" },
};
