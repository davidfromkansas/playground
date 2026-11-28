import * as THREE from "three";
import { pixelGround as P } from "./data";

/** Pixels per plot side in the ground texture. */
const PX = 16;
const UNTILLED_VARIANTS = 8;
const TILLED_VARIANTS = 3;

type RGB = [number, number, number];
const rgb = (hex: number): RGB => [
  (hex >> 16) & 255,
  (hex >> 8) & 255,
  hex & 255,
];

/** Small seeded generator so the ground looks the same on every load. */
function rng(seed: number) {
  let s = seed * 2654435761;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A blank PX × PX tile filled with one colour. */
function tile(fill: number) {
  const img = new ImageData(PX, PX);
  const c = rgb(fill);
  for (let i = 0; i < PX * PX; i++) img.data.set([...c, 255], i * 4);
  return img;
}
function put(img: ImageData, x: number, y: number, hex: number) {
  if (x < 0 || y < 0 || x >= PX || y >= PX) return;
  img.data.set([...rgb(hex), 255], (y * PX + x) * 4);
}

/** Bare dirt: warm speckles, the odd pebble, and in some tiles a grass tuft. */
function untilledTile(v: number) {
  const r = rng(101 + v);
  const img = tile(P.dirt);
  for (let y = 0; y < PX; y++)
    for (let x = 0; x < PX; x++) {
      const n = r();
      if (n < 0.1) put(img, x, y, P.dirtLight);
      else if (n < 0.2) put(img, x, y, P.dirtDark);
      else if (n < 0.23) put(img, x, y, P.dirtSpeck);
    }
  // One or two pebbles: light top-left pixel, shaded underside.
  for (let k = 0; k < v % 3; k++) {
    const x = 2 + Math.floor(r() * 11);
    const y = 2 + Math.floor(r() * 11);
    put(img, x, y, P.pebbleLight);
    put(img, x + 1, y, P.pebble);
    put(img, x, y + 1, P.pebble);
    put(img, x + 1, y + 1, P.pebbleShade);
  }
  if (v % 4 !== 3 && r() < 0.6) {
    // A tiny tuft of grass.
    const x = 3 + Math.floor(r() * 8);
    const y = 4 + Math.floor(r() * 8);
    const blades: [number, number, number][] = [
      [0, 2, P.tuftDark],
      [1, 1, P.tuft],
      [1, 2, P.tuftDark],
      [2, 0, P.tuftLight],
      [2, 1, P.tuft],
      [2, 2, P.tuftDark],
      [3, 1, P.tuft],
      [3, 2, P.tuftDark],
      [4, 2, P.tuftDark],
      [4, 1, P.tuftLight],
    ];
    for (const [dx, dy, c] of blades) put(img, x + dx, y + dy, c);
  }
  return img;
}

/** Tilled earth: rows of furrows (dark groove, light ridge) with crumbs. */
function tilledTile(v: number) {
  const r = rng(201 + v);
  const img = tile(P.soil);
  for (let y = 0; y < PX; y++)
    for (let x = 0; x < PX; x++) {
      const row = (y + v) % 4;
      const n = r();
      if (row === 0) put(img, x, y, n < 0.6 ? P.furrow : P.soilSpeck);
      else if (row === 1) put(img, x, y, n < 0.45 ? P.ridge : P.soil);
      else if (n < 0.16) put(img, x, y, P.soilSpeck);
      else if (n < 0.22) put(img, x, y, P.ridge);
    }
  return img;
}

/**
 * Pixel-art ground on one flat plane: light untilled dirt everywhere, dark
 * tilled soil under flowers. Touching tilled plots merge into one bed (the
 * dark rim is only drawn on sides facing bare dirt).
 */
export class PixelGround {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
  private canvas = document.createElement("canvas");
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private state: Uint8Array;
  private bare = Array.from({ length: UNTILLED_VARIANTS }, (_, v) =>
    untilledTile(v),
  );
  private dug = Array.from({ length: TILLED_VARIANTS }, (_, v) =>
    tilledTile(v),
  );

  constructor(
    private cols: number,
    private rows: number,
    depth: number,
    private variant: (i: number) => number,
  ) {
    this.canvas.width = cols * PX;
    this.canvas.height = rows * PX;
    this.ctx = this.canvas.getContext("2d")!;
    this.state = new Uint8Array(cols * rows);
    for (let i = 0; i < cols * rows; i++) this.draw(i);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(cols, rows * depth);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.MeshLambertMaterial({ map: this.texture }),
    );
    this.mesh.receiveShadow = true;
  }

  private at(c: number, r: number) {
    const { cols, rows } = this;
    return this.state[((r + rows) % rows) * cols + ((c + cols) % cols)];
  }

  private draw(i: number) {
    const c = i % this.cols;
    const r = Math.floor(i / this.cols);
    const x = c * PX;
    const y = r * PX;
    const v = this.variant(i);
    if (!this.state[i]) {
      this.ctx.putImageData(this.bare[v % UNTILLED_VARIANTS], x, y);
      return;
    }
    this.ctx.putImageData(this.dug[v % TILLED_VARIANTS], x, y);
    // Dark rim where the bed meets bare dirt; a soft shadow under the top edge.
    const ctx = this.ctx;
    ctx.fillStyle = "#" + P.rim.toString(16).padStart(6, "0");
    const up = !this.at(c, r - 1);
    const down = !this.at(c, r + 1);
    const left = !this.at(c - 1, r);
    const right = !this.at(c + 1, r);
    if (up) ctx.fillRect(x, y, PX, 1);
    if (down) ctx.fillRect(x, y + PX - 1, PX, 1);
    if (left) ctx.fillRect(x, y, 1, PX);
    if (right) ctx.fillRect(x + PX - 1, y, 1, PX);
    if (up) {
      ctx.fillStyle = "#" + P.furrow.toString(16).padStart(6, "0");
      ctx.fillRect(
        x + (left ? 1 : 0),
        y + 1,
        PX - (left ? 1 : 0) - (right ? 1 : 0),
        1,
      );
    }
    // Rounded outer corners.
    ctx.fillStyle = "#" + P.rim.toString(16).padStart(6, "0");
    if (up && left) ctx.fillRect(x + 1, y + 1, 1, 1);
    if (up && right) ctx.fillRect(x + PX - 2, y + 1, 1, 1);
    if (down && left) ctx.fillRect(x + 1, y + PX - 2, 1, 1);
    if (down && right) ctx.fillRect(x + PX - 2, y + PX - 2, 1, 1);
  }

  /** Sets which plots are tilled, redrawing only what changed (and its neighbours). */
  update(want: Uint8Array) {
    const redraw = new Set<number>();
    const { cols, rows } = this;
    for (let i = 0; i < want.length; i++) {
      if (want[i] === this.state[i]) continue;
      this.state[i] = want[i];
      const c = i % cols;
      const r = Math.floor(i / cols);
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++)
          redraw.add(
            ((r + dr + rows) % rows) * cols + ((c + dc + cols) % cols),
          );
    }
    if (!redraw.size) return false;
    for (const i of redraw) this.draw(i);
    this.texture.needsUpdate = true;
    return true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
