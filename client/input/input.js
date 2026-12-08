// client/input/input.js — keyboard / mouse / gamepad → command fragments (guide §4.3).
// No game math here: movement intents, look deltas, button edges.
//
// One attack per weapon (owner 2026-10-04, "condense to one attack per weapon
// but keep them different"): a press is the attack. No flick sampling, no 100 ms
// window — the weapon's own swing is resolved by main.js (swingFor) and the sim
// (balance.gesture.weaponSwing). Ranged weapons are click-to-fire at the reticle.
//
// Controller parity (owner 2026-10-04): LS move · RS look · RT/LT attack · LB/RB cycle
// bars · A jump/confirm · B crouch/back · X interact (doors/stairs/trade) · Y map ·
// Back/Select inventory · Start sheet. Menus are d-pad navigable (see takeMenu).
//
// FIXED 2026-10-04: jump is an EDGE (held Space re-applied velocity every tick = fly);
// F toggles fullscreen; typing in an input no longer leaks into the game key set.

// Rebindable keys (owner 2026-10-05). Stored by event.code in options.keys.
export const DEFAULT_BINDS = {
  forward: "KeyW", back: "KeyS", left: "KeyA", right: "KeyD", jump: "Space", crouch: "ControlLeft",
  interact: "KeyE", map: "KeyM", inv: "KeyI", sheet: "KeyC", spellbook: "Tab",
  mute: "KeyN", fullscreen: "KeyF", leftPrev: "Digit1", leftNext: "Digit2",
};
export const BIND_LABELS = {
  forward: "Move forward", back: "Move back", left: "Strafe left", right: "Strafe right", jump: "Jump", crouch: "Crouch",
  interact: "Interact / revive", map: "Map", inv: "Inventory", sheet: "Character sheet", spellbook: "Spellbook",
  mute: "Mute", fullscreen: "Fullscreen", leftPrev: "Left item: previous", leftNext: "Left item: next",
};
export const keyName = (code) => ({ Space: "Space", ControlLeft: "Ctrl", ControlRight: "R-Ctrl", ShiftLeft: "Shift", ShiftRight: "R-Shift", AltLeft: "Alt", Tab: "Tab",
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" }[code] ?? String(code).replace(/^Key|^Digit/, ""));

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.lookDX = 0; this.lookDY = 0;
    this.buttons = { L: false, R: false };
    this.wheel = 0;                          // accumulated wheel ticks (right-bar cycle)
    this.barCycles={L:0,R:0};this.wheelRemainder=0;this.wheelDirection=0;this.lastWheelAt=0;
    this.numKey = 0;                         // 1 = left bar back, 2 = left bar forward, 0 = none
    this.interact = false; this.mapToggle = false;
    this.invToggle = false; this.sheetToggle = false;
    this.spellbook = false; this.muteToggle = false;
    this.jumpEdge = false; this.fullscreenToggle = false; this.escapePressed = false;
    this.bind = { ...DEFAULT_BINDS };
    this.padCrouch = false;                  // pad B held (crouch) — separate from keyboard Ctrl
    // controller menu edges (d-pad / A / B) — consumed by main.js on screens
    this.menu = { up: false, down: false, left: false, right: false, activate: false, back: false };
    this.sensitivity = 0.0023; this.invertY = false;
    this.pendingGestures = [];               // attack presses {hand, g}
    this.padPrev = {};
    this._onKeyDown = (e) => this.keyDown(e);
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onMouseMove = (e) => this.mouseMove(e);
    this._onMouseDown = (e) => this.mouseDown(e);
    this._onMouseUp = (e) => this.mouseUp(e);
    this._onWheel = (e) => this.scrollBars(e);
    this._onBlur = () => this.clearHeld();
    // hidden tab: keyup may never arrive — drop held keys so resume never
    // replays stale movement (part of the pause/resume "lost control" fix)
    this._onVis = () => {
      if (document.hidden) {
        this.clearHeld();
      }
    };
    document.addEventListener("visibilitychange", this._onVis);
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);
    window.addEventListener("mousemove", this._onMouseMove);
    window.addEventListener("mousedown", this._onMouseDown);
    window.addEventListener("mouseup", this._onMouseUp);
    window.addEventListener("blur", this._onBlur);
    canvas.addEventListener("wheel", this._onWheel, { passive: false });
  }

  keyDown(e) {
    // typing in a text field (hero name) must not drive the game
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
    if (e.code === this.bind.jump || e.code === "Space") e.preventDefault();
    this.keys.add(e.code);
    const B = this.bind;
    if (e.code === B.jump && !e.repeat) this.jumpEdge = true; // edge: one jump per press
    if (e.code === B.interact) this.interact = true;
    if (e.code === B.map) this.mapToggle = true;
    if (e.code === B.inv) this.invToggle = true;
    if (e.code === B.sheet) this.sheetToggle = true;
    if (e.code === B.spellbook) { if (!e.repeat) this.spellbook = true; e.preventDefault(); } // toggle: one per press
    if (e.code === B.mute) this.muteToggle = true;
    if (e.code === B.fullscreen && !e.repeat) this.fullscreenToggle = true; // owner ruling: fullscreen toggle
    if (e.code === "Escape" && !e.repeat) this.escapePressed = true; // pause menu toggle (fixed)
    if (e.code === B.leftPrev) this.numKey = 1;
    if (e.code === B.leftNext) this.numKey = 2;
    if(e.code===B.leftPrev)this.barCycles.L--;
    if(e.code===B.leftNext)this.barCycles.L++;
  }

  clearHeld(){
    this.keys.clear();this.buttons.L=this.buttons.R=false;this.padMove=this.padLook=null;this.padCrouch=false;
    this.lookDX=this.lookDY=0;this.pendingGestures=[];this.wheel=this.numKey=0;
    this.barCycles={L:0,R:0};this.wheelRemainder=0;this.jumpEdge=false;
  }

  scrollBars(e,hand=null){
    if(!hand&&document.pointerLockElement!==this.canvas)return;
    e.preventDefault();
    const horizontal=Math.abs(e.deltaX)>Math.abs(e.deltaY),value=horizontal?-e.deltaX:e.deltaY;
    const direction=Math.sign(value),now=performance.now();if(!direction)return;
    hand??=e.shiftKey?'L':'R';
    if(hand!==this.wheelHand||direction!==this.wheelDirection||now-this.lastWheelAt>180)this.wheelRemainder=0;
    this.wheelHand=hand;
    this.wheelDirection=direction;this.lastWheelAt=now;
    // A line-mode notch is three lines; pixel-mode wheels commonly emit 100
    // pixels. Accumulate trackpad fragments instead of cycling on every pixel.
    this.wheelRemainder+=value*(e.deltaMode===1?100/3:e.deltaMode===2?100:1);
    const steps=Math.trunc(this.wheelRemainder/100);this.wheelRemainder-=steps*100;
    if(steps)this.barCycles[hand]+=steps;
  }

  mouseMove(e) {
    if (document.pointerLockElement !== this.canvas) return;
    this.lookDX += e.movementX || 0;
    this.lookDY += e.movementY || 0;
  }

  mouseDown(e) {
    // FIXED: menu/button clicks must never steal pointer lock. This listener is
    // on window, so without the target check, clicking "New Run" / "Enter the
    // Tower" locked the pointer while menus were still up — cursor vanished,
    // mouse appeared dead, and the browser showed its "taken control" warning.
    if (e.target !== this.canvas) return;
    if (document.pointerLockElement !== this.canvas) {
      const ordinaryLock=()=>{try{this.canvas.requestPointerLock()?.catch?.(()=>{});}catch{}};
      try {
        const r=this.canvas.requestPointerLock({unadjustedMovement:true});
        r?.catch?.(ordinaryLock);
      } catch {ordinaryLock();}
      return;
    }
    const hand = e.button === 0 ? "L" : e.button === 2 ? "R" : null;
    if (!hand) return;
    this.buttons[hand] = true;
    this.pendingGestures.push({ hand, g: "attack" }); // one attack per weapon
  }

  mouseUp(e) {
    const hand = e.button === 0 ? "L" : e.button === 2 ? "R" : null;
    if (!hand) return;
    this.buttons[hand] = false; // releasing RMB just drops block; no gesture to finish
  }

  // gamepad polling — called ONCE per frame from main.js (also on menus, for nav)
  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = [...pads].find((p) => p && p.connected);
    this.pad = gp || null;
    if (!gp) { this.padCrouch = false;this.padMove=this.padLook=null;this.padPrev={};return; }
    const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const edge = (name, v) => {
      const was = this.padPrev[name];
      this.padPrev[name] = v;
      return v && !was;
    };
    // RT(7)/LT(6) fire; LB(4)/RB(5) cycle bars (guide §4.3 + §16)
    if (edge("RT", b(7))) { this.pendingGestures.push({ hand: "L", g: "attack" }); }
    if (edge("LT", b(6))) { this.pendingGestures.push({ hand: "R", g: "attack" }); }
    if (edge("LB", b(4))) this.barCycles.L++;
    if (edge("RB", b(5))) this.barCycles.R++;
    if (edge("A", b(0))) { this.jumpEdge = true; this.menu.activate = true; }
    if (edge("B", b(1))) this.menu.back = true;
    if (edge("X", b(2))) this.interact = true;       // doors / stairs / loot / trade
    if (edge("Y", b(3))) this.mapToggle = true;
    if (edge("Back", b(8))) this.invToggle = true;   // controller inventory
    if (edge("Start", b(9))) this.sheetToggle = true;
    // d-pad → menu navigation
    if (edge("DUp", b(12))) this.menu.up = true;
    if (edge("DDown", b(13))) this.menu.down = true;
    if (edge("DLeft", b(14))) this.menu.left = true;
    if (edge("DRight", b(15))) this.menu.right = true;
    // sticks cached for moveIntent()/takeLook()
    const dz = (v) => Math.sign(v)*Math.max(0,(Math.abs(v)-.18)/.82);
    this.padMove = [dz(gp.axes[0] || 0), dz(gp.axes[1] || 0)];
    this.padLook = [dz(gp.axes[2] || 0), dz(gp.axes[3] || 0)];
    this.padCrouch = b(1); // B held = crouch (in-game)
  }

  // WASD + pad left stick → normalized [x, z] intent, -Z forward (guide §3.2)
  moveIntent() {
    let x = 0, z = 0;
    const B = this.bind;
    if (this.keys.has(B.forward)) z -= 1;
    if (this.keys.has(B.back)) z += 1;
    if (this.keys.has(B.left)) x -= 1;
    if (this.keys.has(B.right)) x += 1;
    if (this.padMove) { x += this.padMove[0]; z += this.padMove[1]; }
    const l = Math.hypot(x, z);
    if (l > 1) { x /= l; z /= l; }
    return [x, z];
  }

  crouchToggleHeld() { return this.keys.has(this.bind.crouch) || this.padCrouch; }
  setBindings(b) { this.bind = { ...DEFAULT_BINDS, ...(b ?? {}) }; }

  // consume look deltas (mouse + pad right stick), returns {dx, dy} in pixels-ish
  takeLook(dt=1/60) {
    let dx = this.lookDX, dy = this.lookDY;
    this.lookDX = 0; this.lookDY = 0;
    if (this.padLook) { const k=Math.max(0,Math.min(.1,dt))*60;dx += this.padLook[0] * 14*k; dy += this.padLook[1] * 14*k; }
    if (this.invertY) dy = -dy;
    return { dx: dx * this.sensitivity, dy: dy * this.sensitivity };
  }

  takeGestures() { const g = this.pendingGestures; this.pendingGestures = []; return g; }
  takeWheel() { const w = this.wheel; this.wheel = 0; return w; }
  takeNumKey() { const n = this.numKey; this.numKey = 0; return n; }
  takeCycles(){const c={...this.barCycles};this.barCycles.L=this.barCycles.R=0;this.wheel=this.numKey=0;return c;}

  // controller menu edges (cleared on read) — main.js drives screen focus
  takeMenu() {
    const m = { ...this.menu };
    this.menu.up = this.menu.down = this.menu.left = this.menu.right = false;
    this.menu.activate = this.menu.back = false;
    return m;
  }

  // one-shot flags consumed by main.js
  takeFlags() {
    const f = {
      interact: this.interact, map: this.mapToggle, inv: this.invToggle,
      sheet: this.sheetToggle, spellbook: this.spellbook, mute: this.muteToggle,
      jump: this.jumpEdge, fullscreen: this.fullscreenToggle, escape: this.escapePressed,
    };
    this.interact = this.mapToggle = this.invToggle = false;
    this.sheetToggle = this.spellbook = this.muteToggle = false;
    this.jumpEdge = this.fullscreenToggle = this.escapePressed = false;
    return f;
  }

  dispose() {
    window.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("keyup", this._onKeyUp);
    window.removeEventListener("mousemove", this._onMouseMove);
    window.removeEventListener("mousedown", this._onMouseDown);
    window.removeEventListener("mouseup", this._onMouseUp);
    window.removeEventListener("blur", this._onBlur);
    document.removeEventListener("visibilitychange", this._onVis);
    this.canvas.removeEventListener("wheel", this._onWheel);
  }
}

export default Input;
