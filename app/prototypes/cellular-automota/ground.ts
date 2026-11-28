import * as THREE from "three";
import { pixelGround as P } from "./data";

/** Pixels per plot side in the ground texture. */
const PX = 16;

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
const at = (r: () => number, lo: number, hi: number) =>
  lo + Math.floor(r() * (hi - lo + 1));

/**
 * Bare dirt: soft lumps (light top, shaded underside) and a few specks.
 * Some squares also get a stone, a weed or a twig, so no pattern repeats.
 */
function untilledTile(seed: number) {
  const r = rng(seed);
  const img = tile(P.dirt);
  for (let k = 0; k < 6; k++) {
    const x = at(r, 0, 14);
    const y = at(r, 0, 14);
    put(img, x, y, P.dirtLight);
    if (r() < 0.6) put(img, x + 1, y, P.dirtLight);
    put(img, x, y + 1, P.dirtDark);
    put(img, x + 1, y + 1, P.dirtDark);
  }
  for (let k = 0; k < 5; k++) put(img, at(r, 0, 15), at(r, 0, 15), P.dirtSpeck);
  const roll = r();
  if (roll < 0.16) {
    // A small round stone with a highlight and a soft outline.
    const x = at(r, 3, 10);
    const y = at(r, 3, 10);
    const w = r() < 0.5 ? 3 : 2;
    for (let dx = 0; dx < w; dx++) {
      put(img, x + dx, y - 1, P.pebbleShade);
      put(img, x + dx, y, dx === 0 ? P.pebbleLight : P.pebble);
      put(img, x + dx, y + 1, P.pebble);
      put(img, x + dx, y + 2, P.pebbleShade);
    }
    put(img, x - 1, y, P.pebbleShade);
    put(img, x - 1, y + 1, P.pebbleShade);
    put(img, x + w, y, P.pebbleShade);
    put(img, x + w, y + 1, P.pebbleShade);
    for (let dx = 0; dx < w; dx++) put(img, x + dx, y + 3, P.dirtDark);
  } else if (roll < 0.36) {
    // A leafy weed: blades fanning out from a dark base.
    const x = at(r, 4, 10);
    const y = at(r, 6, 11);
    const blades: [number, number, number][] = [
      [0, 0, P.tuftDark],
      [1, 0, P.tuftDark],
      [2, 0, P.tuftDark],
      [3, 0, P.tuftDark],
      [-1, -1, P.tuft],
      [0, -1, P.tuftLight],
      [1, -1, P.tuft],
      [2, -1, P.tuft],
      [3, -1, P.tuftLight],
      [4, -1, P.tuft],
      [1, -2, P.tuftLight],
      [2, -2, P.tuft],
      [-1, -2, P.tuftLight],
      [4, -2, P.tuftLight],
      [2, -3, P.tuftLight],
      [0, 1, P.dirtDark],
      [1, 1, P.dirtDark],
      [2, 1, P.dirtDark],
      [3, 1, P.dirtDark],
    ];
    for (const [dx, dy, c] of blades) put(img, x + dx, y + dy, c);
  } else if (roll < 0.44) {
    // A fallen twig.
    const x = at(r, 3, 9);
    const y = at(r, 4, 11);
    for (let k = 0; k < 4; k++) {
      put(img, x + k, y - (k >> 1), P.twig);
      put(img, x + k, y - (k >> 1) + 1, P.dirtDark);
    }
  } else if (roll < 0.62) {
    // A short tuft of grass.
    const x = at(r, 3, 11);
    const y = at(r, 4, 12);
    put(img, x, y, P.tuft);
    put(img, x + 1, y - 1, P.tuftLight);
    put(img, x + 2, y, P.tuft);
    put(img, x + 1, y, P.tuftDark);
    put(img, x, y + 1, P.dirtDark);
    put(img, x + 1, y + 1, P.dirtDark);
    put(img, x + 2, y + 1, P.dirtDark);
  }
  return img;
}

/** Hand-dug earth: loose clods (lit top, dark underside) over dark soil. */
function tilledTile(seed: number) {
  const r = rng(seed);
  const img = tile(P.soil);
  for (let y = 0; y < PX; y++)
    for (let x = 0; x < PX; x++) if (r() < 0.1) put(img, x, y, P.soilSpeck);
  for (let k = 0; k < 13; k++) {
    const x = at(r, 0, 14);
    const y = at(r, 0, 14);
    const w = r() < 0.5 ? 2 : 3;
    for (let dx = 0; dx < w; dx++) {
      put(img, x + dx, y, P.ridge);
      put(img, x + dx, y + 1, P.furrow);
    }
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
      this.ctx.putImageData(untilledTile(v * 2 + 1), x, y);
      return;
    }
    this.ctx.putImageData(tilledTile(v * 2 + 2), x, y);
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
