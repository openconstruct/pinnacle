// Stream compressed music through one media element, without a decoded PCM cache.
export class MusicPlayer {
  constructor() {
    this.ctx = null;
    this.bus = null;
    this.files = [];
    this.source = null;
    this.onEnded = null;
    this.generation = 0;
    this.timer = null;
  }

  attach(ctx, bus) {
    this.ctx = ctx;
    this.bus = bus;
    ctx?.resume?.().catch?.(() => {});
  }

  setList(files) {
    this.files = Array.isArray(files)
      ? files.filter(f => typeof f === "string" && !/[\\/]/.test(f)) : [];
    this.bag = [];
  }

  get playing() { return !!this.source; }

  async loadManifest() {
    if (this.files.length) return this.files;
    try {
      const res = await fetch("audio/music/manifest.json", { cache: "no-cache" });
      if (res.ok) this.setList((await res.json()).files);
    } catch { /* No music manifest: gameplay still works. */ }
    return this.files;
  }

  pick(exclude) {
    if (!this.files.length) return null;
    if (!this.bag?.length) {
      this.bag = this.files.slice();
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
      }
      if (this.bag.length > 1 && this.bag.at(-1) === exclude) {
        [this.bag[0], this.bag[this.bag.length - 1]] = [this.bag.at(-1), this.bag[0]];
      }
    }
    return this.bag.pop();
  }

  playLocal(leadMs = 800) {
    const file = this.pick(this.current);
    if (file) this.playFile(file, leadMs);
  }

  playFile(file, delayMs = 0, startAt = null) {
    if (!this.ctx || !this.bus || typeof file !== "string" || /[\\/]/.test(file)) return;
    this.stop();
    const generation = this.generation;
    // Keep the original deadline so loading time is included in the seek offset.
    const deadline = performance.now() + delayMs;
    const media = new window.Audio();
    media.preload = "auto";
    media.src = "audio/music/" + encodeURIComponent(file);
    const node = this.ctx.createMediaElementSource(media);
    node.connect(this.bus);
    this.source = { media, node };
    this.current = file;

    const start = () => {
      if (generation !== this.generation) return;
      const remaining = deadline - performance.now();
      if (remaining > 0) {
        this.timer = setTimeout(start, remaining);
        return;
      }
      const offset = Math.max(0, -remaining / 1000);
      if (Number.isFinite(media.duration) && offset >= media.duration) {
        this.stop();
        this.onEnded?.(file, startAt);
        return;
      }
      if (Math.abs(media.currentTime - offset) > 0.1) media.currentTime = offset;
      media.play().catch(() => {
        // A suspended browser may require another gesture before playback.
        if (generation === this.generation) {
          this.unlock = () => { this.unlock = null; start(); };
          document.addEventListener("pointerdown", this.unlock, { once: true });
        }
      });
    };
    media.oncanplay = () => { media.oncanplay = null; start(); };
    media.onended = () => {
      if (generation === this.generation) {
        this.stop();
        this.onEnded?.(file, startAt);
      }
    };
    media.onerror = () => {
      if (generation === this.generation) {
        console.warn("[music] Unable to load", file);
        this.stop();
      }
    };
    media.load();
  }

  stop() {
    this.generation++;
    clearTimeout(this.timer);
    if (this.unlock) {
      document.removeEventListener("pointerdown", this.unlock);
      this.unlock = null;
    }
    const source = this.source;
    this.source = null;
    if (source) {
      source.media.oncanplay = source.media.onended = source.media.onerror = null;
      source.media.pause();
      source.media.removeAttribute("src");
      source.media.load();
      source.node.disconnect();
    }
  }
}

export default MusicPlayer;
