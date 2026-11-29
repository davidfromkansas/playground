import * as THREE from "three";
import { flowerColors as C } from "./data";

/**
 * Twenty-five flower models built from smooth, curved petal and leaf surfaces.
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

  /** Finishes the model; k scales it so small flowers read as clearly as big ones. */
  done(name: string, k = 1): FlowerModel {
    for (let i = 0; i < this.pos.length; i++) this.pos[i] *= k;
    for (let i = 0; i < this.piv.length; i++) if (i % 4 !== 3) this.piv[i] *= k;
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
const ovate = (t: number) =>
  Math.pow(Math.sin(Math.PI * (0.06 + 0.9 * t)), 0.7);
const round = (t: number) =>
  Math.pow(Math.sin(Math.PI * (0.1 + 0.82 * t)), 0.5);
const strap = (t: number) =>
  Math.pow(Math.sin(Math.PI * (0.05 + 0.9 * t)), 0.3);
const lance = (t: number) =>
  Math.sin(Math.PI * (0.04 + 0.92 * t)) * (1.1 - 0.4 * t);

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
        (o.wave ?? 0) *
          o.wid *
          Math.sin(s * (o.waveN ?? 3) * Math.PI + u * 6) *
          u;
      const lx = px + nx * off;
      const ly = py + ny * off;
      return [
        base[0] + ca * lx - sa * z,
        base[1] + ly,
        base[2] + sa * lx + ca * z,
      ];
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
    Math.abs(s) < 0.2 && t < 0.9
      ? vein
      : scale(r(t), 0.85 + 0.15 * Math.abs(s));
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
      return [
        c[0] + Math.cos(a) * rr,
        c[1] + h * (1 - u * u) * k,
        c[2] + Math.sin(a) * rr,
      ];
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
        len: 0.08,
        wid: 0.035,
        tilt: -0.35,
        curl: 0.3,
        shape: ovate,
        color: sepal,
        part: BLOOM,
        nu: 3,
        nv: 2,
        rand: R(),
        pivot: [0, 0, 0],
      });
    const ray = ramp([0, C.sunBase], [0.35, C.sunMid], [1, C.sunTip]);
    for (let ring = 0; ring < 2; ring++)
      for (let i = 0; i < 21; i++) {
        const az = (i * TAU) / 21 + (ring * Math.PI) / 21;
        const k = 0.92 + R() * 0.16;
        petal(
          b,
          [Math.cos(az) * 0.095, 0.002 - ring * 0.004, Math.sin(az) * 0.095],
          az,
          {
            len: (0.15 - ring * 0.015) * k,
            wid: 0.052,
            tilt: 0.05 + ring * 0.18,
            curl: -0.35 + R() * 0.2,
            cup: 0.22,
            color: (t) => scale(ray(t), 0.92 + 0.08 * k),
            rand: R(),
            pivot: [0, 0, 0],
          },
        );
      }
    const disk = ramp([0, C.sunSeedDark], [0.75, C.sunSeed], [1, C.sunRim]);
    dome(
      b,
      [0, 0, 0],
      0.105,
      0.03,
      (u, a) => {
        // Spiral seed pattern.
        const spiral = Math.sin(a * 8 + u * 34) * Math.sin(a * 13 - u * 21);
        return scale(disk(u), 0.8 + 0.25 * spiral);
      },
      0.04,
    );
  });
  return b.done("Sunflower", 0.85);
}

function tulip(): FlowerModel {
  const b = new Builder();
  const R = rng(2);
  stem(b, 0.48, 0.014, 0.025);
  leaf(b, [0, 0.01, 0], 0.4, 0.32, 0.1, 1.3, -1.0);
  leaf(b, [0, 0.03, 0], 3.6, 0.28, 0.09, 1.25, -1.1);
  const color = ramp(
    [0, C.tulipBase],
    [0.16, C.tulipDeep],
    [0.7, C.tulip],
    [1, C.tulipTip],
  );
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
          color: (t, s) =>
            scale(color(t), 0.88 + 0.12 * (1 - Math.abs(s)) - ring * 0.06),
          nu: 7,
          nv: 6,
          rand: R(),
          pivot: [0, 0, 0],
        });
      }
  });
  return b.done("Tulip", 1.3);
}

function rose(): FlowerModel {
  const b = new Builder();
  const R = rng(3);
  stem(b, 0.52, 0.013, 0.03);
  for (const [y, az] of [
    [0.22, 0.7],
    [0.34, 3.9],
  ] as const)
    for (let k = -1; k <= 1; k++)
      leaf(
        b,
        [0, y, 0],
        az + k * 0.6,
        0.11 - Math.abs(k) * 0.02,
        0.06,
        0.4,
        -0.6,
        {
          shape: ovate,
          color: leafColor(C.roseLeafDark, C.roseLeaf),
        },
      );
  b.with(tilt([0, 0.54, 0], 0.35), () => {
    const sepal = leafColor(C.leafDark, C.leafLight);
    for (let i = 0; i < 5; i++)
      petal(b, [0, 0, 0], (i * TAU) / 5, {
        len: 0.09,
        wid: 0.03,
        tilt: -0.2,
        curl: -0.4,
        color: sepal,
        nu: 3,
        nv: 2,
        rand: R(),
        shape: lance,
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
          len,
          wid,
          tilt: tl,
          curl,
          cup,
          shape: round,
          nu: 6,
          nv: 5,
          color: (t, s) =>
            scale(color(t), 0.7 + ring * 0.07 + 0.08 * (1 - s * s)),
          rand: ring < 3 ? 0 : R(),
          pivot: [0, 0, 0],
        });
      }
      az0 += GOLDEN;
    });
  });
  return b.done("Rose");
}

function daisy(): FlowerModel {
  const b = new Builder();
  const R = rng(6);
  stem(b, 0.46, 0.01, 0.03);
  for (let i = 0; i < 5; i++)
    leaf(b, [0, 0.01, 0], (i * TAU) / 5, 0.15, 0.05, 0.35, -0.3, {
      wave: 0.08,
      waveN: 4,
    });
  const white = ramp([0, C.daisyBase], [0.4, C.daisy], [1, C.daisyTip]);
  b.with(tilt([0, 0.47, 0], 0.4), () => {
    for (let ring = 0; ring < 2; ring++)
      for (let i = 0; i < 17; i++) {
        const az = (i * TAU) / 17 + (ring * Math.PI) / 17;
        petal(
          b,
          [Math.cos(az) * 0.035, -ring * 0.003, Math.sin(az) * 0.035],
          az,
          {
            len: 0.13 - ring * 0.01 + R() * 0.012,
            wid: 0.03,
            tilt: 0.06 + ring * 0.14,
            curl: -0.15,
            cup: 0.3,
            shape: strap,
            nu: 6,
            nv: 2,
            rand: R(),
            color: (t, s) => scale(white(t), 0.9 + 0.1 * (1 - s * s)),
            pivot: [0, 0, 0],
          },
        );
      }
    const eye = ramp([0, C.daisyEyeDark], [1, C.daisyEye]);
    dome(
      b,
      [0, 0, 0],
      0.042,
      0.024,
      (u, a) => scale(eye(u), 0.85 + 0.2 * Math.sin(a * 21 + u * 30)),
      0.06,
    );
  });
  return b.done("Daisy");
}

function poppy(): FlowerModel {
  const b = new Builder();
  const R = rng(7);
  const path = (t: number): V3 => [
    Math.sin(t * 2.5) * 0.06,
    0.54 * t,
    Math.sin(t * 1.4) * 0.02,
  ];
  tube(b, path, (t) => 0.009 * (1 - 0.3 * t), stemColor, { n: 8 });
  leaf(b, [0, 0.02, 0], 0.9, 0.2, 0.06, 0.6, -0.8, { wave: 0.25, waveN: 5 });
  leaf(b, [0, 0.03, 0], 4.0, 0.18, 0.06, 0.6, -0.8, { wave: 0.25, waveN: 5 });
  const red = ramp(
    [0, C.poppyEye],
    [0.13, C.poppyEye],
    [0.22, C.poppyDeep],
    [1, C.poppy],
  );
  b.with(tilt(path(1), 0.35), () => {
    for (let i = 0; i < 4; i++) {
      const outer = i % 2 === 0;
      petal(b, [0, 0, 0], (i * TAU) / 4 + 0.3, {
        len: outer ? 0.17 : 0.155,
        wid: outer ? 0.22 : 0.2,
        tilt: outer ? 0.5 : 0.72,
        curl: 0.35,
        cup: 0.25,
        wave: 0.05,
        waveN: 3,
        shape: round,
        nu: 7,
        nv: 6,
        color: (t, s) =>
          scale(red(t), 0.85 + 0.15 * (1 - s * s) - (outer ? 0 : 0.06)),
        rand: R(),
      });
    }
    dome(b, [0, 0.004, 0], 0.045, 0.012, () => rgb(C.poppyStamen), 0.2);
    dome(b, [0, 0.012, 0], 0.024, 0.035, (u, a) =>
      Math.sin(a * 8) > 0.6 && u < 0.8 ? rgb(C.poppyStamen) : rgb(C.poppyPod),
    );
  });
  return b.done("Poppy", 1.15);
}

function lily(): FlowerModel {
  const b = new Builder();
  const R = rng(8);
  const path = stem(b, 0.6, 0.012, 0.03);
  for (let i = 0; i < 8; i++) {
    const t = 0.15 + i * 0.08;
    leaf(b, path(t), i * GOLDEN * 1.5, 0.12, 0.024, 0.7, -0.7);
  }
  const tepal = ramp(
    [0, C.lilyThroat],
    [0.3, C.lilyLight],
    [0.75, C.lily],
    [1, C.lilyTip],
  );
  const spot = rgb(C.lilySpot);
  b.with(tilt(path(1), 0.7), () => {
    for (let i = 0; i < 6; i++) {
      const az = (i * TAU) / 6;
      petal(b, [Math.cos(az) * 0.008, 0, Math.sin(az) * 0.008], az, {
        len: 0.21,
        wid: 0.07,
        tilt: 1.15,
        curl: -2.1,
        cup: 0.22,
        shape: lance,
        nu: 9,
        nv: 4,
        color: (t, s) =>
          t > 0.18 &&
          t < 0.6 &&
          Math.abs(s) < 0.7 &&
          hash2(t * 40 + i, s * 9) > 0.78
            ? spot
            : scale(tepal(t), 0.9 + 0.1 * (1 - s * s)),
        rand: R(),
      });
    }
    for (let i = 0; i < 6; i++) {
      const az = (i * TAU) / 6 + 0.5;
      const end: V3 = [Math.cos(az) * 0.05, 0.12, Math.sin(az) * 0.05];
      const p = (t: number): V3 => [end[0] * t, end[1] * t, end[2] * t];
      tube(
        b,
        p,
        () => 0.0025,
        () => rgb(C.lilyFilament),
        { n: 2, segs: 3, part: BLOOM, pivot: [0, 0, 0] },
      );
      tube(
        b,
        (t) => [
          end[0] * (1 + t * 0.15),
          end[1] + t * 0.004,
          end[2] * (1 + t * 0.15),
        ],
        () => 0.006,
        () => rgb(C.lilyAnther),
        { n: 1, segs: 4, part: BLOOM, pivot: [0, 0, 0] },
      );
    }
  });
  return b.done("Lily", 1.1);
}

function lotus(): FlowerModel {
  const b = new Builder();
  const R = rng(4);
  stem(b, 0.34, 0.013, 0.02);
  // A round pad resting on the lawn.
  b.grid(
    3,
    20,
    (u, v) => {
      const a = v * (TAU - 0.5) + 0.25;
      return [
        Math.cos(a) * 0.2 * u - 0.05,
        0.02 + u * 0.012,
        Math.sin(a) * 0.2 * u,
      ];
    },
    (u) => scale(rgb(C.leafLight), 0.75 + 0.2 * u),
    LEAF,
    [-0.05, 0.02, 0],
  );
  const pink = ramp([0, C.lotusBase], [0.45, C.lotusLight], [1, C.lotusTip]);
  b.with(tilt([0, 0.35, 0], 0.3), () => {
    const rings = [
      [9, 0.03, 0.16, 0.095, 0.35, 0.35],
      [8, 0.022, 0.15, 0.09, 0.75, 0.35],
      [6, 0.014, 0.13, 0.08, 1.1, 0.3],
    ];
    rings.forEach(([n, r, len, wid, tl, curl], ring) => {
      for (let i = 0; i < n; i++) {
        const az = (i * TAU) / n + ring * 0.4;
        petal(b, [Math.cos(az) * r, ring * 0.006, Math.sin(az) * r], az, {
          len: len * (0.94 + R() * 0.1),
          wid,
          tilt: tl,
          curl,
          cup: 0.45,
          shape: (t) =>
            Math.pow(Math.sin(Math.PI * (0.08 + 0.86 * t)), 0.6) *
            (1.05 - 0.25 * t * t),
          color: (t, s) => scale(pink(t), 0.9 + 0.1 * (1 - s * s)),
          nu: 7,
          nv: 5,
          rand: ring === 0 ? R() : 0,
          pivot: [0, 0, 0],
        });
      }
    });
    dome(
      b,
      [0, 0.01, 0],
      0.045,
      0.012,
      (u, a) =>
        Math.sin(a * 24) > 0 ? rgb(C.lotusStamen) : rgb(C.lotusStamenDark),
      0.3,
    );
    b.grid(
      2,
      16,
      (u, v) => {
        const a = v * TAU;
        const r = 0.032 * (0.75 + 0.25 * u);
        return [Math.cos(a) * r, 0.02 + u * 0.03, Math.sin(a) * r];
      },
      () => rgb(C.lotusPod),
      BLOOM,
      [0, 0, 0],
    );
    dome(b, [0, 0.05, 0], 0.032, 0.006, (u, a) =>
      u > 0.25 && u < 0.7 && Math.sin(a * 5) > 0.7
        ? rgb(C.lotusSeed)
        : rgb(C.lotusPod),
    );
  });
  return b.done("Lotus");
}

function orchid(): FlowerModel {
  const b = new Builder();
  const R = rng(5);
  for (let i = 0; i < 3; i++)
    leaf(b, [0, 0.015, 0], i * 2.2 + 0.5, 0.18, 0.08, 0.2, -0.3, {
      shape: ovate,
      fold: 0.05,
      color: leafColor(C.orchidLeafDark, C.orchidLeaf),
    });
  // An arching spray with three blooms facing the viewer.
  const path = (t: number): V3 => [
    Math.sin(t * 1.6) * 0.2 - 0.1,
    (0.62 * Math.sin(t * 1.3)) / Math.sin(1.3),
    0.03 * t,
  ];
  tube(b, path, () => 0.006, stemColor, { n: 8, segs: 5 });
  const petalC = ramp([0, C.orchidEye], [0.25, C.orchidDeep], [1, C.orchid]);
  const lipC = ramp([0, C.orchidLipEye], [0.4, C.orchidLip], [1, C.orchidLip]);
  [
    [0.62, 0.75],
    [0.8, 0.9],
    [1, 1],
  ].forEach(([t, size]) => {
    const p = path(t);
    b.with(
      tilt([p[0], p[1] - 0.04, p[2] + 0.02], 1.25, R() * 0.4 - 0.2),
      () => {
        b.with(new THREE.Matrix4().makeScale(size, size, size), () => {
          // Three narrow sepals.
          for (const az of [
            -Math.PI / 2,
            Math.PI / 6 + 0.25,
            (5 * Math.PI) / 6 - 0.25,
          ])
            petal(b, [0, 0, 0], az, {
              len: 0.085,
              wid: 0.045,
              tilt: 0.05,
              curl: -0.15,
              cup: 0.15,
              color: petalC,
              nu: 5,
              nv: 3,
              rand: R(),
              pivot: [0, 0, 0],
            });
          // Two broad petals.
          for (const az of [-0.35, Math.PI + 0.35])
            petal(b, [0, 0.004, 0], az, {
              len: 0.09,
              wid: 0.1,
              tilt: 0.05,
              curl: -0.1,
              cup: 0.1,
              shape: round,
              color: petalC,
              nu: 5,
              nv: 5,
              rand: R(),
              pivot: [0, 0, 0],
            });
          // The cupped lip.
          petal(b, [0, 0.01, 0], Math.PI / 2, {
            len: 0.06,
            wid: 0.045,
            tilt: 0.35,
            curl: -0.5,
            cup: 0.8,
            shape: round,
            color: lipC,
            nu: 5,
            nv: 4,
            rand: R(),
            pivot: [0, 0, 0],
          });
          dome(b, [0, 0.008, -0.004], 0.012, 0.012, () => rgb(C.orchidColumn));
        });
      },
    );
  });
  return b.done("Orchid", 1.5);
}

function birdOfParadise(): FlowerModel {
  const b = new Builder();
  const R = rng(9);
  const path = (t: number): V3 => [-0.06 * t, 0.56 * t, 0];
  tube(b, path, (t) => 0.012 * (1 - 0.3 * t), stemColor, { n: 4 });
  for (const az of [0.9, 3.4])
    leaf(b, [0, 0.02, 0], az, 0.26, 0.09, 1.0, -0.9, { shape: ovate });
  // The beak-like spathe, pointing sideways.
  const beak = ramp([0, C.bopBeakBase], [0.6, C.bopBeak], [1, C.bopBeakTip]);
  tube(
    b,
    (t) => [-0.08 + t * 0.32, 0.56 + Math.sin(t * 3) * 0.015 + t * 0.03, 0],
    (t) => 0.024 * (1 - t) ** 0.8 + 0.002,
    beak,
    { n: 8, segs: 7, part: BLOOM, pivot: [-0.06, 0.56, 0] },
  );
  const orange = ramp([0, C.bopOrangeDeep], [1, C.bop]);
  const crest: [number, number, number][] = [
    [0.15, 1.05, 0.19],
    [-0.25, 1.2, 0.18],
    [0.55, 0.9, 0.16],
    [-0.6, 1.3, 0.15],
    [0.05, 1.45, 0.17],
  ];
  crest.forEach(([az, tl, len]) =>
    petal(b, [0.0, 0.59, 0], az, {
      len,
      wid: 0.04,
      tilt: tl,
      curl: -0.7,
      cup: 0.4,
      shape: lance,
      color: orange,
      nu: 6,
      nv: 3,
      rand: R(),
      pivot: [-0.02, 0.58, 0],
    }),
  );
  for (const az of [0.1, -0.1])
    petal(b, [0.01, 0.59, 0], az, {
      len: 0.15,
      wid: 0.028,
      tilt: 0.85,
      curl: -0.6,
      cup: 0.5,
      shape: lance,
      color: ramp([0, C.bopBlueDeep], [1, C.bopBlue]),
      nu: 6,
      nv: 2,
      rand: R(),
      pivot: [-0.02, 0.58, 0],
    });
  return b.done("Bird of paradise", 1.4);
}

function iris(): FlowerModel {
  const b = new Builder();
  const R = rng(10);
  stem(b, 0.5, 0.011, 0.02);
  for (const [az, len] of [
    [0.3, 0.36],
    [2.4, 0.3],
    [4.3, 0.33],
  ])
    leaf(b, [0, 0.01, 0], az, len, 0.045, 1.4, -0.35, {
      shape: lance,
      fold: 0.1,
    });
  const fallC = ramp([0, C.irisVein], [0.3, C.irisDeep], [1, C.iris]);
  const beard = rgb(C.irisBeard);
  const veinC = rgb(C.irisVein);
  b.with(tilt([0, 0.51, 0], 0.25), () => {
    for (let i = 0; i < 3; i++) {
      const az = (i * TAU) / 3;
      // Upright standards.
      petal(b, [Math.cos(az) * 0.008, 0.01, Math.sin(az) * 0.008], az, {
        len: 0.13,
        wid: 0.09,
        tilt: 1.25,
        curl: 0.55,
        cup: 0.4,
        wave: 0.04,
        waveN: 3,
        shape: round,
        color: (t, s) =>
          scale(
            ramp([0, C.irisLight], [1, C.iris])(t),
            0.95 + 0.05 * (1 - s * s),
          ),
        nu: 7,
        nv: 5,
        rand: 0,
        pivot: [0, 0, 0],
      });
      // Drooping falls with a golden beard.
      petal(
        b,
        [
          Math.cos(az + Math.PI / 3) * 0.012,
          0,
          Math.sin(az + Math.PI / 3) * 0.012,
        ],
        az + Math.PI / 3,
        {
          len: 0.16,
          wid: 0.1,
          tilt: 0.55,
          curl: -1.6,
          cup: 0.25,
          wave: 0.04,
          waveN: 3,
          shape: round,
          color: (t, s) =>
            Math.abs(s) < 0.22 && t < 0.45
              ? beard
              : t < 0.4 && Math.sin(s * 14) > 0.6
                ? veinC
                : scale(fallC(t), 0.9 + 0.1 * (1 - s * s)),
          nu: 8,
          nv: 6,
          rand: R(),
          pivot: [0, 0, 0],
        },
      );
    }
  });
  return b.done("Iris", 1.45);
}

/** Leaves along a short stem, shared by the big-headed garden flowers. */
function foliage(b: Builder, h: number, count = 3) {
  for (let i = 0; i < count; i++)
    leaf(
      b,
      [0, 0.08 + (i * h * 0.5) / count, 0],
      i * 2.4 + 0.3,
      0.17,
      0.07,
      0.35,
      -0.7,
      { shape: ovate },
    );
}

function dahlia(): FlowerModel {
  const b = new Builder();
  const R = rng(11);
  stem(b, 0.5, 0.014, 0.03);
  foliage(b, 0.5);
  const fire = ramp([0, C.dahliaDeep], [0.55, C.dahlia], [1, C.dahliaTip]);
  b.with(tilt([0, 0.52, 0], 0.45), () => {
    for (let ring = 0; ring < 9; ring++) {
      const f = ring / 8;
      const n = 8 + ring * 3;
      for (let i = 0; i < n; i++) {
        const az = (i * TAU) / n + ring * GOLDEN;
        const r = 0.006 + ring * 0.014;
        petal(b, [Math.cos(az) * r, (8 - ring) * 0.006, Math.sin(az) * r], az, {
          len: 0.05 + ring * 0.012,
          wid: 0.045 + ring * 0.003,
          tilt: 1.3 - f * 1.3,
          curl: 0.1,
          cup: 0.7,
          shape: lance,
          nu: 5,
          nv: 4,
          color: (t, s) => scale(fire(t), 0.8 + 0.2 * f + 0.06 * (1 - s * s)),
          rand: ring > 5 ? R() : 0,
          pivot: [0, 0, 0],
        });
      }
    }
  });
  return b.done("Dahlia", 0.92);
}

function peony(): FlowerModel {
  const b = new Builder();
  const R = rng(12);
  stem(b, 0.46, 0.014, 0.03);
  foliage(b, 0.46);
  const pink = ramp([0, C.peonyDeep], [0.5, C.peony], [1, C.peonyLight]);
  b.with(tilt([0, 0.48, 0], 0.4), () => {
    // Broad guard petals around a fluffy, ruffled centre.
    for (let i = 0; i < 7; i++) {
      const az = (i * TAU) / 7;
      petal(b, [Math.cos(az) * 0.03, 0, Math.sin(az) * 0.03], az, {
        len: 0.17,
        wid: 0.17,
        tilt: 0.35,
        curl: 0.55,
        cup: 0.45,
        wave: 0.04,
        waveN: 3,
        shape: round,
        nu: 6,
        nv: 6,
        rand: R(),
        pivot: [0, 0, 0],
        color: (t, s) => scale(pink(t), 0.92 + 0.08 * (1 - s * s)),
      });
    }
    for (let k = 0; k < 46; k++) {
      const az = k * GOLDEN;
      const r = 0.012 + (k / 46) * 0.07;
      petal(
        b,
        [Math.cos(az) * r, 0.03 + (1 - k / 46) * 0.04, Math.sin(az) * r],
        az,
        {
          len: 0.07 + R() * 0.02,
          wid: 0.08,
          tilt: 1.35 - (k / 46) * 0.6,
          curl: 0.5,
          cup: 0.6,
          wave: 0.12,
          waveN: 3,
          shape: round,
          nu: 4,
          nv: 4,
          rand: 0,
          pivot: [0, 0, 0],
          color: (t) =>
            scale(pink(0.35 + t * 0.65), 0.95 - (1 - k / 46) * 0.12),
        },
      );
    }
  });
  return b.done("Peony", 1.35);
}

function hibiscus(): FlowerModel {
  const b = new Builder();
  const R = rng(13);
  stem(b, 0.42, 0.013, 0.03);
  foliage(b, 0.42);
  const petalC = ramp(
    [0, C.hibEye],
    [0.2, C.hibEye],
    [0.38, C.hibDeep],
    [1, C.hib],
  );
  b.with(tilt([0, 0.44, 0], 0.6), () => {
    for (let i = 0; i < 5; i++) {
      const az = (i * TAU) / 5;
      petal(b, [0, 0, 0], az, {
        len: 0.21,
        wid: 0.21,
        tilt: 0.45,
        curl: -0.15,
        cup: 0.15,
        wave: 0.05,
        waveN: 4,
        shape: round,
        nu: 7,
        nv: 6,
        rand: R(),
        color: (t, s) => scale(petalC(t), 0.9 + 0.1 * (1 - s * s)),
      });
    }
    // The long staminal column, tipped with pollen and red stigma pads.
    const col = (t: number): V3 => [0, 0.01 + t * 0.17, t * 0.05];
    tube(
      b,
      col,
      (t) => 0.006 * (1 - 0.4 * t),
      (t) => scale(rgb(C.hibColumn), 0.9 + 0.1 * t),
      { n: 4, segs: 5, part: BLOOM, pivot: [0, 0, 0] },
    );
    dome(
      b,
      [0, 0.12, 0.035],
      0.018,
      0.02,
      (u, a) => (Math.sin(a * 9) > 0 ? rgb(C.hibPollen) : rgb(C.hibColumn)),
      0.3,
    );
    dome(b, [0, 0.175, 0.05], 0.012, 0.008, () => rgb(C.hibEye));
  });
  return b.done("Hibiscus");
}

function gerbera(): FlowerModel {
  const b = new Builder();
  const R = rng(14);
  stem(b, 0.46, 0.011, 0.02);
  for (let i = 0; i < 5; i++)
    leaf(b, [0, 0.01, 0], (i * TAU) / 5, 0.17, 0.06, 0.3, -0.3, {
      wave: 0.12,
      waveN: 5,
    });
  const ray = ramp([0, C.gerberaDeep], [0.3, C.gerbera], [1, C.gerberaTip]);
  b.with(tilt([0, 0.47, 0], 0.5), () => {
    for (let ring = 0; ring < 2; ring++)
      for (let i = 0; i < 22; i++) {
        const az = (i * TAU) / 22 + (ring * Math.PI) / 22;
        petal(
          b,
          [Math.cos(az) * 0.055, -ring * 0.004, Math.sin(az) * 0.055],
          az,
          {
            len: 0.17 - ring * 0.02,
            wid: 0.04,
            tilt: 0.05 + ring * 0.15,
            curl: -0.1,
            cup: 0.25,
            shape: strap,
            nu: 6,
            nv: 2,
            rand: R(),
            pivot: [0, 0, 0],
            color: (t, s) =>
              scale(ray(t), 0.9 + 0.1 * (1 - s * s) - ring * 0.08),
          },
        );
      }
    // Short inner fringe, then a dark green-gold eye.
    for (let i = 0; i < 30; i++) {
      const az = i * GOLDEN * 3;
      petal(b, [Math.cos(az) * 0.042, 0.006, Math.sin(az) * 0.042], az, {
        len: 0.03,
        wid: 0.012,
        tilt: 0.7,
        curl: 0.2,
        shape: strap,
        nu: 2,
        nv: 1,
        color: () => rgb(C.gerberaFringe),
        pivot: [0, 0, 0],
      });
    }
    const eye = ramp(
      [0, C.gerberaEyeDark],
      [0.7, C.gerberaEye],
      [1, C.gerberaFringe],
    );
    dome(
      b,
      [0, 0, 0],
      0.048,
      0.02,
      (u, a) => scale(eye(u), 0.85 + 0.2 * Math.sin(a * 21 + u * 30)),
      0.05,
    );
  });
  return b.done("Gerbera");
}

function protea(): FlowerModel {
  const b = new Builder();
  const R = rng(15);
  stem(b, 0.42, 0.016, 0.02);
  for (let i = 0; i < 6; i++)
    leaf(b, [0, 0.1 + i * 0.045, 0], i * 2.1, 0.12, 0.04, 0.9, -0.4, {
      shape: lance,
      color: leafColor(C.proteaLeafDark, C.proteaLeaf),
    });
  const bract = ramp([0, C.proteaDeep], [0.6, C.protea], [1, C.proteaTip]);
  b.with(tilt([0, 0.44, 0], 0.35), () => {
    const rings = [
      [10, 0.07, 0.13, 0.06, 0.55, 0.45],
      [12, 0.06, 0.17, 0.055, 0.85, 0.35],
      [12, 0.05, 0.19, 0.05, 1.1, 0.25],
    ];
    rings.forEach(([n, r, len, wid, tl, curl], ring) => {
      for (let i = 0; i < n; i++) {
        const az = (i * TAU) / n + ring * 0.3;
        petal(b, [Math.cos(az) * r, 0.004 * ring, Math.sin(az) * r], az, {
          len: len * (0.92 + R() * 0.14),
          wid,
          tilt: tl,
          curl,
          cup: 0.55,
          shape: lance,
          nu: 6,
          nv: 3,
          rand: ring === 0 ? R() : 0,
          pivot: [0, 0, 0],
          color: (t, s) => scale(bract(t), 0.88 + 0.12 * (1 - s * s)),
        });
      }
    });
    // Silvery, furry centre cone.
    dome(
      b,
      [0, 0, 0],
      0.07,
      0.09,
      (u, a) =>
        scale(
          ramp([0, C.proteaFluffTip], [1, C.proteaFluff])(u),
          0.85 + 0.15 * Math.sin(a * 23 + u * 40),
        ),
      0.08,
    );
  });
  return b.done("Protea", 1.45);
}

function chrysanthemum(): FlowerModel {
  const b = new Builder();
  const R = rng(16);
  stem(b, 0.46, 0.012, 0.03);
  for (let i = 0; i < 4; i++)
    leaf(b, [0, 0.1 + i * 0.08, 0], i * 2.3, 0.15, 0.06, 0.4, -0.6, {
      wave: 0.25,
      waveN: 6,
    });
  const lilac = ramp([0, C.mumDeep], [0.5, C.mum], [1, C.mumTip]);
  b.with(tilt([0, 0.48, 0], 0.45), () => {
    for (let ring = 0; ring < 10; ring++) {
      const f = ring / 9;
      const n = 10 + ring * 4;
      for (let i = 0; i < n; i++) {
        const az = (i * TAU) / n + ring * GOLDEN;
        const r = 0.004 + ring * 0.011;
        petal(b, [Math.cos(az) * r, (9 - ring) * 0.007, Math.sin(az) * r], az, {
          len: 0.06 + ring * 0.011,
          wid: 0.022,
          tilt: 1.4 - f * 1.5,
          curl: 0.25,
          cup: 0.8,
          shape: strap,
          nu: 4,
          nv: 2,
          rand: ring > 6 ? R() : 0,
          pivot: [0, 0, 0],
          color: (t) => scale(lilac(t), 0.78 + 0.22 * f),
        });
      }
    }
  });
  return b.done("Chrysanthemum", 0.9);
}

/** Transform placing a frame at p with its up axis (+y) along dir. */
function aim(p: V3, dir: V3, spin = 0) {
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(...dir).normalize(),
  );
  return new THREE.Matrix4()
    .makeTranslation(...p)
    .multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
    .multiply(new THREE.Matrix4().makeRotationY(spin));
}

/** A closed ellipsoid around c. color gets latitude 0 (top)..1 (bottom) and angle. */
function blob(
  b: Builder,
  c: V3,
  r: V3,
  color: (u: number, a: number) => RGB,
  pivot: V3,
  rand = 0,
  part = BLOOM,
) {
  b.grid(
    8,
    10,
    (u, v) => {
      const ph = u * Math.PI;
      const a = v * TAU;
      return [
        c[0] + r[0] * Math.sin(ph) * Math.cos(a),
        c[1] + r[1] * Math.cos(ph),
        c[2] + r[2] * Math.sin(ph) * Math.sin(a),
      ];
    },
    (u, v) => color(u, v * TAU),
    part,
    pivot,
    rand,
  );
}

/** Points spread evenly over a sphere (or its upper part when cap < 1). */
function sphere(n: number, cap = 1): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * (1 + cap);
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * GOLDEN;
    out.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  return out;
}

function allium(): FlowerModel {
  const b = new Builder();
  const R = rng(17);
  stem(b, 0.6, 0.009, 0.015);
  for (const az of [0.6, 2.9, 4.8])
    leaf(b, [0, 0.01, 0], az, 0.22, 0.035, 0.5, -0.6, { shape: strap });
  const star = ramp([0, C.alliumDeep], [0.5, C.allium], [1, C.alliumTip]);
  const head: V3 = [0, 0.66, 0];
  const RAD = 0.1;
  // A ball of tiny six-pointed star florets on short stalks.
  for (const d of sphere(95, 0.85)) {
    const p: V3 = [
      head[0] + d[0] * RAD,
      head[1] + d[1] * RAD,
      head[2] + d[2] * RAD,
    ];
    const tone = 0.85 + R() * 0.25;
    b.with(aim(p, d, R() * TAU), () => {
      for (let i = 0; i < 6; i++)
        petal(b, [0, 0, 0], (i * TAU) / 6, {
          len: 0.026,
          wid: 0.012,
          tilt: 0.55,
          curl: -0.3,
          shape: lance,
          nu: 2,
          nv: 1,
          rand: 0,
          pivot: [0, -RAD, 0],
          color: (t) => scale(star(t), tone),
        });
    });
  }
  blob(
    b,
    head,
    [RAD * 0.92, RAD * 0.92, RAD * 0.92],
    () => rgb(C.alliumDeep),
    head,
  );
  return b.done("Allium", 1.3);
}

function hydrangea(): FlowerModel {
  const b = new Builder();
  const R = rng(18);
  stem(b, 0.4, 0.014, 0.02);
  for (let i = 0; i < 4; i++)
    leaf(b, [0, 0.1 + i * 0.07, 0], i * 1.7 + 0.4, 0.16, 0.1, 0.25, -0.5, {
      shape: ovate,
      wave: 0.03,
      waveN: 7,
    });
  const blue = ramp([0, C.hydraDeep], [0.45, C.hydra], [1, C.hydraLight]);
  const head: V3 = [0, 0.47, 0];
  const RAD = 0.15;
  // A mophead dome of four-petalled florets.
  for (const d of sphere(60, 0.15)) {
    const p: V3 = [
      head[0] + d[0] * RAD,
      head[1] + d[1] * RAD * 0.75,
      head[2] + d[2] * RAD,
    ];
    const tone = 0.82 + R() * 0.3;
    b.with(aim(p, d, R() * TAU), () => {
      for (let i = 0; i < 4; i++)
        petal(b, [0, 0, 0], (i * TAU) / 4, {
          len: 0.04,
          wid: 0.042,
          tilt: 0.25,
          curl: -0.2,
          cup: 0.15,
          shape: round,
          nu: 3,
          nv: 3,
          rand: d[1] < 0.3 ? R() : 0,
          pivot: [0, -RAD, 0],
          color: (t, s) => scale(blue(t), tone * (0.92 + 0.08 * (1 - s * s))),
        });
      dome(b, [0, 0.003, 0], 0.006, 0.004, () => rgb(C.hydraEye));
    });
  }
  return b.done("Hydrangea", 1.05);
}

function passionFlower(): FlowerModel {
  const b = new Builder();
  const R = rng(19);
  stem(b, 0.44, 0.011, 0.03);
  foliage(b, 0.44);
  const petalC = ramp([0, C.passionBase], [1, C.passion]);
  const band = (t: number): RGB =>
    rgb(t < 0.25 ? C.passionDeep : t < 0.45 ? C.passionWhite : C.passionBlue);
  b.with(tilt([0, 0.46, 0], 0.55), () => {
    for (let i = 0; i < 10; i++) {
      const az = (i * TAU) / 10;
      petal(b, [0, 0, 0], az, {
        len: 0.15,
        wid: 0.05,
        tilt: 0.12 - (i % 2) * 0.06,
        curl: -0.1,
        cup: 0.25,
        shape: ovate,
        nu: 5,
        nv: 3,
        rand: R(),
        color: (t, s) => scale(petalC(t), 0.92 + 0.08 * (1 - s * s)),
      });
    }
    // The crown of thin, banded threads.
    for (let i = 0; i < 64; i++) {
      const az = (i * TAU) / 64;
      petal(b, [Math.cos(az) * 0.02, 0.006, Math.sin(az) * 0.02], az, {
        len: 0.11,
        wid: 0.007,
        tilt: 0.3,
        curl: -0.35 + Math.sin(i * 2.3) * 0.15,
        shape: strap,
        nu: 5,
        nv: 1,
        rand: 0,
        pivot: [0, 0, 0],
        color: band,
      });
    }
    // Centre column with five anthers and three stigmas.
    tube(
      b,
      (t) => [0, t * 0.06, 0],
      () => 0.008,
      () => rgb(C.passionColumn),
      { n: 2, segs: 5, part: BLOOM, pivot: [0, 0, 0] },
    );
    for (let i = 0; i < 5; i++) {
      const az = (i * TAU) / 5;
      const tip: V3 = [Math.cos(az) * 0.045, 0.045, Math.sin(az) * 0.045];
      tube(
        b,
        (t) => [tip[0] * t, 0.05 - t * 0.005, tip[2] * t],
        () => 0.003,
        () => rgb(C.passionColumn),
        { n: 2, segs: 3, part: BLOOM, pivot: [0, 0, 0] },
      );
      blob(
        b,
        tip,
        [0.014, 0.005, 0.009],
        () => rgb(C.passionAnther),
        [0, 0, 0],
      );
    }
    for (let i = 0; i < 3; i++) {
      const az = (i * TAU) / 3 + 0.5;
      const tip: V3 = [Math.cos(az) * 0.03, 0.095, Math.sin(az) * 0.03];
      tube(
        b,
        (t) => [tip[0] * t, 0.06 + t * 0.035, tip[2] * t],
        () => 0.0028,
        () => rgb(C.passionStigma),
        { n: 2, segs: 3, part: BLOOM, pivot: [0, 0, 0] },
      );
      blob(
        b,
        tip,
        [0.007, 0.006, 0.007],
        () => rgb(C.passionStigma),
        [0, 0, 0],
      );
    }
  });
  return b.done("Passion flower", 1.25);
}

function anemone(): FlowerModel {
  const b = new Builder();
  const R = rng(20);
  stem(b, 0.44, 0.01, 0.03);
  for (let i = 0; i < 3; i++)
    leaf(b, [0, 0.33, 0], i * 2.1 + 0.3, 0.1, 0.04, 0.2, -0.3, {
      wave: 0.3,
      waveN: 7,
    });
  for (let i = 0; i < 4; i++)
    leaf(b, [0, 0.01, 0], i * 1.6, 0.15, 0.06, 0.3, -0.4, {
      wave: 0.25,
      waveN: 6,
    });
  const red = ramp(
    [0, C.anemoneRing],
    [0.2, C.anemoneRing],
    [0.32, C.anemoneDeep],
    [1, C.anemone],
  );
  b.with(tilt([0, 0.46, 0], 0.5), () => {
    for (let ring = 0; ring < 2; ring++)
      for (let i = 0; i < 4; i++) {
        const az = (i * TAU) / 4 + (ring * Math.PI) / 4;
        petal(b, [0, ring * 0.004, 0], az, {
          len: 0.17 - ring * 0.012,
          wid: 0.14,
          tilt: 0.22 + ring * 0.12,
          curl: 0.2,
          cup: 0.2,
          wave: 0.02,
          waveN: 3,
          shape: round,
          nu: 6,
          nv: 5,
          rand: R(),
          color: (t, s) =>
            scale(red(t), 0.88 + 0.12 * (1 - s * s) - ring * 0.05),
        });
      }
    // Ring of dark stamens around a black, velvety centre.
    for (let i = 0; i < 36; i++) {
      const az = i * GOLDEN * 4;
      const r = 0.035 + (i % 3) * 0.006;
      const tip: V3 = [Math.cos(az) * r, 0.028, Math.sin(az) * r];
      tube(
        b,
        (t) => [
          tip[0] * (0.6 + 0.4 * t),
          0.006 + t * 0.022,
          tip[2] * (0.6 + 0.4 * t),
        ],
        () => 0.0022,
        () => rgb(C.anemoneEye),
        { n: 1, segs: 3, part: BLOOM, pivot: [0, 0, 0] },
      );
      blob(
        b,
        tip,
        [0.004, 0.004, 0.004],
        () => rgb(C.anemoneAnther),
        [0, 0, 0],
      );
    }
    dome(
      b,
      [0, 0.004, 0],
      0.032,
      0.03,
      (u, a) => scale(rgb(C.anemoneEye), 0.8 + 0.4 * Math.sin(a * 17 + u * 25)),
      0.15,
    );
  });
  return b.done("Anemone", 1.05);
}

function bleedingHeart(): FlowerModel {
  const b = new Builder();
  const R = rng(21);
  tube(
    b,
    (t) => [0.02 * t, 0.32 * t, 0],
    () => 0.009,
    stemColor,
    { n: 4 },
  );
  for (let i = 0; i < 4; i++)
    leaf(b, [0, 0.08 + i * 0.06, 0], i * 2.4 + 1, 0.15, 0.08, 0.3, -0.6, {
      wave: 0.2,
      waveN: 5,
    });
  // An arching spray with hearts hanging beneath it, biggest first.
  const arch = (t: number): V3 => [
    0.02 + Math.sin(t * 1.9) * 0.3 - 0.12,
    0.32 + Math.sin(t * Math.PI * 0.85) * 0.2 - t * 0.04,
    0.06 * t,
  ];
  tube(b, arch, (t) => 0.006 * (1 - 0.5 * t), stemColor, { n: 8, segs: 5 });
  const pink = ramp([0, C.heartDeep], [0.6, C.heart], [1, C.heartLight]);
  for (let k = 0; k < 6; k++) {
    const t = 0.32 + k * 0.12;
    const s = 1.15 - k * 0.11;
    const top = arch(t);
    const drop = 0.035 * s;
    const c: V3 = [top[0], top[1] - drop - 0.032 * s, top[2]];
    tube(
      b,
      (u) => [top[0], top[1] - u * drop, top[2]],
      () => 0.0018,
      () => rgb(C.stem),
      { n: 1, segs: 3, part: BLOOM, pivot: top },
    );
    const rand = R();
    // Two puffed lobes make the heart; a white drop hangs from its point.
    for (const side of [-1, 1])
      blob(
        b,
        [c[0] + side * 0.018 * s, c[1], c[2]],
        [0.022 * s, 0.03 * s, 0.017 * s],
        (u) => pink(1 - u * 0.8),
        top,
        rand,
      );
    blob(
      b,
      [c[0], c[1] - 0.034 * s, c[2]],
      [0.008 * s, 0.016 * s, 0.008 * s],
      () => rgb(C.heartTip),
      top,
      rand,
    );
  }
  return b.done("Bleeding heart", 1.6);
}

function fuchsia(): FlowerModel {
  const b = new Builder();
  const R = rng(22);
  const path = (t: number): V3 => [
    Math.sin(t * 1.8) * 0.18 - 0.06,
    (0.5 * Math.sin(t * 1.5)) / Math.sin(1.5),
    0.02 * t,
  ];
  tube(b, path, (t) => 0.009 * (1 - 0.4 * t), stemColor, { n: 8, segs: 5 });
  for (let i = 0; i < 5; i++)
    leaf(b, path(0.2 + i * 0.13), i * 2.3, 0.1, 0.05, 0.3, -0.5, {
      shape: ovate,
    });
  const sepalC = ramp([0, C.fuchsiaTube], [1, C.fuchsia]);
  const skirtC = ramp([0, C.fuchsiaSkirtDeep], [1, C.fuchsiaSkirt]);
  [
    [0.55, 0.85, -1],
    [0.78, 0.95, 1],
    [1, 1.05, 0],
  ].forEach(([t, s, side]) => {
    const p = path(t);
    const hang: V3 = [p[0] + side * 0.02, p[1] - 0.05, p[2] + 0.02];
    tube(
      b,
      (u) => [p[0] + (hang[0] - p[0]) * u, p[1] - 0.05 * u, p[2] + 0.02 * u],
      () => 0.0018,
      () => rgb(C.stem),
      { n: 1, segs: 3, part: BLOOM, pivot: p },
    );
    // Built upside down: the flower hangs from its stalk.
    b.with(
      new THREE.Matrix4()
        .makeTranslation(...hang)
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI - 0.2))
        .multiply(new THREE.Matrix4().makeScale(s, s, s)),
      () => {
        tube(
          b,
          (u) => [0, u * 0.045, 0],
          (u) => 0.008 + u * 0.004,
          (u) => sepalC(u * 0.3),
          { n: 2, segs: 6, part: BLOOM, pivot: [0, 0, 0] },
        );
        for (let i = 0; i < 4; i++)
          petal(b, [0, 0.045, 0], (i * TAU) / 4 + 0.4, {
            len: 0.085,
            wid: 0.03,
            tilt: 1.1,
            curl: -2.2,
            cup: 0.3,
            shape: lance,
            nu: 6,
            nv: 2,
            rand: R(),
            pivot: [0, 0, 0],
            color: sepalC,
          });
        for (let i = 0; i < 4; i++)
          petal(b, [0, 0.045, 0], (i * TAU) / 4, {
            len: 0.065,
            wid: 0.06,
            tilt: 1.35,
            curl: -0.15,
            cup: 0.5,
            wave: 0.06,
            waveN: 3,
            shape: round,
            nu: 4,
            nv: 4,
            rand: R(),
            pivot: [0, 0, 0],
            color: (u, v) => scale(skirtC(u), 0.9 + 0.1 * (1 - v * v)),
          });
        for (let i = 0; i < 5; i++) {
          const az = (i * TAU) / 5;
          const tip: V3 = [
            Math.cos(az) * 0.015,
            0.15 + (i % 2) * 0.02,
            Math.sin(az) * 0.015,
          ];
          tube(
            b,
            (u) => [tip[0] * u, 0.05 + (tip[1] - 0.05) * u, tip[2] * u],
            () => 0.0016,
            () => rgb(C.fuchsia),
            { n: 1, segs: 2, part: BLOOM, pivot: [0, 0, 0] },
          );
          blob(
            b,
            tip,
            [0.004, 0.005, 0.004],
            () => rgb(C.fuchsiaAnther),
            [0, 0, 0],
          );
        }
      },
    );
  });
  return b.done("Fuchsia", 1.6);
}

function callaLily(): FlowerModel {
  const b = new Builder();
  const R = rng(23);
  const path = (t: number): V3 => [Math.sin(t * 2) * 0.02, 0.5 * t, 0];
  tube(b, path, (t) => 0.012 * (1 - 0.2 * t), stemColor, { n: 4 });
  for (const az of [0.8, 3.6])
    leaf(b, [0, 0.01, 0], az, 0.26, 0.13, 0.9, -0.9, { shape: ovate });
  const spathe = ramp([0, C.callaDeep], [0.6, C.calla], [1, C.callaLight]);
  b.with(tilt(path(1), 0.45), () => {
    // One smooth petal wrapped into a funnel, its lip flaring forward.
    b.grid(
      9,
      12,
      (u, v) => {
        const a = (v - 0.5) * TAU * 0.92;
        const front = Math.cos(a);
        const r = 0.018 + 0.075 * Math.pow(u, 1.3) * (1 + 0.35 * front * u);
        const y = 0.2 * u + 0.05 * u * u * front;
        const flare = u > 0.7 ? (u - 0.7) * 0.18 * (0.6 + 0.4 * front) : 0;
        return [
          Math.sin(a) * (r + flare),
          y,
          Math.cos(a) * (r + flare) + 0.012 * u,
        ];
      },
      (u, v) =>
        scale(spathe(u), 0.85 + 0.15 * Math.cos((v - 0.5) * TAU * 0.92)),
      BLOOM,
      [0, 0, 0],
      R(),
    );
    tube(
      b,
      (t) => [0, 0.01 + t * 0.12, 0.01],
      (t) => 0.009 * (1 - 0.3 * t),
      () => rgb(C.callaSpadix),
      { n: 3, segs: 6, part: BLOOM, pivot: [0, 0, 0] },
    );
  });
  return b.done("Calla lily", 1.1);
}

function magnolia(): FlowerModel {
  const b = new Builder();
  const R = rng(24);
  const bark = ramp([0, C.magnoliaBarkDark], [1, C.magnoliaBark]);
  const path = (t: number): V3 => [Math.sin(t * 3) * 0.02, 0.4 * t, 0];
  tube(b, path, (t) => 0.014 * (1 - 0.3 * t), bark, { n: 5 });
  for (let i = 0; i < 3; i++)
    leaf(b, path(0.3 + i * 0.2), i * 2.2 + 0.6, 0.15, 0.07, 0.3, -0.4, {
      shape: ovate,
    });
  const tepal = ramp(
    [0, C.magnoliaDeep],
    [0.45, C.magnolia],
    [1, C.magnoliaLight],
  );
  b.with(tilt(path(1), 0.3), () => {
    for (let ring = 0; ring < 3; ring++)
      for (let i = 0; i < 3; i++) {
        const az = (i * TAU) / 3 + (ring * TAU) / 9;
        petal(
          b,
          [Math.cos(az) * 0.015, ring * 0.006, Math.sin(az) * 0.015],
          az,
          {
            len: 0.21 - ring * 0.02,
            wid: 0.13 - ring * 0.01,
            tilt: 0.45 + ring * 0.3,
            curl: 0.25 + ring * 0.15,
            cup: 0.55,
            shape: ovate,
            nu: 7,
            nv: 5,
            rand: ring === 0 ? R() : 0,
            pivot: [0, 0, 0],
            color: (t, s) =>
              scale(tepal(t), 0.9 + 0.1 * (1 - s * s) - ring * 0.03),
          },
        );
      }
    dome(b, [0, 0.004, 0], 0.022, 0.06, (u, a) =>
      scale(rgb(C.magnoliaCone), 0.85 + 0.2 * Math.sin(a * 9 + u * 20)),
    );
  });
  return b.done("Magnolia", 1.2);
}

function gloriosaLily(): FlowerModel {
  const b = new Builder();
  const R = rng(25);
  const path = stem(b, 0.5, 0.01, 0.04);
  for (let i = 0; i < 5; i++)
    leaf(b, path(0.2 + i * 0.13), i * GOLDEN * 2, 0.14, 0.035, 0.5, -0.9, {
      shape: lance,
    });
  const flame = ramp(
    [0, C.gloriosaBase],
    [0.25, C.gloriosaGold],
    [0.5, C.gloriosaDeep],
    [1, C.gloriosa],
  );
  const edge = rgb(C.gloriosaGold);
  b.with(tilt(path(1), 0.55), () => {
    // Six wavy petals swept back like flames.
    for (let i = 0; i < 6; i++) {
      const az = (i * TAU) / 6;
      petal(b, [Math.cos(az) * 0.01, 0, Math.sin(az) * 0.01], az, {
        len: 0.2,
        wid: 0.05,
        tilt: 0.55,
        curl: 1.6,
        cup: 0.2,
        wave: 0.16,
        waveN: 5,
        shape: lance,
        nu: 9,
        nv: 4,
        rand: R(),
        color: (t, s) =>
          Math.abs(s) > 0.75 && t > 0.3
            ? edge
            : scale(flame(t), 0.9 + 0.1 * (1 - s * s)),
      });
    }
    // Stamens spread out flat, with a bent style.
    for (let i = 0; i < 6; i++) {
      const az = (i * TAU) / 6 + 0.5;
      const tip: V3 = [Math.cos(az) * 0.08, -0.01, Math.sin(az) * 0.08];
      tube(
        b,
        (t) => [tip[0] * t, -0.01 * t, tip[2] * t],
        () => 0.0022,
        () => rgb(C.gloriosaStamen),
        { n: 2, segs: 3, part: BLOOM, pivot: [0, 0, 0] },
      );
      blob(
        b,
        tip,
        [0.012, 0.004, 0.006],
        () => rgb(C.gloriosaAnther),
        [0, 0, 0],
      );
    }
  });
  return b.done("Gloriosa lily", 1.5);
}

/** Builds all flower models. Call once on the client. */
export function buildFlowers(): FlowerModel[] {
  return [
    sunflower(),
    tulip(),
    rose(),
    lotus(),
    orchid(),
    daisy(),
    poppy(),
    lily(),
    birdOfParadise(),
    iris(),
    dahlia(),
    peony(),
    hibiscus(),
    gerbera(),
    protea(),
    chrysanthemum(),
    allium(),
    hydrangea(),
    passionFlower(),
    anemone(),
    bleedingHeart(),
    fuchsia(),
    callaLily(),
    magnolia(),
    gloriosaLily(),
  ];
}
export const SPECIES_COUNT = 25;
