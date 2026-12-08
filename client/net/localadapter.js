// client/net/localadapter.js — the REAL LocalSim adapter (solo mode, no server).
// Implements the BUILD-GUIDE §3.1 surface exactly; swaps with mocksim.js by import.
// Self-ticks the sim at a fixed 60 Hz on rAF, emits snapshots at 30 Hz + right after
// every action command; owns solo persistence (save, cross-run gravestones,
// XP-graded highscores) in localStorage per BUILD-GUIDE P8.

import { createSim } from "../../sim/sim.js";

const SAVE_KEY = "pinnacle-save";
const GRAVE_KEY = "pinnacle-graves";
const SCORE_KEY = "pinnacle-scores";

const readJson = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota */ } };

export function createLocalAdapter(characterSpec, saveState = null) {
  const graves = readJson(GRAVE_KEY) ?? [];
  const sim = createSim({ gravestones: graves });
  const you = saveState ? sim.start(null, saveState) : sim.start(characterSpec);
  // A dead run saved by an older build: show it as over, never score it again.
  const loadedOver = !!saveState && sim.runOver;
  if (loadedOver) { try { localStorage.removeItem(SAVE_KEY); } catch {} }

  const snapSubs = [], evSubs = [];
  let last = performance.now(), acc = 0, tickN = 0, snapshotBand=0, ended = loadedOver, paused = false, latest=null;

  const emitSnap = () => {
    const s = sim.snapshot(you);
    latest=s;
    if (s) for (const cb of snapSubs) cb(s);
  };
  const emitEvents = () => {
    for (const e of sim.drainEvents()) for (const cb of evSubs) cb(e);
  };
  // A finished run is never written back (review 2026-10-05 #1): beforeunload
  // used to re-save the dead run after finish() deleted it, reviving it as
  // "Continue" and re-posting its highscore on every reload.
  const persist = () => { if (!ended && !sim.runOver) writeJson(SAVE_KEY, sim.save()); };

  const finish = () => {
    ended = true;
    // Cross-run gravestones (§15): name + floor; next run finds them near the stairs.
    writeJson(GRAVE_KEY, sim.gravestones);
    // Highscores: graded by total XP, top 20 (§15).
    const scores = readJson(SCORE_KEY) ?? [];
    for (const h of sim.highscores()) scores.push(h);
    scores.sort((a, b) => b.xp - a.xp || b.floor - a.floor || b.level - a.level);
    writeJson(SCORE_KEY, scores.slice(0, 20));
    try { localStorage.removeItem(SAVE_KEY); } catch {} // permadeath: the run is gone (§15)
    emitSnap(); emitEvents();
  };

  let frameId;
  const frame = (now) => {
    if (ended) return;
    if (paused) { // pause menu: freeze the sim entirely (owner: don't tick monsters behind the menu)
      last = now; acc = 0;
      frameId = requestAnimationFrame(frame);
      return;
    }
    let dt = now - last; last = now;
    // tab hidden/minimized/slept: solo PAUSES — discard the gap instead of
    // fast-forwarding hundreds of ticks (that burst walked players into walls,
    // spammed events, and read as "lost control" on resume).
    if (dt > 250) dt = 0;
    acc += dt;
    let stepped = false;
    while (acc >= 1000 / 60) { sim.tick(); acc -= 1000 / 60; tickN++; stepped = true; }
    if (stepped) {
      emitEvents();
      const band=Math.floor(tickN/2);
      if(band>snapshotBand){snapshotBand=band;emitSnap();} // 30 Hz, even when a frame crosses an odd tick
      if (sim.runOver) { finish(); return; }
    }
    frameId = requestAnimationFrame(frame);
  };
  frameId = requestAnimationFrame(frame);

  return {
    mode: "solo",
    localId: you,
    close() { ended = true; cancelAnimationFrame(frameId); snapSubs.length = evSubs.length = 0; },
    command(cmd) {
      if (ended || paused) return;
      sim.command(you, cmd);
      if (cmd.hand || cmd.sel || cmd.cycle || cmd.interact || cmd.assign || cmd.unbind || cmd.bind || cmd.trade || cmd.spend || cmd.drop || cmd.destroy || cmd.eat || cmd.craft || cmd.read) {
        emitSnap(); emitEvents(); // action commands answer immediately (§3.1)
      }
    },
    renderSnapshot(){
      if(!latest)return null;
      const elapsed=paused||ended?0:Math.max(0,(acc+performance.now()-last)/1000);
      return {...latest,you:{...latest.you,...sim.renderPose(you,elapsed)}};
    },
    onSnapshot(cb) { snapSubs.push(cb); emitSnap(); },
    onEvent(cb) {
      evSubs.push(cb);
      // Restoring a world emits no new-floor event. Deliver its saved layout so
      // the client can rebuild architecture and lights before the next frame.
      if (saveState?.world?.floor?.plan) cb({ t: "floorplan", plan: saveState.world.floor.plan });
      emitEvents();
    },
    save() { const s = sim.save(); persist(); return s; },
    setPaused(v) { if (paused === !!v) return; paused = !!v; if (paused) persist(); }, // freeze/unfreeze the sim
    get runOver() { return ended || sim.runOver; },
    get highscores() { return readJson(SCORE_KEY) ?? []; },
  };
}

export default createLocalAdapter;
