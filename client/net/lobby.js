// client/net/lobby.js — the title screen's party flow (owner 2026-10-05):
// Single player / Create party / Join party. One party per server: Create opens
// it, Join enters it, and the host's Start begins the run with whoever is in.
// After the server's "welcome", the open socket is handed to the remote adapter.

export const serverWsUrl = () => (location.protocol === "https:" ? "wss:" : "ws:") + "//" + location.host;
const tokenKey = () => "pinnacle-session:" + serverWsUrl(); // same key the remote adapter writes
export const savedToken = () => { try { return localStorage.getItem(tokenKey()); } catch { return null; } };

// GET /lobby → { phase: idle|lobby|running, members, passwordRequired, canRejoin, ... }
// Throws when the page isn't served by the game server (e.g. python http.server).
export async function lobbyStatus() {
  const t = savedToken();
  const res = await fetch("lobby" + (t ? "?token=" + encodeURIComponent(t) : ""), { cache: "no-store" });
  const j = res.ok ? await res.json().catch(() => null) : null;
  if (!j || !j.phase) throw new Error("no game server");
  return j;
}

// mode: "create" | "join" | "rejoin". Callbacks: onLobby(msg) while waiting,
// onWelcome(socket, welcome, url) once the run starts, onError(reason) on refusal/loss.
export function openParty({ mode, password, spec = {}, abandon = false, onLobby, onWelcome, onError }) {
  const url = serverWsUrl();
  const ws = new WebSocket(url);
  let done = false;
  const fail = (why) => { if (done) return; done = true; onError?.(why); try { ws.close(); } catch {} };
  ws.onopen = () => ws.send(JSON.stringify({ t: "hello", mode, password, token: savedToken(), abandon, ...spec }));
  ws.onmessage = (m) => {
    let j; try { j = JSON.parse(m.data); } catch { return; }
    if (j.t === "lobby") onLobby?.(j);
    else if (j.t === "reject") fail(j.why);
    else if (j.t === "welcome") {
      done = true;
      ws.onmessage = ws.onclose = ws.onerror = null; // the remote adapter takes the socket over
      onWelcome(ws, j, url);
    }
  };
  ws.onerror = () => fail("unreachable");
  ws.onclose = () => fail("closed");
  return {
    start() { if (ws.readyState === 1) ws.send(JSON.stringify({ t: "start" })); },
    leave() {
      done = true;
      try { if (ws.readyState === 1) ws.send(JSON.stringify({ t: "leave" })); } catch {}
      try { ws.close(); } catch {}
    },
  };
}

export const PARTY_MESSAGES = {
  noparty: "No party is open right now. Ask a friend to create one, or create your own.",
  runinprogress: "A run is already in progress on this server. You can join the next party.",
  partyopen: "A party is already open. Use Join party.",
  full: "That party is full.",
  badpass: "Wrong server password.",
  notinrun: "Your character isn't in the current run.",
  alreadyjoined: "You're already connected (another tab?).",
  runended: "That run just ended. Try again in a moment.",
  unreachable: "Can't reach the game server.",
  closed: "Lost the connection to the game server.",
  noserver: "Co-op needs the game server. Start it with <code>cd server &amp;&amp; node server.js</code>, then open the game from that server (e.g. http://localhost:7777/).",
};
