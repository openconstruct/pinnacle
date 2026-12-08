// server/server.js — the PINNACLE authoritative host (§16 + guide §3.6).
// ONE Node process on the VPS: serves the built client as static files AND the
// game WebSocket on the SAME port. Co-op only, 1–5 players, star topology,
// server-authoritative. Runs the exact same sim/ module as solo in-browser play.
//
// Deploy (spare VPS):
//   cd pinnacle/server && npm install
//   edit server.cfg (port / password / maxPlayers / seed / saveDir)
//   node server.js          (or: npm start)
//
// Config fields: host (localhost by default), port, password, maxPlayers,
// seed (0 = random per run), saveDir (run hibernation + graves + highscores).

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { createSim } from "../sim/sim.js";
import { BAL } from "../balance.js";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { staticHandler } from "./static.js";
import { newRunSeed } from "../sim/rng.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, ".."); // public assets are allowlisted by static.js
const cfgPath = path.resolve(__dirname, process.argv[2] ?? "server.cfg");
const cfg = Object.assign(
  { host: "127.0.0.1", port: 7777, password: "change-me", maxPlayers: 5, seed: 0, saveDir: "./data" },
  JSON.parse(fs.readFileSync(cfgPath, "utf8"))
);
fs.mkdirSync(path.resolve(__dirname, cfg.saveDir), { recursive: true });
const RUN_FILE = path.resolve(__dirname, cfg.saveDir, "run.json");
const GRAVE_FILE = path.resolve(__dirname, cfg.saveDir, "graves.json");
const SCORE_FILE = path.resolve(__dirname, cfg.saveDir, "highscores.json");
const readJsonSafe = (p, fb) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fb; } };
// write-then-rename: a crash mid-write can't leave a half file that later
// reads as "no save" and silently starts a new run (review 2026-10-05 #14)
const writeJsonAtomic = (p, v) => { const tmp = p + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(v)); fs.renameSync(tmp, p); };

if (!["127.0.0.1", "localhost", "::1"].includes(cfg.host) && (!cfg.password || cfg.password === "change-me")) {
  throw new Error("Set a private password before binding to a public host.");
}
cfg.maxPlayers = Math.min(BAL.coop.maxPlayers, Math.max(1, Number(cfg.maxPlayers) || BAL.coop.maxPlayers));
const serveStatic = staticHandler(ROOT);
// GET /lobby → party status for the title screen (no auth; reveals names only)
const server = http.createServer((req, res) => {
  if (req.method === "GET" && /^\/lobby(\?|$)/.test(req.url)) {
    const token = new URL(req.url, "http://x").searchParams.get("token");
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(statusFor(token)));
    return;
  }
  serveStatic(req, res);
});

// ---------- the run ----------
const gravestones = readJsonSafe(GRAVE_FILE, []);
const hibernated = fs.existsSync(RUN_FILE)
  ? readJsonSafe(RUN_FILE, null) : null;

let sim = createSim({
  seed: hibernated ? hibernated.world.seed : (cfg.seed || newRunSeed()),
  gravestones,
});
if (process.env.PINNACLE_TEST) globalThis.__pinnacleSim = () => sim; // test hook (regression scripts only)
if (hibernated) {
  sim.load(hibernated);
  // Remove the old bootstrap character when migrating a save without sessions.
  if (!hibernated.sessions) for (const p of sim._world.players.values()) if (p.ch.name === "host-run") sim.removePlayer(p.id);
}          // hibernate: resume the shared run (§16)

let runStarted = hibernated ? true : false;

const sessions = new Map(hibernated?.sessions ?? []);
const clients = new Map(); // ws -> { id, lastSeen }
const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
// Per-client snapshot: the discovered-cells map (the bulk of a snapshot) is
// only included when it changed since that client last got it (review P1).
const snapFor = (c) => {
  const s = sim.snapshot(c.id);
  if (!s) return s;
  const mapKey = s.floor + ":" + (s.map?.cells?.length ?? 0);
  if (c.mapKey === mapKey) delete s.map; else c.mapKey = mapKey;
  return s;
};
const broadcast = (msg) => { for (const ws of clients.keys()) send(ws, msg); };

// ---------- music: ONE song at a time, random order, server-synced ----------
// (owner 2026-10-05: "stream from the server so everyone is on the same part at
// the same time"). The server picks the track and broadcasts a startAt (server
// epoch); clients stream the track and seek to the elapsed position after loading.
// End reports include track identity so a stale report cannot skip the new song.
const MUSIC_DIR = path.resolve(ROOT, "audio/music");
const MUSIC_LEAD_MS = 4000;
const musicFiles = (() => {
  try {
    return fs.readdirSync(MUSIC_DIR).filter((f) => /\.(ogg|mp3|wav)$/i.test(f)).sort();
  } catch { return []; }
})();
try { // manifest for static serving / python http.server fallbacks
  fs.writeFileSync(path.join(MUSIC_DIR, "manifest.json"),
    JSON.stringify({ files: musicFiles }, null, 1));
} catch {}
const musicState = { file: null, startAt: 0, lastAdvance: 0 };
// shuffle-bag rotation (owner 2026-10-05: "keep from playing the same song over
// and over"): every track plays ONCE per cycle before any repeat. Random order
// inside the cycle (owner: "not particular order"), and a fresh cycle never
// opens with the song that just finished.
let musicBag = [];
const fillBag = () => {
  const pool = musicFiles.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  if (pool.length > 1 && pool[pool.length - 1] === musicState.file) {
    [pool[pool.length - 1], pool[0]] = [pool[0], pool[pool.length - 1]];
  }
  musicBag = pool;
};
const pickMusic = () => {
  if (!musicFiles.length) return null;
  if (!musicBag.length) fillBag();
  return musicBag.pop();
};
const startMusic = (file = null) => {
  musicState.file = file ?? pickMusic();
  if (!musicState.file) return;
  musicState.startAt = Date.now() + MUSIC_LEAD_MS;
  musicState.lastAdvance = Date.now();
  broadcast({ t: "music", file: musicState.file, startAt: musicState.startAt, now: Date.now() });
};
const advanceMusic = () => {
  if (Date.now() - musicState.lastAdvance < 3000) return; // debounce end reports
  startMusic();
};

// Monotonic accumulator: bounded catch-up, and no simulation while hibernating.
const DT_MS = 1000 / 60;
let lastStep = performance.now(), accumulator = 0;
setInterval(() => {
  const now = performance.now(), elapsed = now - lastStep;
  lastStep = now;
  if (!runStarted || sim.runOver || !clients.size) { accumulator = 0; return; }
  accumulator = Math.min(accumulator + elapsed, DT_MS * 6);
  try {
    while (accumulator >= DT_MS && !sim.runOver) {
      sim.tick(); accumulator -= DT_MS;
      for (const e of sim.drainEvents()) broadcast({ t: "event", e });
    }
  } catch (err) { accumulator = 0; reportError("tick", err); }
  if (sim.runOver) {
    for (const [ws,c] of clients) send(ws,{t:"snap",s:snapFor(c)});
  }
}, 8);
setInterval(() => {
  if (!runStarted || !clients.size) return;
  for (const [ws,c] of clients) send(ws,{t:"snap",s:snapFor(c)});
},500);
setInterval(() => {
  if (!runStarted || sim.runOver || !clients.size) return;
  const d = sim.motionSnapshot();
  if (d) broadcast({t:"delta",d});
},50);

// keepalive: drop silent clients after 15 s (guide §3.6)
setInterval(() => {
  const now = Date.now();
  for (const [ws, c] of clients) {
    if (now - c.lastSeen > 15000) { try { ws.close(); } catch {} }
  }
}, 5000);

// hibernate when the last client leaves; archive when the run ends (§16)
const persistRun = () => { if (runStarted && !sim.runOver) writeJsonAtomic(RUN_FILE, { ...sim.save(), sessions: [...sessions] }); };
// errors are logged (at most once a second per source) instead of killing the host
const lastReport = new Map();
function reportError(where, err) {
  const now = Date.now();
  if (now - (lastReport.get(where) ?? 0) < 1000) return;
  lastReport.set(where, now);
  console.error(`[${where}]`, err?.stack ?? err);
}
// autosave while anyone is playing — previously the run was only written when
// the last player left or on SIGINT/SIGTERM, so a crash lost the whole session
setInterval(() => { if (clients.size) try { persistRun(); } catch (err) { reportError("autosave", err); } }, 60_000);
process.on("uncaughtException", (err) => {
  console.error("[fatal]", err?.stack ?? err);
  try { persistRun(); } catch {}
  process.exit(1);
});
const archiveRun = () => {
  fs.rmSync(RUN_FILE, { force: true });
  writeJsonAtomic(GRAVE_FILE, sim.gravestones);
  const scores = readJsonSafe(SCORE_FILE, []);
  for (const h of sim.highscores()) scores.push(h);
  scores.sort((a, b) => b.xp - a.xp || b.floor - a.floor || b.level - a.level);
  writeJsonAtomic(SCORE_FILE, scores.slice(0, 20));
};

// ---------- party lobby (owner 2026-10-05) ----------
// One party per server. Create opens it (the creator is host), Join enters it,
// and the host's Start begins the run with exactly the members present at that
// moment. A run in progress can't be joined — only your own character can
// reconnect (mode "rejoin" + token). Default localhost + "change-me" needs no
// password; anything else does.
const passwordRequired = !(["127.0.0.1", "localhost", "::1"].includes(cfg.host) && cfg.password === "change-me");
let lobby = null; // { members: [{ ws, spec }] } — members[0] is the host
const inLobby = (ws) => !!lobby?.members.some((m) => m.ws === ws);
const lobbyView = () => (lobby?.members ?? []).map((m, i) => ({ name: m.spec.name, race: m.spec.race, color: m.spec.color, host: i === 0 }));
function sendLobby() {
  lobby?.members.forEach((m, i) => send(m.ws, { t: "lobby", members: lobbyView(), you: i, host: i === 0, max: cfg.maxPlayers }));
}
function leaveLobby(ws) {
  if (!inLobby(ws)) return;
  lobby.members = lobby.members.filter((m) => m.ws !== ws); // host leaving promotes the next member
  if (!lobby.members.length) lobby = null; else sendLobby();
}
const phase = () => (lobby ? "lobby" : runStarted && !sim.runOver ? "running" : "idle");
function statusFor(token) {
  const id = token ? sessions.get(token) : null;
  return {
    phase: phase(), passwordRequired, maxPlayers: cfg.maxPlayers, members: lobbyView(),
    players: runStarted ? sim._world.players.size : 0, online: clients.size,
    canRejoin: !!(id && phase() === "running" && sim._world.players.has(id) && ![...clients.values()].some((c) => c.id === id)),
  };
}
function freshSim() {
  sim = createSim({ seed: cfg.seed || newRunSeed(), gravestones: sim.gravestones });
  runStarted = false; archived = false; sessions.clear();
}
const specOf = (msg) => ({
  race: ["dwarf", "elf", "human"].includes(msg.race) ? msg.race : "elf",
  name: typeof msg.name === "string" && msg.name.trim() ? msg.name.trim().slice(0, 16) : "Wanderer",
  spend: msg.spend && typeof msg.spend === "object" ? msg.spend : {},
  color: Number.isInteger(msg.color) ? msg.color & 0xffffff : null,
  difficulty: Number.isInteger(msg.difficulty) ? Math.max(1, Math.min(10, msg.difficulty)) : 5, // only the host's is used
});
// a player enters the running world: welcome + current song
function admit(ws, id, token) {
  clients.set(ws, { id, lastSeen: Date.now(), inputs: 0, inputWindow: Date.now(), mapKey: null });
  send(ws, { t: "welcome", you: id, token, snap: sim.snapshot(id), plan: sim._world.floor.plan });
  if (musicState.file && Date.now() - musicState.startAt < 3600_000) {
    send(ws, { t: "music", file: musicState.file, startAt: musicState.startAt, now: Date.now() });
  } else startMusic();
}
function startParty() {
  const members = lobby.members.filter((m) => m.ws.readyState === 1);
  lobby = null;
  if (!members.length) return;
  if (runStarted) freshSim();
  members.forEach((m, i) => { m.id = i === 0 ? sim.start(m.spec) : sim.addPlayer(m.spec); });
  runStarted = true;
  for (const m of members) { const token = randomUUID(); sessions.set(token, m.id); admit(m.ws, m.id, token); }
  for (const e of sim.drainEvents()) if (!["floorplan", "newfloor"].includes(e.t)) broadcast({ t: "event", e });
  persistRun();
}

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server, maxPayload: 16384 });

wss.on("connection", (ws) => {
  ws.on("message", (buf) => { try { onMessage(ws, buf); } catch (err) { reportError("message", err); } });
  const onMessage = (ws, buf) => {
    let msg; try { msg = JSON.parse(buf); } catch { return; }
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
    const c = clients.get(ws);

    if (msg.t === "hello") {
      if (c || inLobby(ws)) return send(ws, { t: "reject", why: "alreadyjoined" });
      if (passwordRequired && msg.password !== cfg.password) return send(ws, { t: "reject", why: "badpass" });
      if (sim.runOver) { // a finished run: archive it and reset before anything else
        if (clients.size) return send(ws, { t: "reject", why: "runended" });
        if (!archived) { archived = true; archiveRun(); }
        freshSim();
      }
      const spec = specOf(msg);
      if (msg.mode === "rejoin") { // reconnect YOUR character to a run in progress
        let id = typeof msg.token === "string" ? sessions.get(msg.token) : null;
        if (!runStarted || !sim._world.players.has(id)) id = null;
        // Legacy saves have no reconnect token: permit their first claim by name/race.
        if (!id && runStarted) for (const p of sim._world.players.values()) {
          if (![...sessions.values()].includes(p.id) && p.ch.name === spec.name && p.ch.race === spec.race) { id = p.id; break; }
        }
        if (!id) return send(ws, { t: "reject", why: "notinrun" });
        if ([...clients.values()].some((x) => x.id === id)) return send(ws, { t: "reject", why: "alreadyjoined" });
        const token = sessions.get(msg.token) === id ? msg.token : randomUUID();
        sessions.set(token, id);
        admit(ws, id, token);
        return;
      }
      if (msg.mode === "create") {
        if (lobby) return send(ws, { t: "reject", why: "partyopen" });
        if (runStarted) {
          if (clients.size) return send(ws, { t: "reject", why: "runinprogress" });
          if (!msg.abandon) return send(ws, { t: "reject", why: "savedrun" });
          fs.rmSync(RUN_FILE, { force: true }); // owner chose a new party over the saved run
          freshSim();
        }
        lobby = { members: [{ ws, spec }] };
        sendLobby();
        return;
      }
      if (msg.mode === "join") {
        if (!lobby) return send(ws, { t: "reject", why: runStarted ? "runinprogress" : "noparty" });
        if (lobby.members.length >= cfg.maxPlayers) return send(ws, { t: "reject", why: "full" });
        lobby.members.push({ ws, spec });
        sendLobby();
        return;
      }
      return send(ws, { t: "reject", why: "badmode" });
    }
    if (msg.t === "start") { // host only: the run begins with whoever is in the party now
      if (lobby && lobby.members[0].ws === ws) startParty();
      return;
    }
    if (msg.t === "leave") { leaveLobby(ws); try { ws.close(); } catch {} return; }
    if (!c) return;
    c.lastSeen = Date.now();

    if (msg.t === "input") {
      if (Date.now()-c.inputWindow >= 1000) { c.inputs=0; c.inputWindow=Date.now(); }
      if (++c.inputs <= 120) {
        const cmd = msg.cmd ?? {};
        sim.command(c.id, cmd);
        if (cmd.hand || cmd.interact || cmd.assign || cmd.unbind || cmd.bind || cmd.trade || cmd.spend || cmd.drop || cmd.destroy || cmd.eat || cmd.craft || cmd.read || cmd.sel || cmd.cycle) {
          // answer the acting player at once; everyone else catches up on the
          // 20 Hz deltas + 500 ms snapshots (was: a full snapshot to EVERY client
          // per click — up to 120 × players per second from one clicker)
          send(ws, {t:"snap",s:snapFor(c)});
          for (const e of sim.drainEvents()) broadcast({t:"event",e});
        }
      }
    }
    else if (msg.t === "ping") send(ws, { t: "pong" });
    else if (msg.t === "musicEnd" && msg.file === musicState.file && msg.startAt === musicState.startAt) advanceMusic(); // synced clients report ~simultaneously
  };

  ws.on("close", () => {
    leaveLobby(ws);
    const c = clients.get(ws);
    if (!c) return;
    sim.command(c.id,{move:[0,0,0],block:false});
    clients.delete(ws);
    // Friendly co-op: a disconnecting player's character idles in place (no auto-kill).
    if (clients.size === 0) { persistRun(); } // hibernate (§16)
  });

  ws.on("error", () => {});
});

// run-over watcher
setInterval(() => {
  if (runStarted && sim.runOver && !archived) {
    archived = true;
    archiveRun();
    broadcast({ t: "bye", why: "runended" });
    for (const ws of clients.keys()) try { ws.close(); } catch {}
  }
}, 1000);
let archived = false;

for (const signal of ["SIGINT","SIGTERM"]) process.on(signal, () => { if (sim.runOver && !archived) archiveRun(); else persistRun(); process.exit(0); });
server.listen(cfg.port, cfg.host, () => {
  console.log(`PINNACLE server on ${cfg.host}:${cfg.port} — static + game, one port.`);
  console.log(`players ≤ ${cfg.maxPlayers}; hibernated run: ${!!hibernated}; saveDir: ${cfg.saveDir}`);
});
