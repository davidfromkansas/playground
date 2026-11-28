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
/** Deterministic 0..1 value for a pixel. */
function hash2(a: number, b: number) {
  let h =
    Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^
    Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
/**
 * Edge roughness (1..3 px) along a bed edge: the same small, even raggedness
 * on every side, in two-pixel chunks like hand-dug soil.
 */
function wobble(t: number, line: number) {
  const h = hash2(t >> 1, line);
  return h < 0.42 ? 1 : h < 0.88 ? 2 : 3;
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
    const v = this.variant(i);
    const gx = c * PX;
    const gy = r * PX;
    const tilled = !!this.state[i];
    // For each side, is the neighbour different (an edge of a bed runs there)?
    const up = !!this.at(c, r - 1) !== tilled;
    const down = !!this.at(c, r + 1) !== tilled;
    const left = !!this.at(c - 1, r) !== tilled;
    const right = !!this.at(c + 1, r) !== tilled;
    const img = tilled ? tilledTile(v * 2 + 2) : untilledTile(v * 2 + 1);
    // A bed's edge wanders up to two pixels either side of the square's
    // border, continuing smoothly from one square to the next, with a dark
    // band on the soil side. "soil" > 0 means inside the bed.
    for (let y = 0; y < PX; y++)
      for (let x = 0; x < PX; x++) {
        let soil = tilled ? 99 : -99;
        const edge = (d: number, t: number, line: number) => {
          const s = 2 - wobble(t, line);
          if (tilled) soil = Math.min(soil, d - s);
          else soil = Math.max(soil, -1 - d - s);
        };
        if (up) edge(y, gx + x, r * 2);
        if (down) edge(PX - 1 - y, gx + x, r * 2 + 2);
        if (left) edge(x, gy + y, c * 2 + 1e4);
        if (right) edge(PX - 1 - x, gy + y, c * 2 + 2 + 1e4);
        if (tilled) {
          // Rounder outer corners.
          const cx = left ? x : right ? PX - 1 - x : 99;
          const cy = up ? y : down ? PX - 1 - y : 99;
          if (cx < 5 && cy < 5) soil = Math.min(soil, cx + cy - 4);
        }
        if (soil >= 3) continue;
        const h = hash2(gx + x, gy + y);
        if (soil < 0) {
          // A loose fringe of crumbs just outside the edge.
          if (soil >= -1 && h < 0.35) put(img, x, y, P.soilSpeck);
          else if (tilled)
            put(
              img,
              x,
              y,
              h < 0.08 ? P.dirtDark : h < 0.14 ? P.dirtLight : P.dirt,
            );
        } else if (soil < 1) put(img, x, y, P.rim);
        else if (soil < 2 && h < 0.55) put(img, x, y, P.furrow);
        else if (!tilled)
          put(img, x, y, h < 0.15 ? P.soilSpeck : h < 0.25 ? P.ridge : P.soil);
      }
    this.ctx.putImageData(img, gx, gy);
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
