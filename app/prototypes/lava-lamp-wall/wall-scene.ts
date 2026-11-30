import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CAPTURE_H,
  CAPTURE_W,
  COLS,
  glassRadius,
  lampColors,
  LAMPS,
  MAX_BLOBS,
  ROWS,
  scene as palette,
} from "./data";
import { haloMaterial, lampMaterial } from "./lamp-material";
import { LavaSim } from "./lava-sim";
import type { Frame, Settings } from "./types";

const SPACING = 0.62;
const ROW_H = 1.95;
const BASE_H = 0.42;
const WALL_W = COLS * SPACING;
const WALL_H = ROWS * ROW_H;
const FOV = 35;

const shelfY = (row: number) => (row - (ROWS - 1) / 2) * ROW_H - 0.8;

function lathe(points: [number, number][], segments = 32) {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
}

/** The 3D lobby wall: shelves, ~100 lamps, a "lobby camera" for photos. */
export class WallScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 4 / 3, 0.1, 100);
  /** Fixed camera that takes the photos, like the one in the lobby. */
  private lobbyCam = new THREE.PerspectiveCamera(FOV, CAPTURE_W / CAPTURE_H, 0.1, 100);
  private target = new THREE.WebGLRenderTarget(CAPTURE_W, CAPTURE_H, {
    colorSpace: THREE.SRGBColorSpace,
  });
  private controls: OrbitControls;
  private sim: LavaSim;
  private blobTex: THREE.DataTexture;
  private lampMat: THREE.ShaderMaterial;
  private haloMat = haloMaterial();
  private wallMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  private shelfMat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
  private metalMat = new THREE.MeshStandardMaterial({ metalness: 0.85, roughness: 0.35 });
  private disposables: { dispose(): void }[] = [];
  private lampCenters: THREE.Vector3[] = [];
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private settings: Settings;
  private frameId = 0;
  private last = 0;
  private time = 0;
  private reduced: boolean;
  private lastStir = new THREE.Vector2(NaN, NaN);

  constructor(
    private canvas: HTMLCanvasElement,
    settings: Settings,
    seed: number,
    dark: boolean,
  ) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    this.sim = new LavaSim(seed);
    this.sim.blobs = settings.blobs;
    // Let the wax settle into a natural mid-flow state before the first frame.
    for (let i = 0; i < 400; i++) this.sim.step(0.05, settings.heat, i * 0.05);
    this.blobTex = new THREE.DataTexture(
      this.sim.texture,
      MAX_BLOBS,
      LAMPS,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    this.blobTex.needsUpdate = true;
    this.lampMat = lampMaterial(this.blobTex);

    this.build(seed);
    this.setTheme(dark);

    const fit = this.fitDistance(4 / 3);
    this.lobbyCam.position.set(0, 0.2, fit);
    this.lobbyCam.lookAt(0, 0, 0);
    this.camera.position.set(2.2, 0.6, fit * 0.98);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = !this.reduced;
    this.controls.minAzimuthAngle = -0.7;
    this.controls.maxAzimuthAngle = 0.7;
    this.controls.minPolarAngle = 1.15;
    this.controls.maxPolarAngle = 1.95;
    this.controls.minDistance = 3.5;
    this.controls.addEventListener("change", () => this.requestRender());

    this.disposables.push(this.target, this.blobTex, this.lampMat, this.haloMat);
    this.disposables.push(this.wallMat, this.shelfMat, this.metalMat);
    this.start();
  }

  private build(seed: number) {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(4, 8, 10);
    s.add(key);

    const wall = new THREE.Mesh(new THREE.PlaneGeometry(WALL_W + 8, WALL_H + 8), this.wallMat);
    wall.position.z = -0.45;
    s.add(wall);

    const shelfGeo = new THREE.BoxGeometry(WALL_W + 0.4, 0.07, 0.7);
    const shelves = new THREE.InstancedMesh(shelfGeo, this.shelfMat, ROWS);
    const m = new THREE.Matrix4();
    for (let r = 0; r < ROWS; r++) {
      shelves.setMatrixAt(r, m.makeTranslation(0, shelfY(r) - 0.035, -0.05));
    }
    s.add(shelves);

    const glassPts: [number, number][] = [];
    for (let i = 0; i <= 28; i++) glassPts.push([glassRadius(i / 28), i / 28]);
    const glassGeo = lathe(glassPts, 36);
    const baseGeo = lathe([
      [0, -BASE_H],
      [0.22, -BASE_H],
      [0.22, -BASE_H + 0.03],
      [0.15, -0.04],
      [0.135, 0],
      [0, 0],
    ]);
    const capGeo = lathe([
      [0, 1],
      [glassRadius(1) + 0.012, 0.995],
      [0.055, 1.2],
      [0, 1.2],
    ]);
    const haloGeo = new THREE.PlaneGeometry(1.1, 2.0);
    this.disposables.push(shelfGeo, glassGeo, baseGeo, capGeo, haloGeo, wall.geometry);

    const glass = new THREE.InstancedMesh(glassGeo, this.lampMat, LAMPS);
    const bases = new THREE.InstancedMesh(baseGeo, this.metalMat, LAMPS);
    const caps = new THREE.InstancedMesh(capGeo, this.metalMat, LAMPS);
    const halos = new THREE.InstancedMesh(haloGeo, this.haloMat, LAMPS);
    const lampIdx = new Float32Array(LAMPS);
    const wax = new Float32Array(LAMPS * 3);
    const liquid = new Float32Array(LAMPS * 3);
    const c = new THREE.Color();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const halo = new THREE.Matrix4();
    let h = seed >>> 0;
    const rand = () => ((h = (Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
    for (let i = 0; i < LAMPS; i++) {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const x = (col - (COLS - 1) / 2) * SPACING + (rand() - 0.5) * 0.05;
      const y = shelfY(row) + BASE_H;
      const pos = new THREE.Vector3(x, y, (rand() - 0.5) * 0.06);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);
      m.compose(pos, q, one);
      glass.setMatrixAt(i, m);
      bases.setMatrixAt(i, m);
      caps.setMatrixAt(i, m);
      halos.setMatrixAt(i, halo.makeTranslation(x, y + 0.45, -0.43));
      this.lampCenters.push(new THREE.Vector3(x, y + 0.5, 0));
      const [w, l] = lampColors[Math.floor(rand() * lampColors.length)];
      lampIdx[i] = i;
      c.setHex(w).toArray(wax, i * 3);
      c.setHex(l).toArray(liquid, i * 3);
    }
    glassGeo.setAttribute("aLamp", new THREE.InstancedBufferAttribute(lampIdx, 1));
    glassGeo.setAttribute("aWax", new THREE.InstancedBufferAttribute(wax, 3));
    glassGeo.setAttribute("aLiquid", new THREE.InstancedBufferAttribute(liquid, 3));
    haloGeo.setAttribute("aWax", new THREE.InstancedBufferAttribute(wax, 3));
    halos.renderOrder = 1;
    glass.renderOrder = 2;
    // Instanced bounds default to one lamp; the wall is always in view.
    for (const mesh of [glass, bases, caps, halos]) mesh.frustumCulled = false;
    s.add(halos, bases, caps, glass);
  }

  private fitDistance(aspect: number) {
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 2;
    return Math.max((WALL_H + 0.6) / t, (WALL_W + 0.6) / (t * aspect));
  }

  setTheme(dark: boolean) {
    const p = dark ? palette.dark : palette.light;
    this.scene.background = new THREE.Color(p.room);
    this.wallMat.color.setHex(p.wall);
    this.shelfMat.color.setHex(p.shelf);
    this.metalMat.color.setHex(p.metal);
    this.requestRender();
  }

  setSettings(settings: Settings) {
    this.settings = settings;
    this.sim.blobs = settings.blobs;
    this.requestRender();
  }

  resize(width: number, height: number) {
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = this.fitDistance(this.camera.aspect) * 1.15;
    const d = this.camera.position.length();
    if (d > this.controls.maxDistance || d < this.controls.minDistance) {
      this.camera.position.setLength(this.fitDistance(this.camera.aspect));
    }
    this.controls.update();
    this.requestRender();
  }

  /** A pointer passing over the wall stirs the lamps it touches. */
  stir(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
    if (!hit) return;
    const moved = Number.isNaN(this.lastStir.x) ? 0 : this.lastStir.distanceTo(new THREE.Vector2(hit.x, hit.y));
    this.lastStir.set(hit.x, hit.y);
    const strength = Math.min(1.5, moved * 2);
    if (strength <= 0) return;
    this.lampCenters.forEach((p, i) => {
      const d = Math.hypot(p.x - hit.x, p.y - hit.y);
      if (d < 0.9) this.sim.stir(i, strength * (1 - d / 0.9));
    });
    if (this.reduced) this.advance(0.1);
  }

  /** Take a photo with the lobby camera. Returns raw RGBA pixels. */
  capture(): Frame {
    if (this.reduced) this.advance(0.6);
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.lobbyCam);
    const pixels = new Uint8Array(CAPTURE_W * CAPTURE_H * 4);
    this.renderer.readRenderTargetPixels(this.target, 0, 0, CAPTURE_W, CAPTURE_H, pixels);
    this.renderer.setRenderTarget(null);
    return { pixels, width: CAPTURE_W, height: CAPTURE_H };
  }

  private advance(dt: number) {
    const speed = 0.15 + this.settings.speed * 0.12;
    for (let t = 0; t < dt; t += 0.05) {
      this.time += 0.05 * speed;
      this.sim.step(0.05 * speed, this.settings.heat, this.time);
    }
    this.blobTex.needsUpdate = true;
    this.requestRender();
  }

  private needsRender = true;
  private requestRender() {
    this.needsRender = true;
    if (this.reduced && !this.frameId) {
      this.frameId = requestAnimationFrame(() => {
        this.frameId = 0;
        this.draw();
      });
    }
  }

  private draw() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.needsRender = false;
  }

  private start() {
    if (this.reduced) return this.requestRender();
    const loop = (now: number) => {
      this.frameId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
      this.last = now;
      const speed = 0.15 + this.settings.speed * 0.12;
      this.time += dt * speed;
      this.sim.step(dt * speed, this.settings.heat, this.time);
      this.blobTex.needsUpdate = true;
      this.draw();
    };
    this.frameId = requestAnimationFrame(loop);
  }

  dispose() {
    cancelAnimationFrame(this.frameId);
    this.controls.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
  }
}
