import type { Frame, LatLng, MapFeatures, Point, Road } from "./types";

const M_PER_DEG_LAT = 110_540;
const M_PER_DEG_LNG = 111_320;

/** Decodes Google's encoded polyline format (precision 5). */
export function decodePolyline(encoded: string): LatLng[] {
  const out: LatLng[] = [];
  let i = 0,
    lat = 0,
    lng = 0;
  while (i < encoded.length) {
    for (const axis of [0, 1]) {
      let shift = 0,
        result = 0,
        byte: number;
      do {
        byte = encoded.charCodeAt(i++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && i < encoded.length);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta;
      else lng += delta;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

/** Encodes points into Google's polyline format (used to bake sample data). */
export function encodePolyline(points: LatLng[]): string {
  let out = "",
    pLat = 0,
    pLng = 0;
  const enc = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (n >= 0x20) {
      s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    return s + String.fromCharCode(n + 63);
  };
  for (const [la, ln] of points) {
    const a = Math.round(la * 1e5),
      b = Math.round(ln * 1e5);
    out += enc(a - pLat) + enc(b - pLng);
    pLat = a;
    pLng = b;
  }
  return out;
}

/** The smallest square around the route, grown by `padding` percent on every side. */
export function squareAround(route: LatLng[], padding: number): Frame {
  let s = Infinity,
    w = Infinity,
    n = -Infinity,
    e = -Infinity;
  for (const [la, ln] of route) {
    s = Math.min(s, la);
    n = Math.max(n, la);
    w = Math.min(w, ln);
    e = Math.max(e, ln);
  }
  const lat0 = (s + n) / 2,
    lng0 = (w + e) / 2;
  const cos = Math.cos((lat0 * Math.PI) / 180);
  const span = Math.max((n - s) * M_PER_DEG_LAT, (e - w) * M_PER_DEG_LNG * cos);
  const size = Math.max(400, span * (1 + (2 * padding) / 100));
  const dLat = size / 2 / M_PER_DEG_LAT,
    dLng = size / 2 / (M_PER_DEG_LNG * cos);
  return {
    lat0,
    lng0,
    size,
    south: lat0 - dLat,
    north: lat0 + dLat,
    west: lng0 - dLng,
    east: lng0 + dLng,
  };
}

/** Projects lat/lng into the frame's local meters. */
export function project(f: Frame, [lat, lng]: LatLng): Point {
  const cos = Math.cos((f.lat0 * Math.PI) / 180);
  return [
    (lng - f.lng0) * M_PER_DEG_LNG * cos,
    -(lat - f.lat0) * M_PER_DEG_LAT,
  ];
}

/** Clips a closed ring to the square |x|,|z| ≤ h (Sutherland–Hodgman). */
export function clipRing(ring: Point[], h: number): Point[] {
  let out = ring;
  const edges: [number, number][] = [
    [0, -1],
    [0, 1],
    [1, -1],
    [1, 1],
  ];
  for (const [axis, sign] of edges) {
    const inside = (p: Point) => p[axis] * sign <= h;
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const a = input[i],
        b = input[(i + 1) % input.length];
      const ia = inside(a),
        ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) {
        const t = (sign * h - a[axis]) / (b[axis] - a[axis]);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    if (!out.length) return out;
  }
  return out;
}

export function ringArea(ring: Point[]) {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i],
      [x2, z2] = ring[(i + 1) % ring.length];
    a += x1 * z2 - x2 * z1;
  }
  return a / 2;
}

export function pointInRing([x, z]: Point, ring: Point[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i],
      [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)
      inside = !inside;
  }
  return inside;
}

/** Cheap deterministic hash in 0..1. */
export function hash(a: number, b: number) {
  let h =
    Math.imul(Math.round(a * 97) ^ 0x9e3779b9, 0x85ebca6b) ^
    Math.imul(Math.round(b * 89) + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Corner radius of the diorama's rounded square, in meters (David, Dec 1). */
export const cornerRadius = (size: number) => size * 0.06;

/**
 * Pulls a local point that lies outside the rounded square (half-width
 * `half`, corner radius `r`) onto its rounded corner; points inside stay.
 */
export function roundCorner(
  x: number,
  z: number,
  half: number,
  r: number,
): Point {
  const cx = Math.abs(x) - (half - r),
    cz = Math.abs(z) - (half - r);
  if (cx <= 0 || cz <= 0) return [x, z];
  const d = Math.hypot(cx, cz);
  if (d <= r) return [x, z];
  return [
    Math.sign(x) * (half - r + (cx * r) / d),
    Math.sign(z) * (half - r + (cz * r) / d),
  ];
}

const inRounded = (p: Point, half: number, r: number) => {
  const q = roundCorner(p[0], p[1], half, r);
  return q[0] === p[0] && q[1] === p[1];
};

/** Drops the map features that fall in the cut-off corners. */
export function trimCorners(f: MapFeatures, size: number): MapFeatures {
  const half = size / 2,
    r = cornerRadius(size);
  const inside = (p: Point) => inRounded(p, half, r);
  const whole = (ring: Point[]) => ring.every(inside);
  // Lines are cut where they leave, into the pieces that stay inside.
  const cut = (roads: Road[]) =>
    roads.flatMap((road) => {
      const out: Road[] = [];
      let at: number[] = [];
      const flush = () => {
        if (at.length > 1)
          out.push({
            ...road,
            line: at.map((i) => road.line[i]),
            heights: road.heights && at.map((i) => road.heights![i]),
          });
        at = [];
      };
      road.line.forEach((p, i) => (inside(p) ? at.push(i) : flush()));
      flush();
      return out;
    });
  return {
    ...f,
    buildings: f.buildings.filter((b) => whole(b.ring)),
    trees: f.trees.filter(inside),
    roads: cut(f.roads),
    waterways: cut(f.waterways),
    piers: f.piers?.filter((p) => whole(p.ring ?? p.line ?? [])),
    bridgeParts: f.bridgeParts && {
      supports: f.bridgeParts.supports.filter((s) => whole(s.ring)),
      outlines: f.bridgeParts.outlines,
    },
  };
}
