import * as THREE from "three";
import { hash } from "./geo";
import { Fleet, type Props } from "./props";
import type { Point, Road } from "./types";

const CAR_COLORS = [
  "#e84a3c",
  "#f2b632",
  "#3d8fe0",
  "#ffffff",
  "#37b37e",
  "#f07f2e",
  "#7a5ce0",
  "#2c3440",
];
/** Cars are drawn a bit larger than life so they read at diorama scale. */
const CAR_SCALE = 1.7;

type Lane = {
  pts: Point[];
  cum: number[];
  length: number;
  offset: number;
  /** For bridges: the road whose deck heights apply, and this lane's start index. */
  road?: Road;
  start: number;
};
type Car = {
  lane: Lane;
  at: number;
  speed: number;
  dir: 1 | -1;
  kind: number;
};

/** Vehicle models and how common each is; big ones only on wide roads. */
const KINDS = [
  { id: "car_sedan", weight: 25, wide: false },
  { id: "car_hatch", weight: 18, wide: false },
  { id: "car_suv", weight: 15, wide: false },
  { id: "car_taxi", weight: 9, wide: false },
  { id: "car_pickup", weight: 8, wide: false },
  { id: "car_van", weight: 8, wide: false },
  { id: "car_bus", weight: 5, wide: true },
  { id: "car_truck", weight: 6, wide: true },
] as const;

function pickKind(r: number, wide: boolean) {
  const list = KINDS.map((k, i) => ({ ...k, i })).filter(
    (k) => wide || !k.wide,
  );
  const total = list.reduce((a, k) => a + k.weight, 0);
  let x = r * total;
  for (const k of list) if ((x -= k.weight) < 0) return k.i;
  return 0;
}

/**
 * Little cars driving the map's streets, one instanced mesh updated each
 * frame. Each car keeps to the right of its street and turns back at the end.
 */
export class Traffic {
  /** Every vehicle model, one instanced mesh each. */
  readonly mesh: THREE.Group;
  private fleet: Fleet;
  private cars: Car[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3(CAR_SCALE, CAR_SCALE, CAR_SCALE);
  private up = new THREE.Vector3(0, 1, 0);
  private last = 0;

  constructor(
    roads: Road[],
    private y: (x: number, z: number) => number,
    size: number,
    props: Props,
    material: THREE.Material,
  ) {
    const lanes: Lane[] = [];
    const half = size / 2 - 6;
    const inside = ([x, z]: Point) => Math.abs(x) < half && Math.abs(z) < half;
    for (const r of roads) {
      if (r.kind !== "road" || r.width < 6 || r.line.length < 2 || r.tunnel)
        continue;
      // Only the stretches inside the square carry cars.
      const pieces: { pts: Point[]; start: number }[] = [];
      let cur: { pts: Point[]; start: number } | null = null;
      r.line.forEach((p, idx) => {
        if (inside(p)) {
          if (!cur) pieces.push((cur = { pts: [], start: idx }));
          cur.pts.push(p);
        } else cur = null;
      });
      for (const { pts, start } of pieces) {
        if (pts.length < 2) continue;
        const cum = [0];
        for (let i = 1; i < pts.length; i++)
          cum.push(
            cum[i - 1] +
              Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]),
          );
        const length = cum[cum.length - 1];
        if (length > 30)
          lanes.push({
            pts,
            cum,
            length,
            offset: r.width * 0.25,
            road: r.heights ? r : undefined,
            start,
          });
      }
    }
    const total = lanes.reduce((a, l) => a + l.length, 0);
    // About one car per 70 m of street, capped for speed.
    const count = Math.min(600, Math.floor(total / 70), Math.floor(size / 2));
    let i = 0;
    for (const lane of lanes) {
      const n = Math.round((lane.length / total) * count);
      for (let k = 0; k < n && i < count; k++, i++) {
        const r = hash(i, lane.length);
        this.cars.push({
          lane,
          at: r * lane.length,
          speed: 8 + hash(r, 7) * 9,
          dir: hash(lane.length, k) < 0.5 ? 1 : -1,
          // Buses and trucks keep to roads of 8 m and wider.
          kind: pickKind(hash(i, 97), lane.offset >= 2),
        });
      }
    }
    // The props' own geometry is shared; Fleet doesn't dispose it.
    this.fleet = new Fleet(
      KINDS.map((k) => props[k.id]),
      this.cars.map((c) => c.kind),
      material,
    );
    this.mesh = this.fleet.group;
    const c = new THREE.Color();
    this.cars.forEach((_, k) =>
      this.fleet.setColor(
        k,
        c.set(CAR_COLORS[Math.floor(hash(k, 3) * CAR_COLORS.length)]),
      ),
    );
    this.update(0);
  }

  /** Moves the cars to time `now` (ms). */
  update(now: number) {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    this.cars.forEach((car, k) => {
      const { lane } = car;
      car.at += car.speed * dt * car.dir;
      if (car.at > lane.length) {
        car.at = lane.length;
        car.dir = -1;
      } else if (car.at < 0) {
        car.at = 0;
        car.dir = 1;
      }
      let i = 1;
      while (i < lane.cum.length - 1 && lane.cum[i] < car.at) i++;
      const [ax, az] = lane.pts[i - 1],
        [bx, bz] = lane.pts[i];
      const seg = lane.cum[i] - lane.cum[i - 1] || 1;
      const t = (car.at - lane.cum[i - 1]) / seg;
      let dx = (bx - ax) / seg,
        dz = (bz - az) / seg;
      if (car.dir < 0) [dx, dz] = [-dx, -dz];
      // Keep right: the right of heading (dx, dz) is (-dz, dx).
      const x = ax + (bx - ax) * t - dz * lane.offset,
        z = az + (bz - az) * t + dx * lane.offset;
      this.q.setFromAxisAngle(this.up, Math.atan2(-dz, dx));
      const h = lane.road?.heights;
      const y = h
        ? h[lane.start + i - 1] +
          (h[lane.start + i] - h[lane.start + i - 1]) * t
        : this.y(x, z);
      this.m.compose(this.v.set(x, y, z), this.q, this.s);
      this.fleet.setMatrix(k, this.m);
    });
    this.fleet.commit();
  }

  dispose() {
    // Geometry belongs to the shared props; the material to the scene.
  }
}
