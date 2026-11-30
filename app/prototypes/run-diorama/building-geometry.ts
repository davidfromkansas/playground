import { Color, ShapeUtils, Vector2 } from "three";
import { hash, ringArea } from "./geo";
import { makeLook } from "./facade";
import type { Building, FacadeLook, Point } from "./types";

/** Window grid: one cell per this many meters along a wall and per floor. */
export const BAY = 3.4;
/** Windows are drawn this much larger than life so they read at diorama scale. */
const TOY = 1.8;
/** A UV inside the plain (window-free) margin of the facade texture. */
const PLAIN: [number, number] = [0.06, 0.06];

type Vec = [number, number, number];
const WHITE = new Color(1, 1, 1);

/**
 * Accumulates triangles for many buildings into flat arrays, ready for one
 * BufferGeometry. Faces are wound to face `hint`, so lighting is right
 * whichever way the source footprint was drawn.
 */
export class BuildingMesh {
  positions: number[] = [];
  normals: number[] = [];
  colors: number[] = [];
  uvs: number[] = [];
  /** Per vertex: window w, h, sill y, arch. */
  facadeA: number[] = [];
  /** Per vertex: mullions, sill, band, pilaster. */
  facadeB: number[] = [];
  glass: number[] = [];
  private c = new Color();
  private look: FacadeLook | null = null;
  private glassColor = new Color();

  private tri(
    a: Vec,
    b: Vec,
    c: Vec,
    hint: Vec,
    color: Color,
    uv: [number, number][],
  ) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-6) return;
    nx /= len;
    ny /= len;
    nz /= len;
    let order = [0, 1, 2];
    if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) {
      order = [0, 2, 1];
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const pts = [a, b, c];
    const L = uv[0] === PLAIN ? null : this.look;
    const g = this.glassColor;
    for (const k of order) {
      this.positions.push(...pts[k]);
      this.normals.push(nx, ny, nz);
      this.colors.push(color.r, color.g, color.b);
      this.uvs.push(...uv[k]);
      if (L) {
        this.facadeA.push(L.winW, L.winH, L.winY, L.arch);
        this.facadeB.push(L.mullions, L.sill, L.band, L.pilaster);
      } else {
        this.facadeA.push(0, 0, 0, 0);
        this.facadeB.push(0, 0, 0, 0);
      }
      this.glass.push(g.r, g.g, g.b);
    }
  }

  /** Adds one building standing on ground height `ground`. */
  add(b: Building, ground: number) {
    const wall = new Color(b.wallColor),
      roof = new Color(b.roofColor);
    const outer = orient(b.ring, 1);
    const holes = b.holes.map((h) => orient(h, -1));
    const base = ground + b.minHeight - (b.minHeight > 0 ? 0 : 1.5);
    const top = ground + b.wallTop;
    const pitched = b.roofShape !== "flat" && holes.length === 0;
    this.look =
      b.look ??
      makeLook(hash(b.ring[0][0], b.ring[0][1]), b.wallTop - b.minHeight);
    this.glassColor.set(this.look.glass);
    const floorH = this.look.floor;

    // Walls, with window UVs measured from the ground so floors line up across parts.
    for (const ring of [outer, ...holes]) {
      let run = 0;
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i],
          q = ring[(i + 1) % ring.length];
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const n: Vec = [q[1] - p[1], 0, -(q[0] - p[0])];
        const uv = (u: number, y: number): [number, number] =>
          b.windows
            ? [u / ((b.bay ?? BAY) * TOY), (y - ground) / (floorH * TOY)]
            : PLAIN;
        const p0: Vec = [p[0], base, p[1]],
          q0: Vec = [q[0], base, q[1]];
        const p1: Vec = [p[0], top, p[1]],
          q1: Vec = [q[0], top, q[1]];
        this.tri(p0, q0, q1, n, wall, [
          uv(run, base),
          uv(run + len, base),
          uv(run + len, top),
        ]);
        this.tri(p0, q1, p1, n, wall, [
          uv(run, base),
          uv(run + len, top),
          uv(run, top),
        ]);
        run += len;
      }
    }

    // Bands sit just proud of the wall, like a shopfront fascia or cornice.
    for (const band of b.bands ?? []) {
      const lo = ground + band.from,
        hi = ground + Math.min(band.to, b.wallTop);
      if (hi <= lo) continue;
      const col = new Color(band.color);
      const out = 0.25;
      for (let i = 0; i < outer.length; i++) {
        const p = outer[i],
          q = outer[(i + 1) % outer.length];
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (len < 0.5) continue;
        const nx = (q[1] - p[1]) / len,
          nz = -(q[0] - p[0]) / len;
        const P = (pt: Point, y: number): Vec => [
          pt[0] + nx * out,
          y,
          pt[1] + nz * out,
        ];
        const n: Vec = [nx, 0, nz];
        this.tri(P(p, lo), P(q, lo), P(q, hi), n, col, [PLAIN, PLAIN, PLAIN]);
        this.tri(P(p, lo), P(q, hi), P(p, hi), n, col, [PLAIN, PLAIN, PLAIN]);
      }
    }

    if (!pitched) {
      this.cap(outer, holes, () => top, roof);
      if (!b.part || b.minHeight > 0) this.parapet(outer, top, wall);
      return;
    }
    this.roof(outer, b, top, wall, roof, ground);
  }

  /**
   * A low rim around a flat roof, the detail that makes a box read as a
   * building: an outer face, a top strip and an inner face, inset toward the
   * centre.
   */
  private parapet(outer: Point[], top: number, wall: Color) {
    if (Math.abs(ringArea(outer)) < 40) return;
    const rim = this.c.copy(wall).lerp(WHITE, 0.35).clone();
    let cx = 0,
      cz = 0;
    for (const [x, z] of outer) {
      cx += x;
      cz += z;
    }
    cx /= outer.length;
    cz /= outer.length;
    const inset = outer.map(([x, z]): Point => {
      const l = Math.hypot(x - cx, z - cz) || 1;
      const d = Math.min(0.5, l * 0.15);
      return [x - ((x - cx) / l) * d, z - ((z - cz) / l) * d];
    });
    const h = top + 0.9;
    for (let i = 0; i < outer.length; i++) {
      const j = (i + 1) % outer.length;
      const [p, q] = [outer[i], outer[j]],
        [pi, qi] = [inset[i], inset[j]];
      const out: Vec = [q[1] - p[1], 0, -(q[0] - p[0])];
      const inn: Vec = [-out[0], 0, -out[2]];
      const flat: [number, number][] = [PLAIN, PLAIN, PLAIN];
      this.tri(
        [p[0], top, p[1]],
        [q[0], top, q[1]],
        [q[0], h, q[1]],
        out,
        rim,
        flat,
      );
      this.tri(
        [p[0], top, p[1]],
        [q[0], h, q[1]],
        [p[0], h, p[1]],
        out,
        rim,
        flat,
      );
      this.tri(
        [p[0], h, p[1]],
        [q[0], h, q[1]],
        [qi[0], h, qi[1]],
        [0, 1, 0],
        rim,
        flat,
      );
      this.tri(
        [p[0], h, p[1]],
        [qi[0], h, qi[1]],
        [pi[0], h, pi[1]],
        [0, 1, 0],
        rim,
        flat,
      );
      this.tri(
        [pi[0], top, pi[1]],
        [qi[0], top, qi[1]],
        [qi[0], h, qi[1]],
        inn,
        rim,
        flat,
      );
      this.tri(
        [pi[0], top, pi[1]],
        [qi[0], h, qi[1]],
        [pi[0], h, pi[1]],
        inn,
        rim,
        flat,
      );
    }
  }

  /** Flat (or sloped, via `height`) top surface, triangulated with holes. */
  private cap(
    outer: Point[],
    holes: Point[][],
    height: (p: Point) => number,
    color: Color,
  ) {
    const contour = outer.map(([x, z]) => new Vector2(x, z));
    const holeVecs = holes.map((h) => h.map(([x, z]) => new Vector2(x, z)));
    const all = [...outer, ...holes.flat()];
    for (const [i, j, k] of ShapeUtils.triangulateShape(contour, holeVecs)) {
      const v = [all[i], all[j], all[k]].map((p): Vec => [
        p[0],
        height(p),
        p[1],
      ]);
      this.tri(v[0], v[1], v[2], [0, 1, 0], color, [PLAIN, PLAIN, PLAIN]);
    }
  }

  /**
   * Pitched roofs are lofted: the footprint is mapped, stage by stage, onto a
   * smaller ring (a ridge line for gabled, a point for pyramidal, rings for a
   * dome) in a frame aligned with the building's longest side.
   */
  private roof(
    outer: Point[],
    b: Building,
    top: number,
    wall: Color,
    roof: Color,
    ground: number,
  ) {
    const f = frameOf(outer, b.across);
    const local = outer.map(([x, z]) => {
      const dx = x - f.cx,
        dz = z - f.cz;
      return [dx * f.ux + dz * f.uz, -dx * f.uz + dz * f.ux] as Point;
    });
    const world = ([a, d]: Point, h: number): Vec => [
      f.cx + a * f.ux - d * f.uz,
      top + h * b.roofHeight,
      f.cz + a * f.uz + d * f.ux,
    ];
    const { hl, hw } = f;
    type Stage = {
      map: (a: number, d: number) => Point;
      h: (a: number, d: number) => number;
    };
    const ring = (s: number, h: number): Stage => ({
      map: (a, d) => [a * s, d * s],
      h: () => h,
    });
    const curve = (profile: [number, number][]) =>
      profile.map(([s, h]) => ring(s, h));
    const stages: Stage[] =
      b.roofShape === "gabled"
        ? [{ map: (a) => [a, 0], h: () => 1 }]
        : b.roofShape === "hipped"
          ? [{ map: (a) => [(a * Math.max(0, hl - hw)) / hl, 0], h: () => 1 }]
          : b.roofShape === "pyramidal"
            ? [ring(0, 1)]
            : b.roofShape === "dome"
              ? curve(
                  [0.97, 0.87, 0.71, 0.5, 0.26, 0].map((s) => [
                    s,
                    Math.sqrt(1 - s * s),
                  ]),
                )
              : b.roofShape === "onion"
                ? curve([
                    [1.15, 0.18],
                    [1.12, 0.35],
                    [0.9, 0.55],
                    [0.55, 0.72],
                    [0.25, 0.86],
                    [0.08, 0.95],
                    [0, 1],
                  ])
                : b.roofShape === "round"
                  ? [0.92, 0.71, 0.38, 0].map((c) => ({
                      map: (a: number, d: number): Point => [a, d * c],
                      h: () => Math.sqrt(1 - c * c),
                    }))
                  : b.roofShape === "gambrel"
                    ? [
                        { map: (a, d) => [a, d * 0.6], h: () => 0.65 },
                        { map: (a) => [a, 0], h: () => 1 },
                      ]
                    : b.roofShape === "mansard"
                      ? [
                          {
                            map: (a, d) => [
                              a -
                                Math.sign(a) * Math.min(Math.abs(a), hw * 0.3),
                              d * 0.7,
                            ],
                            h: () => 0.75,
                          },
                        ]
                      : /* skillion */ [
                          {
                            map: (a, d) => [a, d],
                            h: (_a, d) => (d + hw) / (2 * hw || 1),
                          },
                        ];
    const allRoof =
      b.roofShape === "dome" ||
      b.roofShape === "onion" ||
      b.roofShape === "pyramidal";
    const windowsUv = (p: Vec): [number, number] =>
      b.windows
        ? [
            (p[0] + p[2]) / ((b.bay ?? BAY) * TOY),
            (p[1] - ground) / (this.look!.floor * TOY),
          ]
        : PLAIN;
    let prev = local.map((p) => world(p, 0));
    let prevLocal = local;
    for (const st of stages) {
      const nextLocal = prevLocal.map(
        ([a, d], i) => st.map(local[i][0], local[i][1]) ?? [a, d],
      );
      const next = nextLocal.map((p, i) =>
        world(p, st.h(local[i][0], local[i][1])),
      );
      for (let i = 0; i < prev.length; i++) {
        const j = (i + 1) % prev.length;
        const [x1, z1] = outer[i],
          [x2, z2] = outer[j];
        const hint: Vec = [z2 - z1, 0.0001, -(x2 - x1)];
        const len = Math.hypot(hint[0], hint[2]) || 1;
        const up: Vec = [hint[0] / len, 1, hint[2] / len];
        for (const [a, bb, c] of [
          [prev[i], prev[j], next[j]],
          [prev[i], next[j], next[i]],
        ] as Vec[][]) {
          // Vertical faces (gable ends, skillion sides) are wall; slopes are roof.
          const nx =
            (bb[1] - a[1]) * (c[2] - a[2]) - (bb[2] - a[2]) * (c[1] - a[1]);
          const ny =
            (bb[2] - a[2]) * (c[0] - a[0]) - (bb[0] - a[0]) * (c[2] - a[2]);
          const nz =
            (bb[0] - a[0]) * (c[1] - a[1]) - (bb[1] - a[1]) * (c[0] - a[0]);
          const isWall =
            !allRoof && Math.abs(ny) < 0.2 * Math.hypot(nx, ny, nz);
          const uv = isWall
            ? [windowsUv(a), windowsUv(bb), windowsUv(c)]
            : [PLAIN, PLAIN, PLAIN];
          this.tri(a, bb, c, isWall ? hint : up, isWall ? wall : roof, uv);
        }
      }
      prev = next;
      prevLocal = nextLocal;
    }
    // Close whatever is left on top (mansard and skillion tops).
    const last = prevLocal;
    if (Math.abs(ringArea(last)) > 1) {
      const heights = prev.map((v) => v[1]);
      const pts = prev.map((v): Point => [v[0], v[2]]);
      this.cap(pts, [], (p) => heights[pts.indexOf(p)], roof);
    }
  }
}

/** Returns the ring wound so its signed area has the given sign. */
function orient(ring: Point[], sign: 1 | -1) {
  return Math.sign(ringArea(ring)) === sign ? ring : [...ring].reverse();
}

/** A frame centred on the footprint with u along its longest edge (or across it). */
function frameOf(ring: Point[], across: boolean) {
  let best = 0,
    ux = 1,
    uz = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i],
      [x2, z2] = ring[(i + 1) % ring.length];
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len > best) [best, ux, uz] = [len, (x2 - x1) / len, (z2 - z1) / len];
  }
  const extent = (ax: number, az: number) => {
    let lo = Infinity,
      hi = -Infinity;
    for (const [x, z] of ring) {
      const v = x * ax + z * az;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return [lo, hi];
  };
  let [a0, a1] = extent(ux, uz),
    [d0, d1] = extent(-uz, ux);
  // The ridge runs along the longer side unless the roof is tagged "across".
  if (a1 - a0 < d1 - d0 !== across) {
    [ux, uz] = [-uz, ux];
    [a0, a1, d0, d1] = [d0, d1, -a1, -a0];
  }
  const am = (a0 + a1) / 2,
    dm = (d0 + d1) / 2;
  return {
    ux,
    uz,
    cx: am * ux - dm * uz,
    cz: am * uz + dm * ux,
    hl: Math.max(0.5, (a1 - a0) / 2),
    hw: Math.max(0.5, (d1 - d0) / 2),
  };
}
