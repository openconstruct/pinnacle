// sim/schools.js — the hexagon law (§2). Order, adjacency, opposition, affinity.
// Wheel order (physical-state adjacency): solid → liquid → gas → plasma → spirit → life.

export const SCHOOLS = ["ballista", "viscus", "miasma", "plasma", "pneuma", "vita"];

export const SCHOOL_INFO = {
  ballista: { name: "Ballista", domain: "stone / metal", hue: "#9AA1AB", attr: "str" },
  viscus:   { name: "Viscus",   domain: "water",        hue: "#2FA3C7", attr: "kno" },
  miasma:   { name: "Miasma",   domain: "air",          hue: "#8FD6B4", attr: "agi" },
  plasma:   { name: "Plasma",   domain: "fire/lightning", hue: "#FF7A29", attr: "con" },
  pneuma:   { name: "Pneuma",   domain: "spirit",       hue: "#B48CFF", attr: "int" },
  vita:     { name: "Vita",     domain: "healing/growth", hue: "#7FD75A", attr: "vit" },
};

const AT = (s) => (SCHOOLS.indexOf(s) + SCHOOLS.length) % SCHOOLS.length;

export const adjacent = (a, b) => {
  const d = Math.abs(AT(a) - AT(b));
  return d === 1 || d === SCHOOLS.length - 1;
};
export const opposing = (a, b) => Math.abs(AT(a) - AT(b)) === SCHOOLS.length / 2;
export const neighbors = (s) => [SCHOOLS[(AT(s) + 5) % 6], SCHOOLS[(AT(s) + 1) % 6]];
export const oppositeOf = (s) => SCHOOLS[(AT(s) + 3) % 6];
export const isFar = (a, b) => a !== b && !adjacent(a, b) && !opposing(a, b);

// Affinity multiplier for a character of `birth` using school `s` (§16 ruling):
// birth ×1.0, adjacent ×0.75, far ×0.5, opposing BANNED (never call with opposing).
export const affinity = (birth, s) => {
  if (birth === s) return 1.0;
  if (adjacent(birth, s)) return 0.75;
  if (isFar(birth, s)) return 0.5;
  return 0; // opposing — caller must never reach here (items/spells are gated first)
};

// Enchantment legality: an item's enchantment set must sit in ONE contiguous
// neighborhood on the wheel — never two opposing schools on one item (§2 rule 5).
export const legalEnchantSet = (schools) => {
  const set = [...new Set(schools)];
  if (set.length <= 1) return true;
  for (let start = 0; start < 6; start++) {
    let ok = true;
    for (const s of set) {
      const d = (AT(s) - start + 6) % 6;
      if (d >= 4) { ok = false; break; } // spans > a 3-wide neighborhood
    }
    if (ok) return true;
  }
  return false;
};

// Racial law (§3a): birth school is fixed by race and definitive.
export const RACES = {
  dwarf: {
    birth: "ballista",
    mods: { str: 3, vit: 1, kno: 1, con: -3, int: -1, agi: -1 },
  },
  elf: {
    birth: "plasma",
    mods: { con: 3, agi: 1, int: 1, str: -3, vit: -1, kno: -1 },
  },
  // Human (owner ruling 2026-10-04): flat base (9) in EVERYTHING — no racial
  // modifiers, and NO fixed school: one is rolled at random from the hexagon
  // each run (createCharacter, seeded RNG so saves/MP stay deterministic).
  human: {
    mods: {},
  },
};

export const ATTR_KEYS = ["str", "con", "agi", "int", "kno", "vit"];
export const birthSchoolOf = (race) => RACES[race]?.birth ?? "ballista";
