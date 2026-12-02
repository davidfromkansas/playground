/**
 * Ambient sound for a diorama, synthesised live with Web Audio (no sound
 * files to download). The mix follows what's in the square: a city hum and
 * passing traffic where there are buildings, surf where there's water, wind
 * in the trees, birdsong by day and crickets at night, rain when it rained,
 * a train rattling by when there are rail lines and a ship's horn now and
 * then over open water.
 */

export type Soundscape = {
  /** 0–1: how built up the square is. */
  city: number;
  /** 0–1: share of the square that's water. */
  water: number;
  /** 0–1: how leafy. */
  green: number;
  /** 0 by day, 1 at night. */
  night: number;
  /** Rain and snow intensity, 0–1. */
  rain: number;
  /** Wind speed (km/h). */
  wind: number;
  trains: number;
  boats: number;
};

const QUIET: Soundscape = {
  city: 0.3,
  water: 0,
  green: 0.3,
  night: 0,
  rain: 0,
  wind: 8,
  trains: 0,
  boats: 0,
};

export class Ambience {
  private ctx: AudioContext;
  private master: GainNode;
  private noise: AudioBuffer;
  private brown: AudioBuffer;
  private beds: Record<"city" | "traffic" | "surf" | "wind" | "rain", GainNode>;
  private trafficFilter!: BiquadFilterNode;
  private windFilter!: BiquadFilterNode;
  private mix: Soundscape = QUIET;
  private timers: number[] = [];
  private on = false;
  private nextSwell = 0;

  constructor() {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    // A gentle limiter so overlapping sounds never clip.
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(this.ctx.destination);
    this.noise = this.makeNoise(false);
    this.brown = this.makeNoise(true);
    this.beds = {
      city: this.bed(this.brown, (src) => {
        const lp = this.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 260;
        return src.connect(lp);
      }),
      traffic: this.bed(this.noise, (src) => {
        const bp = (this.trafficFilter = this.ctx.createBiquadFilter());
        bp.type = "bandpass";
        bp.frequency.value = 520;
        bp.Q.value = 0.6;
        return src.connect(bp);
      }),
      surf: this.bed(this.noise, (src) => {
        const lp = this.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 750;
        return src.connect(lp);
      }),
      wind: this.bed(this.noise, (src) => {
        const bp = (this.windFilter = this.ctx.createBiquadFilter());
        bp.type = "bandpass";
        bp.frequency.value = 420;
        bp.Q.value = 1.4;
        return src.connect(bp);
      }),
      rain: this.bed(this.noise, (src) => {
        const hp = this.ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 2200;
        return src.connect(hp);
      }),
    };
  }

  get playing() {
    return this.on;
  }

  /** Starts or resumes; must run inside a tap or key press the first time. */
  start() {
    if (this.on) return;
    this.on = true;
    void this.ctx.resume();
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0.9, now, 0.8);
    this.apply();
    this.schedule();
  }

  /** Fades out, then sleeps the audio so it costs nothing. */
  stop() {
    if (!this.on) return;
    this.on = false;
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0, now, 0.25);
    const ctx = this.ctx;
    setTimeout(() => {
      if (!this.on && ctx.state === "running") ctx.suspend().catch(() => {});
    }, 1200);
  }

  set(mix: Soundscape) {
    this.mix = mix;
    if (this.on) this.apply();
  }

  dispose() {
    this.stop();
    void this.ctx.close();
  }

  /* ---------------------------------------------------------------- */

  private makeNoise(brown: boolean) {
    const len = this.ctx.sampleRate * 4;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
    return buf;
  }

  /** A looping noise bed through a filter, into its own gain. */
  private bed(
    buf: AudioBuffer,
    shape: (src: AudioBufferSourceNode) => AudioNode,
  ) {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    // Different start points so the beds don't share a loop seam.
    src.start(0, Math.random() * 3.5);
    const g = this.ctx.createGain();
    g.gain.value = 0;
    shape(src).connect(g).connect(this.master);
    return g;
  }

  /** Sets each bed's level from the mix. */
  private apply() {
    const m = this.mix;
    const t = this.ctx.currentTime;
    const day = 1 - m.night;
    const lvl = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, t, 1.2);
    lvl(this.beds.city, 0.05 + m.city * 0.28 * (0.6 + 0.4 * day));
    lvl(this.beds.traffic, m.city * 0.09 * (0.5 + 0.5 * day));
    lvl(
      this.beds.wind,
      0.012 + Math.min(1, m.wind / 35) * 0.07 * (0.5 + m.green),
    );
    lvl(this.beds.rain, m.rain * 0.16);
    // The surf bed is shaped swell by swell in `waves`; this sets the floor.
    lvl(this.beds.surf, m.water * 0.04);
  }

  /** Runs `fn` after `ms`, while playing. */
  private later(ms: number, fn: () => void) {
    const id = window.setTimeout(() => {
      this.timers = this.timers.filter((x) => x !== id);
      if (this.on) fn();
    }, ms);
    this.timers.push(id);
  }

  private schedule() {
    this.waves();
    this.traffic();
    this.gusts();
    this.birds();
    this.crickets();
    this.events();
  }

  /** Swells roll in and wash out every several seconds. */
  private waves() {
    const m = this.mix;
    if (m.water > 0.02) {
      const g = this.beds.surf.gain;
      const t = Math.max(this.ctx.currentTime, this.nextSwell);
      const peak = m.water * (0.18 + Math.random() * 0.14);
      const floor = m.water * 0.04;
      const rise = 1.6 + Math.random() * 1.2,
        fall = 2.5 + Math.random() * 2;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(peak, t + rise);
      g.exponentialRampToValueAtTime(Math.max(0.001, floor), t + rise + fall);
      this.nextSwell = t + rise + fall * 0.8;
      this.later((rise + fall * 0.8) * 1000, () => this.waves());
    } else this.later(4000, () => this.waves());
  }

  /** Cars swishing past: the traffic band drifts in pitch and loudness. */
  private traffic() {
    const t = this.ctx.currentTime;
    this.trafficFilter.frequency.setTargetAtTime(
      380 + Math.random() * 500,
      t,
      0.8,
    );
    const base = this.mix.city * 0.09 * (1 - 0.5 * this.mix.night);
    this.beds.traffic.gain.setTargetAtTime(
      base * (0.5 + Math.random() * 1.1),
      t,
      0.7,
    );
    this.later(1200 + Math.random() * 1800, () => this.traffic());
  }

  private gusts() {
    const t = this.ctx.currentTime;
    this.windFilter.frequency.setTargetAtTime(
      300 + Math.random() * 500,
      t,
      1.5,
    );
    this.later(2500 + Math.random() * 3000, () => this.gusts());
  }

  /** One short tone with a pitch sweep, for chirps and calls. */
  private tone(opts: {
    at: number;
    f0: number;
    f1: number;
    dur: number;
    vol: number;
    type?: OscillatorType;
    pan?: number;
    lowpass?: number;
  }) {
    const { at, f0, f1, dur, vol } = opts;
    const o = this.ctx.createOscillator();
    o.type = opts.type ?? "sine";
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + Math.min(0.02, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    let node: AudioNode = o.connect(g);
    if (opts.lowpass) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = opts.lowpass;
      node = node.connect(lp);
    }
    const p = this.ctx.createStereoPanner();
    p.pan.value = opts.pan ?? Math.random() * 1.6 - 0.8;
    node.connect(p).connect(this.master);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  /** Songbirds in the trees by day; gulls crying over the water. */
  private birds() {
    const m = this.mix;
    const day = 1 - m.night;
    const t = this.ctx.currentTime + 0.05;
    if (day > 0.5 && m.rain < 0.5) {
      const r = Math.random();
      if (m.water > 0.1 && r < m.water * 0.45) {
        // A gull: a falling, slightly rough "kee-ow", sometimes twice.
        const pan = Math.random() * 1.6 - 0.8;
        const n = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++)
          this.tone({
            at: t + i * 0.42,
            f0: 1500 + Math.random() * 300,
            f1: 800,
            dur: 0.34,
            vol: 0.035,
            type: "sawtooth",
            lowpass: 2400,
            pan,
          });
      } else if (Math.random() < 0.25 + m.green) {
        // A songbird: a quick run of rising or falling notes.
        const pan = Math.random() * 1.6 - 0.8;
        const base = 2600 + Math.random() * 2600;
        const up = Math.random() < 0.5;
        const n = 2 + Math.floor(Math.random() * 6);
        const gap = 0.07 + Math.random() * 0.08;
        for (let i = 0; i < n; i++) {
          const f = base * (1 + (Math.random() - 0.5) * 0.15);
          this.tone({
            at: t + i * gap,
            f0: up ? f * 0.75 : f * 1.2,
            f1: up ? f * 1.2 : f * 0.7,
            dur: gap * 0.8,
            vol: 0.018 + m.green * 0.02,
            pan,
          });
        }
      }
    }
    const busy = 0.4 + m.green + m.water * 0.5;
    this.later((1200 + Math.random() * 3800) / busy, () => this.birds());
  }

  /** Crickets after dark: trills of quick pulses. */
  private crickets() {
    const m = this.mix;
    if (m.night > 0.5 && m.rain < 0.5) {
      const t = this.ctx.currentTime + 0.05;
      const voices = 1 + Math.round(m.green * 3);
      for (let v = 0; v < voices; v++) {
        const f = 4200 + Math.random() * 900;
        const pan = Math.random() * 1.6 - 0.8;
        const start = t + Math.random() * 0.6;
        for (let i = 0; i < 3; i++)
          this.tone({
            at: start + i * 0.055,
            f0: f,
            f1: f * 0.99,
            dur: 0.04,
            vol: 0.008 + m.green * 0.01,
            pan,
          });
      }
    }
    this.later(700 + Math.random() * 500, () => this.crickets());
  }

  /** Now and then: a car horn, a passing train, a ship's horn. */
  private events() {
    const m = this.mix;
    const t = this.ctx.currentTime + 0.05;
    const r = Math.random();
    if (r < 0.35 && m.city > 0.25) {
      // Two short beeps of a distant car horn.
      const pan = Math.random() * 1.4 - 0.7;
      const n = Math.random() < 0.5 ? 1 : 2;
      for (let i = 0; i < n; i++)
        for (const f of [392, 494])
          this.tone({
            at: t + i * 0.22,
            f0: f,
            f1: f,
            dur: 0.16,
            vol: 0.012,
            type: "square",
            lowpass: 1200,
            pan,
          });
    } else if (r < 0.6 && m.trains > 0) this.train(t);
    else if (r < 0.75 && m.boats > 0 && m.water > 0.1)
      for (const f of [98, 147])
        this.tone({
          at: t,
          f0: f,
          f1: f * 0.99,
          dur: 2.2,
          vol: 0.035,
          type: "sawtooth",
          lowpass: 500,
          pan: Math.random() - 0.5,
        });
    this.later(9000 + Math.random() * 14000, () => this.events());
  }

  /** A train rattles past: wheels clacking over rail joints, and a horn. */
  private train(t: number) {
    const dur = 7;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 900;
    bp.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    // Clack-clack pairs, swelling as it passes and fading away.
    for (let k = 0; k < dur * 3; k++) {
      const at = t + k / 3;
      const env = Math.sin((k / (dur * 3)) * Math.PI);
      for (const d of [0, 0.09]) {
        g.gain.setValueAtTime(0.0001, at + d);
        g.gain.linearRampToValueAtTime(0.05 * env + 0.0001, at + d + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, at + d + 0.07);
      }
    }
    const pan = this.ctx.createStereoPanner();
    pan.pan.setValueAtTime(-0.7, t);
    pan.pan.linearRampToValueAtTime(0.7, t + dur);
    src.connect(bp).connect(g).connect(pan).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.2);
    for (const f of [311, 370])
      this.tone({
        at: t + 1.2,
        f0: f,
        f1: f * 0.98,
        dur: 1.1,
        vol: 0.014,
        type: "triangle",
        pan: -0.3,
      });
  }
}
