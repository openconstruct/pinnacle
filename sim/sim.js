// sim/sim.js — createSim: the factory behind BOTH the in-browser LocalSim (solo)
// and the authoritative server (MP). Implements the BUILD-GUIDE §3 contract:
//   sim.command(id, cmd)  — input commands
//   sim.tick()            — one fixed 1/60 s step (never called by the client directly;
//                          the LocalSim adapter self-ticks; the server ticks on a timer)
//   sim.snapshot(viewerId)— per-viewer snapshot (instanced loot §16)
//   sim.drainEvents()     — ordered events since last drain
//   sim.save()/load()     — full-run serialization (save & quit / server hibernate)
// Plus MP host hooks: addPlayer (mid joins arrive as fresh L1 at the current floor,
// §16), removePlayer, highscores, gravestone records.

import { newRunSeed } from "./rng.js";
import { World } from "./world.js";
import { createCharacter, xpThreshold } from "./rules.js";

export function createSim({ seed = newRunSeed(), gravestones = [] } = {}) {
  let world = new World({ seed, gravestones });
  let nextId = 1;
  let started = false;

  const api = {
    get seed() { return world.seed; },
    // Test/dev hook ONLY — never part of the client contract.
    get _world() { return world; },
    get floor() { return world.floorNum; },
    get runOver() { return world.runOver; },
    get gravestones() { return world.graveRecords; },

    // Start a solo run (or resume from save).
    start(spec, saveState = null) {
      if (saveState) {
        world = World.restore(saveState.world);
        nextId = Math.max(0, ...world.players.keys()) + 1;
        started = true;
        return world.players.keys().next().value ?? 1;
      }
      const id = nextId++;
      // the starting (host) spec sets the run's difficulty, 1–10 (owner 2026-11-21)
      const d = Math.round(Number(spec?.difficulty));
      if (Number.isFinite(d)) world.difficulty = Math.max(1, Math.min(10, d));
      world.addPlayer(id, spec ?? { race: "dwarf", name: "Hero", spend: {} });
      world.enterFloor(1);
      started = true;
      return id;
    },

    // MP host: a new player joins mid-run — fresh level-1 at the current floor (§16).
    addPlayer(spec) {
      const id = nextId++;
      const p = world.addPlayer(id, spec ?? { race: "elf", name: "Wanderer", spend: {} });
      if (started) { // drop them at the current floor's spawn
        const s = world.floor.plan.spawn;
        p.x = s[0] + 0.5; p.z = s[1] + 0.5;
      }
      return id;
    },

    removePlayer(id) { world.players.delete(id); },

    command(id, cmd) { world.command(id, cmd); },
    tick() { if (started && !world.runOver) world.tick(); },
    snapshot(viewerId) { return started ? world.snapshot(viewerId) : null; },
    // Solo presentation only: a copied pose plus the sub-tick remainder. Does
    // not tick gameplay, mutate the authority, or affect remote snapshots.
    renderPose(id,seconds=0) { return started ? world.renderPose(id,seconds) : null; },
    drainEvents() { const e = world.events; world.events = []; return e; },

    save() { return { version: 1, world: world.save() }; },
    load(data) { world = World.restore(data.world); nextId = Math.max(0, ...world.players.keys()) + 1; started = true; },
    motionSnapshot() { return started ? world.motionSnapshot() : null; },

    // Highscore entry: graded by total XP (§15); tiebreak floor → level.
    highscores() {
      return [...world.players.values()].map((p) => ({
        name: p.ch.name, xp: p.ch.xp, floor: world.floorNum, level: p.ch.level,
      })).sort((a, b) => b.xp - a.xp || b.floor - a.floor || b.level - a.level);
    },
  };
  return api;
}

export { createCharacter, xpThreshold };
export default createSim;
