import { createCharacter } from "../../sim/rules.js";
// client/net/mocksim.js — MockSim dev stand-in (guide Appendix A, verbatim behavior).
// Implements the adapter surface. Dev only: ?mock=1. The real sim has landed, so this
// is a fallback for client development, not the default path.

export function createMockAdapter(spec, saveState) {
  const S = typeof saveState === "string" ? JSON.parse(saveState) : saveState;
  spec ??= { race: S?.player?.race ?? "human" };
  let fl = S?.floor ?? 1;
  const P = S?.player ?? { x: 17, z: 22, yaw: 0, pitch: 0, hp: 58, hpMax: 58,
    mp: 30, mpMax: 30, level: 1, xp: 0, ac: 6, race: spec.race };
  const foes = (S?.foes ?? [
    { id: 71, kind: "rat",     x: 8,  z: 9,  hp: 10, hpMax: 10, yaw: 0 },
    { id: 72, kind: "rat_giant", x: 24, z: 8, hp: 18, hpMax: 18, yaw: 2 },
    { id: 73, kind: "newt",    x: 10, z: 18, hp: 4,  hpMax: 4,  yaw: 1 },
    { id: 74, kind: "bat",     x: 28, z: 20, hp: 6,  hpMax: 6,  yaw: 3 },
    { id: 75, kind: "jackal",  x: 14, z: 12, hp: 12, hpMax: 12, yaw: 4 }
  ]).map(f => ({ ...f, path: [[f.x, f.z], [f.x + 4, f.z], [f.x + 4, f.z + 4], [f.x, f.z + 4]], i: 0 }));
  const items = S?.items ?? [ { id: 301, kind: "weapon", type: "sword1h",
    material: "iron", enchants: [], dur: 250, durMax: 250, x: 12, z: 18 } ];
  const walls = [];
  const W = 34, H = 26;
  for (let x = 0; x < W; x++) { walls.push([x, 0], [x, H - 1]); }
  for (let z = 1; z < H - 1; z++) { walls.push([0, z], [W - 1, z]); }
  const floorplan = () => ({ w: W, h: H, wallHeight: 3, walls,
    wallTex: "tex_wall_masonry",
    rooms: [ { x: 3, z: 3, w: 10, h: 8, floorTex: "tex_floor_cobble", ceilTex: "tex_ceil_beams" },
             { x: 20, z: 12, w: 9, h: 8, floorTex: "tex_floor_roughstone", ceilTex: "tex_ceil_vault" } ],
    corridor: { floorTex: "tex_floor_roughstone", ceilTex: "tex_ceil_plaster" },
    doors: [ { x: 12, z: 6, axis: "x", material: "iron", style: "barred" } ],
    theme: null, stairs: { x: 31, z: 4 }, shaft: null,
    props: [ { kind: "brazier", x: 17, z: 13, rot: 0.5 } ],
    lights: [ { x: 17, z: 13, kind: "brazier" } ], spawn: [17, 24] });

  let tick = 0, seq = 0; const snapSubs = [], evSubs = [], evq = [];
  const emit = e => { evq.push(e); };
  const attrs = createCharacter(spec).attrs;
  // birth school for the mock: fixed for dwarf/elf, random for human
  const birth = spec.race === "dwarf" ? "ballista"
    : spec.race === "elf" ? "plasma"
    : ["ballista", "viscus", "miasma", "plasma", "pneuma", "vita"][Math.floor(Math.random() * 6)];
  const known = [ "shard_volley", "bulwark", "stoneskin" ].slice(0, 3);

  const cmd = c => {
    seq = c.seq ?? seq + 1;
    if (c.move) { P.x += c.move[0] * 0.08; P.z += c.move[2] * 0.08; }
    if (c.look) { P.yaw = c.look.yaw; P.pitch = c.look.pitch; }
    for (const [hand, a] of Object.entries(c.hand ?? {})) {
      if (a?.a === "attack") {
        const g = { chop: 1.25, slash: 1.0, slashL: 1, slashR: 1, thrust: 1.1 }[a.g ?? "chop"] ?? 1;
        for (const f of foes) {
          const d = Math.hypot(f.x - P.x, f.z - P.z);
          if (d < (a.g === "thrust" ? 3.2 : 2.2)) {
            f.hp -= Math.round(6 * g); emit({ t: "hit", targetId: f.id, amount: Math.round(6 * g) });
            if (f.hp <= 0) { const xp = 12; P.xp += xp;
              emit({ t: "kill", foeId: f.id, xp }); emit({ t: "sound", s: "foe_die", pos: [f.x, 0, f.z] });
              if (P.xp >= 100 * P.level * P.level) { P.level++; emit({ t: "levelup", level: P.level, attrPoint: P.level % 5 === 0 ? 1 : 0 }); }
              foes.splice(foes.indexOf(f), 1); }
            break;
          }
        }
      }
    }
    if (c.interact) {
      const it = items.find(i => Math.hypot(i.x - P.x, i.z - P.z) < 1.5);
      if (it) { items.splice(items.indexOf(it), 1); emit({ t: "loot", item: it }); }
      else if (Math.hypot(31 - P.x, 4 - P.z) < 2) { emit({ t: "newfloor", floor: ++fl });
        emit({ t: "floorplan", plan: floorplan() }); }
    }
  };

  const snap = () => ({ tick, floor: fl,
    you: { id: 1, race: spec.race, birth, pos: [P.x, 0, P.z], yaw: P.yaw, pitch: P.pitch,
      state: "alive", hp: P.hp, hpMax: P.hpMax, mp: P.mp, mpMax: P.mpMax,
      level: P.level, xp: P.xp, xpNext: 100 * P.level * P.level, ac: P.ac,
      attrs, mr: {}, bars: { L: [], R: [] }, buffs: [], knownSpells: known,
      cooldowns: { L: 0, R: 0 } },
    players: [], foes: foes.map(f => ({ id: f.id, kind: f.kind, tier: 1,
      pos: [f.x, 0, f.z], yaw: f.yaw, anim: "walk", hp: f.hp, hpMax: f.hpMax, status: [] })),
    items: items.map(i => ({ ...i, pos: [i.x, 0, i.z] })), containers: [], traps: [],
    traders: [], graves: [], projectiles: [], map: { cells: [] }, floorCleared: false });

  let last = performance.now(), acc = 0;
  let closed = false, frameId;
  const frame = now => { if (closed) return; acc += Math.min(100, now - last); last = now;
    while (acc > 1000 / 60) { acc -= 1000 / 60; tick++;
      for (const f of foes) { const t = f.path[(f.i + 1) % f.path.length];
        const d = Math.hypot(t[0] - f.x, t[1] - f.z);
        if (d < 0.1) { f.i = (f.i + 1) % f.path.length; } else {
          f.x += (t[0] - f.x) / d * 0.02; f.z += (t[1] - f.z) / d * 0.02;
          f.yaw = Math.atan2(t[0] - f.x, t[1] - f.z); } } }
    if (tick % 2 === 0) snapSubs.forEach(cb => cb(snap()));
    while (evq.length) { const e = evq.shift(); evSubs.forEach(cb => cb(e)); }
    frameId = requestAnimationFrame(frame); };
  frameId = requestAnimationFrame(frame);
  emit({ t: "floorplan", plan: floorplan() });

  return { mode: "mock", close() { closed = true; cancelAnimationFrame(frameId); snapSubs.length = evSubs.length = 0; }, command: cmd, localId: 1,
    onSnapshot: cb => snapSubs.push(cb), onEvent: cb => evSubs.push(cb),
    save: () => JSON.stringify({ floor: fl, player: P, foes, items }) };
}

export default createMockAdapter;
