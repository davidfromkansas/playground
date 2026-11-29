import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash } from "./geo";
import type { Sky } from "./sky";

/** Half the width of the area the weather covers, in world units. */
const SPAN = 58;
const TOP = 70;

/**
 * Toy weather over the diorama: puffy clouds that drift with the wind and cast
 * moving shadows, plus falling rain streaks or snowflakes. Built in world
 * units (the square is 100 wide), outside the model so rebuilding a run
 * doesn't touch it.
 */
export class WeatherFx {
  readonly group = new THREE.Group();
  private clouds: { mesh: THREE.Mesh; speed: number }[] = [];
  private drops?: THREE.LineSegments | THREE.Points;
  private base?: Float32Array;
  private fall = 0;
  private drift: [number, number] = [0, 0];

  constructor(sky: Sky) {
    // Wind moves clouds and slants the rain, scaled down to toy speeds.
    const [wx, wz] = sky.wind;
    this.drift = [wx * 0.6, wz * 0.6];
    const count = sky.cloud < 0.12 ? 0 : Math.round(2 + sky.cloud * 7);
    const grey =
      Math.min(1, sky.cloud * 1.2) * (sky.rain || sky.snow ? 1 : 0.6);
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#ffffff").lerp(new THREE.Color("#9aa3ad"), grey),
      roughness: 1,
      flatShading: true,
      transparent: true,
      opacity: 0.92,
    });
    for (let i = 0; i < count; i++) {
      const puffs: THREE.BufferGeometry[] = [];
      const n = 4 + Math.floor(hash(i, 2.1) * 4);
      const size = 2.2 + hash(i, 3.3) * 2.2;
      for (let k = 0; k < n; k++) {
        const r = size * (0.55 + hash(i, k + 0.5) * 0.5);
        puffs.push(
          new THREE.IcosahedronGeometry(r, 1)
            .scale(1, 0.7, 1)
            .translate(
              (k - n / 2) * size * 0.75,
              hash(k, i) * size * 0.4,
              (hash(i + k, 7.7) - 0.5) * size,
            ),
        );
      }
      const mesh = new THREE.Mesh(mergeGeometries(puffs)!, mat);
      mesh.position.set(
        (hash(i, 11) - 0.5) * SPAN * 2,
        50 + hash(i, 13) * 12,
        (hash(i, 17) - 0.5) * SPAN * 2,
      );
      mesh.rotation.y = hash(i, 19) * Math.PI;
      mesh.castShadow = true;
      this.group.add(mesh);
      this.clouds.push({ mesh, speed: 0.6 + hash(i, 23) * 0.8 });
    }

    if (sky.rain || sky.snow) {
      const snow = sky.snow > 0 && sky.snow >= sky.rain / 10;
      const rate = snow ? sky.snow : sky.rain;
      const n = Math.round(Math.min(2600, 700 + rate * 500));
      // Rain: short slanted streaks. Snow: slow, wobbling flakes.
      this.fall = snow ? 7 : 55;
      const per = snow ? 1 : 2;
      const pos = new Float32Array(n * per * 3);
      this.base = new Float32Array(n * 3);
      const len = 2.4;
      for (let i = 0; i < n; i++) {
        const x = (hash(i, 1.1) - 0.5) * SPAN * 2,
          y = hash(i, 2.2) * TOP,
          z = (hash(i, 3.3) - 0.5) * SPAN * 2;
        this.base.set([x, y, z], i * 3);
        pos.set([x, y, z], i * per * 3);
        if (!snow) pos.set([x, y + len, z], i * per * 3 + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      this.drops = snow
        ? new THREE.Points(
            g,
            new THREE.PointsMaterial({
              color: "#ffffff",
              size: 3.5,
              sizeAttenuation: false,
              transparent: true,
              opacity: 0.95,
            }),
          )
        : new THREE.LineSegments(
            g,
            new THREE.LineBasicMaterial({
              color: "#cfe2f2",
              transparent: true,
              opacity: 0.55,
            }),
          );
      this.drops.frustumCulled = false;
      this.group.add(this.drops);
    }
  }

  /** True when something moves, so the scene keeps rendering. */
  get active() {
    return this.clouds.length > 0 || !!this.drops;
  }

  /** Moves clouds and drops to time `now` (ms). */
  update(now: number) {
    const t = now / 1000;
    const wrap = (v: number, m: number) =>
      ((((v + m) % (2 * m)) + 2 * m) % (2 * m)) - m;
    for (const c of this.clouds) {
      const p = c.mesh.position;
      p.x = wrap(p.x + this.drift[0] * c.speed * 0.016, SPAN + 15);
      p.z = wrap(p.z + this.drift[1] * c.speed * 0.016, SPAN + 15);
    }
    if (!this.drops || !this.base) return;
    const pos = this.drops.geometry.attributes
      .position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const snow = this.drops instanceof THREE.Points;
    const per = snow ? 1 : 2;
    const [dx, dz] = this.drift;
    const n = this.base.length / 3;
    for (let i = 0; i < n; i++) {
      const bx = this.base[i * 3],
        by = this.base[i * 3 + 1],
        bz = this.base[i * 3 + 2];
      const fallen = (t * this.fall * (0.8 + hash(i, 5.5) * 0.4)) % TOP;
      const y = (((by - fallen) % TOP) + TOP) % TOP;
      const age = TOP - y;
      let x = bx + dx * age * (snow ? 0.4 : 0.05),
        z = bz + dz * age * (snow ? 0.4 : 0.05);
      if (snow) {
        x += Math.sin(t * 1.3 + i) * 0.8;
        z += Math.cos(t * 1.1 + i * 1.7) * 0.8;
      }
      x = wrap(x, SPAN);
      z = wrap(z, SPAN);
      arr[i * per * 3] = x;
      arr[i * per * 3 + 1] = y;
      arr[i * per * 3 + 2] = z;
      if (!snow) {
        // The streak trails up and against the wind.
        arr[i * 6 + 3] = x - dx * 0.08;
        arr[i * 6 + 4] = y + 2.4;
        arr[i * 6 + 5] = z - dz * 0.08;
      }
    }
    pos.needsUpdate = true;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose();
    });
  }
}
