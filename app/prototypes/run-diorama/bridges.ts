import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { topAt, type Capture } from "./google-samples";
import type { Point, Road } from "./types";

const STEP = 6;
const DECK = { road: "#5d636c", path: "#d9b98c", rail: "#7d746c" };
const SIDE = "#e9e4da";
const RAIL = "#f5f2ec";
const CABLE = "#f1ede4";

type Tower = {
  p: Point;
  dir: Point;
  base: number;
  top: number;
  color: string;
  width: number;
};
type Span = { road: Road; ids: number[]; towers: Tower[] };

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
      this.spans.push({ road, ids, towers: [] });
    }
    // An end that only one piece uses joins an ordinary road: it is on land.
    for (const [id, count] of endCount)
      if (count === 1 && this.inside(this.nodes[id].p))
        this.nodes[id].fixed = true;
    this.components();
    this.profile();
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
    const towers: (Tower & { span: Span; comp: number })[] = [];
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
      const comp = this.nodes[ids[0]].comp;
      if (this.comps[comp].length < 250) continue;
      let run: number[] = [];
      const flush = () => {
        if (run.length && run.length <= 10) {
          let top = -Infinity,
            at = run[0];
          for (const i of run) if (peak[i] > top) [top, at] = [peak[i], i];
          const a = road.line[Math.max(0, at - 1)],
            b = road.line[Math.min(n - 1, at + 1)];
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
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
          towers.push({
            span,
            comp,
            p: road.line[at],
            dir: [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
            base:
              Math.min(this.ground(road.line[at]), this.nodes[ids[at]].h) - 1,
            top,
            color: "#" + c.getHexString(),
            width: road.width,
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
    for (const span of this.spans) span.towers = [];
    // Parallel decks (roadway, walkway, tracks) see the same tower: keep one,
    // on the widest deck, which also carries the cables. At most two a bridge.
    towers.sort((a, b) => b.width - a.width || b.top - a.top);
    const kept: typeof towers = [];
    for (const t of towers) {
      const twin = kept.find(
        (k) => Math.hypot(k.p[0] - t.p[0], k.p[1] - t.p[1]) < 40,
      );
      if (twin) {
        twin.top = Math.max(twin.top, t.top);
        twin.width = Math.max(twin.width, t.width + 8);
        continue;
      }
      if (kept.filter((k) => k.comp === t.comp).length >= 2) continue;
      kept.push(t);
    }
    for (const t of kept) t.span.towers.push(t);
    this.build();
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
    const lines: number[] = [];
    const pillars: THREE.BufferGeometry[] = [];
    const towerParts: THREE.BufferGeometry[] = [];
    const cables: THREE.BufferGeometry[] = [];

    const deckHalf = (r: Road) =>
      (r.kind === "road" ? r.width + 2 : r.kind === "rail" ? 7 : 4.5) / 2;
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
    const towered = new Set(
      this.spans
        .filter((sp) => sp.towers.length)
        .map((sp) => this.nodes[sp.ids[0]].comp),
    );

    for (const [si, { road, towers, ids }] of this.spans.entries()) {
      const L = road.line,
        H = road.heights!;
      const half = deckHalf(road);
      const w = half * 2;
      const hasTowers = towered.has(this.nodes[ids[0]].comp);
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
        // Piers hold up decks that have no towers.
        sincePier += STEP;
        const g = this.ground(L[i]);
        if (!hasTowers && sincePier >= 48 && h0 - g > 5) {
          sincePier = 0;
          const pier = new THREE.BoxGeometry(3, h0 - g + 2, w * 0.6);
          pier.rotateY(
            Math.atan2(-(L[i + 1][1] - L[i][1]), L[i + 1][0] - L[i][0]),
          );
          pier.translate(L[i][0], (h0 + g) / 2 - 1, L[i][1]);
          pillars.push(pier);
        }
      }

      if (!towers.length) continue;
      // Towers: two legs joined by beams, in the scan's stone or steel colour.
      const yaw = (t: Tower) => Math.atan2(-t.dir[1], t.dir[0]);
      for (const t of towers) {
        const span = t.width / 2 + 3;
        const height = t.top - t.base;
        const leg = (s: number) =>
          new THREE.BoxGeometry(5, height, 4.5).translate(0, height / 2, s);
        const beam = (y: number, h: number) =>
          new THREE.BoxGeometry(5, h, span * 2 + 4.5).translate(0, y, 0);
        const parts = [
          leg(-span),
          leg(span),
          beam(height - 3, 6),
          beam(height * 0.62, 4),
        ];
        const g = mergeGeometries(parts)!;
        g.rotateY(yaw(t));
        g.translate(t.p[0], t.base, t.p[1]);
        const colors = new Float32Array(g.attributes.position.count * 3);
        c.set(t.color);
        for (let k = 0; k < colors.length; k += 3)
          [colors[k], colors[k + 1], colors[k + 2]] = [c.r, c.g, c.b];
        g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        towerParts.push(g);
      }
      // Main cables hang between tower tops and down to the deck ends.
      const ordered = [...towers].sort((a, b) => {
        const ia = L.indexOf(a.p),
          ib = L.indexOf(b.p);
        return ia - ib;
      });
      const anchors: { p: Point; h: number; idx: number }[] = [];
      const first = L.findIndex((p) => this.inside(p));
      let last = L.length - 1;
      while (last > 0 && !this.inside(L[last])) last--;
      // Side cables come down to the deck about half a main span out
      // from each end tower (or where this piece of deck ends).
      const tIdx = ordered.map((t) => L.indexOf(t.p));
      const reach =
        tIdx.length > 1
          ? Math.round((tIdx[tIdx.length - 1] - tIdx[0]) / 2)
          : 25;
      const a0 = Math.max(first, tIdx[0] - reach),
        a1 = Math.min(last, tIdx[tIdx.length - 1] + reach);
      anchors.push({ p: L[a0], h: H[a0] + 1, idx: a0 });
      for (const t of ordered)
        anchors.push({ p: t.p, h: t.top - 2, idx: L.indexOf(t.p) });
      anchors.push({ p: L[a1], h: H[a1] + 1, idx: a1 });
      const half2 = t0Width(ordered) / 2 + 3;
      for (let a = 0; a < anchors.length - 1; a++) {
        const A = anchors[a],
          B = anchors[a + 1];
        if (B.idx <= A.idx) continue;
        for (const s of [-half2, half2]) {
          const pts: THREE.Vector3[] = [];
          for (let k = A.idx; k <= B.idx; k++) {
            const t = (k - A.idx) / Math.max(1, B.idx - A.idx);
            const n = across(k);
            const straight = A.h + (B.h - A.h) * t;
            const deck = H[k] + 2;
            // Between two towers the cable sags almost to the deck.
            const sag =
              a > 0 && a < anchors.length - 2
                ? (straight - deck) * 0.92 * Math.sin(Math.PI * t)
                : 0;
            const yv = Math.max(deck, straight - sag);
            pts.push(
              new THREE.Vector3(L[k][0] + n[0] * s, yv, L[k][1] + n[1] * s),
            );
            // Suspenders down to the deck.
            if (k % 2 === 0 && yv - deck > 1.5)
              lines.push(
                L[k][0] + n[0] * s,
                yv,
                L[k][1] + n[1] * s,
                L[k][0] + n[0] * s,
                deck - 2,
                L[k][1] + n[1] * s,
              );
          }
          if (pts.length >= 2)
            cables.push(
              new THREE.TubeGeometry(
                new THREE.CatmullRomCurve3(pts),
                pts.length * 2,
                1.1,
                6,
              ),
            );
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
    solid(cables, CABLE);
    if (lines.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
      this.group.add(
        new THREE.LineSegments(
          g,
          new THREE.LineBasicMaterial({
            color: CABLE,
            transparent: true,
            opacity: 0.8,
          }),
        ),
      );
    }
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose();
    });
  }
}

function t0Width(towers: Tower[]) {
  return towers.reduce((w, t) => Math.max(w, t.width), 0);
}
