import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { lowMemory } from "./device";
import { hash } from "./geo";
import { pointInRing } from "./geo";
import type { Area, Point, Road } from "./types";

/**
 * The little lives that make a diorama feel lived in, SimCity style: boats
 * cruising the water, trains running the rail lines, people strolling the
 * paths and sidewalks, and flocks of birds circling overhead. Everything is
 * placed from the map data, so every city gets it without hand placement,
 * and each kind is one instanced mesh moved on the CPU each frame.
 */
export class CityLife {
  readonly group = new THREE.Group();
  /** Seconds since start, shared with the swaying trees. */
  readonly time = { value: 0 };
  private parts: { update(t: number, dt: number): void; dispose(): void }[] =
    [];
  private last = 0;

  constructor(opts: {
    roads: Road[];
    areas: Area[];
    y: (x: number, z: number) => number;
    size: number;
    isWater: (x: number, z: number) => boolean;
  }) {
    const { roads, areas, y, size, isWater } = opts;
    // Bigger cutouts get bigger figures so they still read from afar.
    const grow = Math.max(1, size / 1200);
    const boats = new Boats(size, y, isWater, grow);
    const trains = new Trains(roads, y, size, grow);
    const people = new People(roads, y, size, grow);
    const birds = new Birds(size, y, isWater, grow);
    this.people = people;
    this.birds = birds;
    this.smoke = new Smoke(areas, y, size, grow);
    this.air = new Aircraft(size, y);
    for (const p of [boats, trains, people, birds, this.smoke, this.air]) {
      this.parts.push(p);
      if (p.mesh) this.group.add(p.mesh);
    }
    this.group.add(boats.wakes);
    this.boats = boats.count;
    this.wet = boats.share;
    this.trains = trains.count;
  }

  /** What's out and about, for the ambient sound mix. */
  readonly boats: number;
  readonly trains: number;
  /** Share of the square that's open water (0–1). */
  readonly wet: number;

  /** 0 by day, 1 at night: fewer people out, birds roost. */
  setNight(v: number) {
    this.people.setNight(v);
    this.birds.mesh.visible = v < 0.5;
    this.air.setNight(v);
  }

  private people: People;
  private birds: Birds;
  private smoke: Smoke;
  private air: Aircraft;

  /** Wind (from the run's weather) bends the smoke plumes and steers the balloon. */
  setWind(w: [number, number]) {
    this.smoke.wind = w;
    this.air.wind = w;
  }

  update(now: number) {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    this.time.value = now / 1000;
    for (const p of this.parts) p.update(now / 1000, dt);
  }

  dispose() {
    for (const p of this.parts) p.dispose();
  }
}

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

/** Gives a geometry one flat vertex colour (white lets the instance colour through). */
function paint(g: THREE.BufferGeometry, c: string | number) {
  const col = new THREE.Color(c);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
}

function merged(parts: THREE.BufferGeometry[]) {
  // Only positions and colours: normals are rebuilt flat, which suits toys.
  const flat = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    for (const name of Object.keys(g.attributes))
      if (name !== "position" && name !== "color") g.deleteAttribute(name);
    return g;
  });
  const g = mergeGeometries(flat)!;
  parts.forEach((p) => p.dispose());
  g.computeVertexNormals();
  return g;
}

const toyMaterial = () =>
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.05,
  });

/** A polyline with running lengths, for moving things along it. */
type Track = {
  pts: Point[];
  cum: number[];
  length: number;
  /** Deck height at each point (bridges), or none to follow the ground. */
  heights?: (number | undefined)[];
};

function track(pts: Point[], heights?: (number | undefined)[]): Track {
  const cum = [0];
  for (let i = 1; i < pts.length; i++)
    cum.push(
      cum[i - 1] +
        Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]),
    );
  return { pts, cum, length: cum[cum.length - 1], heights };
}

/** Position, heading and height `at` meters along a track. */
function along(
  t: Track,
  at: number,
  y: (x: number, z: number) => number,
  out: { x: number; z: number; y: number; dx: number; dz: number },
  hint = 1,
) {
  const d = Math.min(t.length, Math.max(0, at));
  // Searches from the last index, since things move a little per frame.
  let i = Math.min(Math.max(1, hint), t.cum.length - 1);
  while (i < t.cum.length - 1 && t.cum[i] < d) i++;
  while (i > 1 && t.cum[i - 1] > d) i--;
  const [ax, az] = t.pts[i - 1],
    [bx, bz] = t.pts[i];
  const seg = t.cum[i] - t.cum[i - 1] || 1;
  const f = (d - t.cum[i - 1]) / seg;
  out.x = ax + (bx - ax) * f;
  out.z = az + (bz - az) * f;
  out.dx = (bx - ax) / seg;
  out.dz = (bz - az) / seg;
  const ha = t.heights?.[i - 1],
    hb = t.heights?.[i];
  out.y =
    ha !== undefined && hb !== undefined ? ha + (hb - ha) * f : y(out.x, out.z);
  return i;
}

const UP = new THREE.Vector3(0, 1, 0);

/* ------------------------------------------------------------------ */
/* Boats                                                               */
/* ------------------------------------------------------------------ */

/** Hull colours: mostly white with a few bright toy accents. */
const HULLS = [
  "#f4f4f0",
  "#f4f4f0",
  "#f4f4f0",
  "#d8443a",
  "#2f6fb8",
  "#f2c14e",
  "#2b3440",
];

/** Motorboat: pointed hull, cabin and a dark windscreen. Length ~1 along +x. */
function motorboat() {
  const hull = new THREE.CylinderGeometry(0.5, 0.42, 0.28, 3, 1)
    .rotateY(Math.PI / 6)
    .scale(1, 1, 0.5)
    .translate(0.22, 0.14, 0);
  const stern = new THREE.BoxGeometry(0.6, 0.28, 0.5).translate(-0.2, 0.14, 0);
  const cabin = new THREE.BoxGeometry(0.34, 0.2, 0.34).translate(
    -0.12,
    0.38,
    0,
  );
  const glass = new THREE.BoxGeometry(0.06, 0.14, 0.3)
    .rotateZ(-0.5)
    .translate(0.07, 0.36, 0);
  return merged([
    paint(hull, 0xffffff),
    paint(stern, 0xffffff),
    paint(cabin, "#f6f2ea"),
    paint(glass, "#28323c"),
  ]);
}

/** Sailboat: slim hull, mast and two white sails. */
function sailboat() {
  const hull = new THREE.CylinderGeometry(0.5, 0.38, 0.22, 3, 1)
    .rotateY(Math.PI / 6)
    .scale(1, 1, 0.4)
    .translate(0.2, 0.11, 0);
  const stern = new THREE.BoxGeometry(0.55, 0.22, 0.4).translate(
    -0.18,
    0.11,
    0,
  );
  const mast = new THREE.CylinderGeometry(0.02, 0.02, 1.2, 4).translate(
    0.05,
    0.8,
    0,
  );
  const sail = (x0: number, x1: number, top: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [
          x0,
          0.28,
          0,
          x1,
          0.28,
          0,
          x0,
          top,
          0,
          x1,
          0.28,
          0,
          x0,
          0.28,
          0,
          x0,
          top,
          0,
        ],
        3,
      ),
    );
    return g;
  };
  return merged([
    paint(hull, 0xffffff),
    paint(stern, 0xffffff),
    paint(mast, "#b9b4aa"),
    paint(sail(0.03, -0.42, 1.35), "#fbfaf6"),
    paint(sail(0.07, 0.42, 1.15), "#f1efe8"),
  ]);
}

/** Ferry or barge: long flat hull with a two-deck house and a funnel. */
function ferry() {
  const hull = new THREE.BoxGeometry(1, 0.2, 0.32).translate(0, 0.1, 0);
  const bow = new THREE.CylinderGeometry(0.16, 0.16, 0.2, 3)
    .rotateY(Math.PI / 6)
    .scale(0.9, 1, 1)
    .translate(0.5, 0.1, 0);
  const deck1 = new THREE.BoxGeometry(0.62, 0.12, 0.28).translate(
    -0.04,
    0.26,
    0,
  );
  const deck2 = new THREE.BoxGeometry(0.38, 0.1, 0.24).translate(
    -0.02,
    0.37,
    0,
  );
  const band = new THREE.BoxGeometry(0.63, 0.035, 0.285).translate(
    -0.04,
    0.28,
    0,
  );
  const funnel = new THREE.CylinderGeometry(0.035, 0.04, 0.12, 6).translate(
    -0.12,
    0.48,
    0,
  );
  return merged([
    paint(hull, 0xffffff),
    paint(bow, 0xffffff),
    paint(deck1, "#f7f5ee"),
    paint(band, "#2a3440"),
    paint(deck2, "#f7f5ee"),
    paint(funnel, "#d8443a"),
  ]);
}

type Boat = {
  kind: 0 | 1 | 2;
  x: number;
  z: number;
  heading: number;
  speed: number;
  len: number;
  /** Turning: the heading this boat is easing toward. */
  want: number;
  phase: number;
};

class Boats {
  mesh = new THREE.Group();
  wakes: THREE.InstancedMesh;
  count = 0;
  share = 0;
  private boats: Boat[] = [];
  private meshes: THREE.InstancedMesh[];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(
    private size: number,
    private y: (x: number, z: number) => number,
    private isWater: (x: number, z: number) => boolean,
    grow: number,
  ) {
    const half = size / 2 - 8;
    // Open water: wet here and a boat length or two around.
    const roomy = (x: number, z: number, r: number) =>
      Math.abs(x) < half - r &&
      Math.abs(z) < half - r &&
      isWater(x, z) &&
      isWater(x + r, z) &&
      isWater(x - r, z) &&
      isWater(x, z + r) &&
      isWater(x, z - r);
    // Count the wet share of the square on a coarse grid.
    const step = size / 40;
    const wet: Point[] = [];
    for (let x = -half + step / 2; x < half; x += step)
      for (let z = -half + step / 2; z < half; z += step)
        if (roomy(x, z, 14 * grow)) wet.push([x, z]);
    const share = (this.share = wet.length / 1600);
    const max = lowMemory ? 14 : 26;
    const n = Math.min(
      max,
      Math.round(wet.length * 0.06 + (share > 0.02 ? 2 : 0)),
    );
    for (let i = 0; i < n && wet.length; i++) {
      const [x, z] = wet[Math.floor(hash(i, 41) * wet.length)];
      const r = hash(i, 7);
      // Ferries only on wide water; sailboats like the open bays.
      const big = roomy(x, z, 60 * grow);
      const kind: Boat["kind"] = big && r < 0.18 ? 2 : r < 0.55 ? 0 : 1;
      const len =
        (kind === 2 ? 46 : kind === 0 ? 13 : 11) *
        grow *
        (0.85 + hash(i, 9) * 0.3);
      const heading = hash(i, 3) * Math.PI * 2;
      this.boats.push({
        kind,
        x: x + (hash(i, 5) - 0.5) * step * 0.6,
        z: z + (hash(i, 6) - 0.5) * step * 0.6,
        heading,
        want: heading,
        speed:
          (kind === 2 ? 7 : kind === 0 ? 11 : 5) *
          (0.7 + 0.5 * hash(i, 8)) *
          Math.sqrt(grow),
        len,
        phase: hash(i, 11) * 10,
      });
    }
    // Drop any that landed on a sliver of land.
    this.boats = this.boats.filter((b) => isWater(b.x, b.z));
    this.count = this.boats.length;
    const mat = toyMaterial();
    const geos = [motorboat(), sailboat(), ferry()];
    this.meshes = geos.map((g, kind) => {
      const list = this.boats.filter((b) => b.kind === kind);
      const im = new THREE.InstancedMesh(g, mat, Math.max(1, list.length));
      im.count = list.length;
      const c = new THREE.Color();
      list.forEach((b, k) =>
        im.setColorAt(
          k,
          c.set(
            kind === 2
              ? "#ffffff"
              : HULLS[Math.floor(hash(k, kind + 13) * HULLS.length)],
          ),
        ),
      );
      im.frustumCulled = false;
      this.mesh.add(im);
      return im;
    });
    // A soft white wake fanning out behind each boat.
    const wakeGeo = new THREE.PlaneGeometry(1, 1)
      .rotateX(-Math.PI / 2)
      .translate(-0.5, 0, 0);
    const wakeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {},
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          // u runs from the stern (1) back to the tail (0); v across.
          float along = vUv.x;
          float spread = mix(0.08, 0.5, 1.0 - along);
          float d = abs(vUv.y - 0.5);
          float edge = smoothstep(spread, spread - 0.12, d);
          float core = smoothstep(0.12, 0.0, d) * along;
          float a = (edge * 0.35 + core * 0.4) * along * along;
          gl_FragColor = vec4(vec3(1.0), a * 0.75);
        }`,
    });
    this.wakes = new THREE.InstancedMesh(
      wakeGeo,
      wakeMat,
      Math.max(1, this.count),
    );
    this.wakes.count = this.count;
    this.wakes.frustumCulled = false;
    this.wakes.renderOrder = 2;
    this.update(0, 0);
  }

  update(t: number, dt: number) {
    const counters = [0, 0, 0];
    this.boats.forEach((b, w) => {
      // Look ahead: if land is coming, swing toward open water.
      const look = b.len * 1.6 + b.speed * 1.5;
      const ahead = (a: number) =>
        this.isWater(b.x + Math.cos(a) * look, b.z + Math.sin(a) * look) &&
        this.isWater(
          b.x + Math.cos(a) * look * 0.5,
          b.z + Math.sin(a) * look * 0.5,
        );
      if (!ahead(b.heading)) {
        for (let k = 1; k <= 8; k++) {
          const side = hash(b.phase, k) < 0.5 ? 1 : -1;
          const a1 = b.heading + side * k * 0.4,
            a2 = b.heading - side * k * 0.4;
          if (ahead(a1)) {
            b.want = a1;
            break;
          }
          if (ahead(a2)) {
            b.want = a2;
            break;
          }
          if (k === 8) b.want = b.heading + Math.PI;
        }
      } else if (Math.abs(b.want - b.heading) < 0.01) {
        // A lazy meander now and then.
        b.want = b.heading + Math.sin(t * 0.05 + b.phase) * 0.004;
      }
      const turn = Math.max(-0.8 * dt, Math.min(0.8 * dt, b.want - b.heading));
      b.heading += turn;
      const slow = Math.abs(b.want - b.heading) > 0.3 ? 0.5 : 1;
      const nx = b.x + Math.cos(b.heading) * b.speed * slow * dt,
        nz = b.z + Math.sin(b.heading) * b.speed * slow * dt;
      if (this.isWater(nx, nz)) {
        b.x = nx;
        b.z = nz;
      } else b.want = b.heading + Math.PI * 0.75;
      const ground = this.y(b.x, b.z) + 0.8;
      const bob = Math.sin(t * 1.7 + b.phase) * 0.12 * (b.len / 12);
      const roll = Math.sin(t * 1.3 + b.phase * 2) * 0.04;
      const pitch = Math.sin(t * 1.1 + b.phase) * 0.025;
      this.e.set(roll, -b.heading, pitch, "YXZ");
      this.q.setFromEuler(this.e);
      const k = counters[b.kind]++;
      this.m.compose(
        this.v.set(b.x, ground + bob + this.size / 900, b.z),
        this.q,
        this.s.setScalar(b.len),
      );
      this.meshes[b.kind].setMatrixAt(k, this.m);
      // The wake trails from the stern, longer for faster boats.
      this.q.setFromAxisAngle(UP, -b.heading);
      this.m.compose(
        this.v.set(
          b.x - Math.cos(b.heading) * b.len * 0.45,
          ground + this.size / 900 + 0.05,
          b.z - Math.sin(b.heading) * b.len * 0.45,
        ),
        this.q,
        this.s.set(b.len * (1.4 + b.speed / 10), 1, b.len * 0.9),
      );
      this.wakes.setMatrixAt(w, this.m);
    });
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
    this.wakes.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    (this.meshes[0].material as THREE.Material).dispose();
    this.wakes.geometry.dispose();
    (this.wakes.material as THREE.Material).dispose();
  }
}

/* ------------------------------------------------------------------ */
/* Trains                                                              */
/* ------------------------------------------------------------------ */

const LIVERIES = [
  "#c8372d",
  "#e9e5da",
  "#2f5fa8",
  "#f0b429",
  "#3d8a5a",
  "#9aa3ad",
];

/** One carriage, 1 long along +x: body, roof, window band and wheels. */
function carriage(front: boolean) {
  const body = new THREE.BoxGeometry(0.94, 0.2, 0.2).translate(0, 0.16, 0);
  const roof = new THREE.BoxGeometry(0.92, 0.04, 0.17).translate(0, 0.28, 0);
  const band = new THREE.BoxGeometry(0.86, 0.06, 0.205).translate(0, 0.19, 0);
  const under = new THREE.BoxGeometry(0.86, 0.06, 0.15).translate(0, 0.04, 0);
  const parts = [
    paint(body, 0xffffff),
    paint(roof, "#9aa1a8"),
    paint(band, "#26303a"),
    paint(under, "#33373c"),
  ];
  if (front) {
    const nose = new THREE.BoxGeometry(0.1, 0.18, 0.2).translate(0.5, 0.16, 0);
    const glass = new THREE.BoxGeometry(0.02, 0.07, 0.17).translate(
      0.555,
      0.2,
      0,
    );
    parts.push(paint(nose, 0xffffff), paint(glass, "#1f262d"));
  }
  return merged(parts);
}

type Train = {
  track: Track;
  at: number;
  dir: 1 | -1;
  speed: number;
  cars: number;
  carLen: number;
  /** Seconds left standing at the end of the line before heading back. */
  wait: number;
  hint: number;
};

class Trains {
  mesh = new THREE.Group();
  private trains: Train[] = [];
  get count() {
    return this.trains.length;
  }
  private heads: THREE.InstancedMesh;
  private bodies: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private p = { x: 0, z: 0, y: 0, dx: 1, dz: 0 };

  constructor(
    roads: Road[],
    private y: (x: number, z: number) => number,
    size: number,
    grow: number,
  ) {
    const half = size / 2 - 4;
    const inside = ([x, z]: Point) => Math.abs(x) < half && Math.abs(z) < half;
    // Rail pieces inside the square, joined end to end into longer lines.
    type Piece = { pts: Point[]; h: (number | undefined)[] };
    const pieces: Piece[] = [];
    for (const r of roads) {
      if (r.kind !== "rail" || r.tunnel || r.line.length < 2) continue;
      let cur: Piece | null = null;
      r.line.forEach((p, i) => {
        if (inside(p)) {
          if (!cur) pieces.push((cur = { pts: [], h: [] }));
          cur.pts.push(p);
          cur.h.push(r.heights?.[i]);
        } else cur = null;
      });
    }
    const near = (a: Point, b: Point) =>
      Math.hypot(a[0] - b[0], a[1] - b[1]) < 3;
    const lines: Piece[] = [];
    const left = pieces.filter((p) => p.pts.length > 1);
    while (left.length) {
      const line = left.pop()!;
      let grew = true;
      while (grew) {
        grew = false;
        for (let i = 0; i < left.length; i++) {
          const p = left[i];
          const a = line.pts[0],
            b = line.pts[line.pts.length - 1];
          const s = p.pts[0],
            e = p.pts[p.pts.length - 1];
          const flipped = () => ({
            pts: [...p.pts].reverse(),
            h: [...p.h].reverse(),
          });
          const front = !near(b, s) && !near(b, e);
          const add: Piece | null = near(b, s)
            ? p
            : near(b, e)
              ? flipped()
              : near(a, e)
                ? p
                : near(a, s)
                  ? flipped()
                  : null;
          if (!add) continue;
          if (front) {
            line.pts = [...add.pts.slice(0, -1), ...line.pts];
            line.h = [...add.h.slice(0, -1), ...line.h];
          } else {
            line.pts = [...line.pts, ...add.pts.slice(1)];
            line.h = [...line.h, ...add.h.slice(1)];
          }
          left.splice(i, 1);
          grew = true;
          break;
        }
      }
      lines.push(line);
    }
    const carLen = 22 * Math.sqrt(grow);
    const tracks = lines
      .map((l) => track(l.pts, l.h))
      .filter((t) => t.length > carLen * 8)
      .sort((a, b) => b.length - a.length)
      .slice(0, lowMemory ? 3 : 6);
    tracks.forEach((t, i) => {
      const cars = 3 + Math.floor(hash(i, 21) * 4);
      this.trains.push({
        track: t,
        at: hash(i, 22) * t.length,
        dir: hash(i, 23) < 0.5 ? 1 : -1,
        speed: (18 + hash(i, 24) * 10) * Math.sqrt(grow),
        cars,
        carLen,
        wait: 0,
        hint: 1,
      });
    });
    const total = this.trains.reduce((a, tr) => a + tr.cars, 0);
    const mat = toyMaterial();
    // Two cabs per train (one at each end), the rest plain carriages.
    this.heads = new THREE.InstancedMesh(
      carriage(true),
      mat,
      Math.max(1, this.trains.length * 2),
    );
    this.bodies = new THREE.InstancedMesh(
      carriage(false),
      mat,
      Math.max(1, total),
    );
    this.heads.count = this.trains.length * 2;
    this.bodies.count = Math.max(0, total - this.trains.length * 2);
    const c = new THREE.Color();
    let hi = 0,
      bi = 0;
    this.trains.forEach((tr, i) => {
      c.set(LIVERIES[Math.floor(hash(i, 25) * LIVERIES.length)]);
      for (let k = 0; k < tr.cars; k++) {
        if (k === 0 || k === tr.cars - 1) this.heads.setColorAt(hi++, c);
        else this.bodies.setColorAt(bi++, c);
      }
    });
    for (const m of [this.heads, this.bodies]) {
      m.frustumCulled = false;
      this.mesh.add(m);
    }
    this.update(0, 0);
  }

  update(_t: number, dt: number) {
    let hi = 0,
      bi = 0;
    for (const tr of this.trains) {
      const span = tr.cars * tr.carLen;
      if (tr.wait > 0) tr.wait -= dt;
      else {
        tr.at += tr.speed * dt * tr.dir;
        // Ease in and out at the ends of the line, then wait and turn back.
        const lo = span,
          hi2 = tr.track.length;
        if (tr.at > hi2) {
          tr.at = hi2;
          tr.dir = -1;
          tr.wait = 3;
        } else if (tr.at < lo) {
          tr.at = lo;
          tr.dir = 1;
          tr.wait = 3;
        }
      }
      for (let k = 0; k < tr.cars; k++) {
        // The head leads along the travel direction; cars trail behind it.
        const centre =
          tr.dir > 0
            ? tr.at - (k + 0.5) * tr.carLen
            : tr.at - span + (k + 0.5) * tr.carLen;
        tr.hint = along(tr.track, centre, this.y, this.p, tr.hint);
        const { x, z, y, dx, dz } = this.p;
        // Cabs face outward at both ends.
        const cab = k === 0 || k === tr.cars - 1;
        const flip = cab && (tr.dir > 0 ? k === tr.cars - 1 : k === 0);
        this.q.setFromAxisAngle(UP, Math.atan2(-dz, dx) + (flip ? Math.PI : 0));
        this.m.compose(
          this.v.set(x, y + 0.3, z),
          this.q,
          this.s.set(tr.carLen, tr.carLen, tr.carLen),
        );
        if (cab) this.heads.setMatrixAt(hi++, this.m);
        else this.bodies.setMatrixAt(bi++, this.m);
      }
    }
    this.heads.instanceMatrix.needsUpdate = true;
    this.bodies.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.heads.geometry.dispose();
    this.bodies.geometry.dispose();
    (this.heads.material as THREE.Material).dispose();
  }
}

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

const CLOTHES = [
  "#d64545",
  "#3c78c8",
  "#f2c14e",
  "#2f3a45",
  "#e9e4d8",
  "#4f9a6b",
  "#e07a3a",
  "#8a5cc2",
  "#f08fb0",
];
const SKIN = ["#f1c9a5", "#d9a37a", "#a86f4c", "#6e4630"];

/** A tiny figure, 1 tall: legs, body, head. Legs are a separate mesh to step. */
function figure() {
  const body = new THREE.CylinderGeometry(0.15, 0.17, 0.42, 6).translate(
    0,
    0.66,
    0,
  );
  const head = new THREE.IcosahedronGeometry(0.12, 1).translate(0, 0.98, 0);
  return merged([paint(body, 0xffffff), paint(head, "#e9c2a0")]);
}
function legs() {
  const l = new THREE.BoxGeometry(0.09, 0.45, 0.09);
  return merged([
    paint(l.clone().translate(0, 0.225, 0.07), "#3a3f47"),
    paint(l.translate(0, 0.225, -0.07), "#3a3f47"),
  ]);
}

type Walker = {
  track: Track;
  at: number;
  dir: 1 | -1;
  speed: number;
  side: number;
  phase: number;
  hint: number;
};

class People {
  mesh = new THREE.Group();
  private walkers: Walker[] = [];
  private bodies: THREE.InstancedMesh;
  private legs: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private p = { x: 0, z: 0, y: 0, dx: 1, dz: 0 };
  private scale: number;

  constructor(
    roads: Road[],
    private y: (x: number, z: number) => number,
    size: number,
    grow: number,
  ) {
    // Drawn larger than life (like the cars) so they read at diorama scale.
    this.scale = 4.2 * Math.sqrt(grow);
    const half = size / 2 - 4;
    const inside = ([x, z]: Point) => Math.abs(x) < half && Math.abs(z) < half;
    const lanes: { t: Track; side: number }[] = [];
    for (const r of roads) {
      if (r.tunnel || r.line.length < 2) continue;
      // Footpaths, and the sidewalks either side of ordinary streets.
      const walk = r.kind === "path" || (r.kind === "road" && r.width <= 14);
      if (!walk) continue;
      let cur: Point[] = [];
      let hs: (number | undefined)[] = [];
      const flush = () => {
        if (cur.length > 1) {
          // On a bridge, walk the deck rather than the riverbed below it.
          const t = track(cur, r.heights ? hs : undefined);
          if (t.length > 25)
            lanes.push({
              t,
              side: r.kind === "path" ? 0.6 : r.width / 2 + 1.2,
            });
        }
        cur = [];
        hs = [];
      };
      r.line.forEach((p, i) => {
        if (inside(p)) {
          cur.push(p);
          hs.push(r.heights?.[i]);
        } else flush();
      });
      flush();
    }
    const total = lanes.reduce((a, l) => a + l.t.length, 0);
    const cap = lowMemory ? 160 : 320;
    const n = Math.min(cap, Math.floor(total / 45));
    let i = 0;
    // Spread walkers in proportion to length, with paths a bit busier.
    for (const lane of lanes) {
      const want = (lane.t.length / total) * n;
      const k0 = Math.floor(want) + (hash(lane.t.length, 3) < want % 1 ? 1 : 0);
      for (let k = 0; k < k0 && i < n; k++, i++) {
        const r = hash(i, 31);
        this.walkers.push({
          track: lane.t,
          at: r * lane.t.length,
          dir: hash(i, 32) < 0.5 ? 1 : -1,
          speed: (1.6 + hash(i, 33) * 1.4) * Math.sqrt(grow),
          side: lane.side * (hash(i, 34) < 0.5 ? 1 : -1),
          phase: hash(i, 35) * 6.28,
          hint: 1,
        });
      }
    }
    const mat = toyMaterial();
    this.bodies = new THREE.InstancedMesh(
      figure(),
      mat,
      Math.max(1, this.walkers.length),
    );
    this.legs = new THREE.InstancedMesh(
      legs(),
      mat,
      Math.max(1, this.walkers.length),
    );
    this.bodies.count = this.legs.count = this.walkers.length;
    const c = new THREE.Color();
    this.walkers.forEach((_, k) => {
      this.bodies.setColorAt(
        k,
        c.set(CLOTHES[Math.floor(hash(k, 36) * CLOTHES.length)]),
      );
      this.legs.setColorAt(
        k,
        c.set(
          hash(k, 37) < 0.6
            ? "#ffffff"
            : SKIN[Math.floor(hash(k, 38) * SKIN.length)],
        ),
      );
    });
    for (const m of [this.bodies, this.legs]) {
      m.frustumCulled = false;
      this.mesh.add(m);
    }
    this.update(0, 0);
  }

  /** A few night owls after dark: the walkers are in random order, so drop the tail. */
  setNight(v: number) {
    this.bodies.count = this.legs.count = Math.round(
      this.walkers.length * (1 - 0.7 * v),
    );
  }

  update(t: number, dt: number) {
    const shown = this.bodies.count;
    this.walkers.forEach((w, k) => {
      if (k >= shown) return;
      w.at += w.speed * dt * w.dir;
      if (w.at > w.track.length) {
        w.at = w.track.length;
        w.dir = -1;
      } else if (w.at < 0) {
        w.at = 0;
        w.dir = 1;
      }
      w.hint = along(w.track, w.at, this.y, this.p, w.hint);
      let { dx, dz } = this.p;
      if (w.dir < 0) {
        dx = -dx;
        dz = -dz;
      }
      // Keep to one side of the street, on the sidewalk.
      const x = this.p.x - dz * w.side,
        z = this.p.z + dx * w.side;
      const gy = w.track.heights ? this.p.y : this.y(x, z);
      const step = t * w.speed * 2.2 + w.phase;
      const bob = Math.abs(Math.sin(step)) * 0.06 * this.scale;
      const yaw = Math.atan2(-dz, dx);
      this.q.setFromAxisAngle(UP, yaw);
      this.s.setScalar(this.scale);
      this.m.compose(this.v.set(x, gy + bob, z), this.q, this.s);
      this.bodies.setMatrixAt(k, this.m);
      // Legs swing by tilting about the hip, alternating each step.
      this.e.set(0, yaw, Math.sin(step) * 0.35, "YXZ");
      this.q.setFromEuler(this.e);
      this.m.compose(this.v.set(x, gy + bob, z), this.q, this.s);
      this.legs.setMatrixAt(k, this.m);
    });
    this.bodies.instanceMatrix.needsUpdate = true;
    this.legs.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.bodies.geometry.dispose();
    this.legs.geometry.dispose();
    (this.bodies.material as THREE.Material).dispose();
  }
}

/* ------------------------------------------------------------------ */
/* Birds                                                               */
/* ------------------------------------------------------------------ */

/** A bird with two wings whose tips flap in the vertex shader (span 1 along z). */
function birdGeometry() {
  const g = new THREE.BufferGeometry();
  // Body diamond plus a wing each side; `flap` marks how far out a vertex is.
  const pos = [
    // left wing
    0.12, 0, 0, -0.1, 0, 0, 0.0, 0, 0.5,
    // right wing
    -0.1, 0, 0, 0.12, 0, 0, 0.0, 0, -0.5,
    // body
    0.2, 0, 0, -0.18, 0.02, 0.04, -0.18, 0.02, -0.04,
  ];
  const flap = [0, 0, 1, 0, 0, 1, 0, 0, 0];
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("flap", new THREE.Float32BufferAttribute(flap, 1));
  g.computeVertexNormals();
  return g;
}

type Flock = {
  cx: number;
  cz: number;
  alt: number;
  r: number;
  speed: number;
  phase: number;
  birds: { off: number; dr: number; dy: number; flap: number }[];
};

class Birds {
  mesh: THREE.InstancedMesh;
  private flocks: Flock[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private span: number;
  private uTime = { value: 0 };

  constructor(
    size: number,
    private y: (x: number, z: number) => number,
    isWater: (x: number, z: number) => boolean,
    grow: number,
  ) {
    this.span = 7 * Math.sqrt(grow) * Math.max(1, size / 2000);
    const n = lowMemory ? 2 : 3;
    let seaside = false;
    for (let i = 0; i < n; i++) {
      const cx = (hash(i, 51) - 0.5) * size * 0.6,
        cz = (hash(i, 52) - 0.5) * size * 0.6;
      if (isWater(cx, cz)) seaside = true;
      const count = 5 + Math.floor(hash(i, 53) * 6);
      this.flocks.push({
        cx,
        cz,
        alt: size * (0.05 + hash(i, 54) * 0.04),
        r: size * (0.08 + hash(i, 55) * 0.1),
        speed: (0.12 + hash(i, 56) * 0.08) * (hash(i, 57) < 0.5 ? 1 : -1),
        phase: hash(i, 58) * 6.28,
        birds: Array.from({ length: count }, (_, k) => ({
          off: (k - count / 2) * 0.05 + (hash(i * 9 + k, 59) - 0.5) * 0.06,
          dr: (hash(i * 9 + k, 60) - 0.5) * 0.18,
          dy: (hash(i * 9 + k, 61) - 0.5) * 0.4,
          flap: hash(i * 9 + k, 62) * 6.28,
        })),
      });
    }
    const total = this.flocks.reduce((a, f) => a + f.birds.length, 0);
    // Gulls by the water, darker birds inland.
    const mat = new THREE.MeshStandardMaterial({
      color: seaside ? "#f3f3ef" : "#3b3a40",
      roughness: 0.8,
      side: THREE.DoubleSide,
    });
    const flapAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(Math.max(1, total)),
      1,
    );
    let j = 0;
    for (const f of this.flocks)
      for (const b of f.birds) flapAttr.setX(j++, b.flap);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute float flap;\nattribute float phase;\nuniform float uTime;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n transformed.y += flap * sin(uTime * 9.0 + phase) * 0.35;",
        );
    };
    const geo = birdGeometry();
    geo.setAttribute("phase", flapAttr);
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, total));
    this.mesh.count = total;
    this.mesh.frustumCulled = false;
    this.update(0);
  }

  update(t: number) {
    this.uTime.value = t;
    let k = 0;
    for (const f of this.flocks) {
      const a0 = t * f.speed + f.phase;
      // Each flock wanders its circle slowly, so the loops don't repeat exactly.
      const wob = Math.sin(t * 0.03 + f.phase) * f.r * 0.3;
      for (const b of f.birds) {
        const a = a0 + b.off;
        const r = f.r * (1 + b.dr) + wob;
        const x = f.cx + Math.cos(a) * r,
          z = f.cz + Math.sin(a) * r;
        const ground = this.y(x, z);
        const yy =
          ground +
          f.alt * (1 + b.dy * 0.3) +
          Math.sin(t * 0.7 + b.flap) * this.span * 0.4;
        // Face along the circle; bank into the turn.
        const dir = Math.sign(f.speed);
        const yaw = Math.atan2(-Math.cos(a) * dir, -Math.sin(a) * dir);
        this.e.set(0.35 * dir, yaw, 0, "YXZ");
        this.q.setFromEuler(this.e);
        this.m.compose(
          this.v.set(x, yy, z),
          this.q,
          this.s.setScalar(this.span),
        );
        this.mesh.setMatrixAt(k++, this.m);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/* ------------------------------------------------------------------ */
/* Smoke and steam                                                     */
/* ------------------------------------------------------------------ */

/**
 * Puffs of steam rising from industrial areas and drifting downwind, the way
 * SimCity's factories breathe. Each stack loops a handful of puffs that swell
 * as they rise and shrink away to nothing at the top.
 */
class Smoke {
  mesh: THREE.InstancedMesh;
  private chimneys?: THREE.InstancedMesh;
  wind: [number, number] = [4, 0];
  private stacks: {
    x: number;
    z: number;
    base: number;
    h: number;
    phase: number;
  }[] = [];
  private per = 7;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private scale: number;

  constructor(
    areas: Area[],
    y: (x: number, z: number) => number,
    size: number,
    grow: number,
  ) {
    this.scale = 4 * grow;
    const half = size / 2 - 20;
    const sites = areas
      .filter((a) => a.kind === "industrial" && a.ring.length > 2)
      .map((a) => {
        let cx = 0,
          cz = 0,
          area = 0;
        for (let i = 0; i < a.ring.length; i++) {
          const [x0, z0] = a.ring[i],
            [x1, z1] = a.ring[(i + 1) % a.ring.length];
          const c = x0 * z1 - x1 * z0;
          area += c;
          cx += (x0 + x1) * c;
          cz += (z0 + z1) * c;
        }
        area /= 2;
        return {
          x: cx / (6 * area || 1),
          z: cz / (6 * area || 1),
          area: Math.abs(area),
          ring: a.ring,
        };
      })
      .filter(
        (s) =>
          Math.abs(s.x) < half &&
          Math.abs(s.z) < half &&
          s.area > 4000 &&
          pointInRing([s.x, s.z], s.ring),
      )
      .sort((a, b) => b.area - a.area)
      .slice(0, lowMemory ? 3 : 6);
    sites.forEach((s, i) =>
      this.stacks.push({
        x: s.x,
        z: s.z,
        base: y(s.x, s.z) + (26 + hash(i, 73) * 16) * grow,
        h: (60 + hash(i, 71) * 50) * grow,
        phase: hash(i, 72),
      }),
    );
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const mat = new THREE.MeshStandardMaterial({
      color: "#f1f2f4",
      roughness: 1,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(
      geo,
      mat,
      Math.max(1, this.stacks.length * this.per),
    );
    this.mesh.count = this.stacks.length * this.per;
    this.mesh.frustumCulled = false;
    // A brick chimney under each plume, red-and-white banded at the top.
    if (this.stacks.length) {
      const stack = merged([
        paint(
          new THREE.CylinderGeometry(0.75, 1, 1, 10).translate(0, 0.5, 0),
          "#9b4a36",
        ),
        paint(
          new THREE.CylinderGeometry(0.77, 0.79, 0.06, 10).translate(0, 0.9, 0),
          "#f4f1ea",
        ),
        paint(
          new THREE.CylinderGeometry(0.78, 0.8, 0.06, 10).translate(0, 0.8, 0),
          "#c83a2e",
        ),
      ]);
      this.chimneys = new THREE.InstancedMesh(
        stack,
        toyMaterial(),
        this.stacks.length,
      );
      const m = new THREE.Matrix4();
      this.stacks.forEach((st, i) => {
        const ground = y(st.x, st.z);
        const h = st.base - ground;
        m.compose(
          new THREE.Vector3(st.x, ground, st.z),
          new THREE.Quaternion(),
          new THREE.Vector3(2.2 * grow, h, 2.2 * grow),
        );
        this.chimneys!.setMatrixAt(i, m);
      });
      this.mesh.add(this.chimneys);
    }
    this.update(0);
  }

  update(t: number) {
    let k = 0;
    const gust = Math.hypot(...this.wind) || 1;
    const dx = this.wind[0] / gust || 1,
      dz = this.wind[1] / gust;
    for (const st of this.stacks) {
      for (let i = 0; i < this.per; i++) {
        // Life of a puff: 0 at the stack, 1 at the top of the plume.
        const life = (t * 0.07 + st.phase + i / this.per) % 1;
        const rise = life * st.h;
        // The plume leans downwind more the higher it gets.
        const lean = life ** 1.4 * st.h * (0.35 + Math.min(1, gust / 20));
        const size =
          this.scale *
          (0.5 + life * 1.8) *
          Math.sin(Math.min(1, life * 1.1) * Math.PI) ** 0.5;
        this.q.identity();
        this.m.compose(
          this.v.set(st.x + dx * lean, st.base + rise, st.z + dz * lean),
          this.q,
          this.s.setScalar(Math.max(0.001, size)),
        );
        this.mesh.setMatrixAt(k++, this.m);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.chimneys?.geometry.dispose();
    (this.chimneys?.material as THREE.Material | undefined)?.dispose();
  }
}

/* ------------------------------------------------------------------ */
/* Aircraft                                                            */
/* ------------------------------------------------------------------ */

/** A small airliner, 1 long along +x. */
function airliner() {
  const body = new THREE.CylinderGeometry(0.05, 0.045, 1, 8).rotateZ(
    Math.PI / 2,
  );
  const nose = new THREE.SphereGeometry(0.05, 8, 6)
    .scale(1.6, 1, 1)
    .translate(0.5, 0, 0);
  const wing = new THREE.BoxGeometry(0.22, 0.012, 1).translate(0.02, -0.01, 0);
  const tail = new THREE.BoxGeometry(0.12, 0.012, 0.36).translate(
    -0.44,
    0.02,
    0,
  );
  const fin = new THREE.BoxGeometry(0.14, 0.18, 0.012).translate(-0.44, 0.1, 0);
  return merged([
    paint(body, "#f5f6f7"),
    paint(nose, "#f5f6f7"),
    paint(wing, "#c9cdd2"),
    paint(tail, "#c9cdd2"),
    paint(fin, "#2f6fb8"),
  ]);
}

/** A hot-air balloon, 1 tall: striped envelope and a basket. */
function balloon() {
  const parts: THREE.BufferGeometry[] = [];
  const stripes = [
    "#e84a3c",
    "#f2c14e",
    "#3d8fe0",
    "#ffffff",
    "#37b37e",
    "#f07f2e",
  ];
  const n = 12;
  for (let i = 0; i < n; i++) {
    const g = new THREE.SphereGeometry(
      0.34,
      2,
      10,
      (i / n) * Math.PI * 2,
      (Math.PI * 2) / n,
      0,
      Math.PI * 0.78,
    )
      .scale(1, 1.15, 1)
      .translate(0, 0.62, 0);
    parts.push(paint(g, stripes[i % stripes.length]));
  }
  const neck = new THREE.CylinderGeometry(0.1, 0.06, 0.14, 8).translate(
    0,
    0.27,
    0,
  );
  const basket = new THREE.BoxGeometry(0.1, 0.08, 0.1).translate(0, 0.04, 0);
  parts.push(paint(neck, "#e84a3c"), paint(basket, "#8a5a32"));
  return merged(parts);
}

/**
 * An airliner crossing high over the square every so often (with blinking
 * lights at night), and on calm days a hot-air balloon drifting with the wind.
 */
class Aircraft {
  mesh = new THREE.Group();
  wind: [number, number] = [4, 0];
  private plane: THREE.Mesh;
  private blink: THREE.Mesh;
  private balloon: THREE.Mesh;
  private night = 0;
  private bx = 0;
  private bz = 0;

  constructor(
    private size: number,
    private y: (x: number, z: number) => number,
  ) {
    const mat = toyMaterial();
    this.plane = new THREE.Mesh(airliner(), mat);
    this.plane.scale.setScalar(size * 0.035);
    this.blink = new THREE.Mesh(
      new THREE.SphereGeometry(0.03, 6, 4).translate(0.02, 0, 0.5),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(4, 0.3, 0.3),
        toneMapped: false,
      }),
    );
    this.plane.add(this.blink);
    this.balloon = new THREE.Mesh(balloon(), mat);
    this.balloon.scale.setScalar(size * 0.04);
    this.bx = (hash(size, 81) - 0.5) * size * 0.5;
    this.bz = (hash(size, 82) - 0.5) * size * 0.5;
    this.mesh.add(this.plane, this.balloon);
  }

  setNight(v: number) {
    this.night = v;
  }

  update(t: number, dt: number) {
    // One crossing every 45 s: a straight line through the sky at a random angle.
    const period = 45;
    const n = Math.floor(t / period);
    const f = (t % period) / 18; // crosses in 18 s, then a quiet sky
    this.plane.visible = f < 1;
    if (this.plane.visible) {
      const a = hash(n, 83) * Math.PI * 2;
      const off = (hash(n, 84) - 0.5) * this.size * 0.5;
      const reach = this.size * 0.85;
      const s = -reach + f * reach * 2;
      const dx = Math.cos(a),
        dz = Math.sin(a);
      this.plane.position.set(
        dx * s - dz * off,
        this.size * 0.22,
        dz * s + dx * off,
      );
      this.plane.rotation.set(0, -a, 0);
      this.blink.visible = this.night > 0.3 && t % 1.2 < 0.15;
    }
    // The balloon floats downwind, slowly climbing and sinking; it wraps
    // around to the upwind side when it drifts off the square.
    const calm = Math.hypot(...this.wind) < 22 && this.night < 0.5;
    this.balloon.visible = calm;
    if (calm) {
      const half = this.size * 0.5;
      this.bx += this.wind[0] * dt * 0.35;
      this.bz += this.wind[1] * dt * 0.35;
      if (this.bx > half) this.bx = -half;
      if (this.bx < -half) this.bx = half;
      if (this.bz > half) this.bz = -half;
      if (this.bz < -half) this.bz = half;
      const ground = this.y(
        Math.max(-half, Math.min(half, this.bx)),
        Math.max(-half, Math.min(half, this.bz)),
      );
      this.balloon.position.set(
        this.bx,
        ground + this.size * (0.13 + 0.02 * Math.sin(t * 0.15)),
        this.bz,
      );
      this.balloon.rotation.y = t * 0.05;
    }
  }

  dispose() {
    this.plane.geometry.dispose();
    this.balloon.geometry.dispose();
    this.blink.geometry.dispose();
    (this.blink.material as THREE.Material).dispose();
    (this.plane.material as THREE.Material).dispose();
  }
}
