import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash } from "./geo";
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
type Car = { lane: Lane; at: number; speed: number; dir: 1 | -1 };

/** A toy car: body, cabin and dark windows, in one geometry with colours. */
function carGeometry() {
  const body = new THREE.BoxGeometry(4.4, 1.0, 1.9).translate(0, 0.75, 0);
  const cabin = new THREE.BoxGeometry(2.3, 0.85, 1.7).translate(-0.2, 1.65, 0);
  const paint = (g: THREE.BufferGeometry, c: number) => {
    const n = g.attributes.position.count;
    g.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(new Array(n * 3).fill(c), 3),
    );
    return g;
  };
  // White here lets each car's instance colour show; the cabin stays darker.
  return mergeGeometries([paint(body, 1), paint(cabin, 0.55)])!;
}

/** Headlights and tail lights, shown after dark (bloom makes them glow). */
function lightGeometry() {
  const lamp = (x: number, z: number, c: number[]) => {
    const g = new THREE.BoxGeometry(0.12, 0.28, 0.42).translate(x, 0.85, z);
    const n = g.attributes.position.count;
    g.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(
        Array.from({ length: n }, () => c).flat(),
        3,
      ),
    );
    return g;
  };
  const head = [3.2, 2.9, 2.2],
    tail = [2.6, 0.12, 0.08];
  return mergeGeometries([
    lamp(2.2, 0.6, head),
    lamp(2.2, -0.6, head),
    lamp(-2.2, 0.62, tail),
    lamp(-2.2, -0.62, tail),
  ])!;
}

/**
 * Little cars driving the map's streets, one instanced mesh updated each
 * frame. Each car keeps to the right of its street and turns back at the end.
 */
export class Traffic {
  readonly mesh: THREE.InstancedMesh;
  private cars: Car[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3(CAR_SCALE, CAR_SCALE, CAR_SCALE);
  private up = new THREE.Vector3(0, 1, 0);
  private last = 0;
  private lights: THREE.InstancedMesh;

  constructor(
    roads: Road[],
    private y: (x: number, z: number) => number,
    size: number,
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
        });
      }
    }
    this.mesh = new THREE.InstancedMesh(
      carGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.45,
        metalness: 0.1,
      }),
      Math.max(1, this.cars.length),
    );
    this.mesh.count = this.cars.length;
    this.lights = new THREE.InstancedMesh(
      lightGeometry(),
      new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      Math.max(1, this.cars.length),
    );
    this.lights.count = this.cars.length;
    this.lights.visible = false;
    this.lights.frustumCulled = this.mesh.frustumCulled = false;
    this.mesh.add(this.lights);
    const c = new THREE.Color();
    this.cars.forEach((car, k) =>
      this.mesh.setColorAt(
        k,
        c.set(CAR_COLORS[Math.floor(hash(k, 3) * CAR_COLORS.length)]),
      ),
    );
    this.update(0);
  }

  /** 0 by day, 1 at night: headlights come on at dusk. */
  setNight(v: number) {
    this.lights.visible = v > 0.35;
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
      this.mesh.setMatrixAt(k, this.m);
      if (this.lights.visible) this.lights.setMatrixAt(k, this.m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.lights.visible) this.lights.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.lights.geometry.dispose();
    (this.lights.material as THREE.Material).dispose();
  }
}
