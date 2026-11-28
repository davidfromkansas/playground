import * as THREE from "three";
import { Board } from "./life";
import { buildFlowers, SPECIES_COUNT } from "./species";
import { flowerMaterials } from "./flower-material";
import { bladeGeometry, windMaterial } from "./grass";
import { gridLines } from "./grid-lines";
import { distanceField } from "./pulse-field";
import { scene as palette } from "./data";
import type { Settings, Stats } from "./types";

const TILT = (45 * Math.PI) / 180;
// Flower models are built at real-life proportions; this sizes them to fill a plot.
const FLOWER_SCALE = 1.7;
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
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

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
  /** Per-plot soil colours: light untilled ground and dark tilled earth. */
  private untilled = new Float32Array(0);
  private tilled = new Float32Array(0);
  private grid?: ReturnType<typeof gridLines>;
  private dark = true;
  private pulseAt = -1e9;
  private blades?: THREE.InstancedMesh;
  private bladeShape = bladeGeometry();
  private wind = windMaterial();
  private perCell = 24;
  private flowers = buildFlowers();
  private flowerMat = flowerMaterials(palette.wilt);
  private plants: THREE.InstancedMesh[] = [];
  private raycaster = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private board = new Board(1, 1, SPECIES_COUNT);
  private bornAt = new Float32Array(1);
  private diedAt = new Float32Array(1);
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
    this.board.allowed = [...settings.flowers].sort((x, y) => x - y);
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
    this.allowFlowers(s.flowers);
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

  /**
   * Limits which species can grow. Plants of a species that was just turned
   * off change into an allowed one (a neighbour's if possible) and regrow,
   * so the live pattern itself is untouched.
   */
  private allowFlowers(list: number[]) {
    const b = this.board;
    const allowed = [...list].sort((x, y) => x - y);
    if (allowed.join() === b.allowed.join()) return;
    b.allowed = allowed;
    const ok = new Set(allowed);
    const now = performance.now();
    for (let i = 0; i < b.alive.length; i++) {
      if (!b.alive[i] || ok.has(b.kind[i])) continue;
      b.kind[i] = this.neighbourKind(i, ok) ?? b.pick();
      this.bornAt[i] = now + (this.reduced ? 0 : hash(i, now) * 300);
    }
    this.dirty = true;
  }

  /** Species of an allowed live neighbour, if any. */
  private neighbourKind(i: number, ok?: Set<number>) {
    const b = this.board;
    const c = i % b.cols;
    const r = Math.floor(i / b.cols);
    for (let d = 0; d < 8; d++) {
      const j = b.index(
        c + [-1, 0, 1, -1, 1, -1, 0, 1][d],
        r + [-1, -1, -1, 0, 0, 1, 1, 1][d],
      );
      if (b.alive[j] && (!ok || ok.has(b.kind[j]))) return b.kind[j];
    }
    return undefined;
  }

  private rebuild(cols: number, rows: number) {
    const old = this.board;
    const fresh = old.cols === 1;
    this.board = new Board(cols, rows, SPECIES_COUNT);
    this.board.allowed = old.allowed;
    this.bornAt = new Float32Array(cols * rows).fill(-1e9);
    this.diedAt = new Float32Array(cols * rows).fill(-1e9);
    if (!fresh)
      for (let r = 0; r < Math.min(rows, old.rows); r++)
        for (let c = 0; c < Math.min(cols, old.cols); c++) {
          this.board.alive[r * cols + c] = old.alive[r * old.cols + c];
          this.board.kind[r * cols + c] = old.kind[r * old.cols + c];
        }
    for (const m of [this.tiles, this.blades, ...this.plants]) {
      if (!m) continue;
      this.scene.remove(m);
      m.dispose();
    }
    for (const m of this.plants) {
      (m.material as THREE.Material).dispose();
      m.customDepthMaterial?.dispose();
    }
    const n = cols * rows;
    this.tiles = this.instanced(n, false, true);
    // A few tiny sprouts per plot, so bare soil shows and flowers stand out.
    this.perCell = Math.max(3, Math.min(6, Math.round(4000 / n)));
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
    // One instanced mesh per species, each able to hold every cell.
    this.plants = this.flowers.map((f) => {
      const { material, depth } = this.flowerMat.make(f.top);
      const m = new THREE.InstancedMesh(f.geometry, material, n);
      m.geometry.setAttribute(
        "aAnim",
        new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4),
      );
      m.customDepthMaterial = depth;
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      this.scene.add(m);
      return m;
    });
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
    this.untilled = new Float32Array(n * 3);
    this.tilled = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const [x, z] = this.center(i);
      m.makeScale(0.985, 0.24, DEPTH - 0.015).setPosition(x, -0.12, z);
      tiles.setMatrixAt(i, m);
      const shade = 0.94 + hash(i, 2) * 0.12;
      const pick = (list: readonly number[]) =>
        list[Math.floor(hash(i, 1) * list.length)];
      c.setHex(pick(palette.tilled)).multiplyScalar(shade);
      c.toArray(this.tilled, i * 3);
      c.setHex(pick(palette.untilled)).multiplyScalar(shade);
      c.toArray(this.untilled, i * 3);
      tiles.setColorAt(i, c);
      for (let b = 0; b < this.perCell; b++) {
        const k = i * this.perCell + b;
        const h = 0.06 + hash(k, 31) * 0.06;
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
      const near = this.neighbourKind(i);
      const kind =
        near !== undefined && b.allowed.includes(near) ? near : b.pick();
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
    this.flowerMat.uniforms.uTime.value = now / 1000;
    this.flowerMat.uniforms.uAmp.value = this.reduced ? 0 : 1;
    if (this.reduced && !this.dirty) return;
    this.dirty = false;
    // Growth is long enough to watch; it keeps going across generations.
    const grow = Math.min(1600, Math.max(700, interval * 3));
    const wilt = Math.min(1700, Math.max(800, interval * 3));
    this.drawPlants(now, grow, wilt);
    this.renderer.render(this.scene, this.camera);
  }

  private drawPlants(now: number, growDur: number, dieDur: number) {
    const meshes = this.plants;
    if (!meshes.length) return;
    const counts = new Array(meshes.length).fill(0);
    const { alive, kind } = this.board;
    const soil = this.tiles?.instanceColor?.array as Float32Array | undefined;
    for (let i = 0; i < alive.length; i++) {
      // Like a farm plot: soil darkens as it is tilled for a new flower and
      // fades back to light, untilled ground after the flower is gone.
      if (soil && this.tilled.length) {
        const t = alive[i]
          ? this.reduced
            ? 1
            : clamp01((now - this.bornAt[i]) / 250)
          : this.reduced
            ? 0
            : 1 - clamp01((now - this.diedAt[i] - dieDur * 0.6) / 600);
        for (let ch = 0; ch < 3; ch++) {
          const u = this.untilled[i * 3 + ch];
          soil[i * 3 + ch] = u + (this.tilled[i * 3 + ch] - u) * t;
        }
      }
      let grow = 1;
      let die = 0;
      if (alive[i])
        grow = this.reduced ? 1 : clamp01((now - this.bornAt[i]) / growDur);
      else {
        const q = (now - this.diedAt[i]) / dieDur;
        if (q < 0 || q >= 1 || this.reduced) continue;
        die = Math.max(q, 0.0001);
      }
      if (grow <= 0) continue;
      const k = kind[i];
      const mesh = meshes[k];
      const n = counts[k]++;
      const [cx, cz] = this.center(i);
      // Flowers face roughly toward the viewer, each turned a little differently.
      const turn = (hash(i, 7) - 0.5) * 1.3;
      const size = FLOWER_SCALE * (0.92 + hash(i, 8) * 0.16);
      const c = Math.cos(turn) * size;
      const s = Math.sin(turn) * size;
      const mat = mesh.instanceMatrix.array as Float32Array;
      const o = n * 16;
      mat[o] = c;
      mat[o + 1] = 0;
      mat[o + 2] = -s;
      mat[o + 3] = 0;
      mat[o + 4] = 0;
      mat[o + 5] = size;
      mat[o + 6] = 0;
      mat[o + 7] = 0;
      mat[o + 8] = s;
      mat[o + 9] = 0;
      mat[o + 10] = c;
      mat[o + 11] = 0;
      mat[o + 12] = cx;
      mat[o + 13] = 0;
      mat[o + 14] = cz;
      mat[o + 15] = 1;
      const anim = mesh.geometry.getAttribute("aAnim").array as Float32Array;
      anim[n * 4] = grow;
      anim[n * 4 + 1] = die;
      anim[n * 4 + 2] = hash(i, 11) * Math.PI * 2;
      anim[n * 4 + 3] = hash(i, 9);
    }
    if (this.tiles?.instanceColor) this.tiles.instanceColor.needsUpdate = true;
    meshes.forEach((m, k) => {
      m.count = counts[k];
      m.instanceMatrix.needsUpdate = true;
      m.geometry.getAttribute("aAnim").needsUpdate = true;
    });
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    for (const m of [this.tiles, this.blades]) m?.dispose();
    for (const m of this.plants) {
      (m.material as THREE.Material).dispose();
      m.customDepthMaterial?.dispose();
    }
    for (const f of this.flowers) f.geometry.dispose();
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
