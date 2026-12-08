import {AnimalVoices, animalProfile} from './animal-voices.js';
// client/audio/audio.js — WebAudio synth, zero assets (guide PART 7 + P7).
// Master 0.5; mute on N (M is the map toggle per §4.3/§4.5 — PART 7's "M mutes"
// conflicts; map wins, logged in QUESTIONS.md). Context resumes on first gesture.
// Ambience: brown-noise loop → lowpass + 55 Hz hum above floor 20, rising w/ depth.
// Footsteps: 80 ms filtered noise, tone by floor material. Six distinct trap sounds.
// Species voices: formant calls, combat transitions, stereo position and bounded polyphony.

export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;   // MAIN volume (slider + N-mute zeroes it)
    this.sfx = null;      // SFX volume: everything synthesized below
    this.musicBus = null; // MUSIC volume: the streamed score (music.js)
    this.volumes = { master: 0.5, sfx: 1, music: 0.55 };
    this.ambienceOn = false;
    this.lastStep = 0;
    this.lastGrowl = 0;
    this.animals = new AnimalVoices(this);
    this.gainScale = 1;   // distance falloff for the event being played (event())
    this.noiseBuf = null; // ONE shared noise buffer (P3: was rebuilt in JS per sound)
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return true;
    }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return false;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volumes.master;
    this.master.connect(this.ctx.destination);
    this.sfx = this.ctx.createGain();
    this.sfx.gain.value = this.volumes.sfx;
    this.sfx.connect(this.master);
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.volumes.music;
    this.musicBus.connect(this.master);
    this.startAmbience();
    return true;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volumes.master;
  }

  // Options sliders (owner 2026-10-05): main / sfx / music, independent
  setVolumes(v) {
    Object.assign(this.volumes, v);
    if (!this.master) return;
    this.master.gain.value = this.muted ? 0 : this.volumes.master;
    this.sfx.gain.value = this.volumes.sfx;
    this.musicBus.gain.value = this.volumes.music;
  }

  // ---- primitives ----
  noiseBuffer(seconds = 1) {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * seconds, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { // brown-ish
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
    return b;
  }

  burst({ dur = 0.08, freq = 800, type = "sine", gain = 0.3, slideTo = null, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    gain *= this.gainScale;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(this.sfx);
    o.onended=()=>{o.disconnect();g.disconnect();};
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  noise({ dur = 0.08, freq = 1200, q = 1, gain = 0.25, delay = 0, slideTo = null }) {
    if (!this.ctx || this.muted) return;
    gain *= this.gainScale;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    this.noiseBuf ??= this.noiseBuffer(4);
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass"; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
    if (slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(this.sfx);
    src.onended=()=>{src.disconnect();f.disconnect();g.disconnect();};
    src.start(t0, Math.random() * 3.5); src.stop(t0 + dur + 0.05); // random offset: no audible repeats
  }

  // ---- synthetic voice: a vocaloid-ish formant singer (owner 2026-10-05) ----
  // Sawtooth glottal source (+ a detuned twin and vibrato) through three formant
  // band-passes. Notes are quantized to a pentatonic scale so crew CHANT in tune.
  sing(notes, vowels, { dur = 0.22, gain = 0.16, delay = 0, vib = 5.5, glide = 0.04 } = {}) {
    if (!this.ctx || this.muted) return;
    gain *= this.gainScale;
    const FORM = { a: [800, 1150, 2900], e: [530, 1840, 2480], i: [270, 2140, 2950], o: [570, 840, 2410], u: [300, 870, 2240] };
    const t0 = this.ctx.currentTime + delay;
    const end = t0 + dur * notes.length;
    const nodes=[],src = this.ctx.createGain(); src.gain.value = 1;nodes.push(src);let finished=0;
    const mk = (detune) => {
      const o = this.ctx.createOscillator(); o.type = "sawtooth"; o.detune.value = detune;
      const lfo = this.ctx.createOscillator(); lfo.frequency.value = vib;
      const lg = this.ctx.createGain();nodes.push(o,lfo,lg);o.onended=()=>{if(++finished===2)for(const node of nodes)node.disconnect();};lg.gain.value = 9; // cents of vibrato
      lfo.connect(lg).connect(o.detune); lfo.start(t0); lfo.stop(end + 0.1);
      o.start(t0); o.stop(end + 0.1);
      notes.forEach((f, i) => o.frequency[i ? "exponentialRampToValueAtTime" : "setValueAtTime"](f, t0 + i * dur + (i ? glide : 0)));
      o.connect(src);
    };
    mk(-6); mk(7);
    const out = this.ctx.createGain();nodes.push(out);out.gain.setValueAtTime(0.0001, t0);
    notes.forEach((_, i) => { const s = t0 + i * dur; out.gain.linearRampToValueAtTime(gain, s + 0.03); out.gain.setValueAtTime(gain, s + dur * 0.7); out.gain.linearRampToValueAtTime(i === notes.length - 1 ? 0.0001 : gain * 0.35, s + dur); });
    for (let k = 0; k < 3; k++) {
      const f = this.ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = [9, 11, 12][k];
      vowels.forEach((v, i) => f.frequency.setTargetAtTime((FORM[v] ?? FORM.a)[k], t0 + i * dur, 0.025));
      const g = this.ctx.createGain();nodes.push(f,g);g.gain.value = [1, 0.55, 0.25][k];
      src.connect(f).connect(g).connect(out);
    }
    out.connect(this.sfx);
  }

  // Tower-crew voices by race: dwarf low, human mid, elf high.
  crewVoice(v, race, seed = 1) {
    const base = { dwarf: 98, human: 147, elf: 220 }[race] ?? 147;
    const R = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2]; // pentatonic ladder
    const pick = (i) => base * R[(Math.abs(seed * 7 + i * 3 + (i * i)) ) % R.length];
    if (v === "shout") this.sing([pick(2) * 1.25, pick(1)], ["a", "o"], { dur: 0.16, gain: 0.2 });
    else if (v === "hurt") this.sing([pick(3), pick(0) * 0.8], ["o", "u"], { dur: 0.1, gain: 0.18, glide: 0.07 });
    else if (v === "die") this.sing([pick(4), pick(2), pick(0) * 0.7], ["a", "o", "u"], { dur: 0.22, gain: 0.2, vib: 6.5, glide: 0.1 });
    else this.sing([pick(0), pick(2), pick(4), pick(3)], ["a", "i", "e", "o"], { dur: 0.15, gain: 0.15 }); // chant (casting)
  }

  // Every spell its own cue: the school sets the instrument, the spell id sets the tune.
  spellSound(id, school) {
    let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const R = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2, 9 / 4];
    const f = (b, i = 0) => b * R[(h + i * 3) % R.length];
    const shape = h % 4;
    switch (school) {
      case "ballista": // stone and metal: clanks and rattles
        this.burst({ dur: 0.1, freq: f(220), type: "square", gain: 0.12 });
        this.noise({ dur: 0.14 + shape * 0.03, freq: f(1400), q: 4, gain: 0.16, delay: 0.02 });
        if (shape > 1) this.burst({ dur: 0.08, freq: f(330, 1), type: "triangle", gain: 0.1, delay: 0.09 }); break;
      case "viscus": // water: bubbling glides
        for (let i = 0; i <= shape; i++) this.burst({ dur: 0.11, freq: f(300, i), slideTo: f(300, i) * 1.8, gain: 0.12, delay: i * 0.07 }); break;
      case "miasma": // gas: hiss with a sour wobble
        this.noise({ dur: 0.3 + shape * 0.05, freq: f(2600), q: 1.2, gain: 0.14, slideTo: 900 });
        this.burst({ dur: 0.25, freq: f(140), slideTo: f(140) * 0.7, type: "sawtooth", gain: 0.07 }); break;
      case "plasma": // electric: zaps
        for (let i = 0; i < 2 + (shape > 1 ? 1 : 0); i++) this.burst({ dur: 0.09, freq: f(900, i), slideTo: f(250, i), type: "sawtooth", gain: 0.12, delay: i * 0.06 });
        this.noise({ dur: 0.1, freq: 4000, q: 0.7, gain: 0.08 }); break;
      case "pneuma": // air: rising whoosh
        this.noise({ dur: 0.35, freq: f(500), q: 1.5, gain: 0.5, slideTo: f(3200) });
        if (shape) this.burst({ dur: 0.2, freq: f(660), type: "sine", gain: 0.06, delay: 0.1 }); break;
      case "vita": // life: warm chime arpeggio
        for (let i = 0; i < 3; i++) this.burst({ dur: 0.28, freq: f(392, i * 2), type: "triangle", gain: 0.05, delay: i * 0.08 }); break;
      default: this.wand();
    }
  }

  // ---- ambience ----
  startAmbience() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(4);
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 220;
    this.ambGain = this.ctx.createGain();
    this.ambGain.gain.value = 0.05;
    src.connect(lp).connect(this.ambGain).connect(this.sfx);
    src.start();
    // 55 Hz ship hum (gain driven per-floor by setDepth)
    const hum = this.ctx.createOscillator();
    hum.type = "sine"; hum.frequency.value = 55;
    this.humGain = this.ctx.createGain();
    this.humGain.gain.value = 0;
    hum.connect(this.humGain).connect(this.sfx);
    hum.start();
    this.ambienceOn = true;
  }

  setDepth(floor) {
    if (!this.ctx || !this.ambienceOn) return;
    // hum above floor 20, rising slowly with depth (PART 7)
    const k = floor >= 20 ? Math.min(1, (floor - 20) / 80) : 0;
    this.humGain.gain.setTargetAtTime(k * 0.035, this.ctx.currentTime, 1.5);
  }

  // ---- mapped sounds ----
  uiClick() { this.burst({ dur: 0.05, freq: 900, gain: 0.12 }); }
  swing() { this.noise({ dur: 0.09, freq: 2400, q: 0.8, gain: 0.12 }); }
  bow() { this.noise({ dur: 0.12, freq: 1800, q: 2, gain: 0.15, slideTo: 700 }); }
  wand() { this.burst({ dur: 0.18, freq: 1400, slideTo: 500, gain: 0.15 }); }
  chest() { this.noise({ dur: 0.2, freq: 500, q: 1.5, gain: 0.2 }); this.burst({ dur: 0.12, freq: 330, gain: 0.12, delay: 0.08 }); }
  door() { this.noise({ dur: 0.4, freq: 650, q: 3, gain: 0.14, slideTo: 260 }); this.burst({ dur: 0.25, freq: 180, slideTo: 90, type: "sawtooth", gain: 0.08, delay: 0.05 }); }
  foeHit() { this.noise({ dur: 0.07, freq: 900, q: 1, gain: 0.2 }); }
  foeDie(tier = 1) { this.burst({ dur: 0.25, freq: 300 - tier * 20, slideTo: 70, type: "sawtooth", gain: 0.2 }); }
  playerHurt() { this.burst({ dur: 0.2, freq: 140, slideTo: 60, type: "sawtooth", gain: 0.3 }); }
  levelup() { [523, 659, 784].forEach((f, i) => this.burst({ dur: 0.14, freq: f, gain: 0.16, delay: i * 0.09 })); }
  deathDrone() { this.burst({ dur: 1.6, freq: 110, slideTo: 40, type: "sawtooth", gain: 0.25 }); }
  res() { [392, 523].forEach((f, i) => this.burst({ dur: 0.2, freq: f, gain: 0.15, delay: i * 0.12 })); }

  trap(school) {
    switch (school) {
      case "ballista": this.noise({ dur: 0.3, freq: 150, q: 0.7, gain: 0.4 }); this.burst({ dur: 0.4, freq: 220, slideTo: 50, gain: 0.25 }); break; // rock thud + falling sine
      case "viscus": this.noise({ dur: 0.5, freq: 2500, q: 0.6, gain: 0.25, slideTo: 400 }); break; // splash sweep
      case "miasma": this.noise({ dur: 2.0, freq: 5000, q: 0.5, gain: 0.12 }); break; // 2 s hiss
      case "plasma": this.burst({ dur: 0.3, freq: 2000, slideTo: 200, type: "square", gain: 0.18 }); break; // zap pitch-drop
      case "pneuma": this.burst({ dur: 0.8, freq: 600, slideTo: 900, gain: 0.12 }); this.burst({ dur: 0.8, freq: 605, slideTo: 910, gain: 0.12 }); break; // detuned glide
      case "vita": this.noise({ dur: 0.6, freq: 3000, q: 3, gain: 0.1 }); break; // soft crackle
      default: this.noise({ dur: 0.2, freq: 800, gain: 0.2 }); break;
    }
  }

  growl(tier = 1) {
    this.burst({ dur: 0.5, freq: 140 - tier * 12, slideTo: 60, type: "sawtooth", gain: 0.1 });
  }

  step(material = "stone") {
    // 80 ms bursts; tone by floor material (PART 7)
    const freq = material.includes("plank") || material.includes("wood") ? 500
      : material.includes("grate") || material.includes("metal") || material.includes("plate") ? 2200
      : material.includes("dirt") || material.includes("moss") || material.includes("vita") ? 350
      : material.includes("tile") || material.includes("viscus") ? 1400
      : 900;
    this.noise({ dur: 0.08, freq, q: 1.2, gain: 0.1 });
  }

  // ---- per-frame: footsteps from movement + ambient growls near foes ----
  frame(snap, plan, moving, now) {
    if (!this.ctx || this.muted || !snap?.you) return;
    if (moving && now - this.lastStep > 380) {
      this.lastStep = now;
      this.step(this.floorMaterialAt(snap, plan));
    }
    this.animals.frame(snap,now);
  }

  floorMaterialAt(snap, plan) {
    if (!plan || !snap.you) return "stone";
    const px = Math.floor(snap.you.pos[0]), pz = Math.floor(snap.you.pos[2]);
    for (const r of plan.rooms ?? []) {
      if (px >= r.x && px < r.x + r.w && pz >= r.z && pz < r.z + r.h) return r.floorTex ?? "stone";
    }
    return "stone";
  }

  // ---- sim event → sound (called from main.js onEvent) ----
  event(e, snap) {
    if (!this.ctx || this.muted) return;
    const vol = (pos) => {
      if (!pos || !snap?.you) return 1;
      const d = Math.hypot(pos[0] - snap.you.pos[0], (pos[2] ?? pos[1] ?? 0) - snap.you.pos[2]);
      return Math.max(0.05, 1 - d / 30);
    };
    // falloff was computed but never applied (review #17): co-op partners'
    // swings across the floor played at full volume
    this.gainScale = vol(e.pos);
    try { this.playEvent(e); } finally { this.gainScale = 1; }
  }

  playEvent(e) {
    switch (e.t) {
      case "sound": {
        const s = e.s;
        if (s === "swing") this.swing();
        else if (s === "bow") this.bow();
        else if (s === "wand") this.wand();
        else if (s === "spell") this.spellSound(e.spell, e.school);
        else if (s === "voice") this.crewVoice(e.v, e.race, e.seed);
        else if (s === "chest") this.chest();
        else if (s === "door") this.door();
        else if (s === "foe_die") this.foeDie(1);
        else if (s.startsWith("trap_")) this.trap(s.slice(5));
        break;
      }
      case "hit": this.foeHit(); break;
      case "kill": if (!animalProfile(e.foeId)) this.foeDie(e.tier ?? 1); break;
      case "damage": this.playerHurt(); break;
      case "levelup": this.levelup(); break;
      case "death": this.deathDrone(); break;
      case "resurrect": this.res(); break;
      default: break;
    }
  }
}

export default Audio;
