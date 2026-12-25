// Procedural WebAudio sound effects (no external files needed)
export class Sfx {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  noise: AudioBuffer | null = null;
  volume = 0.7;
  private last: Record<string, number> = {};

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 1.5;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  private out(gain: number, pan: number): AudioNode | null {
    if (!this.ctx || !this.master) return null;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    if (pan !== 0 && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      p.connect(this.master);
    } else g.connect(this.master);
    return g;
  }

  private burst(dest: AudioNode, dur: number, freq: number, q: number, type: BiquadFilterType, vol: number, delay = 0, sweepTo?: number) {
    if (!this.ctx || !this.noise) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    const t0 = this.ctx.currentTime + delay;
    f.frequency.setValueAtTime(freq, t0);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.05);
  }

  private tone(dest: AudioNode, f0: number, f1: number, dur: number, vol: number, type: OscillatorType = "sine", delay = 0) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    o.type = type;
    const t0 = this.ctx.currentTime + delay;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  private throttle(key: string, ms: number): boolean {
    const now = performance.now();
    if (now - (this.last[key] || 0) < ms) return false;
    this.last[key] = now;
    return true;
  }

  shoot(type: string, vol = 1, pan = 0) {
    if (!this.ctx || !this.throttle("sh" + (vol < 1 ? "r" : "p"), 25)) return;
    const o = this.out(0.9 * vol, pan);
    if (!o) return;
    switch (type) {
      case "pistol":
      case "revolver":
        this.burst(o, 0.18, 2600, 0.8, "bandpass", 1.0, 0, 500);
        this.tone(o, 190, 60, 0.14, type === "revolver" ? 1.0 : 0.6, "triangle");
        if (type === "revolver") this.burst(o, 0.5, 900, 0.5, "lowpass", 0.5, 0.02, 200);
        break;
      case "smg":
        this.burst(o, 0.1, 3200, 0.9, "bandpass", 0.9, 0, 800);
        this.tone(o, 220, 80, 0.07, 0.5, "triangle");
        break;
      case "rifle":
      case "lmg":
        this.burst(o, 0.17, 2000, 0.7, "bandpass", 1.0, 0, 400);
        this.tone(o, 150, 45, 0.15, 0.8, "triangle");
        break;
      case "shotgun":
        this.burst(o, 0.38, 1400, 0.5, "lowpass", 1.4, 0, 250);
        this.tone(o, 110, 35, 0.3, 1.0, "sawtooth");
        break;
      case "sniper":
        this.burst(o, 0.6, 1800, 0.6, "lowpass", 1.5, 0, 150);
        this.tone(o, 90, 28, 0.5, 1.1, "triangle");
        this.burst(o, 0.8, 600, 0.4, "lowpass", 0.5, 0.08, 120);
        break;
      case "launcher":
        this.burst(o, 0.7, 700, 0.5, "lowpass", 1.2, 0, 120);
        this.tone(o, 80, 30, 0.5, 0.8, "sawtooth");
        break;
      default:
        this.burst(o, 0.12, 2500, 0.8, "bandpass", 0.8);
    }
  }

  reload(stage: number) {
    const o = this.out(0.5, 0);
    if (!o) return;
    if (stage === 0) {
      this.burst(o, 0.05, 1800, 3, "bandpass", 0.6);
      this.tone(o, 400, 200, 0.06, 0.3, "square");
    } else {
      this.burst(o, 0.06, 2800, 3, "bandpass", 0.7);
      this.tone(o, 600, 300, 0.07, 0.3, "square");
      this.burst(o, 0.05, 1500, 3, "bandpass", 0.7, 0.09);
    }
  }

  empty() {
    const o = this.out(0.5, 0);
    if (o) this.tone(o, 900, 700, 0.04, 0.3, "square");
  }

  hit(head: boolean) {
    const o = this.out(0.6, 0);
    if (!o) return;
    if (head) {
      this.tone(o, 1500, 1900, 0.09, 0.5, "sine");
      this.tone(o, 2200, 2600, 0.08, 0.3, "sine", 0.03);
    } else this.tone(o, 900, 700, 0.06, 0.4, "sine");
  }

  kill() {
    const o = this.out(0.6, 0);
    if (!o) return;
    this.tone(o, 520, 780, 0.1, 0.4, "triangle");
    this.tone(o, 780, 1170, 0.15, 0.4, "triangle", 0.08);
  }

  hurt() {
    if (!this.throttle("hurt", 120)) return;
    const o = this.out(0.7, 0);
    if (!o) return;
    this.burst(o, 0.15, 500, 1, "lowpass", 0.8);
    this.tone(o, 160, 70, 0.18, 0.6, "sawtooth");
  }

  step(sprint: boolean) {
    const o = this.out(sprint ? 0.22 : 0.14, 0);
    if (o) this.burst(o, 0.07, 280, 1, "lowpass", 0.8);
  }

  jump() {
    const o = this.out(0.2, 0);
    if (o) this.burst(o, 0.1, 400, 1, "lowpass", 0.5);
  }

  explosion(dist: number) {
    if (!this.ctx) return;
    const vol = Math.max(0.15, 1 - dist / 60);
    const o = this.out(1.4 * vol, 0);
    if (!o) return;
    this.burst(o, 1.1, 900, 0.5, "lowpass", 1.6, 0, 70);
    this.tone(o, 90, 25, 0.9, 1.2, "sawtooth");
  }

  pickup() {
    const o = this.out(0.5, 0);
    if (!o) return;
    this.tone(o, 600, 900, 0.1, 0.4, "triangle");
    this.tone(o, 900, 1300, 0.12, 0.4, "triangle", 0.07);
  }

  ui(kind: "click" | "alert" | "win" | "lose") {
    const o = this.out(0.5, 0);
    if (!o) return;
    if (kind === "click") this.tone(o, 700, 500, 0.05, 0.3, "square");
    else if (kind === "alert") {
      this.tone(o, 440, 440, 0.15, 0.4, "square");
      this.tone(o, 660, 660, 0.2, 0.4, "square", 0.17);
    } else if (kind === "win") {
      [523, 659, 784, 1047].forEach((f, i) => this.tone(o, f, f, 0.25, 0.4, "triangle", i * 0.13));
    } else {
      [392, 330, 262, 196].forEach((f, i) => this.tone(o, f, f * 0.98, 0.3, 0.4, "triangle", i * 0.16));
    }
  }

  zombie(pan: number, dist: number) {
    if (!this.throttle("zm", 400)) return;
    const o = this.out(Math.max(0.05, 0.5 - dist / 60), pan);
    if (!o) return;
    this.tone(o, 110 + Math.random() * 50, 60, 0.5, 0.5, "sawtooth");
    this.burst(o, 0.5, 400, 2, "bandpass", 0.3);
  }
}
