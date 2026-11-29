import * as THREE from "three";
import { hash, pointInRing, ringArea } from "./geo";
import { makeLook } from "./facade";
import type { Building, FacadeLook, Point } from "./types";

/** Google's scan rendered from above and from the four sides, read back to the CPU. */
export type Capture = {
  /** Square width in meters; everything below is in the diorama's local meters. */
  size: number;
  top: { n: number; height: Float32Array; color: Uint8Array };
  sides: {
    forward: Point;
    right: Point;
    w: number;
    h: number;
    yMin: number;
    yMax: number;
    depth: Float32Array;
    color: Uint8Array;
  }[];
};

export type CaptureFrame = {
  /** World units per meter. */
  scale: number;
  rootY: number;
  size: number;
  planes: THREE.Plane[];
};

const TOP = 1024;
const SIDE_W = 1024;
const SIDE_H = 512;
/** Tallest building the side views cover, in meters. */
const MAX_H = 420;

function measureMaterial(planes: THREE.Plane[]) {
  return new THREE.ShaderMaterial({
    clipping: true,
    clippingPlanes: planes,
    uniforms: {
      axis: { value: new THREE.Vector3() },
      rootY: { value: 0 },
      scale: { value: 1 },
    },
    vertexShader: /* glsl */ `
#include <common>
#include <clipping_planes_pars_vertex>
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
}`,
    fragmentShader: /* glsl */ `
#include <clipping_planes_pars_fragment>
uniform vec3 axis;
uniform float rootY, scale;
varying vec3 vW;
void main() {
  #include <clipping_planes_fragment>
  vec3 l = vec3(vW.x, vW.y - rootY, vW.z) / scale;
  gl_FragColor = vec4(dot(l, axis), 0.0, 0.0, 1.0);
}`,
  });
}

/**
 * Renders the scan (on layer 1) once for measurements and once for colour,
 * from straight above and from each side, and reads both back.
 */
export function capture(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  f: CaptureFrame,
): Capture {
  const s = f.scale,
    half = f.size / 2;
  const measure = measureMaterial(f.planes);
  measure.uniforms.rootY.value = f.rootY;
  measure.uniforms.scale.value = s;
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  const prevShadow = renderer.shadowMap.autoUpdate;
  const prevOverride = scene.overrideMaterial;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0x000000, 0);

  const shoot = (
    cam: THREE.OrthographicCamera,
    w: number,
    h: number,
    axis: THREE.Vector3,
  ) => {
    cam.layers.set(1);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    const mt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType });
    const ct = new THREE.WebGLRenderTarget(w, h);
    ct.texture.colorSpace = THREE.SRGBColorSpace;
    measure.uniforms.axis.value.copy(axis);
    scene.overrideMaterial = measure;
    renderer.setRenderTarget(mt);
    renderer.clear();
    renderer.render(scene, cam);
    scene.overrideMaterial = prevOverride;
    renderer.setRenderTarget(ct);
    renderer.clear();
    renderer.render(scene, cam);
    const raw = new Float32Array(w * h * 4);
    renderer.readRenderTargetPixels(mt, 0, 0, w, h, raw);
    const color = new Uint8Array(w * h * 4);
    renderer.readRenderTargetPixels(ct, 0, 0, w, h, color);
    mt.dispose();
    ct.dispose();
    const values = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++)
      values[i] = raw[i * 4 + 3] > 0.5 ? raw[i * 4] : NaN;
    return { values, color };
  };

  try {
    const top = new THREE.OrthographicCamera(
      -half * s,
      half * s,
      half * s,
      -half * s,
      0,
      4000 * s,
    );
    top.position.set(0, f.rootY + 2000 * s, 0);
    top.up.set(0, 0, -1);
    top.lookAt(0, f.rootY, 0);
    const t = shoot(top, TOP, TOP, new THREE.Vector3(0, 1, 0));

    const sides: Capture["sides"] = [];
    const dirs: Point[] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    const yMin = -20,
      yMax = MAX_H;
    const midY = f.rootY + ((yMin + yMax) / 2) * s;
    for (const [fx, fz] of dirs) {
      const cam = new THREE.OrthographicCamera(
        -half * s,
        half * s,
        ((yMax - yMin) / 2) * s,
        (-(yMax - yMin) / 2) * s,
        0,
        half * 6 * s,
      );
      cam.position.set(-fx * half * 3 * s, midY, -fz * half * 3 * s);
      cam.lookAt(cam.position.x + fx, midY, cam.position.z + fz);
      // A camera's right is up × backward.
      const right: Point = [-fz, fx];
      const r = shoot(cam, SIDE_W, SIDE_H, new THREE.Vector3(fx, 0, fz));
      sides.push({
        forward: [fx, fz],
        right,
        w: SIDE_W,
        h: SIDE_H,
        yMin,
        yMax,
        depth: r.values,
        color: r.color,
      });
    }
    return {
      size: f.size,
      top: { n: TOP, height: t.values, color: t.color },
      sides,
    };
  } finally {
    measure.dispose();
    scene.overrideMaterial = prevOverride;
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.shadowMap.autoUpdate = prevShadow;
  }
}

type Rgb = [number, number, number];

const pct = (sorted: number[], q: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

function mean(list: Rgb[]): Rgb {
  const m: Rgb = [0, 0, 0];
  for (const c of list) for (let k = 0; k < 3; k++) m[k] += c[k];
  return m.map((v) => v / list.length) as Rgb;
}

/** Monotone-chain convex hull. */
function hull(points: Point[]): Point[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: Point, a: Point, b: Point) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Point[] = [],
    upper: Point[] = [];
  for (const q of p) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0
    )
      lower.pop();
    lower.push(q);
  }
  for (const q of [...p].reverse()) {
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0
    )
      upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Grows a ring outward by `d` meters from its centroid. */
function grow(ring: Point[], d: number): Point[] {
  let cx = 0,
    cz = 0;
  for (const [x, z] of ring) {
    cx += x;
    cz += z;
  }
  cx /= ring.length;
  cz /= ring.length;
  return ring.map(([x, z]) => {
    const l = Math.hypot(x - cx, z - cz) || 1;
    return [x + ((x - cx) / l) * d, z + ((z - cz) / l) * d];
  });
}

const hex = (c: THREE.Color) => "#" + c.getHexString();

/**
 * Pushes a scanned colour toward a bright toy version of itself: more
 * saturated, lighter, and never muddy.
 */
/** Painted-toy tints that grey walls are given, picked per building. */
const PASTELS = [
  "#efe3c8",
  "#e2c9a0",
  "#bfd3b0",
  "#e8c4b8",
  "#cfd5da",
  "#c3d9ea",
  "#f0e0a6",
  "#d9c6e0",
];

function toy(
  [r, g, b]: Rgb,
  kind: "wall" | "roof" | "glass",
  seed = 0,
): string {
  const c = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  if (kind === "glass") {
    return hex(
      c.setHSL(
        hsl.s > 0.12 ? hsl.h : 0.57,
        0.55,
        Math.min(0.72, Math.max(0.55, hsl.l + 0.2)),
        THREE.SRGBColorSpace,
      ),
    );
  }
  let { h, s, l } = hsl;
  if (s < 0.08 && kind === "wall") {
    // Grey walls take one of several painted tints, so neighbours differ,
    // keeping the scan's lightness.
    const p = new THREE.Color(PASTELS[Math.floor(seed * PASTELS.length)]);
    const ph = { h: 0, s: 0, l: 0 };
    p.getHSL(ph, THREE.SRGBColorSpace);
    return hex(
      p.setHSL(
        ph.h,
        ph.s,
        Math.min(0.86, Math.max(0.55, ph.l * 0.6 + (0.25 + l) * 0.4)),
        THREE.SRGBColorSpace,
      ),
    );
  }
  if (s < 0.08) {
    // Grey roofs become warm cream or cool stone.
    s = 0.14;
    h = l > 0.42 ? 0.1 : 0.6;
  } else if (h < 0.11 || h > 0.94) {
    // Reds and browns (brick, brownstone) get rich and warm.
    s = Math.min(0.68, s * 2.2 + 0.15);
  } else s = Math.min(0.8, s * 2.4 + 0.12);
  l =
    kind === "roof"
      ? Math.min(0.86, Math.max(0.58, 0.32 + l * 0.8))
      : Math.min(0.84, Math.max(0.42, 0.18 + l * 1.0));
  return hex(c.setHSL(h, s, l, THREE.SRGBColorSpace));
}

/** What the scan says about one building. */
export type Reading = {
  height: number;
  tiers: { ring: Point[]; base: number; top: number }[];
  roof: "flat" | "pitched";
  roofHeight: number;
  wall: string;
  roofColor: string;
  facade: "glass" | "windows" | "plain";
  /** This building's own facade design (windows, sills, bands, glass). */
  look: FacadeLook;
  /** Window spacing along the wall, in meters. */
  bay: number;
  /** Street-level shopfront colour, when it differs from the wall. */
  shopfront: string | null;
  /** Colour of the top of the walls (cornice or parapet), when distinct. */
  trim: string | null;
  /** Bumps on the roof: housings, AC units, water towers. Heights above the roof. */
  rooftop: { p: Point; w: number; h: number; base: number; round: boolean }[];
};

/**
 * Reads a building's five-plus distinguishing features from the capture:
 * real height, stepped tiers, roof shape, wall colour, roof colour and facade
 * type. The outline comes from the map. Returns null where the scan has
 * nothing (for example, a building Google hasn't modelled).
 */
export function readBuilding(
  cap: Capture,
  b: Building,
  ground: number,
): Reading | null {
  const { size } = cap;
  const half = size / 2;
  const { n, height, color } = cap.top;
  const cell = size / n;
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const [x, z] of b.ring) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  const area = Math.abs(ringArea(b.ring));
  const step = Math.max(cell, Math.sqrt(area) / 10);
  const pts: { p: Point; h: number; c: Rgb }[] = [];
  const sampleTop = (x: number, z: number) => {
    const i = Math.floor(((x + half) / size) * n),
      j = Math.floor(((half - z) / size) * n);
    if (i < 0 || j < 0 || i >= n || j >= n) return;
    const k = j * n + i;
    const h = height[k];
    if (Number.isNaN(h)) return;
    pts.push({
      p: [x, z],
      h: h - ground,
      c: [color[k * 4] / 255, color[k * 4 + 1] / 255, color[k * 4 + 2] / 255],
    });
  };
  for (let x = x0 + step / 2; x < x1; x += step)
    for (let z = z0 + step / 2; z < z1; z += step)
      if (pointInRing([x, z], b.ring)) sampleTop(x, z);
  if (pts.length < 2) {
    let cx = 0,
      cz = 0;
    for (const [x, z] of b.ring) {
      cx += x;
      cz += z;
    }
    sampleTop(cx / b.ring.length, cz / b.ring.length);
  }
  if (!pts.length) return null;
  const hs = pts.map((p) => p.h).sort((a, b) => a - b);
  const H = pct(hs, 0.9);
  if (!(H > 2.5)) return null;

  // Tiers: a clearly taller cluster of samples becomes an upper block.
  const tiers: Reading["tiers"] = [];
  let pool = pts,
    floor = 0;
  let baseTop = H;
  for (let level = 0; level < 3 && area > 250 && pool.length >= 12; level++) {
    const sorted = pool.map((p) => p.h).sort((a, b) => a - b);
    const lo = pct(sorted, 0.35),
      hi = pct(sorted, 0.92);
    if (hi - lo < Math.max(6, hi * 0.18)) break;
    const mid = (lo + hi) / 2;
    const upper = pool.filter((p) => p.h > mid);
    const share = upper.length / pool.length;
    if (share < 0.06 || share > 0.8 || upper.length < 4) break;
    const lower = pool
      .filter((p) => p.h <= mid)
      .map((p) => p.h)
      .sort((a, b) => a - b);
    const lowerTop = pct(lower, 0.6);
    if (level === 0) baseTop = lowerTop;
    else tiers[tiers.length - 1].top = lowerTop;
    const ring = grow(hull(upper.map((p) => p.p)), step * 0.5);
    if (ring.length < 3) break;
    floor = lowerTop;
    tiers.push({
      ring,
      base: floor,
      top: pct(
        upper.map((p) => p.h).sort((a, b) => a - b),
        0.9,
      ),
    });
    pool = upper;
  }

  // Roof: a steady slope across a small footprint reads as pitched.
  const tops = pts
    .filter((p) => p.h > H * 0.5)
    .map((p) => p.h)
    .sort((a, b) => a - b);
  const spread = tops.length > 4 ? pct(tops, 0.95) - pct(tops, 0.15) : 0;
  const pitched =
    !tiers.length && area < 700 && spread > 1.8 && spread < H * 0.6;
  const roofHeight = pitched ? Math.min(spread, 8) : 0;

  const roofSamples = pts.filter(
    (p) => p.h > (tiers.length ? baseTop : H) * 0.85,
  );
  const roofRgb = mean(
    (roofSamples.length ? roofSamples : pts).map((p) => p.c),
  );

  // Walls: look at the building from each side and keep the pixels whose
  // depth lands on this footprint, so buildings in front don't count.
  const near = grow(b.ring, 2.5);
  const wallAt = (y: number, us: number[]) => {
    const found: Rgb[] = [];
    for (const side of cap.sides) {
      const [fx, fz] = side.forward,
        [rx, rz] = side.right;
      let a0 = Infinity,
        a1 = -Infinity;
      for (const [x, z] of b.ring) {
        const a = x * rx + z * rz;
        a0 = Math.min(a0, a);
        a1 = Math.max(a1, a);
      }
      const j = Math.floor(
        ((y - side.yMin) / (side.yMax - side.yMin)) * side.h,
      );
      if (j < 0 || j >= side.h) continue;
      for (const u of us) {
        const a = a0 + (a1 - a0) * u;
        const i = Math.floor(((a + half) / size) * side.w);
        if (i < 0 || i >= side.w) continue;
        const k = j * side.w + i;
        const d = side.depth[k];
        if (Number.isNaN(d)) continue;
        if (!pointInRing([a * rx + d * fx, a * rz + d * fz], near)) continue;
        found.push([
          side.color[k * 4] / 255,
          side.color[k * 4 + 1] / 255,
          side.color[k * 4 + 2] / 255,
        ]);
      }
    }
    return found;
  };
  const cols = [0.2, 0.35, 0.5, 0.65, 0.8];
  const wallTop = tiers.length ? baseTop : H;
  const wallRgb: Rgb[] = [];
  for (const v of [0.3, 0.45, 0.6, 0.75])
    wallRgb.push(...wallAt(ground + wallTop * v, cols));
  const lumOf = (c: Rgb) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const lums = wallRgb.map(lumOf);
  const wall = wallRgb.length >= 3 ? mean(wallRgb) : null;
  const differs = (c: Rgb | null) =>
    !!c &&
    !!wall &&
    Math.abs(c[0] - wall[0]) +
      Math.abs(c[1] - wall[1]) +
      Math.abs(c[2] - wall[2]) >
      0.14;
  const shopRgb =
    wallTop > 7 ? wallAt(ground + Math.min(2.5, wallTop * 0.15), cols) : [];
  const shop = shopRgb.length >= 2 ? mean(shopRgb) : null;
  const trimRgb = wallTop > 6 ? wallAt(ground + wallTop - 1, cols) : [];
  const trim = trimRgb.length >= 2 ? mean(trimRgb) : null;

  // Rooftop bumps: small clusters standing a little above the main roof.
  const roofLevel =
    pct(
      pts
        .filter((p) => p.h > wallTop * 0.7)
        .map((p) => p.h)
        .sort((a, b) => a - b),
      0.4,
    ) ?? wallTop;
  const bumps = pts.filter(
    (p) => p.h > roofLevel + 1.5 && p.h < roofLevel + 18,
  );
  const rooftop: Reading["rooftop"] = [];
  if (!tiers.length && bumps.length && bumps.length < pts.length * 0.3) {
    const groups: { pts: typeof bumps }[] = [];
    for (const q of bumps) {
      const g = groups.find((g) =>
        g.pts.some(
          (o) => Math.hypot(o.p[0] - q.p[0], o.p[1] - q.p[1]) < step * 1.6,
        ),
      );
      if (g) g.pts.push(q);
      else groups.push({ pts: [q] });
    }
    for (const g of groups
      .sort((a, b) => b.pts.length - a.pts.length)
      .slice(0, 4)) {
      let cx = 0,
        cz = 0,
        top = 0,
        ext = 0;
      for (const q of g.pts) {
        cx += q.p[0];
        cz += q.p[1];
        top = Math.max(top, q.h);
      }
      cx /= g.pts.length;
      cz /= g.pts.length;
      for (const q of g.pts)
        ext = Math.max(ext, Math.hypot(q.p[0] - cx, q.p[1] - cz));
      const w = Math.max(2.2, ext * 2 + step * 0.8);
      const h = top - roofLevel;
      rooftop.push({
        p: [cx, cz],
        w,
        h,
        base: roofLevel,
        round: h > 3.5 && h < 11 && w < 7 && H > 10 && H < 80,
      });
    }
  }

  // Facade: glass reads blue-grey and smooth, punched windows read patchy.
  let facade: Reading["facade"] = H < 4.5 ? "plain" : "windows";
  if (wall) {
    const lum = 0.299 * wall[0] + 0.587 * wall[1] + 0.114 * wall[2];
    const blue = wall[2] - wall[0];
    if (H > 25 && (blue > 0.025 || lum < 0.3)) facade = "glass";
  }
  const seed = hash(b.ring[0][0], b.ring[0][1]);
  // Patchy walls have many small windows; smooth ones have wide bays.
  let patchy = 0;
  if (lums.length > 3) {
    const m = lums.reduce((a, v) => a + v, 0) / lums.length;
    patchy = Math.sqrt(
      lums.reduce((a, v) => a + (v - m) ** 2, 0) / lums.length,
    );
  }
  const bay =
    facade === "glass" ? 2.6 : patchy > 0.09 ? 2.8 : H < 20 ? 3.8 : 3.3;
  // The building's own facade design, from what its walls look like.
  const wallHsl = { h: 0, s: 0, l: 0 };
  if (wall)
    new THREE.Color()
      .setRGB(...wall, THREE.SRGBColorSpace)
      .getHSL(wallHsl, THREE.SRGBColorSpace);
  const brown =
    !!wall && (wallHsl.h < 0.11 || wallHsl.h > 0.94) && wallHsl.s > 0.12;
  let glassShare = 0;
  let glassRgb: Rgb | null = null;
  if (lums.length > 3) {
    const m = lums.reduce((a, v) => a + v, 0) / lums.length;
    const dark = wallRgb.filter((_, i) => lums[i] < m - 0.08);
    glassShare = dark.length / lums.length;
    if (dark.length >= 2) glassRgb = mean(dark);
  }
  const look = makeLook(seed + area * 0.001, H, {
    glassShare,
    glass: glassRgb,
    patchy,
    curtain: facade === "glass",
    brown,
  });
  return {
    look,
    bay,
    shopfront: differs(shop) ? toy(shop!, "wall") : null,
    trim: differs(trim) ? toy(trim!, "roof") : null,
    rooftop,
    height: H,
    tiers,
    roof: pitched ? "pitched" : "flat",
    roofHeight,
    wall:
      facade === "glass"
        ? toy(wall ?? [0.5, 0.6, 0.7], "glass")
        : wall
          ? toy(wall, "wall", seed)
          : toy(roofRgb, "wall", seed),
    roofColor: toy(roofRgb, "roof"),
    facade,
  };
}

/**
 * Applies the readings: each building gets its scanned height, colours,
 * roof and facade, and tiers become extra stacked blocks.
 */
export function applyReadings(
  list: Building[],
  read: (b: Building) => Reading | null,
): Building[] {
  const out: Building[] = [];
  for (const b of list) {
    const r = read(b);
    if (!r) {
      out.push(b);
      continue;
    }
    const top = r.tiers.length ? r.tiers[0].base : r.height;
    const roofHeight = r.roof === "pitched" ? r.roofHeight : 0;
    const wallTop = Math.max(b.minHeight + 2, top - roofHeight);
    out.push({
      ...b,
      wallTop,
      roofShape:
        r.roof === "pitched"
          ? b.roofShape === "flat"
            ? "gabled"
            : b.roofShape
          : "flat",
      roofHeight,
      wallColor: r.wall,
      roofColor: r.roofColor,
      windows: r.facade !== "plain",
      bay: r.bay,
      look: r.look,
      bands: [
        ...(r.shopfront && b.minHeight === 0
          ? [{ from: 0, to: 3.6, color: r.shopfront }]
          : []),
        ...(r.trim
          ? [{ from: wallTop - 1.2, to: wallTop, color: r.trim }]
          : []),
      ],
    });
    for (const t of r.tiers)
      out.push({
        ring: t.ring,
        holes: [],
        wallTop: Math.max(t.base + 2, t.top),
        minHeight: t.base,
        roofShape: "flat",
        roofHeight: 0,
        across: false,
        wallColor: r.wall,
        roofColor: r.roofColor,
        windows: r.facade !== "plain",
        bay: r.bay,
        look: r.look,
        bands: r.trim ? [{ from: t.top - 1.2, to: t.top, color: r.trim }] : [],
        part: true,
      });
  }
  return out;
}

/** The scan's top surface at a point: height (diorama meters) and sRGB colour. */
export function topAt(cap: Capture, x: number, z: number) {
  const { n, height, color } = cap.top;
  const half = cap.size / 2;
  const i = Math.floor(((x + half) / cap.size) * n),
    j = Math.floor(((half - z) / cap.size) * n);
  if (i < 0 || j < 0 || i >= n || j >= n) return null;
  const k = j * n + i;
  const h = height[k];
  if (Number.isNaN(h)) return null;
  return {
    h,
    c: [color[k * 4] / 255, color[k * 4 + 1] / 255, color[k * 4 + 2] / 255] as [
      number,
      number,
      number,
    ],
  };
}
