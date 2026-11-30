import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { topAt, type Capture } from "./google-samples";
import type { Point, Road } from "./types";

const STEP = 6;
const DECK = { road: "#5d636c", path: "#d9b98c", rail: "#7d746c" };
const SIDE = "#e9e4da";
const RAIL = "#f5f2ec";
const CABLE = "#f1ede4";

/** A bridge tower, placed along its whole bridge's axis. */
type Tower = {
  /** Distance along the axis. */
  t: number;
  base: number;
  top: number;
  color: string;
  /** Leg positions across the axis. */
  lo: number;
  hi: number;
};
type Span = { road: Road; ids: number[] };
/**
 * A whole bridge: every piece of deck that runs beside another (carriageways,
 * walkways, tracks), with one straight axis through them all.
 */
type Whole = {
  spans: Span[];
  /** Axis origin, direction and the direction across it. */
  o: Point;
  d: Point;
  n: Point;
  /** Extent along the axis, inside the cutout. */
  from: number;
  to: number;
  towers: Tower[];
  /** Where the main cables or stays reach along the axis. */
  cable?: [number, number];
};

/** Resamples a line so no step is longer than `step` meters. */
function resample(line: Point[], step: number): Point[] {
  const out: Point[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1],
      [bx, bz] = line[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 1; k <= n; k++)
      out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  return out;
}

/** Ramp grade on and off a bridge (rise per meter along the deck). */
const GRADE = 0.045;

/**
 * Bridges as raised decks with railings, towers, cables and piers.
 *
 * Map data splits one bridge into many pieces (each carriageway, ramp,
 * walkway and track, cut wherever a lane changes), so the pieces are joined
 * into a network first: pieces that share an end share a deck height, so
 * there are no steps or zig-zags at the joins. A deck climbs at a gentle
 * grade from every end that lands on the ground and levels off at a
 * clearance that grows with the bridge's length. Once Google's scan has
 * been measured (`measure`), its deck heights nudge the profile where they
 * agree with it, and only real towers (tall, narrow, on long bridges) get
 * towers and cables. Bridge roads keep their deck heights in `road.heights`,
 * which the traffic reads.
 */
export class Bridges {
  readonly group = new THREE.Group();
  private spans: Span[] = [];
  /** Network nodes: position, deck height, and whether the end is on land. */
  private nodes: { p: Point; h: number; fixed: boolean; comp: number }[] = [];
  private edges: [number, number, number][] = [];
  private comps: { length: number }[] = [];
  private wholes: Whole[] = [];
  private wholeOf = new Map<Span, Whole>();

  constructor(
    roads: Road[],
    private y: (x: number, z: number) => number,
    private size: number,
  ) {
    const ends = new Map<string, number>();
    const endCount = new Map<number, number>();
    const node = (p: Point, shared: boolean) => {
      if (shared) {
        const key = `${Math.round(p[0] / 2)},${Math.round(p[1] / 2)}`;
        const at = ends.get(key);
        if (at !== undefined) {
          endCount.set(at, (endCount.get(at) ?? 0) + 1);
          return at;
        }
        ends.set(key, this.nodes.length);
        endCount.set(this.nodes.length, 1);
      }
      this.nodes.push({ p, h: 0, fixed: false, comp: -1 });
      return this.nodes.length - 1;
    };
    for (const road of roads) {
      if (!road.bridge || road.line.length < 2) continue;
      road.line = resample(road.line, STEP);
      const n = road.line.length;
      const ids = road.line.map((p, i) => node(p, i === 0 || i === n - 1));
      for (let i = 1; i < n; i++) {
        const [a, b] = [road.line[i - 1], road.line[i]];
        this.edges.push([
          ids[i - 1],
          ids[i],
          Math.hypot(b[0] - a[0], b[1] - a[1]),
        ]);
      }
      this.spans.push({ road, ids });
    }
    // An end that only one piece uses joins an ordinary road: it is on land.
    for (const [id, count] of endCount)
      if (count === 1 && this.inside(this.nodes[id].p))
        this.nodes[id].fixed = true;
    this.components();
    this.profile();
    this.wholes = this.join();
    this.build();
  }

  get any() {
    return this.spans.length > 0;
  }

  private ground([x, z]: Point) {
    return this.y(x, z);
  }

  private inside([x, z]: Point) {
    const h = this.size / 2 - 1;
    return Math.abs(x) < h && Math.abs(z) < h;
  }

  private neighbours() {
    const adj: [number, number][][] = this.nodes.map(() => []);
    for (const [a, b, l] of this.edges) {
      adj[a].push([b, l]);
      adj[b].push([a, l]);
    }
    return adj;
  }

  /** Groups joined pieces into whole bridges and measures each one's length. */
  private components() {
    const adj = this.neighbours();
    for (let s = 0; s < this.nodes.length; s++) {
      if (this.nodes[s].comp >= 0) continue;
      const c = this.comps.length;
      let length = 0;
      const stack = [s];
      this.nodes[s].comp = c;
      while (stack.length) {
        const a = stack.pop()!;
        for (const [b, l] of adj[a]) {
          length += l / 2;
          if (this.nodes[b].comp < 0) {
            this.nodes[b].comp = c;
            stack.push(b);
          }
        }
      }
      this.comps.push({ length });
    }
  }

  /**
   * Joins pieces that run side by side into whole bridges, and gives each an
   * axis (the main direction of all its deck points).
   */
  private join(): Whole[] {
    const root = this.comps.map((_, i) => i);
    const find = (i: number): number =>
      root[i] === i ? i : (root[i] = find(root[i]));
    const CELL = 30;
    const grid = new Map<string, { p: Point; h: number; c: number }[]>();
    for (const { road, ids } of this.spans)
      road.line.forEach((p, i) => {
        const key = `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;
        const list = grid.get(key) ?? [];
        list.push({ p, h: this.nodes[ids[i]].h, c: this.nodes[ids[i]].comp });
        grid.set(key, list);
      });
    for (const [key, list] of grid) {
      const [cx, cz] = key.split(",").map(Number);
      for (let a = cx - 1; a <= cx + 1; a++)
        for (let b = cz - 1; b <= cz + 1; b++)
          for (const q of grid.get(`${a},${b}`) ?? [])
            for (const r of list)
              if (
                find(q.c) !== find(r.c) &&
                Math.abs(q.h - r.h) < 12 &&
                Math.hypot(q.p[0] - r.p[0], q.p[1] - r.p[1]) < 30
              )
                root[find(q.c)] = find(r.c);
    }
    const by = new Map<number, Span[]>();
    for (const sp of this.spans) {
      const r = find(this.nodes[sp.ids[0]].comp);
      by.set(r, [...(by.get(r) ?? []), sp]);
    }
    return [...by.values()].map((spans) => {
      const pts = spans.flatMap((sp) => sp.road.line);
      let mx = 0,
        mz = 0;
      for (const [x, z] of pts) {
        mx += x / pts.length;
        mz += z / pts.length;
      }
      let sxx = 0,
        szz = 0,
        sxz = 0;
      for (const [x, z] of pts) {
        sxx += (x - mx) ** 2;
        szz += (z - mz) ** 2;
        sxz += (x - mx) * (z - mz);
      }
      const a = 0.5 * Math.atan2(2 * sxz, sxx - szz);
      const d: Point = [Math.cos(a), Math.sin(a)];
      const w: Whole = {
        spans,
        o: [mx, mz],
        d,
        n: [-d[1], d[0]],
        from: Infinity,
        to: -Infinity,
        towers: [],
      };
      for (const p of pts)
        if (this.inside(p)) {
          const t = this.along(w, p);
          w.from = Math.min(w.from, t);
          w.to = Math.max(w.to, t);
        }
      for (const sp of spans) this.wholeOf.set(sp, w);
      return w;
    });
  }

  private along(w: Whole, p: Point) {
    return (p[0] - w.o[0]) * w.d[0] + (p[1] - w.o[1]) * w.d[1];
  }

  private aside(w: Whole, p: Point) {
    return (p[0] - w.o[0]) * w.n[0] + (p[1] - w.o[1]) * w.n[1];
  }

  private at(w: Whole, t: number, s: number): Point {
    return [w.o[0] + w.d[0] * t + w.n[0] * s, w.o[1] + w.d[1] * t + w.n[1] * s];
  }

  /** Height of the top deck at a distance along a whole bridge. */
  private deckAt(w: Whole, t: number) {
    let best = -Infinity,
      near = Infinity,
      nearH = 0;
    for (const { road } of w.spans)
      road.line.forEach((p, i) => {
        const dt = Math.abs(this.along(w, p) - t);
        const h = road.heights![i];
        if (dt < STEP) best = Math.max(best, h);
        if (dt < near) [near, nearH] = [dt, h];
      });
    return best > -Infinity ? best : nearH;
  }

  /** How far the decks reach either side of the axis near a point along it. */
  private widthAt(w: Whole, t: number): [number, number] {
    let lo = Infinity,
      hi = -Infinity;
    for (const { road } of w.spans) {
      const half = deckHalf(road);
      for (const p of road.line)
        if (Math.abs(this.along(w, p) - t) < 20) {
          const s = this.aside(w, p);
          lo = Math.min(lo, s - half);
          hi = Math.max(hi, s + half);
        }
    }
    return lo < hi ? [lo, hi] : [-8, 8];
  }

  /**
   * Deck heights: from each landing, climb at GRADE (a shortest-path search
   * over the network, so every piece agrees at the joins), then level off at
   * the bridge's clearance and never dip below the ground.
   */
  private profile() {
    const adj = this.neighbours();
    const cost = this.nodes.map(() => Infinity);
    const queue: [number, number][] = [];
    const landings = new Map<number, number[]>();
    this.nodes.forEach((nd, i) => {
      if (!nd.fixed) return;
      const g = this.ground(nd.p);
      cost[i] = g;
      queue.push([g, i]);
      const list = landings.get(nd.comp) ?? [];
      list.push(g);
      landings.set(nd.comp, list);
    });
    // Small networks: a simple sorted queue is plenty.
    while (queue.length) {
      queue.sort((a, b) => b[0] - a[0]);
      const [c, a] = queue.pop()!;
      if (c > cost[a]) continue;
      for (const [b, l] of adj[a]) {
        const nc = c + l * GRADE;
        if (nc < cost[b]) {
          cost[b] = nc;
          queue.push([nc, b]);
        }
      }
    }
    this.nodes.forEach((nd, i) => {
      const { length } = this.comps[nd.comp];
      const clear = Math.min(42, Math.max(4, length * 0.04));
      const lands = landings.get(nd.comp);
      const base = lands
        ? [...lands].sort((a, b) => a - b)[Math.floor(lands.length / 2)]
        : this.ground(nd.p);
      const top = base + clear;
      nd.h = Math.max(Math.min(cost[i], top), this.ground(nd.p) + 1.5);
    });
    this.smooth(4);
    this.apply();
  }

  /** Evens out the deck over the network, keeping landings where they are. */
  private smooth(rounds: number) {
    const adj = this.neighbours();
    for (let r = 0; r < rounds; r++) {
      const next = this.nodes.map((nd, i) => {
        if (nd.fixed || !adj[i].length) return nd.h;
        let s = nd.h,
          w = 1;
        for (const [b] of adj[i]) {
          s += this.nodes[b].h;
          w++;
        }
        return s / w;
      });
      next.forEach((h, i) => {
        const nd = this.nodes[i];
        nd.h = Math.max(h, this.ground(nd.p) + 1.5);
      });
    }
  }

  private apply() {
    for (const { road, ids } of this.spans)
      road.heights = ids.map((id) => this.nodes[id].h);
  }

  /** Reads deck heights and towers from the scan, then rebuilds. */
  measure(cap: Capture) {
    const found: { w: Whole; t: number; top: number; color: string }[] = [];
    const sums = this.nodes.map(() => [0, 0]);
    for (const span of this.spans) {
      const { road, ids } = span;
      const n = road.line.length;
      const raw: number[] = [],
        peak: number[] = [],
        colors: [number, number, number][] = [];
      for (let i = 0; i < n; i++) {
        const [x, z] = road.line[i];
        const j = Math.min(n - 1, i + 1),
          k = Math.max(0, i - 1);
        let dx = road.line[j][0] - road.line[k][0],
          dz = road.line[j][1] - road.line[k][1];
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
        const hs: number[] = [];
        let best = -Infinity,
          col: [number, number, number] = [0.6, 0.6, 0.6];
        for (const o of [-0.3, 0, 0.3]) {
          const s = topAt(
            cap,
            x - dz * road.width * o,
            z + dx * road.width * o,
          );
          if (!s) continue;
          hs.push(s.h);
          if (s.h > best) [best, col] = [s.h, s.c];
        }
        hs.sort((a, b) => a - b);
        raw.push(hs.length ? hs[Math.floor(hs.length / 2)] : NaN);
        peak.push(best);
        colors.push(col);
      }
      // The deck is the low, steady surface: a rolling low percentile drops
      // towers and cables that stand above it.
      const deck = raw.map((_, i) => {
        const w = raw
          .slice(Math.max(0, i - 4), i + 5)
          .filter((v) => !Number.isNaN(v))
          .sort((a, b) => a - b);
        return w.length ? w[Math.floor(w.length * 0.3)] : NaN;
      });
      deck.forEach((d, i) => {
        const nd = this.nodes[ids[i]];
        // Trust the scan only near the expected deck: it also sees water,
        // buildings beside the bridge and the roadway below a double deck.
        if (Number.isNaN(d) || Math.abs(d - nd.h) > 12) return;
        sums[ids[i]][0] += d;
        sums[ids[i]][1]++;
      });
      // Towers: short runs of points standing far above the deck, only on
      // long bridges (a building beside a ramp is not a tower).
      const whole = this.wholeOf.get(span)!;
      if (whole.to - whole.from < 250) continue;
      let run: number[] = [];
      const flush = () => {
        if (run.length && run.length <= 10) {
          let top = -Infinity,
            at = run[0];
          for (const i of run) if (peak[i] > top) [top, at] = [peak[i], i];
          const c = new THREE.Color().setRGB(
            ...colors[at],
            THREE.SRGBColorSpace,
          );
          const hsl = { h: 0, s: 0, l: 0 };
          c.getHSL(hsl, THREE.SRGBColorSpace);
          c.setHSL(
            hsl.h,
            Math.min(0.5, hsl.s * 1.6 + 0.08),
            Math.min(0.82, Math.max(0.5, hsl.l + 0.15)),
            THREE.SRGBColorSpace,
          );
          found.push({
            w: whole,
            t: this.along(whole, road.line[at]),
            top,
            color: "#" + c.getHexString(),
          });
        }
        run = [];
      };
      for (let i = 0; i < n; i++) {
        if (peak[i] - this.nodes[ids[i]].h > 18 && this.inside(road.line[i]))
          run.push(i);
        else flush();
      }
      flush();
    }
    this.nodes.forEach((nd, i) => {
      const [s, c] = sums[i];
      if (c && !nd.fixed) nd.h = Math.max(s / c, this.ground(nd.p) + 1.5);
    });
    this.smooth(3);
    this.apply();
    for (const w of this.wholes)
      this.place(
        w,
        found.filter((f) => f.w === w),
      );
    this.build();
  }

  /**
   * Towers for a whole bridge: tall spots the scan saw on any of its decks,
   * grouped along the axis (parallel decks see the same tower). The two
   * best-supported groups that stand well apart make a suspension bridge;
   * a single one makes a cable-stayed bridge.
   */
  private place(w: Whole, found: { t: number; top: number; color: string }[]) {
    w.towers = [];
    w.cable = undefined;
    const groups: { t: number; top: number; color: string; n: number }[] = [];
    for (const f of [...found].sort((a, b) => a.t - b.t)) {
      const g = groups[groups.length - 1];
      if (g && f.t - g.t < 35) {
        g.t = (g.t * g.n + f.t) / (g.n + 1);
        g.n++;
        if (f.top > g.top) [g.top, g.color] = [f.top, f.color];
      } else groups.push({ ...f, n: 1 });
    }
    if (!groups.length) return;
    groups.sort((a, b) => b.n - a.n || b.top - a.top);
    const keep = [groups[0]];
    const other = groups.find((g) => Math.abs(g.t - groups[0].t) > 80);
    if (other) keep.push(other);
    keep.sort((a, b) => a.t - b.t);
    // All towers share one width, so the cables run straight.
    let lo = Infinity,
      hi = -Infinity;
    for (const g of keep) {
      const [l, h] = this.widthAt(w, g.t);
      lo = Math.min(lo, l - 3);
      hi = Math.max(hi, h + 3);
    }
    w.towers = keep.map((g) => {
      const ground = Math.min(
        this.ground(this.at(w, g.t, lo)),
        this.ground(this.at(w, g.t, hi)),
        this.deckAt(w, g.t),
      );
      return { t: g.t, top: g.top, color: g.color, lo, hi, base: ground - 1 };
    });
    const [A, B] = [w.towers[0], w.towers[w.towers.length - 1]];
    if (w.towers.length === 2) {
      const main = B.t - A.t;
      w.cable = [
        Math.max(w.from, A.t - main / 2),
        Math.min(w.to, B.t + main / 2),
      ];
    } else {
      const reach = Math.min(140, 2.2 * (A.top - this.deckAt(w, A.t)));
      w.cable = [Math.max(w.from, A.t - reach), Math.min(w.to, A.t + reach)];
    }
  }

  private build() {
    for (const child of [...this.group.children]) {
      this.group.remove(child);
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose();
      });
    }
    const pos: number[] = [],
      col: number[] = [];
    const c = new THREE.Color();
    const quad = (
      a: THREE.Vector3Tuple,
      b: THREE.Vector3Tuple,
      cc: THREE.Vector3Tuple,
      d: THREE.Vector3Tuple,
      color: string,
    ) => {
      c.set(color);
      for (const p of [a, b, cc, a, cc, d]) {
        pos.push(...p);
        col.push(c.r, c.g, c.b);
      }
    };
    const pillars: THREE.BufferGeometry[] = [];
    const towerParts: THREE.BufferGeometry[] = [];
    const cables: THREE.BufferGeometry[] = [];

    // Every deck sample in a coarse grid, so a railing that faces another
    // deck right beside it (a twin carriageway or walkway) can be left out
    // and the pair reads as one wide bridge.
    const CELL = 24;
    const grid = new Map<
      string,
      { x: number; z: number; h: number; half: number; s: number }[]
    >();
    this.spans.forEach(({ road }, si) =>
      road.line.forEach(([x, z], i) => {
        const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
        const list = grid.get(key) ?? [];
        list.push({ x, z, h: road.heights![i], half: deckHalf(road), s: si });
        grid.set(key, list);
      }),
    );
    const covered = (x: number, z: number, h: number, self: number) => {
      const cx = Math.floor(x / CELL),
        cz = Math.floor(z / CELL);
      for (let a = cx - 1; a <= cx + 1; a++)
        for (let b = cz - 1; b <= cz + 1; b++)
          for (const q of grid.get(`${a},${b}`) ?? [])
            if (
              q.s !== self &&
              Math.abs(q.h - h) < 3 &&
              Math.hypot(q.x - x, q.z - z) < q.half + 2
            )
              return true;
      return false;
    };
    for (const [si, span] of this.spans.entries()) {
      const { road } = span;
      const whole = this.wholeOf.get(span)!;
      const L = road.line,
        H = road.heights!;
      const half = deckHalf(road);
      const w = half * 2;
      const deckColor = DECK[road.kind];
      const across = (i: number): Point => {
        const a = L[Math.max(0, i - 1)],
          b = L[Math.min(L.length - 1, i + 1)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      };
      let sincePier = 0;
      for (let i = 0; i < L.length - 1; i++) {
        if (!this.inside(L[i]) || !this.inside(L[i + 1])) continue;
        const [n0, n1] = [across(i), across(i + 1)];
        const [h0, h1] = [H[i], H[i + 1]];
        const P = (
          i2: number,
          n: Point,
          s: number,
          h: number,
        ): THREE.Vector3Tuple => [L[i2][0] + n[0] * s, h, L[i2][1] + n[1] * s];
        // Deck top, underside edges, and railings.
        quad(
          P(i, n0, -half, h0),
          P(i + 1, n1, -half, h1),
          P(i + 1, n1, half, h1),
          P(i, n0, half, h0),
          deckColor,
        );
        for (const s of [-half, half]) {
          const out = s + Math.sign(s) * 2.5;
          if (
            covered(L[i][0] + n0[0] * out, L[i][1] + n0[1] * out, h0, si) &&
            covered(
              L[i + 1][0] + n1[0] * out,
              L[i + 1][1] + n1[1] * out,
              h1,
              si,
            )
          )
            continue;
          quad(
            P(i, n0, s, h0 - 1.6),
            P(i + 1, n1, s, h1 - 1.6),
            P(i + 1, n1, s, h1),
            P(i, n0, s, h0),
            SIDE,
          );
          quad(
            P(i, n0, s, h0),
            P(i + 1, n1, s, h1),
            P(i + 1, n1, s, h1 + 1.1),
            P(i, n0, s, h0 + 1.1),
            RAIL,
          );
        }
        quad(
          P(i, n0, -half, h0 - 1.6),
          P(i + 1, n1, -half, h1 - 1.6),
          P(i + 1, n1, half, h1 - 1.6),
          P(i, n0, half, h0 - 1.6),
          SIDE,
        );
        // Piers hold up the deck, except where cables carry it.
        sincePier += STEP;
        const g = this.ground(L[i]);
        const t = this.along(whole, L[i]);
        const hung =
          !!whole.cable && t > whole.cable[0] + 4 && t < whole.cable[1] - 4;
        if (!hung && sincePier >= 48 && h0 - g > 5) {
          sincePier = 0;
          const pier = new THREE.BoxGeometry(3, h0 - g + 2, w * 0.6);
          pier.rotateY(
            Math.atan2(-(L[i + 1][1] - L[i][1]), L[i + 1][0] - L[i][0]),
          );
          pier.translate(L[i][0], (h0 + g) / 2 - 1, L[i][1]);
          pillars.push(pier);
        }
      }
    }

    // Towers and cables belong to the whole bridge, not to each piece of
    // deck: one row of towers square across every carriageway, and one
    // straight pair of main cables along the bridge's axis.
    for (const w of this.wholes) {
      if (!w.towers.length || !w.cable) continue;
      const yaw = Math.atan2(-w.d[1], w.d[0]);
      const lo = Math.min(...w.towers.map((t) => t.lo)),
        hi = Math.max(...w.towers.map((t) => t.hi));
      const color = w.towers[0].color;
      for (const t of w.towers) {
        const height = t.top - t.base;
        const deck = this.deckAt(w, t.t) - t.base;
        const mid = (lo + hi) / 2,
          half = (hi - lo) / 2;
        const leg = (s: number) =>
          new THREE.BoxGeometry(5, height, 4.5).translate(0, height / 2, s);
        const beam = (y: number, h: number) =>
          new THREE.BoxGeometry(4, h, half * 2 + 4.5).translate(0, y, 0);
        const g = mergeGeometries([
          leg(-half),
          leg(half),
          beam(height - 2.5, 5),
          beam(deck + (height - deck) * 0.5, 3.5),
          beam(deck - 2.5, 2.5),
        ])!;
        g.rotateY(yaw);
        const [x, z] = this.at(w, t.t, mid);
        g.translate(x, t.base, z);
        towerParts.push(paint(g, color));
      }
      const [a0, a1] = w.cable;
      const T = w.towers;
      const sag = (u: number) => 4 * u * (1 - u);
      const cableY = (t: number): number => {
        if (T.length === 1) return -Infinity;
        const [A, B] = T;
        const deck = this.deckAt(w, t);
        let y: number;
        if (t < A.t) {
          const d0 = this.deckAt(w, a0) + 1;
          const u = (t - a0) / Math.max(1, A.t - a0);
          y = d0 + (A.top - 1 - d0) * u - 0.06 * (A.top - d0) * sag(u);
        } else if (t > B.t) {
          const d1 = this.deckAt(w, a1) + 1;
          const u = (a1 - t) / Math.max(1, a1 - B.t);
          y = d1 + (B.top - 1 - d1) * u - 0.06 * (B.top - d1) * sag(u);
        } else {
          const u = (t - A.t) / Math.max(1, B.t - A.t);
          const low = this.deckAt(w, (A.t + B.t) / 2) + 3;
          const straight = A.top - 1 + (B.top - A.top) * u;
          y = straight - ((A.top + B.top) / 2 - 1 - low) * sag(u);
        }
        return Math.max(y, deck + 1.5);
      };
      for (const s of [lo, hi]) {
        if (T.length === 2) {
          // Suspension: two main cables draped over the towers, with
          // hangers straight down to the deck.
          const pts: THREE.Vector3[] = [];
          for (let t = a0; t <= a1 + 0.01; t += 4) {
            const [x, z] = this.at(w, t, s);
            pts.push(new THREE.Vector3(x, cableY(t), z));
          }
          if (pts.length >= 2)
            cables.push(
              paint(
                new THREE.TubeGeometry(
                  new THREE.CatmullRomCurve3(pts),
                  pts.length * 2,
                  1,
                  6,
                ),
                color,
              ),
            );
          for (let t = a0 + 8; t < a1 - 4; t += 8) {
            if (T.some((tw) => Math.abs(tw.t - t) < 5)) continue;
            const y = cableY(t),
              deck = this.deckAt(w, t);
            if (y - deck < 2) continue;
            const [x, z] = this.at(w, t, s);
            cables.push(
              paint(
                rod(
                  new THREE.Vector3(x, deck, z),
                  new THREE.Vector3(x, y, z),
                  0.25,
                ),
                CABLE,
              ),
            );
          }
        } else {
          // One tower: cable-stayed, a fan of straight stays to the deck.
          const tw = T[0];
          const [x0, z0] = this.at(w, tw.t, s);
          for (const dir of [-1, 1])
            for (let j = 1; ; j++) {
              const t = tw.t + dir * j * 11;
              if (dir < 0 ? t < a0 : t > a1) break;
              const [x, z] = this.at(w, t, s);
              const top = tw.top - 3 - Math.min(j, 10) * 0.9;
              cables.push(
                paint(
                  rod(
                    new THREE.Vector3(x, this.deckAt(w, t) + 0.5, z),
                    new THREE.Vector3(x0, top, z0),
                    0.3,
                  ),
                  CABLE,
                ),
              );
            }
        }
      }
    }

    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      const deck = new THREE.Mesh(
        g,
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.8,
          side: THREE.DoubleSide,
        }),
      );
      deck.castShadow = deck.receiveShadow = true;
      this.group.add(deck);
    }
    const solid = (geos: THREE.BufferGeometry[], color?: string) => {
      if (!geos.length) return;
      const g = mergeGeometries(geos)!;
      geos.forEach((x) => x.dispose());
      const m = new THREE.Mesh(
        g,
        new THREE.MeshStandardMaterial(
          color
            ? { color, roughness: 0.85 }
            : { vertexColors: true, roughness: 0.85 },
        ),
      );
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    };
    solid(pillars, SIDE);
    solid(towerParts);
    solid(cables);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose();
    });
  }
}

/** Deck half-width: carriageway plus a walkway, or a track or path. */
function deckHalf(r: Road) {
  return (r.kind === "road" ? r.width + 2 : r.kind === "rail" ? 7 : 4.5) / 2;
}

/** Sets one vertex colour on every vertex, so parts can share a mesh. */
function paint(g: THREE.BufferGeometry, color: string) {
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let k = 0; k < a.length; k += 3)
    [a[k], a[k + 1], a[k + 2]] = [c.r, c.g, c.b];
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
}

/** A thin round rod from a to b. */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const len = Math.max(0.01, a.distanceTo(b));
  const g = new THREE.CylinderGeometry(r, r, len, 5, 1, true);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      b.clone().sub(a).normalize(),
    ),
  );
  return g.translate(a.x, a.y, a.z);
}
