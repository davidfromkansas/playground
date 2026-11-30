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
  /** Parks, piers and plazas: keep the stored spot (don't snap to a nearby building). */
  fixed?: boolean;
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
  // Lower Manhattan. The street grid is turned 29° from north, so models
  // facing up an avenue use heading 61 and crosstown ones -29.
  {
    id: "one-world-trade-center",
    name: "One World Trade Center",
    at: [40.71299, -74.0132],
    heading: 61,
    size: [61, 61],
  },
  {
    id: "oculus",
    name: "The Oculus",
    at: [40.71148, -74.01107],
    heading: -29,
    size: [107, 35],
  },
  {
    id: "911-memorial",
    name: "9/11 Memorial pools",
    at: [40.7115, -74.01335],
    heading: 61,
    size: [230, 120],
    fixed: true,
  },
  {
    id: "castle-clinton",
    name: "Castle Clinton",
    at: [40.70347, -74.01685],
    heading: 50,
    size: [56, 56],
  },
  {
    id: "pier-17",
    name: "Pier 17",
    at: [40.7056, -74.00186],
    heading: -30,
    size: [170, 92],
  },
  {
    id: "pier-25-26",
    name: "Piers 25 and 26",
    at: [40.72105, -74.0153],
    heading: 160,
    size: [300, 157],
    fixed: true,
  },
  // Village and Chelsea.
  {
    id: "washington-square-arch",
    name: "Washington Square Arch",
    at: [40.73116, -73.99708],
    heading: 61,
    size: [5, 17],
    fixed: true,
  },
  {
    id: "little-island",
    name: "Little Island",
    at: [40.74202, -74.01046],
    heading: 151,
    size: [110, 95],
    fixed: true,
  },
  {
    id: "whitney",
    name: "Whitney Museum",
    at: [40.73958, -74.0089],
    heading: -29,
    size: [90, 55],
  },
  {
    id: "high-line",
    name: "The High Line",
    at: [40.74078, -74.00728],
    heading: 61,
    size: [250, 12],
    fixed: true,
  },
  {
    id: "flatiron",
    name: "Flatiron Building",
    at: [40.74106, -73.98965],
    heading: 61,
    size: [58, 27],
  },
  {
    id: "chelsea-piers",
    name: "Chelsea Piers",
    at: [40.7468, -74.0097],
    heading: 151,
    size: [277, 230],
    fixed: true,
  },
  {
    id: "empire-state",
    name: "Empire State Building",
    at: [40.74844, -73.98566],
    heading: -29,
    size: [129, 57],
  },
  // Hudson Yards and Midtown.
  {
    id: "vessel",
    name: "Vessel",
    at: [40.75375, -74.00215],
    heading: 0,
    size: [46, 46],
  },
  {
    id: "edge-hudson-yards",
    name: "Edge, 30 Hudson Yards",
    at: [40.75357, -74.00098],
    heading: -29,
    size: [60, 46],
  },
  {
    id: "grand-central",
    name: "Grand Central Terminal",
    at: [40.75261, -73.97723],
    heading: -29,
    size: [92, 140],
  },
  {
    id: "chrysler",
    name: "Chrysler Building",
    at: [40.75162, -73.97546],
    heading: -29,
    size: [62, 60],
  },
  // Williamsburg.
  {
    id: "williamsburg-bridge",
    name: "Williamsburg Bridge",
    at: [40.7134, -73.9727],
    heading: -23,
    size: [876, 36],
    towers: [
      [40.71427, -73.97536],
      [40.71253, -73.97004],
    ],
    osmName: "Williamsburg Bridge",
  },
  {
    id: "domino-refinery",
    name: "Domino Sugar Refinery",
    at: [40.7147, -73.96765],
    heading: -110,
    size: [72, 38],
  },
  // Hoboken and Jersey City.
  {
    id: "pier-a-park",
    name: "Pier A Park",
    at: [40.73707, -74.02676],
    heading: 0,
    size: [180, 76],
    fixed: true,
  },
  {
    id: "hoboken-terminal",
    name: "Hoboken Terminal",
    at: [40.73535, -74.02745],
    heading: 80,
    size: [160, 60],
  },
  {
    id: "colgate-clock",
    name: "Colgate Clock",
    at: [40.7157, -74.0333],
    heading: 90,
    size: [16, 6],
    fixed: true,
  },
  // San Francisco. Coordinates from memory of the maps; bridges snap to
  // their mapped towers and buildings to their mapped outlines.
  {
    id: "golden-gate-bridge",
    name: "Golden Gate Bridge",
    at: [37.8197, -122.4786],
    heading: 98,
    size: [2170, 52],
    towers: [
      [37.814, -122.47759],
      [37.8254, -122.47961],
    ],
    osmName: "Golden Gate Bridge",
  },
  {
    id: "bay-bridge-west",
    name: "Bay Bridge (west span)",
    at: [37.7969, -122.3801],
    heading: 52,
    size: [2920, 46],
    towers: [
      [37.79439, -122.38257],
      [37.79941, -122.37763],
    ],
    osmName: "San Francisco–Oakland Bay Bridge",
  },
  {
    id: "transamerica-pyramid",
    name: "Transamerica Pyramid",
    at: [37.79519, -122.40279],
    heading: 0,
    size: [53, 53],
  },
  {
    id: "salesforce-tower",
    name: "Salesforce Tower",
    at: [37.78977, -122.39689],
    heading: 45,
    size: [52, 52],
  },
  {
    id: "ferry-building",
    name: "Ferry Building",
    at: [37.79554, -122.39349],
    heading: 135,
    size: [201, 48],
  },
  {
    id: "pier-39",
    name: "Pier 39",
    at: [37.8087, -122.4098],
    heading: 70,
    size: [300, 64],
    fixed: true,
  },
  {
    id: "oracle-park",
    name: "Oracle Park",
    at: [37.77859, -122.38927],
    heading: 20,
    size: [230, 230],
    fixed: true,
  },
  {
    id: "coit-tower",
    name: "Coit Tower",
    at: [37.80239, -122.40582],
    heading: -90,
    size: [30, 40],
    fixed: true,
  },
  {
    id: "lombard-street",
    name: "Lombard Street",
    at: [37.80207, -122.41871],
    heading: 180,
    size: [125, 20],
    fixed: true,
  },
  {
    id: "sf-city-hall",
    name: "San Francisco City Hall",
    at: [37.77927, -122.41924],
    heading: 90,
    size: [119, 82],
  },
  {
    id: "painted-ladies",
    name: "Painted Ladies",
    at: [37.77617, -122.43302],
    heading: 90,
    size: [53, 17],
    fixed: true,
  },
  {
    id: "conservatory-of-flowers",
    name: "Conservatory of Flowers",
    at: [37.77199, -122.46025],
    heading: 0,
    size: [90, 24],
    fixed: true,
  },
  {
    id: "de-young",
    name: "de Young Museum",
    at: [37.77147, -122.46867],
    heading: 0,
    size: [142, 92],
  },
  {
    id: "palace-of-fine-arts",
    name: "Palace of Fine Arts",
    at: [37.80286, -122.44838],
    heading: 0,
    size: [70, 170],
    fixed: true,
  },
  {
    id: "presidio-main-post",
    name: "Presidio Main Post",
    at: [37.80069, -122.45893],
    heading: 90,
    size: [230, 130],
    fixed: true,
  },
  {
    id: "crissy-field",
    name: "Crissy Field",
    at: [37.8039, -122.4645],
    heading: 180,
    size: [500, 130],
    fixed: true,
  },
  {
    id: "ghirardelli-square",
    name: "Ghirardelli Square",
    at: [37.80586, -122.42291],
    heading: 180,
    size: [120, 80],
  },
  // Hong Kong.
  {
    id: "western-market",
    name: "Western Market",
    at: [22.28708, 114.15045],
    heading: -10,
    size: [41, 26],
  },
  {
    id: "sun-yat-sen-park",
    name: "Sun Yat Sen Memorial Park",
    at: [22.28965, 114.14295],
    heading: 0,
    size: [240, 60],
    fixed: true,
  },
  {
    id: "two-ifc",
    name: "Two IFC",
    at: [22.2853, 114.1588],
    heading: 30,
    size: [57, 57],
  },
  {
    id: "the-center-hk",
    name: "The Center",
    at: [22.28468, 114.1545],
    heading: 30,
    size: [48, 48],
  },
  {
    id: "hk-observation-wheel",
    name: "Hong Kong Observation Wheel",
    at: [22.2853, 114.162],
    heading: 0,
    size: [62, 30],
    fixed: true,
  },
  {
    id: "hsbc-main-building",
    name: "HSBC Main Building",
    at: [22.2803, 114.1593],
    heading: 10,
    size: [72, 55],
  },
  {
    id: "bank-of-china-tower",
    name: "Bank of China Tower",
    at: [22.2793, 114.1615],
    heading: 0,
    size: [52, 52],
  },
  {
    id: "m-plus",
    name: "M+",
    at: [22.30078, 114.15906],
    heading: 10,
    size: [130, 100],
  },
  // Kyoto.
  {
    id: "yasaka-shrine",
    name: "Yasaka Shrine west gate",
    at: [35.00363, 135.7777],
    heading: 90,
    size: [16, 19],
    fixed: true,
  },
  {
    id: "shijo-ohashi",
    name: "Shijō Ōhashi",
    at: [35.0038, 135.7712],
    heading: 0,
    size: [65, 26],
    towers: [
      [35.0038, 135.770844],
      [35.0038, 135.771556],
    ],
    osmName: "四条大橋",
  },
  {
    id: "sanjo-ohashi",
    name: "Sanjō Ōhashi",
    at: [35.0091, 135.772],
    heading: 0,
    size: [74, 16],
    towers: [
      [35.0091, 135.771594],
      [35.0091, 135.772406],
    ],
    osmName: "三条大橋",
  },
  {
    id: "gion-shirakawa",
    name: "Gion Shirakawa",
    at: [35.0059, 135.7742],
    heading: 15,
    size: [110, 27],
    fixed: true,
  },
  {
    id: "yasaka-pagoda",
    name: "Yasaka Pagoda",
    at: [34.9988, 135.7792],
    heading: 0,
    size: [14, 14],
    fixed: true,
  },
  {
    id: "heian-torii",
    name: "Heian Shrine torii",
    at: [35.01257, 135.78272],
    heading: 0,
    size: [34, 4],
    fixed: true,
  },
  // Portland.
  {
    id: "hawthorne-bridge",
    name: "Hawthorne Bridge",
    at: [45.5133, -122.672],
    heading: 0,
    size: [510, 24],
    towers: [
      [45.5133, -122.672474],
      [45.5133, -122.671526],
    ],
    osmName: "Hawthorne Bridge",
  },
  {
    id: "morrison-bridge",
    name: "Morrison Bridge",
    at: [45.5175, -122.6695],
    heading: 0,
    size: [400, 36],
    towers: [
      [45.5175, -122.670235],
      [45.5175, -122.668765],
    ],
    osmName: "Morrison Bridge",
  },
  {
    id: "burnside-bridge",
    name: "Burnside Bridge",
    at: [45.5229, -122.6677],
    heading: 0,
    size: [540, 42],
    towers: [
      [45.5229, -122.668347],
      [45.5229, -122.667053],
    ],
    osmName: "Burnside Bridge",
  },
  {
    id: "steel-bridge",
    name: "Steel Bridge",
    at: [45.5276, -122.6694],
    heading: 30,
    size: [360, 22],
    towers: [
      [45.527456, -122.669755],
      [45.527744, -122.669045],
    ],
    osmName: "Steel Bridge",
  },
  {
    id: "white-stag-sign",
    name: "Portland Oregon sign",
    at: [45.52345, -122.6709],
    heading: 0,
    size: [30, 60],
  },
  {
    id: "pioneer-courthouse-square",
    name: "Pioneer Courthouse Square",
    at: [45.51895, -122.6791],
    heading: 0,
    size: [61, 61],
    fixed: true,
  },
  // Houston.
  {
    id: "lovett-hall",
    name: "Lovett Hall, Rice University",
    at: [29.71906, -95.39785],
    heading: -60,
    size: [100, 15],
  },
  {
    id: "texas-medical-center",
    name: "St. Luke's Medical Tower",
    at: [29.708, -95.4003],
    heading: 0,
    size: [90, 45],
  },
  // Amsterdam.
  {
    id: "munttoren",
    name: "Munttoren",
    at: [52.3672, 4.8934],
    heading: 0,
    size: [16, 10],
    fixed: true,
  },
  {
    id: "rijksmuseum",
    name: "Rijksmuseum",
    at: [52.35999, 4.8852],
    heading: 160,
    size: [230, 95],
  },
  {
    id: "magere-brug",
    name: "Magere Brug",
    at: [52.3634, 4.9024],
    heading: 0,
    size: [90, 10],
    towers: [
      [52.3634, 4.902268],
      [52.3634, 4.902532],
    ],
    osmName: "Magere Brug",
  },
  {
    id: "royal-palace-amsterdam",
    name: "Royal Palace Amsterdam",
    at: [52.3731, 4.8913],
    heading: 90,
    size: [80, 57],
  },
  // Single runs.
  {
    id: "katong-shophouses",
    name: "Koon Seng Road shophouses",
    at: [1.3117, 103.9017],
    heading: 0,
    size: [110, 52],
    fixed: true,
  },
  {
    id: "century-park-shanghai",
    name: "Century Park",
    at: [31.219, 121.545],
    heading: 0,
    size: [500, 360],
    fixed: true,
  },
  {
    id: "stearns-wharf",
    name: "Stearns Wharf",
    at: [34.40991, -119.68614],
    heading: -51,
    size: [686, 17],
    fixed: true,
  },
  {
    id: "sb-courthouse",
    name: "Santa Barbara County Courthouse",
    at: [34.4242, -119.7023],
    heading: 45,
    size: [100, 70],
  },
  {
    id: "marymoor-park",
    name: "Marymoor Park",
    at: [47.6609, -122.1135],
    heading: 0,
    size: [120, 80],
    fixed: true,
  },
  // Beaches.
  {
    id: "henderson-beach",
    name: "Henderson Beach State Park",
    at: [30.3858, -86.445],
    heading: 0,
    size: [320, 90],
    fixed: true,
  },
  {
    id: "porsche-design-tower",
    name: "Porsche Design Tower",
    at: [25.9497, -80.1199],
    heading: 0,
    size: [42, 34],
  },
  {
    id: "newport-fishing-pier",
    name: "Newport Fishing Pier",
    at: [25.93014, -80.11914],
    heading: 0,
    size: [287, 12],
    fixed: true,
  },
  {
    id: "st-armands-circle",
    name: "St. Armands Circle",
    at: [27.3217, -82.5776],
    heading: 0,
    size: [170, 170],
    fixed: true,
  },
  {
    id: "lido-beach-pavilion",
    name: "Lido Beach pavilion",
    at: [27.3122, -82.5783],
    heading: -90,
    size: [100, 100],
    fixed: true,
  },
  {
    id: "valencia-promenade",
    name: "Patacona–Malvarrosa promenade",
    at: [39.48, -0.3237],
    heading: 90,
    size: [420, 100],
    fixed: true,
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
  } else if (!l.fixed) {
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
