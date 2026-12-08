// sim/rng.js — deterministic seeded randomness (mulberry32). No deps, no DOM.
// Every random decision in the sim flows through an Rng instance derived from a
// seed, so identical seeds produce identical runs (MP-ready determinism, §16).

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  constructor(seed) { this.seed = seed >>> 0; this.a = this.seed; }
  next() {
    let a = this.a | 0; a = (a + 0x6D2B79F5) | 0; this.a = a;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  float() { return this.next(); }
  // uniform integer in [min, max] inclusive
  int(min, max) { return min + Math.floor(this.next() * (max - min + 1)); }
  // true with probability p
  chance(p) { return this.next() < p; }
  // uniform pick from array
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  // weighted pick: entries [value, weight]
  weighted(entries) {
    let total = 0;
    for (const e of entries) total += e[1];
    let r = this.next() * total;
    for (const e of entries) { r -= e[1]; if (r <= 0) return e[0]; }
    return entries[entries.length - 1][0];
  }
  // roll NdM(+K) — dice: [n, m] or [n, m, k]
  roll(dice) {
    const [n, m, k = 0] = dice;
    let s = k;
    for (let i = 0; i < n; i++) s += this.int(1, m);
    return s;
  }
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  // derive an independent child stream (e.g. one per floor)
  child(tag) {
    let h = this.seed ^ 0x9E3779B9;
    for (const c of String(tag)) h = Math.imul(h ^ c.charCodeAt(0), 0x85EBCA6B) >>> 0;
    return new Rng(h ^ (this.int(0, 0x7fffffff) * 31));
  }
  // serialize/restore exact stream position (save & quit mid-run)
  save() { return { seed: this.seed, a: this.a }; }
  static restore(s) { const r = new Rng(s.seed); r.a = s.a; return r; }
}

export const newRunSeed = () => (Math.random() * 0xFFFFFFFF) >>> 0;
