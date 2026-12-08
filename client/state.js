// client/state.js — snapshot store: latest sim snapshot per viewer, floorplan cache,
// event log ring buffer, command sequence counter. The client NEVER derives gameplay
// numbers from this — it only renders what the sim sent (guide PART 1: no game math).

export class GameState {
  constructor() {
    this.snap = null;        // latest full snapshot (§3.4)
    this.plan = null;        // latest floorplan (§3.3), from the floorplan event
    this.floor = 1;
    this.events = [];        // drained sim events, newest last (cap 200)
    this.log = [];           // human log lines for the HUD (cap 8 shown)
    this.mapOpen = false;
    this.trader = null;      // active trade offer state
    this.dead = null;        // death info {cause} once runOver
    this.graveSeen = null;
  }

  applySnapshot(s) { this.snap = s; if (s && s.floor) this.floor = s.floor; }

  applyEvent(e) {
    this.events.push(e);
    if (this.events.length > 200) this.events.shift();
    switch (e.t) {
      case "floorplan": this.plan = e.plan; break;
      case "newfloor": this.floor = e.floor; break;
      case "log": this.pushLog(e.msg); break;
      case "kill": this.pushLog(`Slain ${String(e.foeId ?? "?").replace(/_/g, " ")} (+${e.xp} XP)`); break;
      case "levelup": this.pushLog(`LEVEL ${e.level}!`); break;
      case "floorclear": this.pushLog(`Floor cleared! Bonus +${e.bonus} XP (${e.pct}%)`); break;
      case "death": this.dead = { cause: e.cause, by: e.by ?? null }; break;
      case "resurrect": this.dead = null; this.pushLog(e.auto ? "The stairs pull you up — barely alive." : "Raised! Half a life given."); break;
      case "grave": this.pushLog(`Here lies ${e.name}. You are not the first.`); break;
      case "trade": this.trader = e; break;
      default: break;
    }
  }

  pushLog(msg) {
    this.log.push({ msg, born: performance.now() });
    if (this.log.length > 40) this.log.shift();
  }

  get you() { return this.snap ? this.snap.you : null; }
  get alive() { return !!(this.you && this.you.state === "alive"); }
}

export default GameState;
