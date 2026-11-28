import * as THREE from "three";
import { flowerColors as C } from "./data";

/**
 * Ten flower models built from smooth, curved petal and leaf surfaces.
 * Units: one cell is 1 wide; plants stand on y = 0 and fit inside a 0.45 radius.
 *
 * Besides position and colour, every vertex carries:
 * - aPivot (xyz): the point it grows out of (a petal's base, a leaf's joint), w: height 0..1.
 * - aInfo: part (0 stem, 1 leaf, 2 bloom), a random value per piece, and the
 *   horizontal direction a loose petal falls in when the flower dies.
 * The shader in flower-material.ts uses these to animate growth and wilting.
 */
type V3 = [number, number, number];
type RGB = [number, number, number];
export type FlowerModel = {
  name: string;
  geometry: THREE.BufferGeometry;
  top: number;
};

const STEM = 0;
const LEAF = 1;
const BLOOM = 2;
const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const tmp = new THREE.Color();
const rgb = (hex: number): RGB => {
  tmp.setHex(hex);
  return [tmp.r, tmp.g, tmp.b];
};
/** Colour ramp through [position, hex] stops. */
function ramp(...stops: [number, number][]) {
  const s = stops.map(([t, h]) => [t, rgb(h)] as const);
  return (t: number): RGB => {
    let i = 0;
    while (i < s.length - 2 && t > s[i + 1][0]) i++;
    const [t0, a] = s[i];
    const [t1, b] = s[i + 1];
    const k = Math.min(1, Math.max(0, (t - t0) / (t1 - t0 || 1)));
    return [
      a[0] + (b[0] - a[0]) * k,
      a[1] + (b[1] - a[1]) * k,
      a[2] + (b[2] - a[2]) * k,
    ];
  };
}
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
/** Small seeded generator so every model is the same on each load. */
function rng(seed: number) {
  let s = seed * 2654435761;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash2 = (a: number, b: number) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

class Builder {
  pos: number[] = [];
  col: number[] = [];
  piv: number[] = [];
  info: number[] = [];
  idx: number[] = [];
  private m = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  private v = new THREE.Vector3();

  /** Applies a transform to everything added inside fn. */
  with(m: THREE.Matrix4, fn: () => void) {
    this.stack.push(this.m.clone());
    this.m.multiply(m);
    fn();
    this.m = this.stack.pop()!;
  }

  /** Adds a (nu × nv) quad surface. With no pivot each vertex is its own pivot (stems). */
  grid(
    nu: number,
    nv: number,
    at: (u: number, v: number) => V3,
    color: (u: number, v: number) => RGB,
    part: number,
    pivot: V3 | null,
    rand = 0,
  ) {
    const base = this.pos.length / 3;
    let pv: V3 | null = null;
    let out: [number, number] = [Math.cos(rand * TAU), Math.sin(rand * TAU)];
    if (pivot) {
      this.v.set(...pivot).applyMatrix4(this.m);
      pv = [this.v.x, this.v.y, this.v.z];
      const d = Math.hypot(pv[0], pv[2]);
      if (d > 0.004) out = [pv[0] / d, pv[2] / d];
    }
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const u = i / nu;
        const w = j / nv;
        this.v.set(...at(u, w)).applyMatrix4(this.m);
        this.pos.push(this.v.x, this.v.y, this.v.z);
        this.col.push(...color(u, w));
        const p = pv ?? [this.v.x, this.v.y, this.v.z];
        this.piv.push(p[0], p[1], p[2], 0);
        this.info.push(part, rand, out[0], out[1]);
      }
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const a = base + i * (nv + 1) + j;
        const b = a + nv + 1;
        this.idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
  }

  done(name: string): FlowerModel {
    let top = 0;
    for (let i = 1; i < this.pos.length; i += 3)
      top = Math.max(top, this.pos[i]);
    for (let i = 0; i < this.pos.length / 3; i++)
      this.piv[i * 4 + 3] = Math.max(0, this.pos[i * 3 + 1]) / top;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aPivot", new THREE.Float32BufferAttribute(this.piv, 4));
    g.setAttribute("aInfo", new THREE.Float32BufferAttribute(this.info, 4));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return { name, geometry: g, top };
  }
}

type PetalOpts = {
  len: number;
  wid: number;
  /** Angle above horizontal at the base. */
  tilt: number;
  /** Extra angle added along the length (positive curls up and in). */
  curl?: number;
  /** Edges lift toward the inside face, in widths. */
  cup?: number;
  /** V-shaped crease along the midline, like a leaf. */
  fold?: number;
  /** Ruffled edge height (in widths) and how many ripples across. */
  wave?: number;
  waveN?: number;
  shape?: (t: number) => number;
  color: (t: number, s: number) => RGB;
  nu?: number;
  nv?: number;
  part?: number;
  rand?: number;
  pivot?: V3;
};
const ovate = (t: number) => Math.pow(Math.sin(Math.PI * (0.06 + 0.9 * t)), 0.7);
const round = (t: number) => Math.pow(Math.sin(Math.PI * (0.1 + 0.82 * t)), 0.5);
const strap = (t: number) => Math.pow(Math.sin(Math.PI * (0.05 + 0.9 * t)), 0.3);
const lance = (t: number) => Math.sin(Math.PI * (0.04 + 0.92 * t)) * (1.1 - 0.4 * t);

/** One curved petal (or leaf) from base, pointing out along angle az. */
function petal(b: Builder, base: V3, az: number, o: PetalOpts) {
  const nu = o.nu ?? 6;
  const nv = o.nv ?? 4;
  const shape = o.shape ?? ovate;
  const line: [number, number, number, number][] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i <= nu; i++) {
    const t = i / nu;
    if (i > 0) {
      const mid = o.tilt + (o.curl ?? 0) * (t - 0.5 / nu);
      x += (Math.cos(mid) * o.len) / nu;
      y += (Math.sin(mid) * o.len) / nu;
    }
    const th = o.tilt + (o.curl ?? 0) * t;
    line.push([x, y, -Math.sin(th), Math.cos(th)]);
  }
  const ca = Math.cos(az);
  const sa = Math.sin(az);
  b.grid(
    nu,
    nv,
    (u, v) => {
      const [px, py, nx, ny] = line[Math.round(u * nu)];
      const s = v * 2 - 1;
      const w = o.wid * shape(u);
      const z = (s * w) / 2;
      const off =
        ((o.cup ?? 0) * s * s + (o.fold ?? 0) * Math.abs(s)) * w +
        (o.wave ?? 0) * o.wid * Math.sin(s * (o.waveN ?? 3) * Math.PI + u * 6) * u;
      const lx = px + nx * off;
      const ly = py + ny * off;
      return [base[0] + ca * lx - sa * z, base[1] + ly, base[2] + sa * lx + ca * z];
    },
    (u, v) => o.color(u, v * 2 - 1),
    o.part ?? BLOOM,
    o.pivot ?? base,
    o.rand ?? 0,
  );
}

const leafColor = (dark: number, light: number) => {
  const r = ramp([0, dark], [1, light]);
  const vein = rgb(C.vein);
  return (t: number, s: number): RGB =>
    Math.abs(s) < 0.2 && t < 0.9 ? vein : scale(r(t), 0.85 + 0.15 * Math.abs(s));
};
function leaf(
  b: Builder,
  base: V3,
  az: number,
  len: number,
  wid: number,
  tilt: number,
  curl: number,
  extra: Partial<PetalOpts> = {},
) {
  petal(b, base, az, {
    len,
    wid,
    tilt,
    curl,
    fold: 0.18,
    cup: -0.05,
    shape: lance,
    color: leafColor(C.leafDark, C.leafLight),
    part: LEAF,
    nu: 6,
    nv: 2,
    ...extra,
  });
}

/** A tube along path(t), t in 0..1. */
function tube(
  b: Builder,
  path: (t: number) => V3,
  radius: (t: number) => number,
  color: (t: number) => RGB,
  opts: { n?: number; segs?: number; part?: number; pivot?: V3 } = {},
) {
  const seg = opts.segs ?? 6;
  const a = new THREE.Vector3();
  const c = new THREE.Vector3();
  const t0 = new THREE.Vector3();
  const n0 = new THREE.Vector3();
  const b0 = new THREE.Vector3();
  b.grid(
    opts.n ?? 6,
    seg,
    (u, v) => {
      const p = path(u);
      a.set(...path(Math.max(0, u - 0.02)));
      c.set(...path(Math.min(1, u + 0.02)));
      t0.subVectors(c, a).normalize();
      n0.set(1, 0, 0);
      if (Math.abs(t0.x) > 0.9) n0.set(0, 0, 1);
      b0.crossVectors(t0, n0).normalize();
      n0.crossVectors(b0, t0).normalize();
      const ang = v * TAU;
      const r = radius(u);
      return [
        p[0] + (n0.x * Math.cos(ang) + b0.x * Math.sin(ang)) * r,
        p[1] + (n0.y * Math.cos(ang) + b0.y * Math.sin(ang)) * r,
        p[2] + (n0.z * Math.cos(ang) + b0.z * Math.sin(ang)) * r,
      ];
    },
    (u) => color(u),
    opts.part ?? STEM,
    opts.pivot ?? null,
  );
}

/** Low dome (flower centre). color gets radius 0..1 and angle. */
function dome(
  b: Builder,
  c: V3,
  r: number,
  h: number,
  color: (u: number, a: number) => RGB,
  bump = 0,
) {
  b.grid(
    7,
    18,
    (u, v) => {
      const a = v * TAU;
      const rr = r * u;
      const k = 1 + bump * Math.sin(a * 13 + u * 20) * Math.sin(u * 17);
      return [c[0] + Math.cos(a) * rr, c[1] + h * (1 - u * u) * k, c[2] + Math.sin(a) * rr];
    },
    (u, v) => color(u, v * TAU),
    BLOOM,
    c,
  );
}

const stemColor = ramp([0, C.stemDark], [1, C.stem]);
function stem(b: Builder, h: number, r: number, bend = 0.03, az = 0.4) {
  const path = (t: number): V3 => {
    const k = Math.sin(t * 2.2) * bend;
    return [Math.cos(az) * k, h * t, Math.sin(az) * k];
  };
  tube(b, path, (t) => r * (1 - 0.3 * t), stemColor);
  return path;
}

/** Transform tilting a flower head at p toward the viewer (+z) by angle a. */
const tilt = (p: V3, a: number, spin = 0) =>
  new THREE.Matrix4()
    .makeTranslation(...p)
    .multiply(new THREE.Matrix4().makeRotationX(a))
    .multiply(new THREE.Matrix4().makeRotationY(spin));

function sunflower(): FlowerModel {
  const b = new Builder();
  const R = rng(1);
  stem(b, 0.8, 0.022, 0.04);
  leaf(b, [0, 0.28, 0], 0.5, 0.22, 0.13, 0.5, -1.1, { shape: ovate });
  leaf(b, [0, 0.46, 0], 3.7, 0.2, 0.12, 0.5, -1.1, { shape: ovate });
  b.with(tilt([0, 0.82, 0], 0.45), () => {
    const sepal = leafColor(C.leafDark, C.leafLight);
    for (let i = 0; i < 16; i++)
      petal(b, [0, -0.01, 0], (i * TAU) / 16, {
        len: 0.08, wid: 0.035, tilt: -0.35, curl: 0.3, shape: ovate,
        color: sepal, part: BLOOM, nu: 3, nv: 2, rand: R(), pivot: [0, 0, 0],
      });
    const ray = ramp([0, C.sunBase], [0.35, C.sunMid], [1, C.sunTip]);
    for (let ring = 0; ring < 2; ring++)
      for (let i = 0; i < 21; i++) {
        const az = (i * TAU) / 21 + (ring * Math.PI) / 21;
        const k = 0.92 + R() * 0.16;
        petal(b, [Math.cos(az) * 0.095, 0.002 - ring * 0.004, Math.sin(az) * 0.095], az, {
          len: (0.15 - ring * 0.015) * k,
          wid: 0.052,
          tilt: 0.05 + ring * 0.18,
          curl: -0.35 + R() * 0.2,
          cup: 0.22,
          color: (t) => scale(ray(t), 0.92 + 0.08 * k),
          rand: R(),
          pivot: [0, 0, 0],
        });
      }
    const disk = ramp([0, C.sunSeedDark], [0.75, C.sunSeed], [1, C.sunRim]);
    dome(b, [0, 0, 0], 0.105, 0.03, (u, a) => {
      // Spiral seed pattern.
      const spiral = Math.sin(a * 8 + u * 34) * Math.sin(a * 13 - u * 21);
      return scale(disk(u), 0.8 + 0.25 * spiral);
    }, 0.04);
  });
  return b.done("Sunflower");
}

function tulip(): FlowerModel {
  const b = new Builder();
  const R = rng(2);
  stem(b, 0.48, 0.014, 0.025);
  leaf(b, [0, 0.01, 0], 0.4, 0.32, 0.1, 1.3, -1.0);
  leaf(b, [0, 0.03, 0], 3.6, 0.28, 0.09, 1.25, -1.1);
  const color = ramp([0, C.tulipBase], [0.16, C.tulipDeep], [0.7, C.tulip], [1, C.tulipTip]);
  b.with(tilt([0, 0.48, 0], 0.15), () => {
    for (let ring = 0; ring < 2; ring++)
      for (let i = 0; i < 3; i++) {
        const az = (i * TAU) / 3 + (ring * Math.PI) / 3;
        petal(b, [Math.cos(az) * 0.012, 0, Math.sin(az) * 0.012], az, {
          len: 0.25 - ring * 0.014,
          wid: 0.19 - ring * 0.014,
          tilt: 1.1 + ring * 0.08,
          curl: 0.62 - ring * 0.1,
          cup: 0.42,
          shape: round,
          color: (t, s) => scale(color(t), 0.88 + 0.12 * (1 - Math.abs(s)) - ring * 0.06),
          nu: 7,
          nv: 6,
          rand: R(),
          pivot: [0, 0, 0],
        });
      }
  });
  return b.done("Tulip");
}

function rose(): FlowerModel {
  const b = new Builder();
  const R = rng(3);
  stem(b, 0.52, 0.013, 0.03);
  for (const [y, az] of [[0.22, 0.7], [0.34, 3.9]] as const)
    for (let k = -1; k <= 1; k++)
      leaf(b, [0, y, 0], az + k * 0.6, 0.11 - Math.abs(k) * 0.02, 0.06, 0.4, -0.6, {
        shape: ovate,
        color: leafColor(C.roseLeafDark, C.roseLeaf),
      });
  b.with(tilt([0, 0.54, 0], 0.35), () => {
    const sepal = leafColor(C.leafDark, C.leafLight);
    for (let i = 0; i < 5; i++)
      petal(b, [0, 0, 0], (i * TAU) / 5, {
        len: 0.09, wid: 0.03, tilt: -0.2, curl: -0.4, color: sepal,
        nu: 3, nv: 2, rand: R(), shape: lance,
      });
    const rings = [
      [3, 0.004, 0.075, 0.08, 1.45, 0.55, 0.6],
      [4, 0.01, 0.095, 0.1, 1.3, 0.45, 0.55],
      [5, 0.018, 0.115, 0.115, 1.1, 0.25, 0.5],
      [5, 0.026, 0.135, 0.13, 0.85, -0.05, 0.38],
      [6, 0.034, 0.15, 0.14, 0.5, -0.45, 0.28],
    ];
    const color = ramp([0, C.roseBase], [0.4, C.rose], [1, C.roseTip]);
    let az0 = 0;
    rings.forEach(([n, r, len, wid, tl, curl, cup], ring) => {
      for (let i = 0; i < n; i++) {
        const az = az0 + (i * TAU) / n;
        petal(b, [Math.cos(az) * r, ring * -0.006, Math.sin(az) * r], az, {
          len, wid, tilt: tl, curl, cup, shape: round, nu: 6, nv: 5,
          color: (t, s) => scale(color(t), 0.7 + ring * 0.07 + 0.08 * (1 - s * s)),
          rand: ring < 3 ? 0 : R(),
          pivot: [0, 0, 0],
        });
      }
      az0 += GOLDEN;
    });
  });
  return b.done("Rose");
}

function forgetMeNot(): FlowerModel {
  const b = new Builder();
  const R = rng(4);
  for (let i = 0; i < 4; i++)
    leaf(b, [0, 0.01, 0], (i * TAU) / 4 + 0.3, 0.13, 0.05, 0.45, -0.5, { shape: ovate });
  const petalC = ramp([0, C.fmnEye], [0.28, C.fmnLight], [1, C.fmn]);
  for (let k = 0; k < 5; k++) {
    const az = (k * TAU) / 5 + R() * 0.6;
    const lean = 0.08 + R() * 0.08;
    const h = 0.32 + R() * 0.16;
    const path = (t: number): V3 => [Math.cos(az) * lean * t * t, h * t, Math.sin(az) * lean * t * t];
    tube(b, path, () => 0.006, stemColor, { n: 4, segs: 4 });
    const tip = path(1);
    for (let f = 0; f < 6; f++) {
      const fa = f * GOLDEN * 2 + R();
      const d = f === 0 ? 0 : 0.035 + R() * 0.012;
      const c: V3 = [tip[0] + Math.cos(fa) * d, tip[1] - d * 0.4, tip[2] + Math.sin(fa) * d];
      b.with(tilt(c, 0.5 + R() * 0.3, R() * TAU), () => {
        for (let p = 0; p < 5; p++)
          petal(b, [0, 0, 0], (p * TAU) / 5, {
            len: 0.03, wid: 0.032, tilt: 0.15, curl: -0.2, cup: -0.1, shape: round,
            color: petalC, nu: 3, nv: 2, rand: R(),
          });
        dome(b, [0, 0.002, 0], 0.007, 0.004, () => rgb(C.fmnEye));
      });
    }
  }
  return b.done("Forget-me-not");
}

function lavender(): FlowerModel {
  const b = new Builder();
  const R = rng(5);
  const grey = leafColor(C.lavLeafDark, C.lavLeaf);
  for (let i = 0; i < 6; i++)
    leaf(b, [0, 0.01, 0], (i * TAU) / 6, 0.17, 0.025, 1.0, -0.9, { color: grey, fold: 0.1 });
  const bud = ramp([0, C.lavDeep], [1, C.lav]);
  for (let k = 0; k < 5; k++) {
    const az = (k * TAU) / 5 + R() * 0.5;
    const lean = 0.05 + R() * 0.09;
    const h = 0.62 + R() * 0.16;
    const path = (t: number): V3 => [Math.cos(az) * lean * t * t, h * t, Math.sin(az) * lean * t * t];
    tube(b, path, () => 0.005, ramp([0, C.lavLeafDark], [1, C.lavLeaf]), { n: 5, segs: 4 });
    tube(b, (t) => path(0.6 + t * 0.4), (t) => 0.011 * (1 - t * 0.6), (t) => bud(0.3 + t * 0.3), {
      n: 4, segs: 5, part: BLOOM, pivot: path(0.6),
    });
    for (let w = 0; w < 11; w++) {
      const t = 0.6 + w * 0.038;
      const c = path(t);
      const size = 1 - w * 0.05;
      for (let p = 0; p < 6; p++)
        petal(b, c, (p * TAU) / 6 + w * 0.7, {
          len: 0.045 * size, wid: 0.032 * size, tilt: 0.85, curl: 0.5, cup: 0.5,
          color: (q) => scale(bud(q), 0.85 + 0.15 * size), nu: 3, nv: 2, rand: R(),
          pivot: path(0.6),
        });
    }
  }
  return b.done("Lavender");
}

function daisy(): FlowerModel {
  const b = new Builder();
  const R = rng(6);
  stem(b, 0.46, 0.01, 0.03);
  for (let i = 0; i < 5; i++)
    leaf(b, [0, 0.01, 0], (i * TAU) / 5, 0.15, 0.05, 0.35, -0.3, { wave: 0.08, waveN: 4 });
  const white = ramp([0, C.daisyBase], [0.4, C.daisy], [1, C.daisyTip]);
  b.with(tilt([0, 0.47, 0], 0.4), () => {
    for (let ring = 0; ring < 2; ring++)
      for (let i = 0; i < 17; i++) {
        const az = (i * TAU) / 17 + (ring * Math.PI) / 17;
        petal(b, [Math.cos(az) * 0.035, -ring * 0.003, Math.sin(az) * 0.035], az, {
          len: 0.13 - ring * 0.01 + R() * 0.012, wid: 0.03, tilt: 0.06 + ring * 0.14,
          curl: -0.15, cup: 0.3, shape: strap, nu: 6, nv: 2, rand: R(),
          color: (t, s) => scale(white(t), 0.9 + 0.1 * (1 - s * s)), pivot: [0, 0, 0],
        });
      }
    const eye = ramp([0, C.daisyEyeDark], [1, C.daisyEye]);
    dome(b, [0, 0, 0], 0.042, 0.024, (u, a) => scale(eye(u), 0.85 + 0.2 * Math.sin(a * 21 + u * 30)), 0.06);
  });
  return b.done("Daisy");
}

function poppy(): FlowerModel {
  const b = new Builder();
  const R = rng(7);
  const path = (t: number): V3 => [Math.sin(t * 2.5) * 0.06, 0.54 * t, Math.sin(t * 1.4) * 0.02];
  tube(b, path, (t) => 0.009 * (1 - 0.3 * t), stemColor, { n: 8 });
  leaf(b, [0, 0.02, 0], 0.9, 0.2, 0.06, 0.6, -0.8, { wave: 0.25, waveN: 5 });
  leaf(b, [0, 0.03, 0], 4.0, 0.18, 0.06, 0.6, -0.8, { wave: 0.25, waveN: 5 });
  const red = ramp([0, C.poppyEye], [0.13, C.poppyEye], [0.22, C.poppyDeep], [1, C.poppy]);
  b.with(tilt(path(1), 0.35), () => {
    for (let i = 0; i < 4; i++) {
      const outer = i % 2 === 0;
      petal(b, [0, 0, 0], (i * TAU) / 4 + 0.3, {
        len: outer ? 0.17 : 0.155, wid: outer ? 0.22 : 0.2, tilt: outer ? 0.5 : 0.72,
        curl: 0.35, cup: 0.25, wave: 0.05, waveN: 3, shape: round, nu: 7, nv: 6,
        color: (t, s) => scale(red(t), 0.85 + 0.15 * (1 - s * s) - (outer ? 0 : 0.06)),
        rand: R(),
      });
    }
    dome(b, [0, 0.004, 0], 0.045, 0.012, () => rgb(C.poppyStamen), 0.2);
    dome(b, [0, 0.012, 0], 0.024, 0.035, (u, a) =>
      Math.sin(a * 8) > 0.6 && u < 0.8 ? rgb(C.poppyStamen) : rgb(C.poppyPod));
  });
  return b.done("Poppy");
}

function lily(): FlowerModel {
  const b = new Builder();
  const R = rng(8);
  const path = stem(b, 0.6, 0.012, 0.03);
  for (let i = 0; i < 8; i++) {
    const t = 0.15 + i * 0.08;
    leaf(b, path(t), i * GOLDEN * 1.5, 0.12, 0.024, 0.7, -0.7);
  }
  const tepal = ramp([0, C.lilyThroat], [0.3, C.lilyLight], [0.75, C.lily], [1, C.lilyTip]);
  const spot = rgb(C.lilySpot);
  b.with(tilt(path(1), 0.7), () => {
    for (let i = 0; i < 6; i++) {
      const az = (i * TAU) / 6;
      petal(b, [Math.cos(az) * 0.008, 0, Math.sin(az) * 0.008], az, {
        len: 0.21, wid: 0.07, tilt: 1.15, curl: -2.1, cup: 0.22, shape: lance, nu: 9, nv: 4,
        color: (t, s) =>
          t > 0.18 && t < 0.6 && Math.abs(s) < 0.7 && hash2(t * 40 + i, s * 9) > 0.78
            ? spot
            : scale(tepal(t), 0.9 + 0.1 * (1 - s * s)),
        rand: R(),
      });
    }
    for (let i = 0; i < 6; i++) {
      const az = (i * TAU) / 6 + 0.5;
      const end: V3 = [Math.cos(az) * 0.05, 0.12, Math.sin(az) * 0.05];
      const p = (t: number): V3 => [end[0] * t, end[1] * t, end[2] * t];
      tube(b, p, () => 0.0025, () => rgb(C.lilyFilament), { n: 2, segs: 3, part: BLOOM, pivot: [0, 0, 0] });
      tube(b, (t) => [end[0] * (1 + t * 0.15), end[1] + t * 0.004, end[2] * (1 + t * 0.15)],
        () => 0.006, () => rgb(C.lilyAnther), { n: 1, segs: 4, part: BLOOM, pivot: [0, 0, 0] });
    }
  });
  return b.done("Lily");
}

function hydrangea(): FlowerModel {
  const b = new Builder();
  const R = rng(9);
  stem(b, 0.36, 0.016, 0.02);
  for (let i = 0; i < 4; i++)
    leaf(b, [0, 0.12 + (i % 2) * 0.08, 0], (i * TAU) / 4 + 0.4, 0.2, 0.11, 0.25, -0.5, {
      shape: ovate, wave: 0.03, waveN: 8, color: leafColor(C.hydLeafDark, C.hydLeaf),
    });
  const center: V3 = [0, 0.47, 0];
  const up = new THREE.Vector3(0, 1, 0);
  const n = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const blue = rgb(C.hydBlue);
  const violet = rgb(C.hydViolet);
  const eye = rgb(C.hydEye);
  const count = 70;
  for (let f = 0; f < count; f++) {
    const y = 1 - (f / (count - 1)) * 1.6;
    if (y < -0.6) continue;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = f * GOLDEN;
    n.set(Math.cos(a) * r, y, Math.sin(a) * r);
    q.setFromUnitVectors(up, n);
    const p = new THREE.Vector3(...center).addScaledVector(n, 0.13);
    const m = new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
    const k = R();
    const tint: RGB = [0, 1, 2].map((c) => blue[c] + (violet[c] - blue[c]) * k) as RGB;
    const spin = R() * TAU;
    b.with(m, () => {
      for (let i = 0; i < 4; i++)
        petal(b, [0, 0, 0], (i * TAU) / 4 + spin, {
          len: 0.045, wid: 0.048, tilt: 0.25, curl: -0.35, cup: -0.1, shape: round,
          nu: 3, nv: 3, rand: R(),
          color: (t) => (t < 0.15 ? eye : scale(tint, 0.85 + 0.25 * t)),
          pivot: [0, -0.13, 0],
        });
    });
  }
  return b.done("Hydrangea");
}

function marigold(): FlowerModel {
  const b = new Builder();
  const R = rng(10);
  stem(b, 0.4, 0.012, 0.03);
  for (let i = 0; i < 3; i++)
    leaf(b, [0, 0.1 + i * 0.08, 0], i * 2.3, 0.16, 0.05, 0.4, -0.6, { wave: 0.3, waveN: 7 });
  const orange = ramp([0, C.mariDeep], [0.6, C.mari], [1, C.mariTip]);
  b.with(tilt([0, 0.41, 0], 0.4), () => {
    for (let ring = 0; ring < 7; ring++) {
      const n = 7 + ring * 4;
      const f = ring / 6;
      for (let i = 0; i < n; i++) {
        const az = (i * TAU) / n + ring * GOLDEN;
        const r = 0.008 + ring * 0.014;
        petal(b, [Math.cos(az) * r, (6 - ring) * 0.009, Math.sin(az) * r], az, {
          len: 0.045 + ring * 0.008, wid: 0.05 + ring * 0.004, tilt: 1.25 - f * 1.15,
          curl: -0.3, cup: 0.35, wave: 0.12, waveN: 4, shape: round, nu: 4, nv: 4,
          color: (t) => scale(orange(t), 0.85 + 0.15 * f + R() * 0.0),
          rand: ring > 3 ? R() : 0, pivot: [0, 0, 0],
        });
      }
    }
  });
  return b.done("Marigold");
}

/** Builds all ten flower models. Call once on the client. */
export function buildFlowers(): FlowerModel[] {
  return [
    sunflower(),
    tulip(),
    rose(),
    forgetMeNot(),
    lavender(),
    daisy(),
    poppy(),
    lily(),
    hydrangea(),
    marigold(),
  ];
}
export const SPECIES_COUNT = 10;
