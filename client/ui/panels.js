// client/ui/panels.js — menu panels: inventory, character sheet, trader barter,
// quick-spellbook binding, level-up spend, death/highscores polish, grave epitaphs.
// Panels send sim commands through the provided send() callback — no game math here.
// Opposing-school display pairs mirror hud.js (render semantics from guide §4.9).

import { getIconUrl, SCHOOL_HUE } from "../render/assets.js";
import { isOpposingLocked, slotSchool, birthOf } from "./hud.js";

const hex = (h) => "#" + h.toString(16).padStart(6, "0");
const ATTR_LABEL = { str: "Strength", con: "Constitution", agi: "Agility", int: "Intelligence", kno: "Knowledge", vit: "Vitality" };

export class Panels {
  constructor(ui, send) {
    this.ui = ui;
    this.send = send; // (cmd) => adapter.command(cmd)
    this.open = null; // 'inv' | 'sheet' | 'trade' | 'book' | null
    this.tradeState = null;
  }

  toggle(name, snap, state) {
    this.open = this.open === name ? null : name;
    this.render(snap, state);
  }

  close() { this.open = null; this.ui.panelScreen.classList.add("hidden"); }

  render(snap, state) {
    this._last = state; // rerender() after actions must read the FRESH snapshot
    const y = snap?.you;
    if (!this.open || !y) { this.ui.panelScreen.classList.add("hidden"); return; }
    const builders = {
      inv: () => this.inventoryHtml(y),
      sheet: () => this.sheetHtml(y, snap),
      trade: () => this.tradeHtml(y),
      book: () => this.bookHtml(y),
    };
    this.ui.panelScreen.classList.remove("hidden");
    const html=builders[this.open]?.() ?? "";
    // Keep buttons alive while unchanged snapshots arrive; replacing the
    // entire panel between pointer-down and pointer-up can lose the click.
    if(html===this._renderedHTML)return;
    this._renderedHTML=html;
    this.ui.panel.innerHTML=html;
    this.wire(snap);
  }

  // ---------- inventory: paperdoll + icon grid + action detail (owner 2026-10-05:
  // "a proper inventory, not just a list, and a paperdoll to put armor on") ----------
  iconImg(it, size) {
    const rec = it.icon ? getIconUrl(it.icon) : null;
    if (rec && rec.ok !== false) return `<img src="${rec.url}" width="${size}" height="${size}" alt="">`;
    return `<span>${(it.name ?? it.kind ?? "?").slice(0, 8)}</span>`;
  }

  // display name for charged/spelled items (owner 2026-10-06: "wands and scrolls
  // should list what spell is on them"). Wands have no spell identity in the sim
  // (school bolt) so they show the school; scrolls/spellbooks show the spell.
  spellName(it) {
    if (it.kind === "scroll" || it.kind === "spellbook" || it.kind === "wand") {
      return it.spellName ?? (it.spell ? String(it.spell).replace(/_/g, " ") : null);
    }
    return null;
  }

  // attack / defense line for an item (numbers come from the sim's itemStats)
  statLine(it) {
    const st = it.stats;
    if (!st) return "";
    if (it.kind === "weapon") return st.swing === "ranged"
      ? `Damage ${st.damage} (${st.range}) · ${st.speed}s per shot`
      : `Damage ${st.damage} (${st.range}) + STR · ${st.swing} · ${st.speed}s`;
    if (it.kind === "armor") return `Armor +${st.armor} AC`;
    if (it.kind === "shield") return `Block −${st.block} damage · Brace absorbs ${st.brace}`;
    if (it.kind === "wand") return `${st.charges} charges`;
    return "";
  }

  // How this item compares with what you have on (display only: differences of the
  // numbers the sim already sent). Green = better, red = worse.
  compareLine(y, it) {
    const inv = y.inventory ?? [], bars = y.bars ?? {};
    const span = (d, txt) => `<span style="color:${d > 0.004 ? "#7fd75a" : d < -0.004 ? "#ff7a6a" : "#aaa"}">${txt}</span>`;
    const sg = (d, dp = 1) => `${d > 0 ? "+" : ""}${d.toFixed(dp)}`;
    const avg = (r) => { const m = String(r ?? "").match(/(\d+)–(\d+)/); return m ? (+m[1] + +m[2]) / 2 : null; };
    if (it.kind === "armor" && it.stats) {
      const worn = inv.find((i) => i.kind === "armor" && i.equipped && i.slot === it.slot && i.id !== it.id);
      if (it.equipped) return "";
      if (!worn) return span(1, `Empty ${it.slot} slot: ${sg(it.stats.armor, 2)} AC`);
      const d = it.stats.armor - worn.stats.armor;
      return span(d, `${sg(d, 2)} AC vs ${worn.name}`);
    }
    if (it.kind === "weapon" && it.stats) {
      const cur = [bars.L?.[0], bars.R?.[0]].find((s) => s && s.kind === "weapon" && s.id !== it.id);
      const a = avg(it.stats.range);
      if (!cur?.stats || a == null) return "";
      const b = avg(cur.stats.range), d = a - b;
      const dps = a / (it.stats.speed || 1) - b / (cur.stats.speed || 1);
      return span(d, `${sg(d)} avg damage · ${sg(dps)} per second vs ${cur.name}`);
    }
    if (it.kind === "shield" && it.stats) {
      const cur = bars.R?.[0]?.kind === "shield" && bars.R[0].id !== it.id ? bars.R[0] : null;
      if (!cur?.stats) return "";
      const d = it.stats.block - cur.stats.block;
      return span(d, `${sg(d, 0)} block vs ${cur.name}`);
    }
    return "";
  }

  itemTitle(it) {
    const bits = [it.name ?? it.type ?? it.kind];
    if (it.slot) bits.push(it.slot);
    const sp = this.spellName(it);
    if (sp) bits.push(sp);
    else if (it.kind === "wand" && it.school) bits.push(`${it.school} bolt`);
    const line = this.statLine(it);
    if (line) bits.push(line);
    if (it.effectDesc) bits.push(it.effectDesc);
    for (const e of it.enchants ?? []) bits.push(`✦${e.id.replace(/_/g, " ")} ${e.power}`);
    if (it.equipped) bits.push("WORN");
    if (it.durMax) bits.push(`${it.dur}/${it.durMax}`);
    return bits.join(" · ");
  }

  rerender() {
    if (this.open === "inv" && this._last) this.render(this._last.snap, this._last);
  }

  inventoryHtml(y) {
    const inv = y.inventory ?? [];
    // ---- paperdoll ----
    // empty-slot pictograms (owner 2026-10-05: "little visuals for the empty
    // armor slots instead of the words", 54×54 art): ui_slot_<part>.png with
    // the word underneath as fallback until the art lands
    // snapshot exposes the jewelry kind as `jewelry` (and legacy `type`) —
    // the old filter on i.jewelry alone saw undefined for every ring (owner bug)
    const jk = (i) => i.jewelry ?? i.type;
    const wornArmor = new Map(inv.filter((i) => i.kind === "armor" && i.equipped).map((i) => [i.slot, i]));
    const rings = inv.filter((i) => i.kind === "jewelry" && i.equipped && jk(i) === "ring");
    const amu = inv.find((i) => i.kind === "jewelry" && i.equipped && jk(i) === "amulet");
    const slot = (label, it, key) => it
      ? `<div class="dollslot filled" data-doll="${it.id}" title="${this.itemTitle(it)} — click to unequip">${this.iconImg(it, 44)}</div>`
      : `<div class="dollslot" title="${label}: empty"><span class="lbl">${label}</span>` +
        // pictogram shows the slot; the word is fallback only — and gets out of
        // the way the moment the art loads (owner: "get rid of the words")
        `<img class="pict" src="art/ui/ui_slot_${key}.png" alt=""` +
        ` onload="this.parentNode.querySelector('.lbl')?.remove()" onerror="this.remove()"></div>`;
    const doll =
      `<div class="dollcols">
         <div class="dollcol">${slot("ring 1", rings[0], "ring")}${slot("ring 2", rings[1], "ring")}${slot("amulet", amu, "amulet")}</div>
         <div class="dollcol">${slot("head", wornArmor.get("head"), "head")}${slot("chest", wornArmor.get("chest"), "chest")}${slot("arms", wornArmor.get("arms"), "arms")}${slot("hands", wornArmor.get("hands"), "hands")}${slot("legs", wornArmor.get("legs"), "legs")}${slot("feet", wornArmor.get("feet"), "feet")}</div>
       </div>
       <div style="text-align:center;font-size:10px;color:#6a6a72;margin-top:6px">paperdoll<br>click worn to unequip</div>`;
    // ---- icon grid ----
    // worn armor + jewelry live on the paperdoll, not in the bag (owner 2026-10-05)
    // items loaded on the hotbars live there, not in the bag grid (owner 2026-11-21)
    const onBar = new Set(["L", "R"].flatMap((h) => (y.bars?.[h] ?? []).filter((s) => s?.kind === "item").map((s) => s.itemId)));
    const bag = inv.filter((i) => !(i.equipped && (i.kind === "armor" || i.kind === "jewelry")) && !onBar.has(i.id));
    const grid = bag.map((it) => {
      const cls = "invcell" + (it.id === this.selItem ? " sel" : "") + (it.equipped ? " worn" : "");
      return `<div class="${cls}" data-invcell="${it.id}" title="${this.itemTitle(it)}">${this.iconImg(it, 44)}</div>`;
    }).join("");
    const detail = this.invDetail(y, inv.find((i) => i.id === this.selItem) ?? null);
    const bi = y.bag ?? { used: bag.length, size: 0 };
    const bagCol = bi.size && bi.used >= bi.size ? "#ff6a5a" : bi.size && bi.used >= bi.size * 0.8 ? "#ffcf5a" : "#9a9";
    const bagTxt = bi.size ? `<span style="color:${bagCol};font-size:12px;margin-left:12px">Bag ${bi.used}/${bi.size}${bi.used >= bi.size ? " — FULL" : ""}</span>` : "";
    return `<h3>Inventory${bagTxt}</h3><div id="invwrap"><div>${doll}</div>` +
      `<div><div id="invgrid">${grid || '<span style="color:#777;font-size:12px;padding:6px">Empty pockets.</span>'}</div>${detail}</div></div>`;
  }

  invDetail(y, it) {
    if (!it) return `<div class="invdetail"><span style="color:#777">Select an item — equip to the paperdoll, or load it to a bar.</span></div>`;
    const bars = this._last?.snap?.you?.bars ?? {};
    const actions = [];
    if (it.kind === "armor" || it.kind === "jewelry") {
      actions.push(`<button data-act="equip" data-inv="${it.id}">${it.equipped ? "Unequip" : "Equip"}</button>`);
    } else if (["weapon", "shield", "wand", "scroll", "food"].includes(it.kind)) {
      if (it.kind === "food") {
        actions.push(`<button data-eat="${it.id}">Eat (+${it.heal} HP)</button>`);
        if (it.size !== "ration") {
          const ok = this.canCraftRation(y.inventory ?? []);
          actions.push(`<button data-craft="1" ${ok ? "" : "disabled"} title="4 units of meat: small 1, meat 2, large 3">Craft ration</button>`);
        }
      }
      const free = (h) => [1, 2, 3, 4, 5].find((s) => !(bars[h] ?? [])[s]);
      if (free("L")) actions.push(`<button data-act="L" data-inv="${it.id}">→ Left bar ${free("L")}</button>`);
      if (free("R")) actions.push(`<button data-act="R" data-inv="${it.id}">→ Right bar ${free("R")}</button>`);
      if (actions.length === 0) actions.push(`<span style="color:#f55">Bars full — right-click a bar slot to free one</span>`);
    } else if (it.kind === "spellbook") {
      const opposing=isOpposingLocked(it,birthOf(y)),known=y.knownSpells?.some(s=>(typeof s==='string'?s:s.id)===it.spell);
      actions.push(opposing?`<span style="color:#f99">This school's magic opposes yours.</span>`:known?`<span style="color:#aaa">You already know this spell.</span>`:`<button data-read="${it.id}">Read &amp; learn spell</button><small>Reading consumes the book; the spell stays learned.</small>`);
    }
    const birth = birthOf(y);
    const locked = isOpposingLocked(it, birth);
    const ench = (it.enchantInfo ?? it.enchants ?? []).map((e) => {
      const c = SCHOOL_HUE[e.school] ? hex(SCHOOL_HUE[e.school]) : "#ccc";
      return `<div>✦ <b style="color:${c}">${e.id.replace(/_/g, " ")}</b> ${e.power} <small>(${e.school})</small>` +
        `${e.desc ? `<br><small style="color:#999">${e.desc}</small>` : ""}</div>`;
    }).join("");
    const stat = this.statLine(it);
    const mr = it.mr ? Object.entries(it.mr).map(([s, v]) => `${s} +${v}`).join(", ") : "";
    const jewel = [mr && `Magic resistance: ${mr}`, it.elemental && `${it.elemental.school} damage +${it.elemental.pct}%`]
      .filter(Boolean).map((t) => `<div><small>${t}</small></div>`).join("");
    const destroying = this.confirmDestroy === it.id;
    const sp = this.spellName(it);
    const schoolColor = it.school && SCHOOL_HUE[it.school] ? hex(SCHOOL_HUE[it.school]) : "#fff";
    const spellLine = sp
      ? `<div>Spell: <b>${sp}</b> <b style="color:${schoolColor}">${it.school ?? ""}</b></div>`
      : it.kind === "wand" && it.school
        ? `<div>Casts: <b style="color:${schoolColor}">${it.school} bolt</b></div>`
        : "";
    return `<div class="invdetail">
      <b>${it.name ?? it.type ?? it.kind}</b>${it.slot ? ` · ${it.slot}` : ""}
      ${stat ? `<div class="stat">${stat}</div>` : ""}
      ${(() => { const c = this.compareLine(y, it); return c ? `<div class="stat">${c}</div>` : ""; })()}
      ${spellLine}${jewel}
      ${it.durMax ? `<br><small>Wear ${it.dur}/${it.durMax}</small>` : ""}
      ${it.charges != null ? `<br><small>${it.charges} charges</small>` : ""}
      ${it.kind === "food" ? `<div class="stat">Restores ${it.heal} HP${it.size === "ration" ? "" : ` · ${it.units} unit${it.units > 1 ? "s" : ""} (4 make a ration)`}</div>` : ""}
      ${it.effectDesc ? `<br><small>${it.effectDesc}</small>` : ""}
      ${ench}${locked ? `<br><b style="color:#f55">UNUSABLE — opposing school</b>` : ""}
      <div>${actions.join("")}</div>
      <div class="discard"><button data-drop="${it.id}">Drop</button>` +
      `<button data-destroy="${it.id}" class="${destroying ? "danger" : ""}">${destroying ? "Really destroy?" : "Destroy"}</button></div></div>`;
  }

  // 4 units of raw meat (small 1, regular 2, large 3) make a ration — mirrors sim rationRecipe
  canCraftRation(inv) {
    const n = { small: 0, medium: 0, large: 0 };
    for (const i of inv) if (i.kind === "food" && n[i.size] != null) n[i.size]++;
    const { small: s, medium: m, large: l } = n;
    return (l >= 1 && s >= 1) || m >= 2 || (m >= 1 && s >= 2) || s >= 4;
  }

  // ---------- character sheet: attrs, MR, THAC0, AC, level/XP ----------
  sheetHtml(y, snap) {
    const a = y.attrs ?? {};
    const attrs = Object.entries(a).map(([k, v]) =>
      `<tr><td>${ATTR_LABEL[k] ?? k}</td><td><b>${v}</b></td>` +
      (y.attrPoints > 0 ? `<td><button data-spend="${k}">+</button></td>` : "<td></td>") + `</tr>`).join("");
    const mr = Object.entries(y.mr ?? {}).map(([s, v]) =>
      `<tr><td style="color:${hex(SCHOOL_HUE[s] ?? 0xaaaaaa)}">${s}</td><td>${v}</td></tr>`).join("");
    return `<h3>${y.name ?? "Hero"} — ${y.race} · ${y.birth ?? "?"} · Level ${y.level}</h3>` +
      `<p>HP ${y.hp}/${y.hpMax} · MP ${Math.round(y.mp)}/${y.mpMax} · AC ${y.ac} · THAC0 ${y.thac0 ?? "?"} · XP ${y.xp}/${y.xpNext}` +
      `${y.attrPoints > 0 ? ` · <b style="color:#ffe9a8">${y.attrPoints} attribute point(s) — spend below</b>` : ""}</p>` +
      `<div style="display:flex;gap:24px"><div><h4>Attributes</h4><table>${attrs}</table></div>` +
      `<div><h4>Magic resistance</h4><table>${mr}</table></div></div>`;
  }

  // ---------- trader: school-driven barter, player-favorable (§15) ----------
  showTrade(tradeEvent) {
    this.tradeState = tradeEvent;
    this.open = "trade";
  }

  tradeHtml(y) {
    const t = this.tradeState;
    if (!t) return "<h3>No trader nearby.</h3><p>Press E near a trader.</p>";
    const stock = (t.stock ?? []).map((it, i) =>
      `<tr><td>${this.iconImg(it, 28)}</td><td>${it.name ?? it.type ?? it.kind}` +
      `${it.school ? ` <b>${it.school}</b>` : ""}` +
      `${(it.enchants ?? []).map((e) => `<br><small>✦ ${e.id} (${e.school})</small>`).join("")}</td>` +
      `<td><button data-take="${it.id}">Take</button></td></tr>`).join("");
    const mine = (y.inventory ?? []).filter((i) => i.kind !== "spellbook").map((it) =>
      `<tr><td>${this.iconImg(it, 28)}</td><td>${it.name ?? it.type ?? it.kind}</td>` +
      `<td><button data-give="${it.id}">Offer</button></td></tr>`).join("");
    return `<h3>${t.trader === "elf" ? "Elven" : "Dwarven"} trader</h3>` +
      `<p><small>They seek their own school and overpay in gear they can't use. No currency — gear for gear.</small></p>` +
      `<div style="display:flex;gap:24px"><div><h4>Their stock</h4><table>${stock}</table></div>` +
      `<div><h4>Your gear</h4><table>${mine}</table></div></div>` +
      `<p><small>Pick one of yours, then one of theirs — the trade completes if it's roughly fair.</small></p>`;
  }

  // ---------- quick-spellbook: bind known spells per hand (Skyrim-style, §9) ----------
  bookHtml(y) {
    const known = y.knownSpells ?? [];
    if (!known.length) return "<h3>Spellbook</h3><p>No spells learned yet. Find spellbooks — the rarest loot in the Tower.</p>";
    return "<h3>Spellbook — click a spell, then a hand + slot</h3>" +
      known.map((id) =>
        `<div><button data-castbind="${id}">${id.replace(/_/g, " ")}</button></div>`).join("") +
      `<div style="margin-top:8px">bind to: <button data-bindhand="L">Left hand</button> ` +
      `<button data-bindhand="R">Right hand</button> ` +
      [0, 1, 2, 3, 4, 5].map((s) => `<button data-bindslot="${s}">${s === 0 ? "active" : s}</button>`).join(" ") + `</div>`;
  }

  // ---------- level-up toast + spend ----------
  levelUpToast(e, y) {
    return `LEVEL ${e.level}` + (y?.attrPoints > 0
      ? ` — press C, spend ${y.attrPoints} attribute point(s)` : "");
  }

  // ---------- wiring: panel buttons → sim commands ----------
  wire(snap) {
    const y = snap?.you;
    this._pendingBind = this._pendingBind ?? { spell: null, hand: "L", slot: 0 };
    // ---- inventory: grid select → detail; paperdoll click → unequip ----
    this.ui.panel.querySelectorAll("[data-invcell]").forEach((b) => b.addEventListener("click", () => {
      this.selItem = Number(b.dataset.invcell);
      this.rerender();
    }));
    this.ui.panel.querySelectorAll("[data-doll]").forEach((b) => b.addEventListener("click", () => {
      this.send({ assign: { itemId: Number(b.dataset.doll) } }); // sim toggles worn → off
      this.selItem = null;
      this.rerender();
    }));
    this.ui.panel.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => {
      const itemId = Number(b.dataset.inv);
      const act = b.dataset.act;
      if (act === "equip") this.send({ assign: { itemId } }); // armor/jewelry: equip OR unequip toggle
      else if (act === "L" || act === "R") {
        const bars = this._last?.snap?.you?.bars?.[act] ?? [];
        const free = [1, 2, 3, 4, 5].find((s) => !bars[s]) ?? 1;
        this.send({ assign: { hand: act, slot: free, itemId } });
      }
      this.selItem = null;
      this.rerender();
    }));
    // drop / destroy (destroy asks once more)
    this.ui.panel.querySelectorAll("[data-drop]").forEach((b) => b.addEventListener("click", () => {
      this.send({ drop: { itemId: Number(b.dataset.drop) } });
      this.selItem = null; this.confirmDestroy = null;
    }));
    this.ui.panel.querySelectorAll("[data-destroy]").forEach((b) => b.addEventListener("click", () => {
      const id = Number(b.dataset.destroy);
      if (this.confirmDestroy !== id) { this.confirmDestroy = id; this.rerender(); return; }
      this.send({ destroy: { itemId: id } });
      this.selItem = null; this.confirmDestroy = null;
    }));
    this.ui.panel.querySelectorAll("[data-eat]").forEach((b) => b.addEventListener("click", () => {
      this.send({ eat: { itemId: Number(b.dataset.eat) } });
      this.selItem = null;
    }));
    this.ui.panel.querySelectorAll("[data-read]").forEach((b) => b.addEventListener("click", () => {
      this.send({read:{itemId:Number(b.dataset.read)}});
      this.selItem=null;
    }));
    this.ui.panel.querySelectorAll("[data-craft]").forEach((b) => b.addEventListener("click", () => {
      this.send({ craft: true });
      this.selItem = null;
    }));
    this.ui.panel.querySelectorAll("[data-spend]").forEach((b) => b.addEventListener("click", () => {
      this.send({ spend: { attr: b.dataset.spend } });
    }));
    this.ui.panel.querySelectorAll("[data-castbind]").forEach((b) => b.addEventListener("click", () => {
      this._pendingBind.spell = b.dataset.castbind;
      b.style.border = "2px solid #e8c35a";
    }));
    this.ui.panel.querySelectorAll("[data-bindhand]").forEach((b) => b.addEventListener("click", () => {
      this._pendingBind.hand = b.dataset.bindhand;
    }));
    this.ui.panel.querySelectorAll("[data-bindslot]").forEach((b) => b.addEventListener("click", () => {
      this._pendingBind.slot = Number(b.dataset.bindslot);
      if (this._pendingBind.spell) {
        this.send({ bind: { hand: this._pendingBind.hand, slot: this._pendingBind.slot, spellId: this._pendingBind.spell } });
        this._pendingBind.spell = null;
      }
    }));
    // trade: offer yours, then take theirs
    this._pendingGive = this._pendingGive ?? null;
    this.ui.panel.querySelectorAll("[data-give]").forEach((b) => b.addEventListener("click", () => {
      this._pendingGive = Number(b.dataset.give);
      b.style.border = "2px solid #e8c35a";
    }));
    this.ui.panel.querySelectorAll("[data-take]").forEach((b) => b.addEventListener("click", () => {
      if (this._pendingGive != null) {
        this.send({ trade: { giveItemId: this._pendingGive, takeItemId: Number(b.dataset.take) } });
        this._pendingGive = null;
      }
    }));
  }

  epitaphHtml(name, floor) {
    return `Here lies <b>${name}</b> — fell on floor ${floor}.<br><i>You are not the first.</i>`;
  }
}

export default Panels;
