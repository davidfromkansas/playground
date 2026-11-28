import * as THREE from "three";
import { Board } from "./life";
import { maxVoxels, species } from "./species";
import { bladeGeometry, windMaterial } from "./grass";
import { gridLines } from "./grid-lines";
import { distanceField } from "./pulse-field";
import { scene as palette } from "./data";
import type { Settings, Stats } from "./types";

const TILT = (45 * Math.PI) / 180;
const U = 1 / 12; // One voxel is a twelfth of a cell.
// Average voxels drawn per cell; enough for a dense garden without huge buffers on big screens.
const BUDGET = 70;
// Cells are stretched in depth so they look square on screen after the camera tilt.
const DEPTH = 1 / Math.sin(TILT);

/** Cheap deterministic hash in 0..1. */
function hash(a: number, b: number) {
  let h =
    Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^
    Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
const ease = (t: number) => 1 - (1 - t) ** 3;
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

/** Linear RGB for every voxel of every species, so the frame loop never allocates. */
const voxelRGB = species.map((s) => {
  const out = new Float32Array(s.voxels.length * 3);
  const c = new THREE.Color();
  s.voxels.forEach((v, i) => {
    c.setHex(v[3]);
    out.set([c.r, c.g, c.b], i * 3);
  });
  return out;
});
const voxelTop = species.map((s) => Math.max(...s.voxels.map((v) => v[1])) + 1);

type Options = { onStats: (s: Stats) => void };

export class GardenScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera();
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private box = new THREE.BoxGeometry(1, 1, 1);
  private material = new THREE.MeshLambertMaterial();
  private tiles?: THREE.InstancedMesh;
  private grid?: ReturnType<typeof gridLines>;
  private dark = true;
  private pulseAt = -1e9;
  private blades?: THREE.InstancedMesh;
  private bladeShape = bladeGeometry();
  private wind = windMaterial();
  private perCell = 24;
  private plants?: THREE.InstancedMesh;
  private raycaster = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private board = new Board(1, 1, species.length);
  private bornAt = new Float32Array(1);
  private diedAt = new Float32Array(1);
  private wilt = new THREE.Color(palette.wilt);
  private frame = 0;
  private last = 0;
  private acc = 0;
  private width = 0;
  private height = 0;
  private generation = 0;
  private history: number[] = [];
  private stalled = 0;
  private settings: Settings;
  private running = true;
  private reduced = false;
  /** With reduced motion nothing moves between changes, so frames are drawn only when needed. */
  private dirty = true;

  constructor(
    private canvas: HTMLCanvasElement,
    settings: Settings,
    private opts: Options,
  ) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.02;
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.setTheme(true);
    this.loop = this.loop.bind(this);
    this.frame = requestAnimationFrame(this.loop);
  }

  setTheme(dark: boolean) {
    this.dirty = true;
    this.dark = dark;
    this.tintGrid();
    const l = dark ? palette.light.dark : palette.light.light;
    this.hemi.color.setHex(l.sky);
    this.hemi.groundColor.setHex(l.ground);
    this.hemi.intensity = l.hemiI;
    this.sun.color.setHex(l.sun);
    this.sun.intensity = l.sunI;
    this.scene.background = new THREE.Color(l.ground);
  }

  private tintGrid() {
    if (!this.grid) return;
    const g = this.dark ? palette.grid.dark : palette.grid.light;
    this.grid.uniforms.uColor.value.setHex(g.color);
    this.grid.uniforms.uStrength.value = g.strength;
    this.dirty = true;
  }

  setSettings(s: Settings) {
    const resized = s.cellSize !== this.settings.cellSize;
    this.settings = s;
    if (resized) this.resize(this.width, this.height);
  }

  setRunning(on: boolean) {
    this.running = on;
    this.acc = 0;
  }

  resize(width: number, height: number) {
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    // The board matches the screen exactly, so a pattern leaving one edge
    // reappears on the opposite edge (the rules wrap around).
    const cols = Math.max(4, Math.round(width / this.settings.cellSize));
    const rows = Math.max(4, Math.round(height / (width / cols)));
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, cols * rows > 2500 ? 1.5 : 2),
    );
    this.renderer.setSize(width, height, false);
    const cam = this.camera;
    // Seen at the tilt, a ground depth of rows × DEPTH spans exactly `rows` units on screen.
    Object.assign(cam, {
      left: -cols / 2,
      right: cols / 2,
      top: rows / 2,
      bottom: -rows / 2,
      near: 0.1,
      far: 400,
    });
    const target = new THREE.Vector3(0, 0, 0);
    cam.position
      .copy(target)
      .add(
        new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT)).multiplyScalar(
          100,
        ),
      );
    cam.lookAt(target);
    cam.updateProjectionMatrix();
    this.dirty = true;
    if (cols !== this.board.cols || rows !== this.board.rows)
      this.rebuild(cols, rows);
  }

  private rebuild(cols: number, rows: number) {
    const old = this.board;
    const fresh = old.cols === 1;
    this.board = new Board(cols, rows, species.length);
    this.bornAt = new Float32Array(cols * rows).fill(-1e9);
    this.diedAt = new Float32Array(cols * rows).fill(-1e9);
    if (!fresh)
      for (let r = 0; r < Math.min(rows, old.rows); r++)
        for (let c = 0; c < Math.min(cols, old.cols); c++) {
          this.board.alive[r * cols + c] = old.alive[r * old.cols + c];
          this.board.kind[r * cols + c] = old.kind[r * old.cols + c];
        }
    for (const m of [this.tiles, this.blades, this.plants]) {
      if (!m) continue;
      this.scene.remove(m);
      m.dispose();
    }
    const n = cols * rows;
    this.tiles = this.instanced(n, false, true);
    // Keep the lawn dense on phones without overloading very large screens.
    this.perCell = Math.max(10, Math.min(48, Math.round(36000 / n)));
    this.blades = new THREE.InstancedMesh(
      this.bladeShape,
      this.wind.material,
      n * this.perCell,
    );
    this.blades.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(n * this.perCell * 3),
      3,
    );
    this.blades.receiveShadow = true;
    this.blades.frustumCulled = false;
    this.scene.add(this.blades);
    this.plants = this.instanced(
      Math.min(n * Math.min(maxVoxels, BUDGET), 400_000),
      true,
      true,
    );
    this.layoutGrass();
    if (this.grid) {
      this.scene.remove(this.grid.mesh);
      this.grid.mesh.geometry.dispose();
      this.grid.mesh.material.dispose();
      this.grid.field.dispose();
    }
    this.grid = gridLines(cols, rows, DEPTH, 0.36, TILT);
    this.tintGrid();
    this.scene.add(this.grid.mesh);
    const reach = Math.max(cols, rows) * 0.75 + 4;
    Object.assign(this.sun.shadow.camera, {
      left: -reach,
      right: reach,
      top: reach,
      bottom: -reach,
      near: 1,
      far: reach * 4,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.position.set(-0.45, 1, 0.55).multiplyScalar(reach * 1.5);
    const size = matchMedia("(pointer: coarse)").matches ? 1024 : 2048;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    if (fresh) this.randomize();
    else this.report();
  }

  private instanced(count: number, cast: boolean, receive: boolean) {
    const m = new THREE.InstancedMesh(this.box, this.material, count);
    m.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(count * 3),
      3,
    );
    m.castShadow = cast;
    m.receiveShadow = receive;
    m.frustumCulled = false;
    this.scene.add(m);
    return m;
  }

  private center(i: number): [number, number] {
    const { cols, rows } = this.board;
    return [
      (i % cols) - cols / 2 + 0.5,
      (Math.floor(i / cols) - rows / 2 + 0.5) * DEPTH,
    ];
  }

  private layoutGrass() {
    const tiles = this.tiles!;
    const blades = this.blades!;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const n = this.board.cols * this.board.rows;
    for (let i = 0; i < n; i++) {
      const [x, z] = this.center(i);
      m.makeScale(0.985, 0.24, DEPTH - 0.015).setPosition(x, -0.12, z);
      tiles.setMatrixAt(i, m);
      c.setHex(
        palette.grass[Math.floor(hash(i, 1) * palette.grass.length)],
      ).multiplyScalar(0.94 + hash(i, 2) * 0.12);
      tiles.setColorAt(i, c);
      for (let b = 0; b < this.perCell; b++) {
        const k = i * this.perCell + b;
        const h = 0.24 + hash(k, 31) * 0.2;
        const lean = (hash(k, 32) - 0.5) * 0.5;
        m.makeRotationY(hash(k, 33) * Math.PI * 2)
          .multiply(new THREE.Matrix4().makeRotationX(lean))
          .scale(new THREE.Vector3(1, h, 1))
          .setPosition(
            x + (hash(k, 34) - 0.5),
            0,
            z + (hash(k, 35) - 0.5) * DEPTH,
          );
        blades.setMatrixAt(k, m);
        c.setHex(
          palette.blade[Math.floor(hash(k, 36) * palette.blade.length)],
        ).multiplyScalar(0.9 + hash(k, 37) * 0.2);
        blades.setColorAt(k, c);
      }
    }
    for (const mesh of [tiles, blades]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  randomize() {
    this.board.randomize(this.settings.density / 100);
    const now = performance.now();
    // Sprout in a gentle wave instead of all at once.
    for (let i = 0; i < this.bornAt.length; i++) {
      this.bornAt[i] = now + (this.reduced ? 0 : hash(i, now) * 900);
      this.diedAt[i] = -1e9;
    }
    this.generation = 0;
    this.history = [];
    this.report();
  }

  clear() {
    const now = performance.now();
    this.board.alive.forEach((a, i) => a && (this.diedAt[i] = now));
    this.board.alive.fill(0);
    this.generation = 0;
    this.report();
  }

  step() {
    const now = performance.now();
    const { born, died } = this.board.step();
    for (const i of born) {
      this.bornAt[i] = now;
      this.diedAt[i] = -1e9;
    }
    for (const i of died) this.diedAt[i] = now;
    this.generation++;
    if (this.settings.reseed) this.keepGrowing(now);
    this.report();
  }

  private keepGrowing(now: number) {
    const sig = this.board.signature();
    const pop = this.board.population();
    const sparse = pop < this.board.alive.length * 0.06;
    this.stalled = this.history.includes(sig) || sparse ? this.stalled + 1 : 0;
    this.history = [sig, ...this.history].slice(0, 6);
    if (this.stalled < 3) return;
    const before = this.board.alive.slice();
    this.board.sprinkle(Math.max(2, Math.round(this.board.alive.length / 160)));
    this.board.alive.forEach((a, i) => {
      if (a && !before[i]) {
        this.bornAt[i] = now;
        this.diedAt[i] = -1e9;
      }
    });
    this.stalled = 0;
  }

  /** Sends a glow rippling out from the cells of a finished stroke. */
  pulse(cells: Iterable<number>) {
    if (!this.grid || this.reduced) return;
    this.grid.pulse(distanceField(this.board.cols, this.board.rows, cells));
    this.pulseAt = performance.now();
  }

  /** Returns the cell under a screen point, or -1. */
  cellAt(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(
      this.ground,
      new THREE.Vector3(),
    );
    if (!hit) return -1;
    const { cols, rows } = this.board;
    const c = Math.floor(hit.x + cols / 2);
    const r = Math.floor(hit.z / DEPTH + rows / 2);
    return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c;
  }

  isAlive(i: number) {
    return this.board.alive[i] === 1;
  }

  /** Plants or removes one cell by hand. New plants copy a neighbouring species. */
  paint(i: number, alive: boolean) {
    if (i < 0 || this.isAlive(i) === alive) return;
    const now = performance.now();
    const b = this.board;
    if (alive) {
      const c = i % b.cols;
      const r = Math.floor(i / b.cols);
      let kind = Math.floor(Math.random() * species.length);
      for (let d = 0; d < 8; d++) {
        const j = b.index(
          c + [-1, 0, 1, -1, 1, -1, 0, 1][d],
          r + [-1, -1, -1, 0, 0, 1, 1, 1][d],
        );
        if (b.alive[j]) kind = b.kind[j];
      }
      b.alive[i] = 1;
      b.kind[i] = kind;
      this.bornAt[i] = now;
      this.diedAt[i] = -1e9;
    } else {
      b.alive[i] = 0;
      this.diedAt[i] = now;
    }
    this.report();
  }

  private report() {
    this.dirty = true;
    this.opts.onStats({
      generation: this.generation,
      population: this.board.population(),
    });
  }

  private loop(now: number) {
    this.frame = requestAnimationFrame(this.loop);
    const dt = Math.min(now - (this.last || now), 250);
    this.last = now;
    const interval = 1000 / this.settings.speed;
    if (this.running) {
      this.acc += dt;
      if (this.acc >= interval) {
        this.acc %= interval;
        this.step();
      }
    }
    this.wind.uniforms.uTime.value = now / 1000;
    if (this.grid) {
      this.grid.uniforms.uPulseAge.value = (now - this.pulseAt) / 1000;
      this.grid.uniforms.uMotion.value = this.reduced ? 0 : 1;
    }
    this.wind.uniforms.uAmp.value = this.reduced ? 0 : 1;
    if (this.reduced && !this.dirty) return;
    this.dirty = false;
    // Growth is long enough to watch; it keeps going across generations.
    const grow = Math.min(1600, Math.max(700, interval * 3));
    const wilt = Math.min(1700, Math.max(800, interval * 3));
    this.drawPlants(now, grow, wilt);
    this.renderer.render(this.scene, this.camera);
  }

  private drawPlants(now: number, growDur: number, dieDur: number) {
    const mesh = this.plants;
    if (!mesh) return;
    const mat = mesh.instanceMatrix.array as Float32Array;
    const col = mesh.instanceColor!.array as Float32Array;
    const cap = mat.length / 16;
    const { alive, kind } = this.board;
    const t = now / 1000;
    const sway = this.reduced ? 0 : 1;
    const w = this.wilt;
    let n = 0;
    for (let i = 0; i < alive.length && n < cap; i++) {
      let grow = 1;
      let die = 0;
      if (alive[i])
        grow = this.reduced ? 1 : clamp01((now - this.bornAt[i]) / growDur);
      else {
        const q = (now - this.diedAt[i]) / dieDur;
        if (q < 0 || q >= 1 || this.reduced) continue;
        die = q;
      }
      if (grow <= 0) continue;
      const k = kind[i];
      const vox = species[k].voxels;
      const rgb = voxelRGB[k];
      const top = voxelTop[k];
      const [cx, cz] = this.center(i);
      const rot = Math.floor(hash(i, 7) * 4);
      const shade = 0.9 + hash(i, 8) * 0.2;
      const phase = hash(i, 9) * 6.28;
      // Same rolling gusts as the grass shader, so flowers lean with the lawn.
      const gust = Math.sin(cx * 0.45 + cz * 0.3 - t * 1.4) * 0.5 + 0.5;
      const lean = (gust * gust * 1.2 + 0.25) * 0.005 * sway;
      const sx = lean + Math.sin(t * 2.1 + phase) * 0.001 * sway;
      const sz = lean * 0.45;
      // Emerging: the whole plant rises out of the soil while its stem stretches.
      const rise = ease(clamp01(grow / 0.55));
      const lift = -(1 - rise) * top * U * 0.7;
      const stretch = 0.35 + 0.65 * ease(clamp01(grow / 0.7));
      // Dying: the stem droops toward a per-plant direction as it wilts.
      const bendA = hash(i, 11) * Math.PI * 2;
      const droop = ease(clamp01(die / 0.55));
      const sink = ease(clamp01((die - 0.62) / 0.38));
      for (let v = 0; v < vox.length && n < cap; v++) {
        const [vx, vy, vz] = vox[v];
        const h = vy / top;
        let s: number;
        let drop = 0;
        let fade = 0;
        let spread = 1;
        let ox = 0;
        let oz = 0;
        if (die > 0) {
          // Wilt: browns from the top down while the stem bends over.
          fade = clamp01((die - (1 - h) * 0.25) / 0.45);
          const bend = droop * h * h * top * U * 0.55;
          ox = Math.cos(bendA) * bend;
          oz = Math.sin(bendA) * bend;
          drop = droop * h * h * top * U * 0.35;
          s = 1;
          // Outer bloom voxels come loose and flutter down to the grass.
          if (h > 0.5 && Math.abs(vx) + Math.abs(vz) >= 2) {
            const r = hash(i * 131 + v, 5);
            const fall = clamp01((die - 0.2 - r * 0.25) / 0.45);
            const a = r * Math.PI * 2;
            ox += Math.cos(a) * fall * U * 3;
            oz += Math.sin(a) * fall * U * 3;
            drop += fall * fall * (vy + 0.5) * U;
            s = 1 - 0.35 * fall;
          }
          // Finally everything shrinks away into the soil.
          s *= 1 - sink;
          drop += sink * U * 2;
        } else {
          // Grow: voxels fill in from the ground up, leaves unfold first,
          // then the bloom opens outward from its centre.
          s = ease(clamp01((grow - h * 0.45) / 0.35));
          spread = 0.2 + 0.8 * ease(clamp01((grow - 0.2 - h * 0.4) / 0.4));
        }
        if (s <= 0.01) continue;
        let x = vx;
        let z = vz;
        if (rot === 1) [x, z] = [-vz, vx];
        else if (rot === 2) [x, z] = [-vx, -vz];
        else if (rot === 3) [x, z] = [vz, -vx];
        const size = U * s;
        const o = n * 16;
        mat.fill(0, o, o + 16);
        mat[o] = size;
        mat[o + 5] = size;
        mat[o + 10] = size;
        const y =
          (vy * (die > 0 ? 1 : stretch) + 0.5) * U -
          drop +
          (die > 0 ? 0 : lift);
        if (y < -U) continue; // Still below the soil.
        mat[o + 12] = cx + x * U * spread + sx * vy + ox;
        mat[o + 13] = y;
        mat[o + 14] = cz + z * U * spread + sz * vy + oz;
        mat[o + 15] = 1;
        const jitter = shade * (0.94 + hash(i * 97 + v, 3) * 0.12);
        const c = n * 3;
        const r0 = rgb[v * 3] * jitter;
        const g0 = rgb[v * 3 + 1] * jitter;
        const b0 = rgb[v * 3 + 2] * jitter;
        col[c] = r0 + (w.r - r0) * fade;
        col[c + 1] = g0 + (w.g - g0) * fade;
        col[c + 2] = b0 + (w.b - b0) * fade;
        n++;
      }
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    for (const m of [this.tiles, this.blades, this.plants]) m?.dispose();
    this.box.dispose();
    this.grid?.mesh.geometry.dispose();
    this.grid?.mesh.material.dispose();
    this.grid?.field.dispose();
    this.bladeShape.dispose();
    this.wind.material.dispose();
    this.material.dispose();
    this.renderer.dispose();
  }
}
