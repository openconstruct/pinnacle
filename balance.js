// balance.js — every tunable number in PINNACLE. Single source of truth.
// The shape is law (decisions-log.md); values are owner-retunable anytime.
// Mirrors BUILD-GUIDE.md PART 8. Plain ESM — imported by sim/, server/, client/.

export const BAL = {
  // --- Movement (client physics reads these) ---
  movement: {
    walk: 5.5,          // m/s (+20% owner 2026-10-06 — was 4.6)
    crouch: 2.2,       // m/s
    levelStep: 0.5,    // +m/s per 2 levels (owner: "gain one speed every 2 levels"; retunable)
    jumpVel: 4.8,      // m/s initial
    gravity: 14,       // m/s^2
    eyeHeight: 1.7,    // standing eye height (m)
    crouchHeight: 0.9, // crouched capsule height (m)
    radius: 0.35,      // player capsule radius (m)
  },

  // --- Melee gestures: ONE swing per weapon type (owner 2026-10-04).
  // Every click is that weapon's swing — no flick sampling. Weapons:
  // thrust (swords, daggers, spears) · slash (swords2h, axes) · chop (maces,
  // knuckles). Weapon swing multiplier replaces the old per-gesture mult.
  gesture: {
    window: 100,      // ms sampled on press (input.js may ignore entirely)
    deadzone: 24,     // px (legacy)
    thrustReach: 1.0, // extra meters for thrust weapons
    arc: 0.9,         // melee frontal half-angle (rad): you hit what you face (±51° — owner: "hard to aim")
    weaponSwing: {
      dagger: "thrust", knuckles: "chop", mace: "chop",
      axe1h: "slash", sword1h: "thrust", spear2h: "slash",
      axe2h: "slash", sword2h: "thrust", bow: "thrust", longbow: "thrust",
      crossbow: "thrust",
    },
    swingMult: { thrust: 1.1, slash: 1.0, chop: 1.25 },
    defaultSwing: "thrust",
  },

  // --- Weapon types: damage dice + swing cooldowns (s) ---
  weapons: {
    dagger:   { dice: [1, 4],   cd: 0.45, ranged: false, hand: 1 },
    knuckles: { dice: [1, 3],   cd: 0.40, ranged: false, hand: 1 },
    mace:     { dice: [1, 6],   cd: 0.80, ranged: false, hand: 1 },
    axe1h:    { dice: [1, 6],   cd: 0.85, ranged: false, hand: 1 },
    sword1h:  { dice: [1, 8],   cd: 0.70, ranged: false, hand: 1 },
    spear2h:  { dice: [1, 8],   cd: 1.10, ranged: false, hand: 2 },
    axe2h:    { dice: [1, 10],  cd: 1.40, ranged: false, hand: 2 },
    sword2h:  { dice: [1, 10],  cd: 1.20, ranged: false, hand: 2 },
    bow:      { dice: [1, 6],   cd: 0.90, ranged: true,  hand: 2, strPct: 0.5 },
    longbow:  { dice: [1, 8],   cd: 1.10, ranged: true,  hand: 2, strPct: 1.0 },
    crossbow: { dice: [1, 4, 2], cd: 1.50, ranged: true, hand: 2, strPct: 0.0 }, // 1d4+2
    wand:     { dice: null,     cd: 0.80, ranged: true,  hand: 1, wand: true },
  },

  // --- Materials (shared by weapons/armor/jewelry; §4 + §12) ---
  materials: {
    //            tier  materialAC
    wood:    { tier: 1, ac: 1 },
    stone:   { tier: 2, ac: 1 },
    copper:  { tier: 3, ac: 2 },
    bronze:  { tier: 4, ac: 2 },
    iron:    { tier: 5, ac: 3 },
    silver:  { tier: 5, ac: 3 },
    steel:   { tier: 6, ac: 4 },
    mithril: { tier: 8, ac: 5 },
  },
  mat: {
    maxDur: (tier) => 50 * tier,            // item durability pool
    dmgBonus: (tier) => Math.floor((tier - 1) / 2), // melee damage bonus
  },

  // --- Armor: AC slot weights (descending AC from 10; §4/§8) ---
  armor: {
    base: 10,
    slots: { head: 0.20, chest: 0.40, arms: 0.10, hands: 0.05, legs: 0.15, feet: 0.10 },
    shieldAc: (materialAc) => materialAc,   // shield AC bonus while blocking
    braceCd: 2.0,     // s between shield braces (active absorb pulse) — review 2026-10-05 #3
  },

  // --- Attributes (×2 rescale of 2E's 3–18 → 6–36; §3/§8) ---
  attrs: {
    base: 9, spend: 6, spendCap: 12, hardCap: 60, // 60 caps SPENDING; racials may exceed
    l1: { hpBase: 18, mpBase: 10 }, // hpBase 12 → 18 (owner 2026-10-07: players a little stronger)
    hpRegenPerVit: 0.02,   // VIT: HP/s (vit 9 ≈ 0.18/s ≈ 11 HP/min; passive, tunable)
    missileStr: { longbow: 1.0, bow: 0.5, crossbow: 0.0 },
  },

  // --- Player strength (owner 2026-10-07 "still a little hard"): multiplier on all damage players deal to foes ---
  player: { damageMult: 1.15 },

  // --- Loot volume (owner 2026-10-08 "bags get full way too easily"): every non-food drop survives with this chance
  // (foe hoards, chest/cache/grave items — containers always keep at least one) ---
  loot: { mult: 0.7 },

  // --- Food (owner 2026-10-08): dungeon meat drops from creature foes only (never crew or robots), sized by foe level; 20% chance (was guaranteed — cut 80% once HP regen made food less vital);
  // animal foes keep only animalHoardChance of their old trinket hoard ---
  food: {
    dropChance: 0.2, animalHoardChance: 0.25, hdMedium: 3, hdLarge: 6,          // kill with hd < 3 → small, < 6 → medium, else large
    small:  { units: 1, heal: 10, value: 5 },
    medium: { units: 2, heal: 20, value: 10 },
    large:  { units: 3, heal: 30, value: 15 },
    ration: { units: 4, heal: 80, value: 45 },          // crafted from exactly 4 units, any mix; traders sell/buy it
    rationUnits: 4, traderRationChance: 0.5, eatCd: 0.8,
  },

  // --- Bag (owner 2026-10-05): worn armor/jewelry don't count; 7 columns × 5 rows. 0 = unlimited ---
  bag: { size: 35, warnAt: 0.8 },

  // --- THAC0 (§8 approved ladder; floor 0) ---
  thac0: {
    start: 20,
    rates: { ballista: 3, vita: 4, viscus: 5, miasma: 6, plasma: 7, pneuma: 8 },
    floor: 0,
  },

  // --- Leveling (cap 144; smooth gain curve flooring at 100) ---
  leveling: {
    cap: 144,
    gainMaxStart: 4,     // M(1)
    gainMinFrom: 100,    // flat 1 from level 100
    attrPointEvery: 5,
  },

  // --- Magic resistance (§3/§15) ---
  mr: {
    growth: { birth: 1.0, adjacent: 0.75, far: 0.5 }, // multiplier on the roll, min 1
    growthMin: 1,
    spellACDivisor: 10,  // spell-AC threshold = 10 + floor(MR / 10)
    spellACBase: 10,
  },

  // --- XP (§15) ---
  xp: {
    base: 100, exp: 2.0, growth: 0.01,       // T(L) = base·L^exp·(1 + growth·L)
    perFoeLevel: 12,
    clearBasePct: 15, clearPerFloor: 0.5, clearCapPct: 60,
    entryPerFloor: 5,
    partyBonus: { 2: 0.10, 3: 0.125, 4: 0.15, 5: 0.175 },
  },

  // --- Mana & spell scaling (§9/§10) ---
  magic: {
    costBase: { utility: 6, attack: 10, big: 16 },
    costGrowth: 0.03,     // cost = base × (1 + 0.03·level)
    powerGrowth: 0.05,    // power = base × (1 + 0.05·level) × affinity
    regenBase: 0.2, regenPerKno: 0.03, // MP/s passive = base + KNO × this (kno 9 ≈ 0.47/s)
    affinity: { birth: 1.0, adjacent: 0.75, far: 0.5 },
    maxEnchants: 3,
  },

  // --- Wear & durability (§12) ---
  wear: {
    // Owner 2026-10-05: "things are breaking WAY WAY too easy" — a wood dagger
    // (30-50 pool) died in ~35 swings at perSwing:1. New rates ≈ 3-10× tougher.
    perSwing: 0.35, perWandCharge: 0.5, perHitTaken: 0.15, perBlock: 0.25,
    jewelrySeconds: 90,     // 1 wear per 90 s worn
    enchantedMult: 1.5,
    destroyAt: 0,
    livingMailRepairPerSec: 0.02, // sole repair in the game — nerfed, very slow
  },

  // --- Floors & generation (§13/§15) ---
  floors: {
    longStart: 52, taperPerFloor: 0.6, longMin: 16,
    shortRatioMin: 0.7, shortRatioMax: 1.0,
    themeChance: 1 / 8,
    trapPerCells: 1 / 60, hiddenTrapChance: 0.15,
    containerPerCells: 1 / 160, cachePerCells: 1 / 60, // chests were 1/40 — cut 75% (owner 2026-11-21)
    earlyGearFloors: 6, earlyGearMult: 2, // owner 2026-10-06: more armor/weapon
    // drops on the first 6 floors (weapon+armor weights ×2 there)
    shaftChance: 0.15, shaftSkipMin: 2, shaftSkipMax: 3,
    stairs: { awayFromSpawn: 0.8 }, // stairs placed ≥ 80% of floor diagonal away
    electronicsFrom: 20, electronicsChancePerFloor: 0.02, electronicsCap: 0.90,
    techWallFrom: 100,
    mithrilDoorFrom: 60,
    ajarChance: 0.30,      // fraction of doors that spawn ajar/passable (owner ruling)
    loopDoorChance: 0.10,  // extra circulation doors per adjacent room pair (was 0.30 → ~54/floor; owner: "so very many doors")
    doorOpenRange: 1.8,    // E (or pad X) opens a closed door within this distance
    traderChance: 0.25, traderFromFloor: 2,
    graveLootCount: [1, 2],
  },

  // --- Foes: difficulty scaling + rarity (§13/§15) ---
  foes: {
    // Owner 2026-10-05: "reduce ALL foes attack/defense — it's too damn hard".
    dmgMult: 0.6,      // foe melee damage multiplier
    acAdjust: 3,       // added to foe AC vs player attacks — HIGHER = worse
                       // armor = easier to hit (2E descending AC!)
    toHitAdjust: 3,    // added to foe THAC0 (higher = worse aim)
    popPerArea: 1 / 90,     // foe population per floor-area unit (amount scaling)
    popJitter: 0.30,        // ±30% around the base population
    levelOffset: [0, 1],   // foe level ≈ floor ± 0–1 (mixed level scaling)
    amountFloorMul: [0.8, 1.2], // population ± around popPerArea (amount scaling)
    rareWeight: 0.10,      // fire ant / vampire bat / winter wolf
    aggroRadius: 9,        // m — detection range (straight line)
    leashRadius: 20,       // m — beyond this an aggro'd foe loses track of you and idles
    attackRange: 1.6,      // m (foe melee reach)
    fleeBelowPct: 0.25,    // some foes flee under 25% HP (by foe flag)
    // Tower crew (humanoids, owner 2026-10-05): share of each floor's foes
    // Foe-type mix by floor (owner 2026-10-05 19:43): [floor, robot, humanoid]; animals are
    // the remainder. Straight lines between waypoints; the last row holds forever.
    mix: [
      [1, 0, 0], [9, 0, 0], [10, 0, 0.05],        // animals only until floor 10
      [80, 0, 0.80], [81, 0.05, 0.80],            // crew take over; robots appear at 81
      [100, 0.30, 0.60], [120, 0.45, 0.45],       // final format 45/45/10 from floor 120
    ],
    robots: { lightFrom: 80, heavyFrom: 98 },     // lighter bots first, the big ones near the top
    // crew wands/spells: dodgeable bolts resolved vs the player's MR (spell-AC)
    magic: {
      range: 10, keepAway: 4,       // m: casts within range; backs off when closer than keepAway
      boltSpeed: 14,                // m/s — slow enough to sidestep
      boltPower: 4,                 // base, × (1 + 0.05·HD) × dmgMult
      wandCd: 2.2, spellCd: 3.0,    // s between shots
      wandCharges: [4, 10],         // wand users switch to melee when spent
    },
    // ported-and-converted NetHack-flavored base stats live in sim/foes.js;
    // everything there is tunable through this rarity/scale section.
  },

  // --- Buff/debuff strengths (review 2026-10-05 #7: these statuses were applied
  // but never read). Conservative defaults — retune freely.
  buffs: {
    defAcPerPower: 0.5, defAcCap: 6,   // defUp (Stoneskin, Tidal defense phase): AC points
    atkHitPerPower: 0.5, atkHitCap: 4, // atkUp (Tidal attack phase): to-hit bonus
    shatterAcPerPower: 1,              // defDown on a foe: its AC worsens by power
    blindMissChance: 0.5,              // blinded attacker: chance an attack simply misses
    hasteCooldownMult: 1.35,           // Tailwind: cooldowns recover this much faster
    deflectPerPower: 0.1, deflectCap: 0.5, // Deflection: chance to deflect a bolt
    windwardPerPower: 0.1, windwardCap: 0.5, // Windward armor: bolt damage reduction
    splashPct: 0.5,                    // Firebolt splash: share of the hit dealt nearby
    tidewovenEvery: 3, tidewovenRadius: 2.5, tidewovenForce: 1.2, // armor wave
  },

  // --- Co-op (§16) ---
  coop: {
    resCostPct: 0.50,      // of RESCUER'S MAX HP (not current)
    resReturnPct: 0.25,    // ressed returns at 25% max HP (same as auto-revive)
    corpseWindow: 90,     // s; foes can destroy the corpse sooner
    autoRevivePct: 0.25,   // un-ressed on forced ascent
    friendlyFire: false,
    maxPlayers: 5,         // hard cap on party size (server + XP bonus table)
  },

  // --- Boss (post-slice spec; constants ready) ---
  boss: {
    fromFloor: 101,
    chanceAtFirst: 0.05,
    chancePerFloorAfter: 0.01,
  },

  // --- Action bars (§16) ---
  bars: { slots: 6, active: 0 }, // index 0 = active; 1–5 loaded

  // --- Snapshots / net ---
  net: {
    simHz: 60, snapHz: 30,           // solo adapter cadence
    serverSnapMs: 500, deltaHz: 20,  // MP cadence
    interpMs: 100, reconcileSnap: 2.0,
  },
};

export default BAL;
