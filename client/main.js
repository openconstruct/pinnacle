// client/main.js — boot, screens, game loop.
// Solo default: the REAL in-browser LocalSim via client/net/adapter.js (?mock=1 for MockSim).
// Contract: PART 3 (command §3.2, snapshots §3.4, events §3.5). No game math here.
//
// FIXED 2026-10-04 (owner playtest: "the mouse is inverted and WASD all go in
// the wrong directions"): the camera was rendering the X-mirror of the sim's
// facing vector (sin yaw, cos yaw) — rotation.y is now yaw + PI, so view,
// movement and attacks all agree. Fullscreen (F) replaces the letterbox
// (owner ruling); human race added to creation (owner request).

import * as THREE from "three";
import { Input, DEFAULT_BINDS, BIND_LABELS, keyName } from "./input/input.js";
import { GameState } from "./state.js";
import { createAdapter } from "./net/adapter.js";
import { createRemoteAdapter } from "./net/remoteadapter.js";
import { lobbyStatus, openParty, PARTY_MESSAGES } from "./net/lobby.js";
import { setupEnvironment } from "./render/environment.js";
import { WorldRenderer } from "./render/world.js";
import { EntityRenderer } from "./render/entities.js";
import { Viewmodel } from "./render/viewmodel.js";
import { CombatFeedback } from "./render/combat-feedback.js";
import { FX } from "./render/fx.js";
import { HUD } from "./ui/hud.js";
import { Panels } from "./ui/panels.js";
import { Post } from "./render/post.js";
import { Audio } from "./audio/audio.js";
import { MusicPlayer } from "./audio/music.js";
import { setMaxAnisotropy } from "./render/assets.js";
import { BAL } from "../balance.js";

const canvas = document.getElementById("game");
const $ = (id) => document.getElementById(id);
const ui = {
  debug: $("debug"), log: $("log"), toast: $("toast"),
  hpfill: $("hpfill"), mpfill: $("mpfill"),
  xpfill: $("xpfill"), compass: $("compass"), buffs: $("buffs"), floorlv: $("floorlv"),
  barL: $("barL"), barR: $("barR"), map: $("map"), mapcanvas: $("mapcanvas"), stairtracker: $("stairtracker"),
  title: $("title"), creation: $("creation"), death: $("death"),
  panelScreen: $("panelScreen"), panel: $("panel"),
  floaters: $("floaters"), lockhint: $("lockhint"), pause: $("pausemenu"), lobby: $("lobby"),
};

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setSize(1280, 720, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy()); // crisp textures at grazing angles
const scene = new THREE.Scene();
const reflectionTarget = setupEnvironment(renderer, scene);
scene.background = new THREE.Color(0x0a0a0c);
scene.fog = new THREE.FogExp2(0x0a0a0c, 0.02);
const camera = new THREE.PerspectiveCamera(75, 1280 / 720, 0.05, 200);
// P3: the world builds from the floorplan event; this gray slab is only the
// pre-first-floorplan fallback (replaced within a frame of run start).
const world3d = new WorldRenderer(scene);
const entities = new EntityRenderer(scene);
const viewmodel = new Viewmodel(camera, scene); // owns hands + the light-orb below them
const fx = new FX(scene);
const lastGesture = { L: "—", R: "—" }; // P4 accept: swing debug readout
// same mapping as BAL.gesture.weaponSwing — a plain object, no game math
const WEAPON_SWING = BAL.gesture.weaponSwing;
function swingFor(slot) {
  if (!slot) return "chop";
  if (slot.kind === "spell") return "cast";
  if (slot.kind === "weapon") return WEAPON_SWING[slot.type] ?? BAL.gesture.defaultSwing;
  if (slot.kind === "shield") return "chop";
  if (slot.kind === "wand") return "thrust";
  return "chop"; // scroll/consumable animations
}
// P5: HUD + panels own all DOM below the canvas (main.js keeps screens/boot/loop)
const hud = new HUD(ui, { onSelect: (hand, slot) => adapter?.command({ sel: { [hand]: slot } }),
  onUnbind: (hand, slot) => adapter?.command({ unbind: { hand, slot } }),
  onCycle:(hand,event)=>{if(!activeScreen())input.scrollBars(event,hand);} });
const panels = new Panels(ui, (cmd) => adapter?.command(cmd));
// P6: post pipeline (bloom + FXAA, plain-render fallback). P7: synth audio, zero assets.
const post = new Post(renderer, scene, camera);
const audio = new Audio();
const music = new MusicPlayer(); // streamed score (audio/music/*.ogg)
{
  const g = new THREE.Mesh(
    new THREE.BoxGeometry(34, 0.2, 26),
    new THREE.MeshStandardMaterial({ color: 0x8a8578 }));
  g.position.set(17, -0.1, 13); g.name = "fallback-slab"; scene.add(g);
}
const eyeTarget = new THREE.Vector3(17, 1.7, 22);
let eyeHeight=1.7;

// ---------- fullscreen + resize (owner ruling 2026-10-04: F toggles, no letterbox) ----------
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.();
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); // canvas CSS is 100%/100% of #frame
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  post.setSize(w, h); // FXAA resolution follows the real pixel size
}
window.addEventListener("resize", resize);
window.addEventListener("fullscreenchange", resize);

function readStored(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

// ---------- options (P8 fields live here from the start) ----------
const options = Object.assign(
  { sensitivity: 0.0023, invertY: false, muted: false, fov: 75, damageNumbers: true, shake: true,
    color: null, keys: {},
    volume: { master: 0.5, sfx: 1, music: 0.55 } },
  readStored("pinnacle-options", {}));
options.volume = Object.assign({ master: 0.5, sfx: 1, music: 0.55 }, options.volume ?? {});
const feedback = new CombatFeedback($("combatFeedback"), () => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
const saveOptions = () => { try { localStorage.setItem("pinnacle-options", JSON.stringify(options)); } catch {} };

// ---------- screens ----------
const Screens = {
  show(name) {
    for (const s of [ui.title, ui.creation, ui.death, ui.panelScreen, ui.pause, ui.lobby]) s.classList.add("hidden");
    if (name) {
      const screen = name === "pause" ? ui.pause : $(name);
      screen?.classList.remove("hidden");
      if (screen) screen.scrollTop = 0;
    }
  },
  panel(html) { ui.panel.innerHTML = html; this.show("panelScreen"); },
};

// ---------- in-game pause menu (owner 2026-10-05: "Esc brings up a menu but
// there's no way to make it go; in game it should close") ----------
// Esc / pointer-lock loss opens it; Esc or Resume closes it; solo RUNS are
// actually paused (no ticking monsters behind the menu). Options-from-pause
// returns here instead of dumping the run to the title screen.
let pauseOpen = false;
let optionsFromPause = false;
function openPause() {
  if (pauseOpen || activeScreen() !== null || !adapter || !state?.snap) return;
  if (state.snap.runOver || state.dead) return;
  pauseOpen = true;
  Screens.show("pause");
  adapter?.setPaused?.(true);
  updateLockHint();
}
function closePause() {
  if (!pauseOpen) return;
  pauseOpen = false;
  Screens.show(null);
  adapter?.setPaused?.(false);
  updateLockHint();
}

// Creation: base 9, spend 6 points, cap 12 before racial modifiers.
const creation = { race: "dwarf", name: "", spend: { str: 0, con: 0, agi: 0, int: 0, kno: 0, vit: 0 } };
const RACIAL = {
  dwarf: { str: 3, vit: 1, kno: 1, con: -3, int: -1, agi: -1 },
  elf: { con: 3, agi: 1, int: 1, str: -3, vit: -1, kno: -1 },
  human: {}, // owner ruling: flat 9 in everything — no racial modifiers
};
const DEFAULT_NAME = { dwarf: "Urist", elf: "Ael", human: "Theron" };
// orb palette: 24 bright colors, title screen (owner 2026-10-06)
const ORB_COLORS = [
  0xff3b30, 0xff5c8a, 0xff2e88, 0xc724b1, 0x9d4edd, 0x5e5cff,
  0x0a84ff, 0x00b8ff, 0x00e5ff, 0x00e5a0, 0x00c853, 0x4cd964,
  0xb6ff5c, 0xffee58, 0xffcc00, 0xff9500, 0xff9a4a, 0xff6a29,
  0x8fd6b4, 0x7dffce, 0x7ac1ff, 0xb48cff, 0xffe9a8, 0xffffff,
];
const hexCss = (h) => "#" + h.toString(16).padStart(6, "0");
// Title screen: the color lives in a box opened by "Set color" (owner 2026-10-05),
// not on the menu itself. Picking a color applies it and closes the box.
function setColorBox(open) {
  $("colorBox").classList.toggle("hidden", !open);
  if (open) renderColorRow();
  menuFocus = 0; applyMenuFocus();
}
function renderColorDot() {
  $("colorDot").style.background = options.color == null ? "#fff" : hexCss(options.color);
}
function renderColorRow() {
  const row = $("colorRow");
  if (!row) return;
  row.innerHTML = "";
  for (const c of ORB_COLORS) {
    const b = document.createElement("button");
    b.className = "swatch" + (options.color === c ? " sel" : "");
    b.style.background = hexCss(c);
    b.style.color = hexCss(c);
    b.title = hexCss(c);
    b.addEventListener("click", () => {
      options.color = c;
      saveOptions();
      viewmodel.setOrbColor(c);
      renderColorDot();
      setColorBox(false);
    });
    row.appendChild(b);
  }
}
// random hero names (owner request): syllable-built, single word, ≤16 chars
const NAME_A = ["Ae", "Bel", "Cor", "Dar", "El", "Fal", "Gar", "Hal", "Is", "Kel", "Lor", "Mor", "Nym", "Or", "Per", "Rav", "Sar", "Ther", "Ul", "Vey", "Yar", "Zel", "Bran", "Ced", "Dun"];
const NAME_B = ["a", "e", "i", "o", "u", "ae", "ia"];
const NAME_C = ["dor", "mir", "thas", "gar", "len", "ric", "mon", "wyn", "fell", "grim", "holt", "bryn", "ston", "wick", "nor", "dan", "las", "bel", "thor"];
function randomName() {
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const n = Math.random() < 0.6 ? pick(NAME_A) + pick(NAME_C) : pick(NAME_A) + pick(NAME_B) + pick(NAME_C);
  return n.slice(0, 16);
}
function fillName() {
  const el = $("heroName");
  if (!el.value) el.value = randomName();
}
$("btnName").addEventListener("click", () => { $("heroName").value = randomName(); });
function renderSpend() {
  const el = $("attrSpend");
  const spent = Object.values(creation.spend).reduce((a, b) => a + b, 0);
  const left = BAL.attrs.spend - spent;
  el.innerHTML = `<span class="points-left">Attribute points remaining: <b style="color:var(--gold)">${left}</b></span>` +
    ["str", "con", "agi", "int", "kno", "vit"].map((k) => {
      const total = BAL.attrs.base + creation.spend[k] + (RACIAL[creation.race][k] ?? 0);
      return `<span class="attr-stat"><span class="attr-label">${k.toUpperCase()}</span><b class="attr-value">${total}</b>` +
        `<button aria-label="Increase ${k.toUpperCase()}" data-k="${k}" data-d="1" ${left <= 0 || BAL.attrs.base + creation.spend[k] >= BAL.attrs.spendCap ? "disabled" : ""}>+</button>` +
        `<button aria-label="Decrease ${k.toUpperCase()}" data-k="${k}" data-d="-1" ${creation.spend[k] <= 0 ? "disabled" : ""}>−</button></span>`;
    }).join(" ");
  el.querySelectorAll("button").forEach((b) => b.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const k = b.dataset.k, d = Number(b.dataset.d);
    const spentNow = Object.values(creation.spend).reduce((a, x) => a + x, 0);
    if (d > 0 && (spentNow >= BAL.attrs.spend || BAL.attrs.base + creation.spend[k] >= BAL.attrs.spendCap)) return;
    if (d < 0 && creation.spend[k] <= 0) return;
    creation.spend[k] += d;
    renderSpend();
  }));
}
function pickRace(race) {
  creation.race = race;
  for (const r of ["Dwarf", "Elf", "Human"]) {
    const selected = r.toLowerCase() === race;
    $("card" + r).classList.toggle("sel", selected);
    $("card" + r).setAttribute("aria-pressed", String(selected));
  }
  renderSpend();
}
$("cardDwarf").addEventListener("click", () => pickRace("dwarf"));
$("cardElf").addEventListener("click", () => pickRace("elf"));
$("cardHuman").addEventListener("click", () => pickRace("human"));
$("cardDwarf").classList.add("sel");
for (const race of ["Dwarf", "Elf", "Human"]) {
  $("card" + race).addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickRace(race.toLowerCase()); }
  });
}
window.addEventListener("keydown", e => {
  if (e.code === "F3") { e.preventDefault(); document.body.classList.toggle("show-debug"); }
});

// ---------- game session ----------
// Input exists from boot so the controller can drive menus, not just in-run play.
const input = new Input(canvas);
input.setBindings(options.keys);
let state = null, adapter = null;
let sessionVersion = 0, lastRunRemote = false;
const isMock = new URLSearchParams(location.search).get("mock") === "1";
let yaw = 0, pitch = 0, lastSnapAt = 0, fpsAcc = 0, fpsN = 0, fps = 0, fpsT = 0;
let seq = 0;

// prebuilt: an adapter that is already joined (co-op party handed over by the lobby)
async function startRun(spec, save, prebuilt = null) {
  const session = ++sessionVersion;
  adapter?.close?.();
  feedback.reset();
  music.stop();
  entities.clear();
  world3d.clear();
  pauseOpen = false; optionsFromPause = false;
  Screens.show(null);
  $("heroName").blur(); // typing must not leak into game keys
  audio.ensure();
  audio.setMuted(options.muted);
  audio.setVolumes(options.volume);
  music.attach(audio.ctx, audio.musicBus);
  music.onEnded = (file, startAt) => {
    if (adapter?.mode === "remote") adapter.reportMusicEnd?.(file, startAt); // server picks the next song
    else music.playLocal(1200); // solo: own random order (owner: "not particular order")
  };
  state = new GameState();
  const created = prebuilt ?? await createAdapter(spec, save || null);
  lastRunRemote = created.mode === "remote";
  if (session !== sessionVersion) { created.close?.(); return; }
  adapter = created;
  let firstSnapshot = true;
  // music: MP is server-synced (same part at the same time); solo rolls locally
  if (adapter.mode === "remote") {
    adapter.onMusic?.((m) => music.playFile(m.file, (m.startAt ?? 0) - (m.now ?? Date.now()), m.startAt));
  } else {
    music.loadManifest().then(() => { if (session === sessionVersion && adapter.mode !== "remote" && !music.playing) music.playLocal(1500); });
  }
  adapter.onSnapshot((s) => {
    const previousFloor=state.snap?.floor;
    state.applySnapshot(s);
    lastSnapAt = performance.now();
    if (s.you && (firstSnapshot || previousFloor!==s.floor)) { yaw = s.you.yaw; pitch = s.you.pitch; firstSnapshot = false; }
    if (s.you?.state === "alive") state.deadShown = false; // revive/new run: death may show again
    hud.update(s, state);
    world3d.syncDoors?.(s.doors); // sim-owned door open/closed state (optional: survive stale cache)
    checkDeath(s);
    // Inventory/learned spells follow the fresh snapshot. Panels retain their
    // existing buttons when the markup is unchanged, so updates keep clicks.
    if(panels.open==='inv'||panels.open==='book')panels.render(s,state);
  });
  adapter.onEvent((e) => {
    if (e.playerId != null && e.playerId !== adapter.localId && e.t !== "fx") return;
    if (e.t === "netstate") { $("netbanner").classList.toggle("hidden", e.state !== "lost"); if (e.state === "back") hud.toast("Reconnected", 1800); }
    if (e.t === "connectionerror") { Screens.panel(`<h3>Unable to join</h3><p>${escapeHtml(e.msg)}</p>`); music.stop(); }
    state.applyEvent(e);
    if (e.t === "resurrect") { state.deadShown = false; if (!ui.death.classList.contains("hidden")) Screens.show(null); }
    if (e.t === "floorplan") onFloorplan(e.plan);
    feedback.event(e, adapter.localId, state.snap?.you, options.shake !== false);
    audio.event(e, state.snap); // P7: sim event → synth sound
    if (e.t === "bagwarn") hud.toast(e.used >= e.size ? `Bag full (${e.used}/${e.size})` : `Bag almost full (${e.used}/${e.size})`, 2400);
    if (e.t === "bagfull") hud.toast(`Bag full — drop or destroy something (I)`, 2600);
    if (e.t === "floorsummary") showFloorSummary(e);
    if (e.t === "levelup") hud.toast(panels.levelUpToast(e, state.snap?.you));
    if (e.t === "crafted") { hud.toast("Crafted a dungeon ration", 2200); panels.selItem = e.itemId; panels._renderedHTML = null; if (state.snap) panels.render(state.snap, state); }
    if (e.t === "floorclear") hud.toast(`Floor cleared! +${e.bonus} XP`);
    if (e.t === "trade") { panels.showTrade(e); panels.render(state.snap, state); document.exitPointerLock?.(); }
    if (e.t === "grave") hud.toast(`Here lies ${escapeHtml(e.name)}. You are not the first.`, 4000); // co-op names are other players' input
    if ((e.t === "loot" || e.t === "levelup") && panels.open) panels.render(state.snap, state);
    if (e.t === "fx" || e.t === "kill" || e.t === "hit") fx.event(e, state.snap);
    if ((e.t === "hit" || e.t === "kill") && options.damageNumbers) {
      // numbers float over the foe that was hit (events carry pos); the old
      // crosshair placement showed every co-op partner's hits in front of you
      let at = e.pos;
      if (!at) {
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const p = camera.position.clone().addScaledVector(fwd, 2.2);
        at = [p.x, p.y, p.z];
      }
      fx.floater((e.t === "kill" ? "+" + (e.xp ?? 0) + "XP" : e.amount), at, camera);
    }
    renderLog();
  });
  input.sensitivity = options.sensitivity; input.invertY = options.invertY;
  resize();
  // NOTE: no auto pointer-lock here. startRun resolves after async adapter setup
  // (user gesture expired), and locking from a menu click is exactly what showed
  // the browser's "taken control" warning with a dead cursor. The lockhint
  // overlay prompts one canvas click to capture (input.js mouseDown handles it).
}

function onFloorplan(plan) {
  // P3: build the real level from the sim's floorplan (§3.3).
  entities.clear();
  fx.clear();
  world3d.setFloorplan(plan);
  entities.setOccluders(plan);
  post.setTheme(plan.theme); // P6: per-theme fog wash
  audio.setDepth(state.floor); // P7: ship hum above floor 20
  const old = scene.getObjectByName("fallback-slab");
  if (old) { scene.remove(old); old.geometry.dispose(); old.material.dispose(); }
  eyeTarget.set(plan.spawn[0] + 0.5, 1.7, plan.spawn[1] + 0.5);
  eyeHeight=1.7;
  state.pushLog(`Floor ${state.floor} — ${plan.rooms.length} rooms, ${plan.doors.length} doors${plan.theme ? `, ${plan.theme} theme` : ""}.`);
  renderLog();
}

// ---------- HUD basics (P5: hud.js owns orbs/bars/compass/buffs; panels.js owns menus) ----------
function checkDeath(s) {
  const y = s.you;
  if (!y) return;
  if (s.runOver && y.state !== "alive" && !state.dead) state.dead = { cause: "the Tower", by: y.killedBy ?? null };
  if (state.dead || (s.runOver && y.state === "dead")) showDeath(s);
}

function renderLog() {
  ui.log.innerHTML = state.log.slice(-8).map((l) => `<div>${escapeHtml(l.msg)}</div>`).join("");
}

let floorSumTimer = 0;
function showFloorSummary(e) {
  const el = $("floorsum"); if (!el) return;
  const t = `${Math.floor(e.secs / 60)}:${String(e.secs % 60).padStart(2, "0")}`;
  const esc = (x) => String(x).replace(/[<>&]/g, "");
  el.innerHTML = `<b>Floor ${e.floor} — ${t}</b><table><tr><td></td><td>kills</td><td>dealt</td><td>taken</td></tr>` +
    e.rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.kills}</td><td>${Math.round(r.dealt)}</td><td>${Math.round(r.taken)}</td></tr>`).join("") + "</table>";
  el.classList.remove("hidden");
  clearTimeout(floorSumTimer); floorSumTimer = setTimeout(() => el.classList.add("hidden"), 9000);
}

// ---------- per-frame command emission (§3.2) ----------
function buildCommand(dt) {
  const look = input.takeLook(dt);
  if(!activeScreen()&&!panels.open){yaw -= look.dx; pitch -= look.dy;}
  pitch = Math.max(-1.45, Math.min(1.45, pitch)); // look clamps pitch (P1 accept)
  const [mx, mz] = input.moveIntent();
  const cmd = { seq: ++seq, move: [mx, 0, mz], look: { yaw, pitch } };
  cmd.crouch = input.crouchToggleHeld(); // always sent: the sim stores the last value
  // ONE attack per weapon (owner): every click fires the weapon's own swing —
  // input.js no longer classifies flicks. The weapon determines the animation
  // on both sides: swingFor() picks it locally, and the sim ignores g anyway.
  const cycles=input.takeCycles();
  if(cycles.L||cycles.R)cmd.cycle=cycles;
  const gestures = input.takeGestures();
  const hand = {};
  for (const g of gestures) {
    const bar=state.snap?.you?.bars?.[g.hand];
    const active=bar?.length?((cycles[g.hand]??0)%bar.length+bar.length)%bar.length:0;
    const slot = bar?.[active];
    const sw = swingFor(slot);
    hand[g.hand] = { a: "attack", g: sw };
    lastGesture[g.hand] = sw; // debug readout = the swing you actually threw
    if (sw === "cast") viewmodel.castFlash(g.hand,slot?.school); // no swing anim — wisp flash
    else viewmodel.swing(g.hand, sw); // immediate viewmodel feedback (P4)
  }
  // held block on RMB with shield: sim resolves; client just forwards pose
  cmd.block = !!input.buttons.R;
  if (Object.keys(hand).length) cmd.hand = hand;
  const flags = input.takeFlags();
  if (flags.escape) {
    if (panels.open) panels.close();        // Esc closes inventory/sheet/trade first
    else if (pauseOpen) closePause();
    else openPause();
  }
  if (flags.jump) cmd.jump = true; // edge only: held Space re-applied velocity every tick
  if (flags.interact) cmd.interact = true;
  if (flags.fullscreen) toggleFullscreen();
  if (flags.map) { state.mapOpen = !state.mapOpen; ui.map.style.display = state.mapOpen ? "block" : "none"; }
  if (flags.inv) { panels.toggle("inv", state.snap, state); if (panels.open) document.exitPointerLock?.(); }
  if (flags.sheet) { panels.toggle("sheet", state.snap, state); if (panels.open) document.exitPointerLock?.(); }
  // Tab toggles the spellbook like I/C (review #13): binding needs a cursor, and
  // the old hold-Tab overlay kept the pointer locked while it was open
  if (flags.spellbook) { panels.toggle("book", state.snap, state); if (panels.open) document.exitPointerLock?.(); }
  if (flags.mute) { options.muted = !options.muted; saveOptions(); audio.setMuted(options.muted); }
  return { cmd, flags };
}

// ---------- controller menu navigation (d-pad + A confirm / B back) ----------
let menuFocus = 0, lastScreen = null, padNav = false; // focus ring only while a pad/keys drive the menu
window.addEventListener("mousemove", () => { if (padNav) { padNav = false; applyMenuFocus(); } });
function activeScreen() {
  return [ui.title, ui.creation, ui.death, ui.panelScreen, ui.pause, ui.lobby]
    .find((s) => !s.classList.contains("hidden")) ?? null;
}
function focusables() {
  const s = activeScreen();
  if (!s) return [];
  const box = $("colorBox");
  const scope = s === ui.title && !box.classList.contains("hidden") ? box : s; // color box: focus stays inside
  return [...scope.querySelectorAll("button, .racecard")].filter((el) => el.offsetParent !== null);
}
function applyMenuFocus() {
  const items = focusables();
  items.forEach((el, i) => el.classList.toggle("focused", padNav && i === menuFocus));
  if (padNav && items[menuFocus]?.scrollIntoView) items[menuFocus].scrollIntoView({ block: "nearest" });
}
function handleMenu() {
  const s = activeScreen();
  if (s !== lastScreen) { lastScreen = s; menuFocus = 0; applyMenuFocus(); }
  const items = focusables();
  const m = input.takeMenu();
  if (!items.length) return;
  if (menuFocus >= items.length) menuFocus = 0;
  if (m.up || m.left || m.down || m.right || m.activate) padNav = true;
  if (m.up || m.left) { menuFocus = (menuFocus - 1 + items.length) % items.length; applyMenuFocus(); }
  if (m.down || m.right) { menuFocus = (menuFocus + 1) % items.length; applyMenuFocus(); }
  if (m.activate) { const el = items[menuFocus]; menuFocus = 0; el.click(); applyMenuFocus(); }
  if (m.back && pauseOpen && s === ui.pause) { closePause(); return; }
  if (m.back && s === ui.lobby) { leaveParty(); return; }
  if (m.back && s === ui.title && !$("colorBox").classList.contains("hidden")) { setColorBox(false); return; }
  if (m.back && (!ui.creation.classList.contains("hidden") || !ui.panelScreen.classList.contains("hidden"))) {
    if (pauseOpen) { optionsFromPause = false; Screens.show("pause"); }
    else Screens.show("title"); menuFocus = 0; applyMenuFocus();
  }
}

// lock hint: shown in-run when the pointer is free (menus up → hidden, since
// the cursor is needed there). Click-through (CSS pointer-events:none) so the
// click lands on the canvas and captures.
let lockHintShown = null;
function updateLockHint() {
  if (!ui.lockhint) return;
  const screenUp = [ui.title, ui.creation, ui.death, ui.panelScreen, ui.pause, ui.lobby]
    .some((s) => !s.classList.contains("hidden"));
  const show = !!(adapter && state?.snap && !screenUp && document.pointerLockElement !== canvas);
  if (show !== lockHintShown) { lockHintShown = show; ui.lockhint.style.display = show ? "flex" : "none"; }
}

// ---------- main loop ----------
let lastT = performance.now(), lastMapAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const frameSeconds=Math.max(0,(now-lastT)/1000);
  const dt = Math.min(0.1,frameSeconds);
  lastT = now;
  fpsAcc += frameSeconds; fpsN++;
  if (now - fpsT > 500) { fps = Math.round(fpsN / Math.max(1e-4, fpsAcc)); fpsAcc = 0; fpsN = 0; fpsT = now; }
  input.pollPad();   // exactly one poll per frame (menus + in-run share it)
  handleMenu();
  // The title/menu backdrop is DOM artwork. Rendering the full dungeon/post
  // pipeline behind it needlessly competes with other windows for the GPU.
  if (!adapter || !state || !state.snap) return;

  const { cmd } = buildCommand(dt);
  if (!activeScreen() && !panels.open) adapter.command(cmd);
  else adapter.command({move:[0,0,0], block:false});
  const renderSnap = adapter.renderSnapshot?.(dt) ?? state.snap;
  audio.frame(state.snap, state.plan, !!(cmd.move?.[0] || cmd.move?.[2]), now); // P7 footsteps/growls

  // camera follows the snapshot (P2: all player state from snapshots)
  const y = renderSnap.you;
  if (y) {
    const crouch = y.pos[1] < 0.5 && input.crouchToggleHeld();
    eyeHeight+=((crouch ? .9 : 1.7)-eyeHeight)*(1-Math.exp(-dt*18));
    camera.position.set(y.pos[0], y.pos[1] + eyeHeight, y.pos[2]);
    camera.rotation.set(0, 0, 0, "YXZ");
    // FIXED 2026-10-04: sim facing = (sin yaw, cos yaw); camera forward is
    // (−sin θ, −cos θ), so θ = yaw + PI faces exactly where the sim faces.
    // The old −yaw + PI rendered the X-mirror (mouse inverted, attacks
    // fired backward from the view).
    camera.rotation.y = (activeScreen()?y.yaw:yaw) + Math.PI;
    camera.rotation.x = activeScreen()?y.pitch:pitch;
    const j=feedback.update(dt,y,!activeScreen()&&!panels.open,options.shake!==false);
    camera.position.x+=j.x; camera.position.y+=j.y; camera.rotation.z+=j.roll;
    if (camera.fov !== options.fov) { camera.fov = options.fov; camera.updateProjectionMatrix(); }
  }
  world3d.update(dt, now / 1000, camera.position.toArray());
  entities.sync(renderSnap, dt, now / 1000,camera.position.toArray());
  viewmodel.sync(y, dt);
  fx.update(dt,camera,post.renderSize.y||renderer.domElement.height);
  fx.auras(y, now / 1000);
  if (state.mapOpen && now - lastMapAt >= 100) { world3d.renderMinimap(ui.mapcanvas, renderSnap); lastMapAt = now; }
  ui.debug.textContent =
    `fps ${fps} · ${post.renderSize.x}×${post.renderSize.y} internal · tick ${state.snap.tick} · floor ${state.snap.floor}\n` +
    `pos ${(y?.pos ?? []).map((v) => (+v).toFixed(1)).join(",")} · yaw ${yaw.toFixed(2)}\n` +
    `foes ${state.snap.foes.length} · items ${state.snap.items.length} · ${adapter.mode}` +
    ` · gesture L:${lastGesture.L} R:${lastGesture.R}` +
    (isMock ? " · MOCK" : "") +
    (navigator.getGamepads?.()[0]?.connected ? "\n gamepad connected" : "");
  post.render(dt);

  updateLockHint();
  if (state.snap.runOver && y && y.state === "dead") showDeath(state.snap);
}

function showDeath(s) {
  if (!ui.death.classList.contains("hidden")) return;
  // latch: never drag the player back after they navigate away (New Run/Title).
  // Reset when a snapshot shows alive (replaces per-run state on startRun).
  if (state && state.deadShown) return;
  if (state) state.deadShown = true;
  const y = s.you ?? {};
  $("epitaph").textContent = `Here lies ${y.name ?? "a hero"} — floor ${s.floor}, level ${y.level ?? 1}.`;
  $("deathstats").innerHTML =
    `<p>Slain by ${escapeHtml(slainBy(state.dead?.by ?? y.killedBy))}.</p>` +
    `<p>XP ${y.xp ?? 0}</p>` + recapHtml(s.recap);
  Screens.show("death");
  document.exitPointerLock?.();
}

function recapHtml(r) {
  if (!r) return "";
  const t = `${Math.floor(r.secs / 60)}:${String(r.secs % 60).padStart(2, "0")}`;
  const top = Math.max(0, ...r.rows.map((x) => x.dealt));
  return `<p>Reached floor ${r.floor} in ${t}.</p><table style="margin:auto;font:14px monospace"><tr><td></td><td>kills</td><td>dealt</td><td>taken</td></tr>` +
    r.rows.map((x) => `<tr><td style="text-align:left">${escapeHtml(x.name)}${top > 0 && x.dealt === top && r.rows.length > 1 ? " ★" : ""}</td><td>${x.kills}</td><td>${Math.round(x.dealt)}</td><td>${Math.round(x.taken)}</td></tr>`).join("") +
    `</table>${r.rows.length > 1 ? '<p style="color:#888;font-size:12px">★ most damage dealt</p>' : ""}`;
}

// death-screen killer line (owner 2026-10-06: "list what foe killed you")
function slainBy(by) {
  if (!by || !by.kind) return "the Tower itself";
  const name = String(by.kind).replace(/_/g, " ");
  const article = /^[aeiou]/i.test(name) ? "an" : "a";
  return `${article} ${name}`;
}

// ---------- screen wiring ----------
// ---------- title: Single player / Create party / Join party (owner 2026-10-05) ----------
// One party per server. Create opens it (you're the host), Join enters it, and
// the host's Start begins the run with whoever is in the party at that moment.
let party = null; // { mode, status, conn, abandon }
function showCreation(mode, status = null, abandon = false) {
  party = mode ? { mode, status, conn: null, abandon } : null;
  for (const k of Object.keys(creation.spend)) creation.spend[k] = 0; // points never carry over between runs
  $("btnStart").textContent = mode === "create" ? "Create party" : mode === "join" ? "Join party" : "Enter the Tower";
  $("pwRow").classList.toggle("hidden", !(mode && status?.passwordRequired));
  try { $("partyPassword").value = sessionStorage.getItem("pinnacle-party-pass") ?? ""; } catch {}
  $("pwMsg").textContent = "";
  // difficulty is the host's call: hidden when joining someone's party
  $("diffRow").classList.toggle("hidden", mode === "join");
  try { const d = Number(localStorage.getItem("pinnacle-difficulty")); if (d >= 1 && d <= 10) $("difficulty").value = d; } catch {}
  $("diffVal").textContent = $("difficulty").value;
  Screens.show("creation"); renderSpend(); fillName();
}
// password problems come back to the creation screen, next to the box (not a dead end)
function passwordProblem(msg) {
  Screens.show("creation");
  $("pwRow").classList.remove("hidden");
  $("pwMsg").textContent = msg;
  $("partyPassword").focus();
}
function partyNotice(html, buttons = []) {
  Screens.panel(`<h3>Party</h3><p>${html}</p>` + buttons.map((b, i) => `<button data-pbtn="${i}">${b.label}</button>`).join(" "));
  buttons.forEach((b, i) => ui.panel.querySelector(`[data-pbtn="${i}"]`).addEventListener("click", b.run));
}
async function partyStatus() {
  try { return await lobbyStatus(); }
  catch { partyNotice(PARTY_MESSAGES.noserver); return null; }
}
function rejoinButton(st) {
  return { label: "Rejoin your character", run: () => showRejoin(st) };
}
// Rejoin skips character creation, so it asks for the server password itself.
function showRejoin(st, msg = "") {
  if (!st?.passwordRequired) { party = { mode: "rejoin", status: st }; return connectParty("rejoin", {}); }
  Screens.panel(`<h3>Rejoin your character</h3>` +
    `<p><label style="color:#ffe9a8">Server password <input type="password" id="rejoinPass" maxlength="64" placeholder="ask the host"></label>` +
    ` <span id="rejoinMsg" style="color:#ff6a5a;font-size:13px">${escapeHtml(msg)}</span></p>` +
    `<button id="rejoinGo">Rejoin</button>`);
  const input = $("rejoinPass");
  try { input.value = sessionStorage.getItem("pinnacle-party-pass") ?? ""; } catch {}
  input.focus();
  const go = () => {
    if (!input.value) { $("rejoinMsg").textContent = "Enter the server password first."; input.focus(); return; }
    $("partyPassword").value = input.value; // connectParty reads (and remembers) it from here
    party = { mode: "rejoin", status: st };
    connectParty("rejoin", {});
  };
  $("rejoinGo").addEventListener("click", go);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
}
$("btnSolo").addEventListener("click", () => showCreation(null));
$("btnCreate").addEventListener("click", async () => {
  const st = await partyStatus(); if (!st) return;
  if (st.phase === "lobby") return partyNotice(PARTY_MESSAGES.partyopen, [{ label: "Join party", run: () => showCreation("join", st) }]);
  if (st.phase === "running" && st.online > 0) {
    return partyNotice(PARTY_MESSAGES.runinprogress, st.canRejoin ? [rejoinButton(st)] : []);
  }
  if (st.phase === "running") { // a saved co-op run nobody is playing
    return partyNotice(`A saved co-op run is waiting (${st.players} hero${st.players === 1 ? "" : "es"}). A new party abandons it.`,
      [...(st.canRejoin ? [rejoinButton(st)] : []), { label: "New party anyway", run: () => showCreation("create", st, true) }]);
  }
  showCreation("create", st);
});
$("btnJoin").addEventListener("click", async () => {
  const st = await partyStatus(); if (!st) return;
  if (st.phase === "lobby") {
    if (st.members.length >= st.maxPlayers) return partyNotice(PARTY_MESSAGES.full);
    return showCreation("join", st);
  }
  if (st.phase === "running") return partyNotice(PARTY_MESSAGES.runinprogress, st.canRejoin ? [rejoinButton(st)] : []);
  partyNotice(PARTY_MESSAGES.noparty, [{ label: "Create party", run: () => $("btnCreate").click() }]);
});

function connectParty(mode, spec, abandon = false) {
  const password = $("partyPassword").value;
  try { if (password) sessionStorage.setItem("pinnacle-party-pass", password); } catch {}
  renderLobby(null);
  Screens.show("lobby");
  party = { ...(party ?? {}), mode };
  const retry = mode === "rejoin" ? null : { ...party, conn: null }; // to retry after a wrong password
  party.conn = openParty({
    mode, password, spec, abandon,
    onLobby: (msg) => renderLobby(msg),
    onWelcome: (socket, welcome, url) => {
      const conn = party; party = null;
      // must be synchronous: the next socket message is already queued
      const adapter = createRemoteAdapter({ url, socket, welcome });
      if (conn) startRun(null, null, adapter);
    },
    onError: (why) => {
      if (why === "badpass" && retry) { party = retry; return passwordProblem("Wrong password. Try again."); }
      if (why === "badpass" && mode === "rejoin") { const st = party?.status; party = null; return showRejoin(st ?? { passwordRequired: true }, "Wrong password. Try again."); }
      party = null; partyNotice(PARTY_MESSAGES[why] ?? `The server refused: ${escapeHtml(why)}.`);
    },
  });
}
function leaveParty() { party?.conn?.leave(); party = null; Screens.show("title"); }
function renderLobby(msg) {
  const list = $("lobbyList");
  if (!msg) { $("lobbyInfo").textContent = "Connecting…"; list.innerHTML = ""; $("btnLobbyStart").classList.add("hidden"); return; }
  const host = msg.members.find((m) => m.host);
  $("lobbyInfo").textContent = msg.host
    ? "You're the host. Start whenever you're ready — whoever is here climbs with you."
    : `Waiting for ${host?.name ?? "the host"} to start the run…`;
  const rows = msg.members.map((m, i) => {
    const color = m.color == null ? "#555" : "#" + m.color.toString(16).padStart(6, "0");
    return `<div class="member"><span class="dot" style="background:${color}"></span>` +
      `<b>${escapeHtml(m.name)}</b>${i === msg.you ? " <small>(you)</small>" : ""}` +
      `${m.host ? ' <span class="hosttag">HOST</span>' : ""}<span class="race">${escapeHtml(m.race)}</span></div>`;
  });
  for (let i = msg.members.length; i < (msg.max ?? BAL.coop.maxPlayers); i++) rows.push(`<div class="member empty">open slot</div>`);
  list.innerHTML = rows.join("");
  $("btnLobbyStart").classList.toggle("hidden", !msg.host);
}
$("btnLobbyStart").addEventListener("click", () => party?.conn?.start());
$("btnLobbyLeave").addEventListener("click", leaveParty);
$("btnContinue").addEventListener("click", async () => {
  const save = readStored("pinnacle-save", null);
  if (!save) { ui.toast.textContent = "No suspended run."; setTimeout(() => ui.toast.textContent = "", 2000); return; }
  await startRun(null, save);
});
$("btnScores").addEventListener("click", () => {
  const scores = readStored("pinnacle-scores", []);
  Screens.panel(`<h3>Highscores — by total XP</h3><table><tr><th>Name</th><th>XP</th><th>Floor</th><th>Level</th></tr>` +
    (scores.map((s) => `<tr><td>${escapeHtml(s.name)}</td><td>${s.xp}</td><td>${s.floor}</td><td>${s.level}</td></tr>`).join("") || "<tr><td colspan=4>No heroes yet.</td></tr>") + `</table>`);
});
const controlsHint = () => {
  const k = (n) => `<b>${keyName({ ...DEFAULT_BINDS, ...options.keys }[n])}</b>`;
  return `<p><small>${k("forward")}${k("left")}${k("back")}${k("right")} move · mouse look · <b>LMB/RMB</b> attack = your weapon's swing · ` +
    `${k("jump")} jump · ${k("crouch")} crouch · ${k("interact")} interact · ${k("map")} map · ${k("inv")} inventory · ${k("sheet")} sheet · ` +
    `${k("spellbook")} spellbook · ${k("leftPrev")}/${k("leftNext")} left item · <b>wheel</b> right item · ${k("mute")} mute · ${k("fullscreen")} fullscreen · <b>Esc</b> pause<br>` +
    `Gamepad: LS move · RS look · RT/LT attack · LB/RB cycle · A jump · B crouch · X interact · Y map</small></p>`;
};
function showOptions(fromPause = false) {
  optionsFromPause = fromPause;
  Screens.panel(`<h3>Options</h3>
    <p>Sensitivity <input type="range" id="optSens" min="5" max="60" value="${options.sensitivity * 10000}"> </p>
    <p>FOV <input type="range" id="optFov" min="60" max="100" value="${options.fov}"></p>
    <p><label><input type="checkbox" id="optInv" ${options.invertY ? "checked" : ""}> Invert Y</label></p>
    <p><label><input type="checkbox" id="optMute" ${options.muted ? "checked" : ""}> Mute (N)</label></p>
    <p>Main volume <input type="range" id="optVolMain" min="0" max="100" value="${Math.round(options.volume.master * 100)}"></p>
    <p>SFX volume <input type="range" id="optVolSfx" min="0" max="100" value="${Math.round(options.volume.sfx * 100)}"></p>
    <p>Music volume <input type="range" id="optVolMusic" min="0" max="100" value="${Math.round(options.volume.music * 100)}"></p>
    <p><label><input type="checkbox" id="optShake" ${options.shake !== false ? "checked" : ""}> Screen shake</label></p>
    <h4 style="margin:12px 0 4px">Keys <small style="color:#888">(click, then press a key · Esc cancels)</small></h4>
    <div id="keyGrid" style="display:grid;grid-template-columns:1fr 1fr;gap:4px 18px"></div>
    <p><button id="btnKeysReset">Reset keys</button></p>
    ${controlsHint()}`);
  const keys = () => ({ ...DEFAULT_BINDS, ...options.keys });
  const drawKeys = () => {
    $("keyGrid").innerHTML = Object.keys(DEFAULT_BINDS).map((n) =>
      `<div style="display:flex;justify-content:space-between;gap:8px"><span>${BIND_LABELS[n]}</span><button data-bind="${n}" style="min-width:64px">${keyName(keys()[n])}</button></div>`).join("");
    $("keyGrid").querySelectorAll("[data-bind]").forEach((b) => b.addEventListener("click", () => {
      b.textContent = "press…";
      const grab = (ev) => {
        ev.preventDefault(); ev.stopImmediatePropagation();
        window.removeEventListener("keydown", grab, true);
        if (ev.code !== "Escape") {
          const cur = keys(), n = b.dataset.bind, old = cur[n];
          for (const o of Object.keys(cur)) if (o !== n && cur[o] === ev.code) cur[o] = old; // swap on conflict
          cur[n] = ev.code;
          options.keys = cur; input.setBindings(cur); saveOptions();
        }
        drawKeys();
      };
      window.addEventListener("keydown", grab, true);
    }));
  };
  drawKeys();
  $("btnKeysReset").addEventListener("click", () => { options.keys = {}; input.setBindings({}); saveOptions(); drawKeys(); });
  $("optShake").addEventListener("change", (e) => { options.shake = e.target.checked; saveOptions(); });
  $("optSens").addEventListener("input", (e) => {
    options.sensitivity = e.target.value / 10000;
    if (input) input.sensitivity = options.sensitivity;
    saveOptions();
  });
  $("optFov").addEventListener("input", (e) => { options.fov = +e.target.value; saveOptions(); });
  $("optInv").addEventListener("change", (e) => {
    options.invertY = e.target.checked;
    if (input) input.invertY = options.invertY;
    saveOptions();
  });
  $("optMute").addEventListener("change", (e) => { options.muted = e.target.checked; audio.setMuted(options.muted); saveOptions(); });
  const vol = (id, key) => $(id).addEventListener("input", (e) => {
    options.volume[key] = e.target.value / 100;
    audio.setVolumes(options.volume); // live: no restart needed
    saveOptions();
  });
  vol("optVolMain", "master"); vol("optVolSfx", "sfx"); vol("optVolMusic", "music");
}
$("btnOptions").addEventListener("click", () => showOptions(false));
$("btnPauseOptions").addEventListener("click", () => showOptions(true));
$("btnResume").addEventListener("click", () => {
  closePause();
  try { const r = canvas.requestPointerLock?.(); if (r && r.catch) r.catch(() => {}); } catch {}
});
$("btnQuitRun").addEventListener("click", () => {
  try { adapter?.save(); } catch {}
  location.reload(); // back to title; Continue resumes the save
});
$("btnPanelClose").addEventListener("click", () => {
  // Options opened from the pause menu returns to the pause menu, not the title
  if (optionsFromPause && pauseOpen) { optionsFromPause = false; Screens.show("pause"); return; }
  optionsFromPause = false;
  // in-game panels (inventory/sheet/trade) close BACK TO THE GAME — the old
  // behavior dumped a running player to the title screen (owner 2026-10-05)
  if (adapter && state?.snap && !state.snap.runOver && !state.dead) { panels.close(); return; }
  Screens.show("title");
});
$("btnStart").addEventListener("click", async () => {
  creation.name = $("heroName").value.trim() || DEFAULT_NAME[creation.race];
  const spec = { race: creation.race, name: creation.name, spend: { ...creation.spend }, color: options.color ?? null,
    difficulty: Number($("difficulty").value) || 5 };
  if (party?.mode) { // co-op: into the party lobby
    if (party.status?.passwordRequired && !$("partyPassword").value) return passwordProblem("Enter the server password first.");
    return connectParty(party.mode, spec, party.abandon);
  }
  await startRun(spec);
});
$("btnBack").addEventListener("click", () => Screens.show("title"));
$("difficulty").addEventListener("input", (e) => {
  $("diffVal").textContent = e.target.value;
  try { localStorage.setItem("pinnacle-difficulty", e.target.value); } catch {}
});
// after a co-op run, "New Run" goes back to the title (Create / Join a new party)
$("btnAgain").addEventListener("click", () => { if (lastRunRemote) Screens.show("title"); else showCreation(null); });
$("btnTitle").addEventListener("click", () => Screens.show("title"));
document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement === canvas) { if (pauseOpen) closePause(); }
  else openPause(); // lock lost mid-run → pause menu (guards: menus/death/inventory)
  updateLockHint();
});
// tab hidden: rAF stops; on return, reset the frame clock so no dt spike
// leaks through (dt is clamped anyway — this keeps fps + anims clean)
document.addEventListener("visibilitychange", () => { if (!document.hidden) lastT = performance.now(); });
window.addEventListener("beforeunload", () => { try { adapter?.save(); } catch {} });

resize();
Screens.show("title");
renderColorDot();
$("btnColor").addEventListener("click", () => setColorBox(true));
$("btnColorClose").addEventListener("click", () => setColorBox(false));
window.addEventListener("keydown", (e) => { if (e.code === "Escape" && !$("colorBox").classList.contains("hidden")) setColorBox(false); });
viewmodel.setOrbColor(options.color); // restore picked orb color (else birth-school hue)
requestAnimationFrame(frame);

export { state, adapter, music };
