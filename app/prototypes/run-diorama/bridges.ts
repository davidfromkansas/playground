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
type Span = { road: Road; towers: Tower[] };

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

/**
 * Bridges as raised decks with railings, towers, cables and piers. Deck
 * heights and towers come from Google's scan when it has been measured
 * (`measure`); before that, decks get a gentle arch. Bridge roads keep their
 * deck heights in `road.heights`, which the traffic reads.
 */
export class Bridges {
  readonly group = new THREE.Group();
  private spans: Span[] = [];

  constructor(
    roads: Road[],
    private y: (x: number, z: number) => number,
    private size: number,
  ) {
    for (const road of roads) {
      if (!road.bridge || road.line.length < 2) continue;
      road.line = resample(road.line, STEP);
      const n = road.line.length;
      const [y0, y1] = [
        this.ground(road.line[0]),
        this.ground(road.line[n - 1]),
      ];
      let len = 0;
      for (let i = 1; i < n; i++)
        len += Math.hypot(
          road.line[i][0] - road.line[i - 1][0],
          road.line[i][1] - road.line[i - 1][1],
        );
      const lift = Math.min(35, len * 0.05);
      road.heights = road.line.map((p, i) => {
        const t = i / (n - 1);
        return Math.max(
          y0 + (y1 - y0) * t + lift * Math.sin(Math.PI * t),
          this.ground(p) + 1,
        );
      });
      this.spans.push({ road, towers: [] });
    }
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

  /** Reads deck heights and towers from the scan, then rebuilds. */
  measure(cap: Capture) {
    const towers: (Tower & { span: Span })[] = [];
    for (const span of this.spans) {
      const { road } = span;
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
      road.heights = road.heights!.map((old, i) => {
        const d = deck[i];
        return Number.isNaN(d)
          ? old
          : Math.max(d, this.ground(road.line[i]) + 1);
      });
      // Towers: runs of points standing well above the deck.
      let run: number[] = [];
      const flush = () => {
        if (run.length) {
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
            p: road.line[at],
            dir: [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
            base: Math.min(this.ground(road.line[at]), road.heights![at]) - 1,
            top,
            color: "#" + c.getHexString(),
            width: road.width,
          });
        }
        run = [];
      };
      for (let i = 0; i < n; i++) {
        if (peak[i] - road.heights[i] > 10 && this.inside(road.line[i]))
          run.push(i);
        else flush();
      }
      flush();
      span.towers = [];
    }
    // Parallel decks (roadway, walkway, tracks) see the same tower: keep one,
    // on the widest deck, which also carries the cables.
    towers.sort((a, b) => b.width - a.width || b.top - a.top);
    const kept: typeof towers = [];
    for (const t of towers) {
      const twin = kept.find(
        (k) => Math.hypot(k.p[0] - t.p[0], k.p[1] - t.p[1]) < 30,
      );
      if (twin) {
        twin.top = Math.max(twin.top, t.top);
        twin.width = Math.max(twin.width, t.width + 8);
        continue;
      }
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

    for (const { road, towers } of this.spans) {
      const L = road.line,
        H = road.heights!;
      const w =
        road.kind === "road" ? road.width + 2 : road.kind === "rail" ? 7 : 4.5;
      const half = w / 2;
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
        if (!towers.length && sincePier >= 48 && h0 - g > 5) {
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
      anchors.push({ p: L[first], h: H[first] + 1, idx: first });
      for (const t of ordered)
        anchors.push({ p: t.p, h: t.top - 2, idx: L.indexOf(t.p) });
      anchors.push({ p: L[last], h: H[last] + 1, idx: last });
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
