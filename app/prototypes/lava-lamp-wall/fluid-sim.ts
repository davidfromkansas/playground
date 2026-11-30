import {
  COLS,
  glassRadius,
  LAMPS,
  MAX_PARTICLES,
  ROWS,
  VOL_R,
  VOL_Y0,
  VOL_Y1,
  VOX,
} from "./data";

/**
 * Wax as a small particle fluid, one set per lamp, in lamp units
 * (glass from y = 0 to 1, centred on x = z = 0).
 *
 * The physics of a real lamp, simplified:
 * - The bulb heats wax at the bottom; the liquid is cooler higher up.
 * - Warm wax expands and becomes lighter than the liquid (buoyancy), so it
 *   rises; at the top it cools, gets denser and sinks.
 * - Heat spreads between touching wax, so a blob warms and moves as one.
 * - Cohesion (surface tension) holds wax together, so blobs stretch into
 *   columns and pinch off instead of falling apart; short-range pressure
 *   keeps it from collapsing.
 * - The liquid is thick, so motion is slow and heavily damped.
 *
 * Pure logic: no DOM, no WebGL. Runs in a worker (fluid.worker.ts).
 */

const H = 0.085; // interaction range
const REST = 0.05; // spacing wax settles at
const KERNEL = 0.06; // splat radius for the density volume
const N = MAX_PARTICLES;

export type FluidParams = { heat: number; wax: number };

export class FluidSim {
  readonly px = new Float32Array(LAMPS * N);
  readonly py = new Float32Array(LAMPS * N);
  readonly pz = new Float32Array(LAMPS * N);
  private vx = new Float32Array(LAMPS * N);
  private vy = new Float32Array(LAMPS * N);
  private vz = new Float32Array(LAMPS * N);
  readonly temp = new Float32Array(LAMPS * N);
  /** Each lamp's bulb is a little different, like real lamps. */
  private power = new Float32Array(LAMPS);
  private rng: () => number;
  count = 48;
  heat = 5;
  // Tuned by simulation sweeps: a pool rests on the bulb while one or two
  // blobs at a time rise, pinch off, cool at the top and sink back.
  cohesion = 0.35;
  conduct = 0.05;
  lift = 3;
  bulb = 1;
  reach = 0.03;
  cool = 0.15;
  drag = 4;
  split = 0.15;
  press = 2;
  ambient = 0.3;

  constructor(seed: number) {
    this.rng = mulberry32(seed);
    for (let l = 0; l < LAMPS; l++) {
      this.power[l] = 0.8 + this.rng() * 0.45;
      for (let k = 0; k < N; k++) this.settle(l * N + k);
    }
  }

  /** Cold wax resting in a puddle on the bottom, as when the lamp is off. */
  private settle(i: number) {
    const a = this.rng() * Math.PI * 2;
    const r = Math.sqrt(this.rng()) * 0.1;
    this.px[i] = Math.cos(a) * r;
    this.pz[i] = Math.sin(a) * r;
    this.py[i] = 0.03 + this.rng() * 0.12;
    this.vx[i] = this.vy[i] = this.vz[i] = 0;
    this.temp[i] = 0.15 + this.rng() * 0.1;
  }

  setParams(p: FluidParams) {
    this.heat = p.heat;
    const next = p.wax * 8;
    // New wax arrives cold at the bottom.
    for (let l = 0; l < LAMPS; l++)
      for (let k = this.count; k < next; k++) this.settle(l * N + k);
    this.count = next;
  }

  /** Run one lamp forward by `seconds` (used to start lamps at different phases). */
  warm(lamp: number, seconds: number, dt = 0.05) {
    for (let t = 0; t < seconds; t += dt) this.stepLamp(lamp, dt);
  }

  step(dt: number) {
    for (let l = 0; l < LAMPS; l++) this.stepLamp(l, dt);
  }

  private stepLamp(l: number, dt: number) {
    const { px, py, pz, vx, vy, vz, temp } = this;
    const o = l * N;
    const n = this.count;
    const heatIn = this.bulb * (0.4 + 0.12 * this.heat) * this.power[l];
    // Pairwise: pressure, cohesion, shared motion and heat.
    for (let a = 0; a < n; a++) {
      const i = o + a;
      for (let b = a + 1; b < n; b++) {
        const j = o + b;
        const dx = px[j] - px[i];
        const dy = py[j] - py[i];
        const dz = pz[j] - pz[i];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > H * H || d2 < 1e-10) continue;
        const d = Math.sqrt(d2);
        const w = 1 - d / H;
        // Push apart when crowded, pull together within range.
        // Wax at very different temperatures does not stick: hot, soft wax
        // tears away from the cold pool (this is what lets blobs leave).
        const bond = Math.max(0, 1 - Math.abs(temp[j] - temp[i]) / this.split);
        const f =
          d < REST
            ? -this.press * (REST - d) / REST
            : this.cohesion * bond * Math.sin((Math.PI * (d - REST)) / (H - REST));
        const fx = (f * dx) / d;
        const fy = (f * dy) / d;
        const fz = (f * dz) / d;
        vx[i] += fx * dt;
        vy[i] += fy * dt;
        vz[i] += fz * dt;
        vx[j] -= fx * dt;
        vy[j] -= fy * dt;
        vz[j] -= fz * dt;
        // Neighbours share velocity (viscosity inside the wax) and heat.
        const s = Math.min(0.5, 3 * w * dt);
        const ex = (vx[j] - vx[i]) * s;
        const ey = (vy[j] - vy[i]) * s;
        const ez = (vz[j] - vz[i]) * s;
        vx[i] += ex;
        vy[i] += ey;
        vz[i] += ez;
        vx[j] -= ex;
        vy[j] -= ey;
        vz[j] -= ez;
        const h = (temp[j] - temp[i]) * Math.min(0.5, this.conduct * w * dt);
        temp[i] += h;
        temp[j] -= h;
      }
    }
    const drag = Math.exp(-this.drag * dt);
    for (let a = 0; a < n; a++) {
      const i = o + a;
      const y = py[i];
      // Bulb below, cooler liquid above.
      const ambient = this.ambient - 0.15 * y;
      temp[i] += heatIn * Math.exp(-Math.max(0, y - 0.03) / this.reach) * dt;
      temp[i] -= this.cool * (temp[i] - ambient) * dt;
      // Buoyancy: warm wax is lighter than the liquid, cool wax heavier.
      vy[i] += this.lift * (temp[i] - 0.5) * dt;
      // Tiny currents in the liquid.
      vx[i] += (this.rng() - 0.5) * 0.08 * dt;
      vz[i] += (this.rng() - 0.5) * 0.08 * dt;
      vx[i] *= drag;
      vy[i] *= drag;
      vz[i] *= drag;
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
      pz[i] += vz[i] * dt;
      // The glass.
      if (py[i] < 0.025) {
        py[i] = 0.025;
        if (vy[i] < 0) vy[i] *= -0.1;
      }
      if (py[i] > 0.965) {
        py[i] = 0.965;
        if (vy[i] > 0) vy[i] *= -0.1;
      }
      const lim = glassRadius(py[i]) - 0.032;
      const r = Math.hypot(px[i], pz[i]);
      if (r > lim) {
        const k = lim / r;
        px[i] *= k;
        pz[i] *= k;
        const nx = px[i] / lim;
        const nz = pz[i] / lim;
        const out = vx[i] * nx + vz[i] * nz;
        if (out > 0) {
          vx[i] -= out * nx;
          vz[i] -= out * nz;
        }
      }
    }
  }

  /** A hand passing by: jostle one lamp's liquid. */
  stir(lamp: number, strength: number) {
    if (lamp < 0 || lamp >= LAMPS) return;
    for (let k = 0; k < this.count; k++) {
      const i = lamp * N + k;
      this.vx[i] += (this.rng() - 0.5) * strength * 0.3;
      this.vy[i] += (this.rng() - 0.5) * strength * 0.3;
      this.vz[i] += (this.rng() - 0.5) * strength * 0.3;
    }
  }

  /**
   * Splat every particle into the shared density atlas:
   * width = VOX.x * COLS, height = VOX.y * ROWS, depth = VOX.z.
   */
  splat(out: Uint8Array, acc: Float32Array) {
    acc.fill(0);
    const W = VOX.x * COLS;
    const Hh = VOX.y * ROWS;
    const sx = VOX.x / (2 * VOL_R);
    const sy = VOX.y / (VOL_Y1 - VOL_Y0);
    const rx = Math.ceil(KERNEL * sx);
    const ry = Math.ceil(KERNEL * sy);
    const k2 = KERNEL * KERNEL;
    const dxs = new Float32Array(VOX.x);
    for (let l = 0; l < LAMPS; l++) {
      const col = l % COLS;
      const row = Math.floor(l / COLS);
      for (let a = 0; a < this.count; a++) {
        const i = l * N + a;
        const fx = (this.px[i] + VOL_R) * sx - 0.5;
        const fy = (this.py[i] - VOL_Y0) * sy - 0.5;
        const fz = (this.pz[i] + VOL_R) * sx - 0.5;
        const cx = Math.round(fx);
        const cy = Math.round(fy);
        const cz = Math.round(fz);
        const x0 = Math.max(0, cx - rx);
        const x1 = Math.min(VOX.x - 1, cx + rx);
        for (let x = x0; x <= x1; x++) {
          const dx = (x - fx) / sx;
          dxs[x] = dx * dx;
        }
        for (let z = Math.max(0, cz - rx); z <= Math.min(VOX.z - 1, cz + rx); z++) {
          const dz = (z - fz) / sx;
          const dz2 = dz * dz;
          if (dz2 >= k2) continue;
          for (let y = Math.max(0, cy - ry); y <= Math.min(VOX.y - 1, cy + ry); y++) {
            const dy = (y - fy) / sy;
            const dyz = dy * dy + dz2;
            if (dyz >= k2) continue;
            const base = (z * Hh + row * VOX.y + y) * W + col * VOX.x;
            for (let x = x0; x <= x1; x++) {
              const q = (dxs[x] + dyz) / k2;
              if (q >= 1) continue;
              const w = 1 - q;
              acc[base + x] += w * w * w;
            }
          }
        }
      }
    }
    for (let v = 0; v < out.length; v++) out[v] = Math.min(255, acc[v] * 170);
  }
}

export const ATLAS = {
  width: VOX.x * COLS,
  height: VOX.y * ROWS,
  depth: VOX.z,
  size: VOX.x * COLS * VOX.y * ROWS * VOX.z,
};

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
