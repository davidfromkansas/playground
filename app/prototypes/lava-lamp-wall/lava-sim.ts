import { glassRadius, LAMPS, MAX_BLOBS } from "./data";

/**
 * Wax blobs in every lamp. Heat from the bulb makes wax lighter than the
 * liquid so it rises; it cools at the top and sinks again. Small random
 * kicks and the shape of the glass keep every lamp doing something different.
 *
 * Pure logic with no rendering: `texture` holds x, y, z, radius per blob
 * (radius 0 = unused) in the layout the lamp shader reads.
 */
export class LavaSim {
  readonly texture = new Float32Array(LAMPS * MAX_BLOBS * 4);
  private vy = new Float32Array(LAMPS * MAX_BLOBS);
  private temp = new Float32Array(LAMPS * MAX_BLOBS);
  private phase = new Float32Array(LAMPS * MAX_BLOBS);
  private size = new Float32Array(LAMPS * MAX_BLOBS);
  private rng: () => number;
  blobs = 5;

  constructor(seed: number) {
    this.rng = mulberry32(seed);
    for (let i = 0; i < LAMPS * MAX_BLOBS; i++) {
      this.size[i] = 0.035 + this.rng() * 0.035;
      this.phase[i] = this.rng() * Math.PI * 2;
      this.temp[i] = this.rng();
      const o = i * 4;
      this.texture[o] = (this.rng() - 0.5) * 0.08;
      this.texture[o + 1] = 0.08 + this.rng() * 0.8;
      this.texture[o + 2] = (this.rng() - 0.5) * 0.08;
    }
  }

  /** Advance by dt seconds. heat is 1..10. */
  step(dt: number, heat: number, time: number) {
    const t = this.texture;
    const warm = 0.12 + heat * 0.03;
    for (let lamp = 0; lamp < LAMPS; lamp++) {
      for (let b = 0; b < MAX_BLOBS; b++) {
        const i = lamp * MAX_BLOBS + b;
        const o = i * 4;
        if (b >= this.blobs) {
          t[o + 3] = 0;
          continue;
        }
        const r = this.size[i];
        let y = t[o + 1];
        // Bulb at the bottom heats; the top of the bottle cools faster.
        if (y < 0.18) this.temp[i] += warm * dt * (1 + this.rng());
        else this.temp[i] -= (0.05 + y * 0.12) * dt;
        this.temp[i] = Math.min(1.2, Math.max(-0.2, this.temp[i]));
        const lift = (this.temp[i] - 0.5) * 0.55;
        this.vy[i] += (lift - this.vy[i] * 1.6) * dt;
        this.vy[i] += (this.rng() - 0.5) * 0.06 * dt;
        y += this.vy[i] * dt;
        const lo = r * 0.6;
        const hi = 1 - r * 1.2;
        if (y < lo) {
          y = lo;
          this.vy[i] = Math.abs(this.vy[i]) * 0.2;
        }
        if (y > hi) {
          y = hi;
          this.vy[i] = -Math.abs(this.vy[i]) * 0.2;
        }
        t[o + 1] = y;
        // Sideways wander, kept inside the glass at this height.
        const p = this.phase[i];
        const room = Math.max(0, glassRadius(y) - r * 0.9);
        const sway = Math.min(room, 0.06);
        t[o] = Math.sin(time * 0.31 + p) * sway;
        t[o + 2] = Math.cos(time * 0.23 + p * 1.7) * sway;
        // Hot wax stretches a little as it rises.
        t[o + 3] = r * (1 + Math.min(0.25, Math.abs(this.vy[i]) * 1.5));
      }
    }
  }

  /** A hand passing by the wall: shove nearby lamps. */
  stir(lamp: number, strength: number) {
    if (lamp < 0 || lamp >= LAMPS) return;
    for (let b = 0; b < MAX_BLOBS; b++) {
      const i = lamp * MAX_BLOBS + b;
      this.vy[i] += (this.rng() - 0.5) * strength;
      this.temp[i] += (this.rng() - 0.3) * strength;
    }
  }
}

/** Small seeded generator for the animation only; never used for keys. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
