// client/ui/hud.js — in-game HUD: compass, orbs, XP, action bars (polished),
// buffs, toasts, trader/spellbook/inventory hooks live in panels.js.
// Display-only: cooldown durations read from balance.js for sweep rendering
// (presentation of sim-owned numbers — no rolls, no formulas; see QUESTIONS.md).

import { BAL } from "../../balance.js";
import { getIconUrl, SCHOOL_HUE } from "../render/assets.js";

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const OPPOSES = { ballista: "plasma", plasma: "ballista", viscus: "pneuma", pneuma: "viscus", miasma: "vita", vita: "miasma" };
// Fixed-race fallback only: the snapshot always carries `you.birth`, which is
// required because human rolls its school at random (sim/rules.js createCharacter).
const BIRTH_OF = { dwarf: "ballista", elf: "plasma" };
const hex = (h) => "#" + h.toString(16).padStart(6, "0");

// The birth school of the viewer. Prefer the snapshot field (authoritative,
// works for random human schools); fall back to the fixed race table.
export function birthOf(y) { return y?.birth ?? BIRTH_OF[y?.race] ?? null; }

export function isOpposingLocked(slot, birth) {
  if (!slot || !birth) return false;
  const banned = OPPOSES[birth];
  if (!banned) return false;
  if (slot.kind === "spell" && slot.school === banned) return true;
  if ((slot.kind === "wand" || slot.kind === "scroll" || slot.kind === "spellbook") && slot.school === banned) return true;
  for (const e of slot.enchants ?? []) if (e.school === banned) return true;
  return false;
}

export function slotSchool(slot) {
  if (!slot) return null;
  if (slot.kind === "spell" || slot.kind === "wand" || slot.kind === "scroll") return slot.school;
  if ((slot.enchants ?? []).length) return slot.enchants[0].school;
  return null;
}

export class HUD {
  constructor(ui, opts) {
    this.ui = ui;
    this.onSelect = opts?.onSelect ?? (() => {}); // (hand, slotIndex) → sel command
    this.onUnbind = opts?.onUnbind ?? (() => {}); // (hand, slotIndex) → unbind command
    for(const [el,hand] of [[ui.barL,'L'],[ui.barR,'R']])
      el?.addEventListener?.('wheel',e=>opts?.onCycle?.(hand,e),{passive:false});
  }

  update(snap, state) {
    const y = snap?.you;
    if (!y) return;
    this.orbs(y);
    this.xp(y);
    this.compass(y, snap, state);
    this.barNames(y);
    this.resPrompt(y, snap);
    this.tracker(y, snap, state);
    this.buffs(y);
    this.bars(y, snap);
  }

  orbs(y) {
    const { ui } = this;
    const pct = (v, max) => Math.max(0, Math.min(100, (100 * v) / Math.max(1, max)));
    // pure liquid readout — no numbers on the vials (owner: "kill the numbers").
    // --lvl maps onto the GLASS INTERIOR band via CSS (measured from the mask),
    // so the liquid fits inside the tube perfectly at every value.
    ui.hpfill.style.setProperty("--lvl", `${pct(y.hp, y.hpMax).toFixed(1)}%`);
    ui.mpfill.style.setProperty("--lvl", `${pct(y.mp, y.mpMax).toFixed(1)}%`);
  }

  xp(y) {
    // progress WITHIN the current level (xp is cumulative; review #18)
    const lo = y.xpPrev ?? 0, span = Math.max(1, (y.xpNext ?? 1) - lo);
    this.ui.xpfill.style.width = `${Math.max(0, Math.min(100, (100 * (y.xp - lo)) / span)).toFixed(1)}%`;
  }

  compass(y, snap, state) {
    // heading from yaw; cardinals (guide §4.5). Slim by owner ruling (2026-10-06):
    // direction + level only. The stairs tracker lives mid-screen (tracker()).
    const h = ((y.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const deg = Math.round(h * 180 / Math.PI);
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    const card = dirs[Math.round(deg / 45) % 8];
    this.ui.compass.innerHTML = `<b>${card}</b> ${deg}°`; // direction only (owner 2026-10-08)
    if (this.ui.floorlv) this.ui.floorlv.textContent = `Floor ${snap.floor} · Lv ${y.level}`;
  }

  tracker(y, snap, state) {
    // stairs tracker, fixed mid-screen (owner: "keep it in the middle of the
    // screen"). Arrow from relative bearing; distance in meters. Sign law:
    // facing F=(sin yaw, cos yaw), camera-right R=(−cos yaw, sin yaw);
    // stairs right ⟺ D·R>0 ⟺ rel<0. Verified against the compass strip mapping.
    const el = this.ui.stairtracker;
    if (!el) return;
    const st = state.plan?.stairs;
    if (!st || !y.pos) { el.style.display = "none"; return; }
    const dx = st.x + 0.5 - y.pos[0], dz = st.z + 0.5 - y.pos[2];
    const b = Math.atan2(dx, dz);
    const rel = ((b - y.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; // -PI..PI
    const dist = Math.round(Math.hypot(dx, dz));
    const arrow = Math.abs(rel) < 0.35 ? "▲" : Math.abs(rel) > Math.PI - 0.35 ? "▼" : rel < 0 ? "▶" : "◀";
    el.style.display = "flex";
    // downed teammates (still revivable): ☠ name, arrow, distance
    const bones = (snap.players ?? []).filter((o) => o.state === "dead" && !o.out).map((o) => {
      const ox = o.pos[0] - y.pos[0], oz = o.pos[2] - y.pos[2];
      const r = ((Math.atan2(ox, oz) - y.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const a = Math.abs(r) < 0.35 ? "▲" : Math.abs(r) > Math.PI - 0.35 ? "▼" : r < 0 ? "▶" : "◀";
      return `<span style="color:#ff8a7a;margin-left:14px">☠ ${escapeHtml(o.name)} ${a} ${Math.round(Math.hypot(ox, oz))}m</span>`;
    }).join("");
    el.innerHTML = `<span style="color:#ffd76a">${arrow} stairs ${dist}m</span>${bones}`;
  }

  buffs(y) {
    const SHORT = { defUp: "DEF", haste: "HST", regen: "REG", deflect: "DFL", auraBurn: "AUR", spiritOrb: "ORB", absorb: "ABS" };
    this.ui.buffs.innerHTML = (y.buffs ?? []).filter((b) => b.t > 0.05).map((b) => {
      const school = (b.school ?? "").toLowerCase();
      const color = SCHOOL_HUE[school] ? hex(SCHOOL_HUE[school]) : "#aaa";
      const pct = Math.min(100, (b.t / 30) * 100);
      return `<div class="buff" title="${b.id} (${b.t.toFixed(0)}s)" ` +
        `style="border-color:${color};background:conic-gradient(${color} ${pct}%, rgba(0,0,0,.6) ${pct}%)">` +
        `${SHORT[b.id] ?? b.id.slice(0, 3)}<br>${Math.ceil(b.t)}</div>`;
    }).join("");
  }

  // Rebuilds a bar's DOM only when its contents change; the cooldown sweep is
  // updated in place. (Every snapshot — 30 Hz solo — used to recreate all 12
  // slots, their images and listeners: review 2026-10-05 P2.)
  bars(y) {
    const birth = birthOf(y);
    this._barSig ??= {};
    for (const [el, key] of [[this.ui.barL, "L"], [this.ui.barR, "R"]]) {
      const slots = y.bars?.[key] ?? [];
      const cd = y.cooldowns?.[key] ?? 0;
      const sig = birth + "|" + slots.map((s) => s ? [s.kind, s.id ?? s.spell, s.icon, s.dur, s.durMax, s.charges, s.school,
        (s.enchants ?? []).map((e) => e.school).join("")].join(",") : "-").join("|");
      if (this._barSig[key] === sig) { this.cooldown(el, slots[0], cd); continue; }
      this._barSig[key] = sig;
      el.innerHTML = "";
      slots.forEach((s, i) => {
        const d = document.createElement("div");
        d.className = "slot" + (i === 0 ? " active" : "") + (s ? " loaded" : "");
        d.title = this.tooltip(s, birth);
        if (s) {
          const rec = s.icon ? getIconUrl(s.icon) : null;
          if (rec && rec.ok !== false) {
            const img = document.createElement("img");
            img.src = rec.url;
            img.alt = s.icon;
            img.onerror = () => { img.remove(); d.append(document.createTextNode((s.name ?? s.kind).slice(0, 8))); };
            d.appendChild(img);
          } else {
            d.append(document.createTextNode(((s.name ?? s.kind ?? "?")).slice(0, 8)));
          }
          const sch = slotSchool(s);
          if (sch && SCHOOL_HUE[sch]) {
            const rim = document.createElement("div");
            rim.className = "rim";
            rim.style.borderColor = hex(SCHOOL_HUE[sch]);
            d.appendChild(rim);
          }
          if (isOpposingLocked(s, birth)) {
            d.style.filter = "grayscale(80%) brightness(.6)";
            const slash = document.createElement("div");
            slash.textContent = "✕";
            slash.style.cssText = "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#f33;font-size:28px;";
            d.appendChild(slash);
          }
          if (s.durMax) {
            const pct = 100 * s.dur / s.durMax;
            const bar = document.createElement("div");
            bar.className = "dur";
            bar.style.width = `${pct.toFixed(0)}%`;
            bar.style.background = pct > 50 ? "#7fd75a" : pct > 25 ? "#e8c35a" : "#ff5a3a";
            d.appendChild(bar);
          }
          if (i === 0) { // cooldown sweep on the ACTIVE slot, sized by cooldown()
            const ov = document.createElement("div");
            ov.className = "cd";
            d.appendChild(ov);
          }
        } else {
          d.textContent = "—";
        }
        if (i !== 0) {
          d.style.pointerEvents = "auto";
          d.addEventListener("click", () => this.onSelect(key, i));
          // right-click takes the item off the bar and back to the bag (owner 2026-11-21)
          d.addEventListener("contextmenu", (e) => { e.preventDefault(); if (s) this.onUnbind(key, i); });
        }
        el.appendChild(d);
      });
      this.cooldown(el, slots[0], cd);
    }
  }

  cooldown(el, s, cd) {
    const ov = el.firstElementChild?.querySelector(".cd");
    if (!ov) return;
    // durations from balance.js (display only); shield brace uses its own cooldown
    const maxCd = (s?.type && BAL.weapons[s.type]?.cd) || (s?.kind === "wand" ? BAL.weapons.wand.cd
      : s?.kind === "shield" ? BAL.armor.braceCd : 0.8);
    const h = cd > 0 ? `${Math.min(100, (100 * cd) / Math.max(0.05, maxCd)).toFixed(0)}%` : "0%";
    if (ov.style.height !== h) ov.style.height = h;
  }

  tooltip(s, birth) {
    if (!s) return "empty";
    const parts = [s.name ?? s.icon ?? s.kind];
    if (s.durMax) parts.push(`wear ${s.dur}/${s.durMax}`);
    if (s.charges != null) parts.push(`${s.charges} charges`);
    if (s.spell) parts.push(s.spell);
    for (const e of s.enchants ?? []) parts.push(`${e.id} (${e.school})`);
    if (s.effectDesc) parts.push(s.effectDesc);
    if (isOpposingLocked(s, birth)) parts.push("UNUSABLE — opposing school");
    return parts.join(" · ");
  }

  // name of the active (first) slot of each bar, shown above the bars
  barNames(y) {
    for (const [id, key] of [["nameL", "L"], ["nameR", "R"]]) {
      const el = this.ui[id] ?? (this.ui[id] = document.getElementById(id));
      if (!el) continue;
      const s = y.bars?.[key]?.[0];
      const t = s ? (s.name ?? s.spell ?? s.kind ?? "") : "";
      if (el.textContent !== t) el.textContent = t;
    }
  }

  // "Press E to resurrect" near a fallen teammate (sim: interact within 1.8 m)
  resPrompt(y, snap) {
    const el = this.ui.actprompt ?? (this.ui.actprompt = document.getElementById("actprompt"));
    if (!el) return;
    let txt = "";
    if (y.state === "alive") {
      const q = (snap.players ?? []).find((o) => o.state === "dead" && !o.out &&
        Math.hypot(o.pos[0] - y.pos[0], o.pos[2] - y.pos[2]) < 1.8);
      if (q) {
        const cost = Math.round(y.hpMax * BAL.coop.resCostPct);
        txt = y.hp <= cost ? `${escapeHtml(q.name)} is down — you are too weak to revive them`
          : `Press E to resurrect ${escapeHtml(q.name)} (costs half your full HP bar: ${cost})`;
      }
    }
    if (txt !== this._promptTxt) { this._promptTxt = txt; el.innerHTML = txt; }
  }

  toast(html, ms = 2600) {
    // route through main ui.toast (kept simple: replace + auto-clear)
    this.ui.toast.innerHTML = html;
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => { this.ui.toast.innerHTML = ""; }, ms);
  }
}

export default HUD;
