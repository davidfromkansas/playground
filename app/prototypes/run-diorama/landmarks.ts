import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { pointInRing, project, ringArea } from "./geo";
import type { Building, Frame, LatLng, MapFeatures, Point } from "./types";

/**
 * Hand-built landmark models (made in Blender from landmarks-src/, stored as
 * .glb files in public/run-diorama/landmarks/). A diorama that covers one
 * swaps the city's own version of it for the stored model.
 */
export type Landmark = {
  id: string;
  name: string;
  /** Where it stands: the middle of a building, or a bridge's main span. */
  at: LatLng;
  /** Which way the model's long side (its x axis) faces, degrees from east toward north. */
  heading: number;
  /** Footprint of the model in meters: along its x axis, and across. */
  size: [number, number];
  /** Bridges: the two towers, for lining the model up with the map. */
  towers?: [LatLng, LatLng];
  /** Bridges: the name OpenStreetMap gives the bridge outline. */
  osmName?: string;
};

export const LANDMARKS: Landmark[] = [
  {
    id: "brooklyn-bridge",
    name: "Brooklyn Bridge",
    at: [40.70575, -73.99689],
    heading: 141,
    size: [1132, 52],
    towers: [
      [40.70403, -73.99432],
      [40.70747, -73.99946],
    ],
    osmName: "Brooklyn Bridge",
  },
  {
    id: "manhattan-bridge",
    name: "Manhattan Bridge",
    at: [40.70716, -73.99064],
    heading: 133,
    size: [1000, 60],
    towers: [
      [40.70553, -73.98837],
      [40.70879, -73.99291],
    ],
    osmName: "Manhattan Bridge",
  },
  {
    id: "watchtower-dumbo",
    name: "25–30 Columbia Heights",
    at: [40.69975, -73.99446],
    heading: 60,
    size: [64, 34],
  },
  {
    id: "brooklyn-borough-hall",
    name: "Brooklyn Borough Hall",
    at: [40.69276, -73.99028],
    heading: 0,
    size: [36, 54],
  },
  {
    id: "janes-carousel",
    name: "Jane's Carousel",
    at: [40.70447, -73.99227],
    heading: 0,
    size: [23, 23],
  },
];

/** The landmarks that reach into a diorama's square (bridges often cross its edge). */
export function landmarksIn(f: Frame): Landmark[] {
  const half = f.size / 2;
  return LANDMARKS.filter((l) => {
    const [x, z] = project(f, l.at);
    const reach = Math.max(...l.size) / 2;
    return Math.abs(x) < half + reach && Math.abs(z) < half + reach;
  });
}

/** Clipping planes at the square's four cut edges, in world space. */
export function edgePlanes(halfWorld: number) {
  return [
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), halfWorld),
    new THREE.Plane(new THREE.Vector3(1, 0, 0), halfWorld),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), halfWorld),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), halfWorld),
  ];
}

/** Where a landmark ends up in the diorama, in its local meters. */
export type Placement = {
  landmark: Landmark;
  x: number;
  z: number;
  /** Turn about the up axis, radians (three.js rotation.y). */
  turn: number;
  /** Corners of the area it clears, in local meters. */
  ring: Point[];
};

const centroid = (ring: Point[]): Point => {
  let x = 0,
    z = 0;
  for (const p of ring) {
    x += p[0] / ring.length;
    z += p[1] / ring.length;
  }
  return [x, z];
};

/** A rectangle w × d centred on (x, z), turned by `turn`, grown by `pad`. */
function rect(
  x: number,
  z: number,
  turn: number,
  w: number,
  d: number,
  pad = 0,
): Point[] {
  const c = Math.cos(turn),
    s = Math.sin(turn);
  const hw = w / 2 + pad,
    hd = d / 2 + pad;
  // Local x runs along (c, -s) in map space (z points south), y across.
  return [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([a, b]) => [x + a * c - b * s, z - a * s - b * c] as Point);
}

/**
 * Lines a landmark up with the map: a bridge on its mapped towers, a
 * building on the mapped outline it stands for (position and the turn of
 * its walls), falling back to the stored coordinates.
 */
export function place(l: Landmark, f: Frame, features: MapFeatures): Placement {
  let [x, z] = project(f, l.at);
  let turn = THREE.MathUtils.degToRad(l.heading);
  if (l.towers) {
    let [a, b] = l.towers.map((t) => project(f, t));
    // Mapped towers near the stored ones are more exact.
    const pylons = (features.bridgeParts?.supports ?? [])
      .filter((s) => s.kind === "pylon")
      .map((s) => centroid(s.ring));
    const near = (p: Point) => {
      let best: Point | null = null,
        bd = 120;
      for (const q of pylons) {
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d < bd) {
          bd = d;
          best = q;
        }
      }
      return best;
    };
    const ma = near(a),
      mb = near(b);
    if (ma && mb && ma !== mb) {
      a = ma;
      b = mb;
    }
    x = (a[0] + b[0]) / 2;
    z = (a[1] + b[1]) / 2;
    // z points south, so north is -z.
    turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  } else {
    // The mapped building nearest the stored middle, if it's about the
    // right size, gives the exact spot and the angle of the walls.
    const want = l.size[0] * l.size[1];
    let best: Building | null = null,
      bd = 45;
    for (const b of features.buildings) {
      if (b.minHeight > 0) continue;
      const area = Math.abs(ringArea(b.ring));
      if (area < want * 0.3 || area > want * 3) continue;
      const c = centroid(b.ring);
      const d = Math.hypot(c[0] - x, c[1] - z);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    if (best) {
      [x, z] = centroid(best.ring);
      // The longest wall's angle, turned by quarter turns to sit closest
      // to the stored heading (so a front stays a front).
      let len = 0,
        ang = turn;
      const r = best.ring;
      for (let i = 0; i < r.length; i++) {
        const p = r[i],
          q = r[(i + 1) % r.length];
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d > len) {
          len = d;
          ang = Math.atan2(-(q[1] - p[1]), q[0] - p[0]);
        }
      }
      const k = Math.round((turn - ang) / (Math.PI / 2));
      turn = ang + (k * Math.PI) / 2;
    }
  }
  return {
    landmark: l,
    x,
    z,
    turn,
    ring: rect(x, z, turn, l.size[0], l.size[1], 4),
  };
}

/**
 * Takes the city's own version of each placed landmark off the map data:
 * buildings standing in its footprint, and a bridge's mapped deck, towers
 * and anchorages.
 */
export function clearFor(placed: Placement[], features: MapFeatures) {
  if (!placed.length) return;
  const inside = (p: Point) => placed.some((pl) => pointInRing(p, pl.ring));
  features.buildings = features.buildings.filter(
    (b) => !inside(centroid(b.ring)),
  );
  const bridges = placed.filter((p) => p.landmark.towers);
  if (!bridges.length) return;
  const inBridge = (p: Point) => bridges.some((pl) => pointInRing(p, pl.ring));
  features.roads = features.roads.filter(
    (r) => !(r.bridge && inBridge(r.line[Math.floor(r.line.length / 2)])),
  );
  if (features.bridgeParts)
    features.bridgeParts = {
      supports: features.bridgeParts.supports.filter(
        (s) => !inBridge(centroid(s.ring)),
      ),
      outlines: features.bridgeParts.outlines.filter(
        (o) => !inBridge(centroid(o.ring)),
      ),
    };
}

// The models are meshopt-compressed (see landmarks-src/README.md).
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const models = new Map<string, Promise<THREE.Object3D>>();

/** The stored model, loaded once per visit. */
export function loadLandmark(id: string): Promise<THREE.Object3D> {
  let p = models.get(id);
  if (!p) {
    p = loader
      .loadAsync(`/run-diorama/landmarks/${id}.glb`)
      .then((g) => g.scene);
    p.catch(() => models.delete(id));
    models.set(id, p);
  }
  return p;
}
