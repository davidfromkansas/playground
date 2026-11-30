import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { topAt, type Capture } from "./google-samples";
import type { BridgeParts, Point, Road } from "./types";

const STEP = 6;
const DECK = { road: "#5d636c", path: "#d9b98c", rail: "#7d746c" };
const SIDE = "#e9e4da";
const RAIL = "#cfc9be";
const UNDER = "#bdb7ad";
const WALK = "#e4e0d6";
const LINE = "#f2c230";
const CABLE = "#f1ede4";

type Span = {
  road: Road;
  ids: number[];
  /** The deck height Google's scan shows at each point, where it shows one. */
  scan?: number[];
};
/** A bridge tower, shaped from the part of Google's scan above the deck. */
type Tower = {
  comp: number;
  x: number;
  z: number;
  /** The bridge's direction at the tower. */
  d: Point;
  deck: number;
  top: number;
  base: number;
  color: string;
  /** Body size along the bridge, and its extent across (from the centre). */
  along: number;
  across: [number, number];
};
/** A suspension span: main cables between two towers of one bridge. */
type Hang = {
  /** Every piece of deck under the cables (roadways, promenade…). */
  comps: number[];
  o: Point;
  d: Point;
  n: Point;
  /** Cable positions across the axis. */
  lo: number;
  hi: number;
  /** Tower positions along the axis (A at 0) and cable tops. */
  len: number;
  topA: number;
  topB: number;
  /** How far the side spans reach along the axis. */
  a0: number;
  a1: number;
  color: string;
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
  private towers: Tower[] = [];
  private blocks: {
    ring: Point[];
    base: number;
    top: number;
    color: string;
  }[] = [];
  private hangs: Hang[] = [];

  constructor(
    roads: Road[],
    private y: (x: number, z: number) => number,
    private size: number,
    /** Whether a point is open water (piers there need a reason to exist). */
    private water: (x: number, z: number) => boolean = () => false,
    /** Mapped towers and anchorages; when present the scan isn't searched. */
    private parts: BridgeParts | null = null,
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
    if (parts) this.fromMap(parts);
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
    const sums = this.nodes.map(() => [0, 0]);
    for (const span of this.spans) {
      const { road, ids } = span;
      const n = road.line.length;
      const raw: number[] = [];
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
        for (const o of [-0.3, 0, 0.3]) {
          const s = topAt(
            cap,
            x - dz * road.width * o,
            z + dx * road.width * o,
          );
          if (!s) continue;
          hs.push(s.h);
        }
        hs.sort((a, b) => a - b);
        raw.push(hs.length ? hs[Math.floor(hs.length / 2)] : NaN);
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
      span.scan = deck;
      deck.forEach((d, i) => {
        const nd = this.nodes[ids[i]];
        // Trust the scan only near the expected deck: it also sees water,
        // buildings beside the bridge and the roadway below a double deck.
        if (Number.isNaN(d) || Math.abs(d - nd.h) > 12) return;
        sums[ids[i]][0] += d;
        sums[ids[i]][1]++;
      });
    }
    this.nodes.forEach((nd, i) => {
      const [s, c] = sums[i];
      if (c && !nd.fixed) nd.h = Math.max(s / c, this.ground(nd.p) + 1.5);
    });
    this.smooth(3);
    this.apply();
    if (this.parts) {
      // Mapped towers stay; only the deck heights under them changed.
      for (const T of this.towers)
        T.deck = this.nearestDeck([T.x, T.z])?.h ?? T.deck;
      this.hangs = [];
      this.pairTowers();
    } else this.findTowers(cap);
    this.build();
  }

  /**
   * Towers, anchorages and abutments exactly as mapped: each tower's
   * footprint, height and colour come from OpenStreetMap
   * (bridge:support=pylon), set square to the bridge whose deck passes
   * through it. Towers just outside the square are kept (not drawn) so the
   * cables between them still hang right.
   */
  private fromMap(parts: BridgeParts) {
    this.towers = [];
    this.blocks = [];
    for (const sup of parts.supports) {
      let cx = 0,
        cz = 0;
      for (const [x, z] of sup.ring) {
        cx += x / sup.ring.length;
        cz += z / sup.ring.length;
      }
      const near = this.nearestDeck([cx, cz], 60);
      const ground = this.ground([cx, cz]);
      if (sup.kind === "pylon" && near) {
        const { d } = near;
        let a0 = Infinity,
          a1 = -Infinity,
          b0 = Infinity,
          b1 = -Infinity;
        for (const [x, z] of sup.ring) {
          const a = (x - cx) * d[0] + (z - cz) * d[1],
            b = -(x - cx) * d[1] + (z - cz) * d[0];
          a0 = Math.min(a0, a);
          a1 = Math.max(a1, a);
          b0 = Math.min(b0, b);
          b1 = Math.max(b1, b);
        }
        const am = (a0 + a1) / 2,
          bm = (b0 + b1) / 2;
        const height = sup.height ?? Math.max(30, (near.h - ground) * 2.2);
        this.towers.push({
          comp: near.comp,
          x: cx + d[0] * am - d[1] * bm,
          z: cz + d[1] * am + d[0] * bm,
          d,
          deck: near.h,
          top: ground + height,
          base: ground - 1,
          color: sup.color ?? "#d6d0c4",
          along: Math.min(40, Math.max(4, a1 - a0)),
          across: [b0 - bm, b1 - bm],
        });
      } else if (sup.kind !== "pylon" && this.inside([cx, cz])) {
        const top =
          sup.kind === "pier" && near
            ? near.h - 1.8
            : ground + (sup.height ?? (near ? near.h - ground : 8));
        if (top - ground > 0.5)
          this.blocks.push({
            ring: sup.ring,
            base: ground - 1,
            top,
            color: sup.color ?? "#d6d0c4",
          });
      }
    }
    this.pairTowers();
    console.info(
      `Run Diorama: ${this.towers.length} mapped bridge towers, ${this.blocks.length} anchorages and piers, ${this.hangs.length} suspension spans.`,
    );
  }

  /** The closest deck point: its bridge, direction and height. */
  private nearestDeck([x, z]: Point, r = Infinity) {
    let best: { comp: number; d: Point; h: number } | null = null,
      bd = r;
    for (const { road, ids } of this.spans) {
      const L = road.line;
      L.forEach((p, i) => {
        const dist = Math.hypot(p[0] - x, p[1] - z);
        if (dist >= bd) return;
        const a = L[Math.max(0, i - 1)],
          b = L[Math.min(L.length - 1, i + 1)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        bd = dist;
        best = {
          comp: this.nodes[ids[i]].comp,
          d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
          h: road.heights![i],
        };
      });
    }
    return best as { comp: number; d: Point; h: number } | null;
  }

  /**
   * Towers straight from Google's scan. Around every deck of a long bridge,
   * the scan's top surface is read on a 3 m grid out to 24 m either side;
   * anything standing 12 m or more above the deck is kept, and touching
   * cells are grouped. A group becomes a tower when it is tower-sized (at
   * most 45 m along the bridge and 80 m across), touches the roadway itself,
   * and stands where the deck is well above the ground or water (so a
   * building beside a ramp is never mistaken for one). Its shape is the
   * scan's own, re-gridded square to the bridge. Two tall towers of the same
   * bridge, 150 m or more apart with deck between them, carry main cables.
   */
  private findTowers(cap: Capture) {
    this.towers = [];
    this.hangs = [];
    const C = 3;
    type Cell = {
      x: number;
      z: number;
      h: number;
      c: [number, number, number];
      deck: number;
      on: boolean;
      comp: number;
      d: Point;
    };
    const cells = new Map<string, Cell>();
    for (const { road, ids, scan } of this.spans) {
      const comp = this.nodes[ids[0]].comp;
      if (this.comps[comp].length < 250) continue;
      const L = road.line;
      // Heights above the deck as the scan itself shows it, so a model deck
      // that sits a little off the scan's never reads as a tower.
      const H = road.heights!.map((h, i) =>
        scan && Number.isFinite(scan[i]) ? scan[i] : h,
      );
      const half = deckHalf(road);
      for (let i = 0; i < L.length - 1; i++) {
        const [ax, az] = L[i],
          [bx, bz] = L[i + 1];
        const l = Math.hypot(bx - ax, bz - az) || 1;
        const d: Point = [(bx - ax) / l, (bz - az) / l];
        for (let t = 0; t < l; t += C) {
          const u = t / l;
          const x0 = ax + (bx - ax) * u,
            z0 = az + (bz - az) * u;
          const deck = H[i] + (H[i + 1] - H[i]) * u;
          for (let s = -(half + 24); s <= half + 24; s += C) {
            const x = x0 - d[1] * s,
              z = z0 + d[0] * s;
            if (!this.inside([x, z])) continue;
            const smp = topAt(cap, x, z);
            if (!smp || smp.h < deck + 12) continue;
            const key = `${Math.round(x / C)},${Math.round(z / C)}`;
            const old = cells.get(key);
            const on = Math.abs(s) <= half + 2;
            if (old) {
              old.on ||= on;
              if (smp.h > old.h) [old.h, old.c] = [smp.h, smp.c];
              continue;
            }
            cells.set(key, { x, z, h: smp.h, c: smp.c, deck, on, comp, d });
          }
        }
      }
    }
    // Touching cells make one group.
    const seen = new Set<string>();
    const groups: Cell[][] = [];
    for (const start of cells.keys()) {
      if (seen.has(start)) continue;
      seen.add(start);
      const group: Cell[] = [];
      const stack = [start];
      while (stack.length) {
        const key = stack.pop()!;
        group.push(cells.get(key)!);
        const [i, j] = key.split(",").map(Number);
        for (let a = -1; a <= 1; a++)
          for (let b = -1; b <= 1; b++) {
            const k = `${i + a},${j + b}`;
            if (cells.has(k) && !seen.has(k)) {
              seen.add(k);
              stack.push(k);
            }
          }
      }
      groups.push(group);
    }
    // A tower's legs either side of the roadway are one tower.
    const mid = (g: Cell[]) => {
      let x = 0,
        z = 0;
      for (const c of g) {
        x += c.x / g.length;
        z += c.z / g.length;
      }
      return [x, z];
    };
    for (let i = 0; i < groups.length; i++)
      for (let j = groups.length - 1; j > i; j--) {
        const [a, b] = [mid(groups[i]), mid(groups[j])];
        if (
          groups[i][0].comp === groups[j][0].comp &&
          Math.hypot(a[0] - b[0], a[1] - b[1]) < 50 &&
          this.tower([...groups[i], ...groups[j]])
        ) {
          groups[i].push(...groups[j]);
          groups.splice(j, 1);
          j = groups.length;
        }
      }
    for (const g of groups) {
      const tower = this.tower(g);
      if (tower) this.towers.push(tower);
    }
    this.pairTowers();
    console.info(
      `Run Diorama: ${this.towers.length} bridge towers and ${this.hangs.length} suspension spans from Google's scan.`,
    );
  }

  private tower(
    group: {
      x: number;
      z: number;
      h: number;
      c: [number, number, number];
      deck: number;
      on: boolean;
      comp: number;
      d: Point;
    }[],
  ): Tower | null {
    const on = group.filter((g) => g.on).length;
    if (group.length < 5 || on < 3 || on < group.length * 0.1) return null;
    let x = 0,
      z = 0,
      deck = 0,
      dx = 0,
      dz = 0;
    const ref = group[0].d;
    for (const g of group) {
      x += g.x / group.length;
      z += g.z / group.length;
      deck += g.deck / group.length;
      const sign = g.d[0] * ref[0] + g.d[1] * ref[1] < 0 ? -1 : 1;
      dx += g.d[0] * sign;
      dz += g.d[1] * sign;
    }
    const dl = Math.hypot(dx, dz) || 1;
    const d: Point = [dx / dl, dz / dl];
    const ground = this.ground([x, z]);
    if (deck - ground < 6) return null;
    let aMin = Infinity,
      aMax = -Infinity,
      bMin = Infinity,
      bMax = -Infinity;
    for (const g of group) {
      const a = (g.x - x) * d[0] + (g.z - z) * d[1],
        b = -(g.x - x) * d[1] + (g.z - z) * d[0];
      aMin = Math.min(aMin, a);
      aMax = Math.max(aMax, a);
      bMin = Math.min(bMin, b);
      bMax = Math.max(bMax, b);
    }
    if (aMax - aMin > 45 || bMax - bMin > 80) return null;
    const hs = group.map((g) => g.h).sort((a, b) => a - b);
    const top = hs[Math.floor(hs.length * 0.9)];
    if (top - deck < 15 || top - deck > 160) return null;
    // The tower's body: where the scan stands at least halfway up it.
    const r = [0, 0, 0];
    let rn = 0,
      a0 = Infinity,
      a1 = -Infinity,
      b0 = Infinity,
      b1 = -Infinity;
    for (const g of group) {
      if (g.h <= deck + 0.5 * (top - deck)) continue;
      const a = (g.x - x) * d[0] + (g.z - z) * d[1],
        b = -(g.x - x) * d[1] + (g.z - z) * d[0];
      a0 = Math.min(a0, a - 1.5);
      a1 = Math.max(a1, a + 1.5);
      b0 = Math.min(b0, b - 1.5);
      b1 = Math.max(b1, b + 1.5);
      r[0] += g.c[0];
      r[1] += g.c[1];
      r[2] += g.c[2];
      rn++;
    }
    if (!rn) return null;
    // Centre on the body; keep it a tower's proportions along the bridge.
    const am = (a0 + a1) / 2,
      bm = (b0 + b1) / 2;
    const along = Math.min(30, Math.max(6, a1 - a0));
    x += d[0] * am - d[1] * bm;
    z += d[1] * am + d[0] * bm;
    const c = new THREE.Color().setRGB(
      r[0] / (rn || 1),
      r[1] / (rn || 1),
      r[2] / (rn || 1),
      THREE.SRGBColorSpace,
    );
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl, THREE.SRGBColorSpace);
    // The scan's colours are shaded; lift them toward the stone or paint.
    c.setHSL(
      hsl.h,
      Math.min(0.35, hsl.s * 1.2),
      Math.min(0.8, Math.max(0.58, hsl.l + 0.18)),
      THREE.SRGBColorSpace,
    );
    return {
      comp: group[0].comp,
      x,
      z,
      d,
      deck,
      top,
      base: Math.min(ground, deck) - 1,
      color: "#" + c.getHexString(),
      along,
      across: [b0 - bm, b1 - bm],
    };
  }

  /** Main cables between pairs of tall towers on the same bridge. */
  private pairTowers() {
    const used = new Set<Tower>();
    const tall = this.towers
      .filter((t) => t.top - t.base >= 50 && t.top - t.deck >= 12)
      .sort((a, b) => b.top - a.top);
    for (const A of tall) {
      if (used.has(A)) continue;
      for (const B of tall) {
        if (B === A || used.has(B)) continue;
        const len = Math.hypot(B.x - A.x, B.z - A.z);
        if (len < 150 || len > 1300) continue;
        const d: Point = [(B.x - A.x) / len, (B.z - A.z) / len];
        // Both towers face along the line between them, with deck between.
        if (Math.abs(d[0] * A.d[0] + d[1] * A.d[1]) < 0.9) continue;
        const n: Point = [-d[1], d[0]];
        let lo = Infinity,
          hi = -Infinity;
        for (const T of [A, B])
          for (const b of T.across) {
            const wx = T.x - T.d[1] * b,
              wz = T.z + T.d[0] * b;
            const s = (wx - A.x) * n[0] + (wz - A.z) * n[1];
            lo = Math.min(lo, s);
            hi = Math.max(hi, s);
          }
        // The decks that run between the two towers belong to this span.
        const comps = new Set<number>();
        for (const { road, ids } of this.spans)
          road.line.forEach((p, i) => {
            const t = (p[0] - A.x) * d[0] + (p[1] - A.z) * d[1],
              sv = (p[0] - A.x) * n[0] + (p[1] - A.z) * n[1];
            if (t > len * 0.3 && t < len * 0.7 && sv > lo - 4 && sv < hi + 4)
              comps.add(this.nodes[ids[i]].comp);
          });
        if (!comps.size) continue;
        const hang: Hang = {
          comps: [...comps],
          o: [A.x, A.z],
          d,
          n,
          lo: lo + 1.5,
          hi: hi - 1.5,
          len,
          topA: A.top - 1,
          topB: B.top - 1,
          a0: 0,
          a1: len,
          color: A.color,
        };
        // Side spans reach half a main span out, or to the end of the deck.
        let tMin = Infinity,
          tMax = -Infinity;
        this.eachDeck(hang, (t) => {
          tMin = Math.min(tMin, t);
          tMax = Math.max(tMax, t);
        });
        if (!(tMin < 0 && tMax > len)) continue;
        hang.a0 = Math.max(tMin, -len / 2);
        hang.a1 = Math.min(tMax, len * 1.5);
        this.hangs.push(hang);
        used.add(A).add(B);
        if (this.parts) this.hangDecks(hang, A, B);
        break;
      }
    }
    if (this.parts) {
      this.apply();
      for (const T of this.towers)
        T.deck = this.nearestDeck([T.x, T.z])?.h ?? T.deck;
    }
  }

  /**
   * A mapped suspension bridge's deck: about 45% of the way up its towers
   * across the main span, with a gentle crown, easing back into the
   * approach heights over the side spans.
   */
  private hangDecks(h: Hang, A: Tower, B: Tower) {
    const water = Math.min(A.base, B.base) + 1;
    const level = water + 0.45 * ((A.top + B.top) / 2 - water);
    for (const { ids } of this.spans) {
      if (!h.comps.includes(this.nodes[ids[0]].comp)) continue;
      for (const id of ids) {
        const nd = this.nodes[id];
        if (nd.fixed) continue;
        const [x, z] = nd.p;
        const t = (x - h.o[0]) * h.d[0] + (z - h.o[1]) * h.d[1],
          sv = (x - h.o[0]) * h.n[0] + (z - h.o[1]) * h.n[1];
        if (sv < h.lo - 8 || sv > h.hi + 8 || t < h.a0 || t > h.a1) continue;
        const u = t / h.len;
        if (u >= 0 && u <= 1) nd.h = level + 3 * 4 * u * (1 - u);
        else {
          const k =
            u < 0
              ? (t - h.a0) / Math.max(1, -h.a0)
              : (h.a1 - t) / Math.max(1, h.a1 - h.len);
          const e = k * k * (3 - 2 * k);
          nd.h = Math.max(this.ground(nd.p) + 1.5, nd.h + (level - nd.h) * e);
        }
      }
    }
  }

  /** Where bridge decks pass through a tower, across its axis. */
  private lanesThrough(T: Tower): [number, number][] {
    const spans: [number, number][] = [];
    for (const { road } of this.spans) {
      const half = deckHalf(road) + 1;
      for (const [px, pz] of road.line) {
        const a = (px - T.x) * T.d[0] + (pz - T.z) * T.d[1],
          b = -(px - T.x) * T.d[1] + (pz - T.z) * T.d[0];
        if (Math.abs(a) > T.along / 2 + STEP) continue;
        if (b + half < T.across[0] - 6 || b - half > T.across[1] + 6) continue;
        spans.push([b - half, b + half]);
      }
    }
    spans.sort((p, q) => p[0] - q[0]);
    const out: [number, number][] = [];
    for (const sp of spans) {
      const last = out[out.length - 1];
      if (last && sp[0] <= last[1] + 1) last[1] = Math.max(last[1], sp[1]);
      else out.push([...sp]);
    }
    return out;
  }

  private nearDeck(comp: number, [x, z]: Point, r: number) {
    for (const { road, ids } of this.spans)
      if (this.nodes[ids[0]].comp === comp)
        for (const p of road.line)
          if (Math.hypot(p[0] - x, p[1] - z) < r) return true;
    return false;
  }

  /** Deck points of a hung bridge that lie under its cables. */
  private eachDeck(h: Hang, f: (t: number, height: number) => void) {
    for (const { road, ids } of this.spans) {
      if (!h.comps.includes(this.nodes[ids[0]].comp)) continue;
      road.line.forEach((p, i) => {
        const t = (p[0] - h.o[0]) * h.d[0] + (p[1] - h.o[1]) * h.d[1],
          s = (p[0] - h.o[0]) * h.n[0] + (p[1] - h.o[1]) * h.n[1];
        if (s > h.lo - 6 && s < h.hi + 6) f(t, road.heights![i]);
      });
    }
  }

  /** Top deck height under a hung bridge's cables, at a distance along it. */
  private hangDeck(h: Hang, t: number) {
    let best = -Infinity,
      near = Infinity,
      nearH = 0;
    this.eachDeck(h, (tp, height) => {
      const dt = Math.abs(tp - t);
      if (dt < STEP) best = Math.max(best, height);
      if (dt < near) [near, nearH] = [dt, height];
    });
    return best > -Infinity ? best : nearH;
  }

  private hung(comp: number, [x, z]: Point) {
    return this.hangs.some((h) => {
      if (!h.comps.includes(comp)) return false;
      const t = (x - h.o[0]) * h.d[0] + (z - h.o[1]) * h.d[1],
        s = (x - h.o[0]) * h.n[0] + (z - h.o[1]) * h.n[1];
      return t > h.a0 + 4 && t < h.a1 - 4 && s > h.lo - 6 && s < h.hi + 6;
    });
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
    const near = (
      x: number,
      z: number,
      h: number,
      self: number,
      reach: number,
    ) => {
      const cx = Math.floor(x / CELL),
        cz = Math.floor(z / CELL);
      for (let a = cx - 1; a <= cx + 1; a++)
        for (let b = cz - 1; b <= cz + 1; b++)
          for (const q of grid.get(`${a},${b}`) ?? [])
            if (
              q.s !== self &&
              Math.abs(q.h - h) < 3 &&
              Math.hypot(q.x - x, q.z - z) < q.half + reach
            )
              return true;
      return false;
    };
    // Another deck passing under this spot: a pier here would stab through it.
    const over = (x: number, z: number, h: number) => {
      const cx = Math.floor(x / CELL),
        cz = Math.floor(z / CELL);
      for (let a = cx - 1; a <= cx + 1; a++)
        for (let b = cz - 1; b <= cz + 1; b++)
          for (const q of grid.get(`${a},${b}`) ?? [])
            // Any deck, this one's own network included: a ramp can loop
            // under the road it climbs to.
            if (q.h < h - 2 && Math.hypot(q.x - x, q.z - z) < q.half + 4)
              return true;
      return false;
    };
    const covered = (x: number, z: number, h: number, self: number) =>
      near(x, z, h, self, 2);
    // A railing standing on another deck (a ramp merging, two roads
    // crossing at the same level) would wall it off: leave it out.
    const onDeck = (x: number, z: number, h: number, self: number) =>
      near(x, z, h, self, -0.5);
    const spanned = new Set(
      this.towers.filter((t) => t.top - t.deck >= 25).map((t) => t.comp),
    );
    for (const [si, span] of this.spans.entries()) {
      const { road } = span;
      const comp = this.nodes[span.ids[0]].comp;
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
        // Deck top: a street with sidewalks and a dashed centre line, like
        // the streets painted on the ground; then edges and railings.
        const street = road.kind === "road";
        const lane = street ? road.width / 2 : half;
        quad(
          P(i, n0, -lane, h0),
          P(i + 1, n1, -lane, h1),
          P(i + 1, n1, lane, h1),
          P(i, n0, lane, h0),
          deckColor,
        );
        if (street) {
          for (const [a, b] of [
            [-half, -lane],
            [lane, half],
          ])
            quad(
              P(i, n0, a, h0 + 0.15),
              P(i + 1, n1, a, h1 + 0.15),
              P(i + 1, n1, b, h1 + 0.15),
              P(i, n0, b, h0 + 0.15),
              WALK,
            );
          if (road.width >= 8 && i % 2 === 0) {
            const m: Point = [
              (L[i][0] + L[i + 1][0]) / 2,
              (L[i][1] + L[i + 1][1]) / 2,
            ];
            const hm = (h0 + h1) / 2 + 0.1;
            const D = (p: Point, n: Point, s: number, h: number) =>
              [p[0] + n[0] * s, h, p[1] + n[1] * s] as THREE.Vector3Tuple;
            quad(
              D(L[i], n0, -0.15, h0 + 0.1),
              D(m, n1, -0.15, hm),
              D(m, n1, 0.15, hm),
              D(L[i], n0, 0.15, h0 + 0.1),
              LINE,
            );
          }
        }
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
          if (
            onDeck(L[i][0] + n0[0] * s, L[i][1] + n0[1] * s, h0, si) ||
            onDeck(L[i + 1][0] + n1[0] * s, L[i + 1][1] + n1[1] * s, h1, si)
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
            P(i + 1, n1, s, h1 + 0.9),
            P(i, n0, s, h0 + 0.9),
            RAIL,
          );
        }
        quad(
          P(i, n0, -half, h0 - 1.6),
          P(i + 1, n1, -half, h1 - 1.6),
          P(i + 1, n1, half, h1 - 1.6),
          P(i, n0, half, h0 - 1.6),
          UNDER,
        );
        // Piers hold up the deck, except where cables carry it.
        sincePier += STEP;
        const g = this.ground(L[i]);
        // A tall-towered bridge spans its water on cables alone.
        const hung =
          this.hung(comp, L[i]) ||
          (spanned.has(comp) && this.water(L[i][0], L[i][1]));
        if (
          !hung &&
          sincePier >= 48 &&
          h0 - g > 5 &&
          !over(L[i][0], L[i][1], h0)
        ) {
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

    // Towers in the scan's footprint and colour: solid legs, with an
    // opening where each deck passes through and a solid top above it.
    for (const T of this.towers) {
      if (!this.inside([T.x, T.z])) continue;
      const openings = this.lanesThrough(T);
      let [lo, hi] = T.across;
      for (const [o0, o1] of openings) {
        lo = Math.min(lo, o0 - 3);
        hi = Math.max(hi, o1 + 3);
      }
      const rise = T.top - T.deck;
      const archTop = T.deck + Math.max(6, Math.min(28, rise * 0.55));
      const parts: THREE.BufferGeometry[] = [];
      const box = (b0: number, b1: number, y0: number, y1: number) => {
        if (b1 - b0 < 0.5 || y1 - y0 < 0.5) return;
        parts.push(
          new THREE.BoxGeometry(T.along, y1 - y0, b1 - b0).translate(
            0,
            (y0 + y1) / 2,
            (b0 + b1) / 2,
          ),
        );
      };
      let at = lo;
      for (const [o0, o1] of openings) {
        box(at, o0, T.base, T.top);
        box(o0, o1, T.base, T.deck - 1.8);
        box(o0, o1, archTop, T.top);
        at = o1;
      }
      box(at, hi, T.base, T.top);
      // A cap a little wider than the body.
      box(lo - 0.6, hi + 0.6, T.top, T.top + 1.2);
      const g = mergeGeometries(parts)!;
      parts.forEach((p) => p.dispose());
      g.rotateY(Math.atan2(-T.d[1], T.d[0]));
      g.translate(T.x, 0, T.z);
      towerParts.push(paint(g, T.color));
    }
    // Anchorages, abutments and mapped piers: their outlines, extruded.
    const blockParts: THREE.BufferGeometry[] = [];
    for (const B of this.blocks) {
      const shape = new THREE.Shape(
        B.ring.map(([x, z]) => new THREE.Vector2(x, -z)),
      );
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: B.top - B.base,
        bevelEnabled: false,
      });
      g.rotateX(-Math.PI / 2);
      g.translate(0, B.base, 0);
      blockParts.push(paint(g, B.color));
    }
    // Suspension: two main cables draped over the towers, hangers to the deck.
    for (const H of this.hangs) {
      const sag = (u: number) => 4 * u * (1 - u);
      const at = (t: number, s: number): Point => [
        H.o[0] + H.d[0] * t + H.n[0] * s,
        H.o[1] + H.d[1] * t + H.n[1] * s,
      ];
      const cableY = (t: number) => {
        const deck = this.hangDeck(H, t);
        let y: number;
        if (t < 0) {
          const d0 = this.hangDeck(H, H.a0) + 1;
          const u = (t - H.a0) / Math.max(1, -H.a0);
          y = d0 + (H.topA - d0) * u - 0.06 * (H.topA - d0) * sag(u);
        } else if (t > H.len) {
          const d1 = this.hangDeck(H, H.a1) + 1;
          const u = (H.a1 - t) / Math.max(1, H.a1 - H.len);
          y = d1 + (H.topB - d1) * u - 0.06 * (H.topB - d1) * sag(u);
        } else {
          const u = t / H.len;
          const low = this.hangDeck(H, H.len / 2) + 3;
          y =
            H.topA +
            (H.topB - H.topA) * u -
            ((H.topA + H.topB) / 2 - low) * sag(u);
        }
        return Math.max(y, deck + 1.5);
      };
      for (const s of [H.lo, H.hi]) {
        // Only the part of each cable inside the square is drawn.
        const runs: THREE.Vector3[][] = [[]];
        for (let t = H.a0; t <= H.a1 + 0.01; t += 4) {
          const [x, z] = at(t, s);
          // A side span's cable ends where it comes down to the deck (its
          // anchorage), rather than trailing over the approach ramps.
          // Likewise where it would pass through another deck.
          const low =
            ((t < 0 || t > H.len) && cableY(t) - this.hangDeck(H, t) < 3) ||
            near(x, z, cableY(t), -1, 1);
          if (!this.inside([x, z]) || low) {
            if (runs[runs.length - 1].length) runs.push([]);
            continue;
          }
          runs[runs.length - 1].push(new THREE.Vector3(x, cableY(t), z));
        }
        for (const pts of runs)
          if (pts.length >= 2)
            cables.push(
              paint(
                new THREE.TubeGeometry(
                  new THREE.CatmullRomCurve3(pts),
                  pts.length * 2,
                  0.9,
                  6,
                ),
                H.color,
              ),
            );
        for (let t = H.a0 + 8; t < H.a1 - 4; t += 8) {
          if (Math.abs(t) < 6 || Math.abs(t - H.len) < 6) continue;
          const y = cableY(t),
            deck = this.hangDeck(H, t);
          if (y - deck < 2) continue;
          const [x, z] = at(t, s);
          if (!this.inside([x, z]) || near(x, z, y, -1, 1)) continue;
          cables.push(
            paint(
              rod(
                new THREE.Vector3(x, deck, z),
                new THREE.Vector3(x, y, z),
                0.22,
              ),
              CABLE,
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
    solid(blockParts);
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
