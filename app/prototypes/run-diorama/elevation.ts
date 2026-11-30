import type { Frame, Point, Terrain } from "./types";
import { pointInRing } from "./geo";

const TILE = 256;
const TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";

function worldPixel(lat: number, lng: number, z: number) {
  const scale = TILE * 2 ** z;
  const phi = (lat * Math.PI) / 180;
  return [
    ((lng + 180) / 360) * scale,
    ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * scale,
  ];
}

/** Picks a tile zoom so one elevation pixel is roughly 1/160th of the square. */
export function zoomFor(f: Frame) {
  const metersPerPixel = f.size / 160;
  const z = Math.log2(
    (156_543 * Math.cos((f.lat0 * Math.PI) / 180)) / metersPerPixel,
  );
  return Math.max(9, Math.min(15, Math.round(z)));
}

async function loadTile(z: number, x: number, y: number, signal?: AbortSignal) {
  const res = await fetch(`${TILE_URL}/${z}/${x}/${y}.png`, { signal });
  if (!res.ok) throw new Error(`Elevation tile ${res.status}`);
  return createImageBitmap(await res.blob());
}

/** Decodes a Terrarium RGB pixel into meters above sea level. */
export const terrarium = (r: number, g: number, b: number) =>
  r * 256 + g + b / 256 - 32768;

/** Samples an `n` × `n` elevation grid over the square from public Terrarium tiles. */
export async function loadTerrain(
  f: Frame,
  n: number,
  signal?: AbortSignal,
): Promise<Terrain> {
  const z = zoomFor(f);
  const [x0, y0] = worldPixel(f.north, f.west, z);
  const [x1, y1] = worldPixel(f.south, f.east, z);
  const tx0 = Math.floor(x0 / TILE),
    ty0 = Math.floor(y0 / TILE),
    tx1 = Math.floor(x1 / TILE),
    ty1 = Math.floor(y1 / TILE);
  const cols = tx1 - tx0 + 1,
    rows = ty1 - ty0 + 1;
  const canvas = new OffscreenCanvas(cols * TILE, rows * TILE);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const jobs: Promise<void>[] = [];
  for (let ty = ty0; ty <= ty1; ty++)
    for (let tx = tx0; tx <= tx1; tx++)
      jobs.push(
        loadTile(z, tx, ty, signal).then((img) => {
          ctx.drawImage(img, (tx - tx0) * TILE, (ty - ty0) * TILE);
          img.close();
        }),
      );
  await Promise.all(jobs);
  const { data, width } = ctx.getImageData(0, 0, cols * TILE, rows * TILE);
  const at = (px: number, py: number) => {
    const i = (py * width + px) * 4;
    return terrarium(data[i], data[i + 1], data[i + 2]);
  };
  const heights = new Float32Array(n * n);
  let min = Infinity,
    max = -Infinity;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      // Grid sample (i, j) sits at the square's local position; walk back to lat/lng.
      const fx = x0 + ((x1 - x0) * i) / (n - 1) - tx0 * TILE;
      const fy = y0 + ((y1 - y0) * j) / (n - 1) - ty0 * TILE;
      const px = Math.min(width - 2, Math.max(0, Math.floor(fx))),
        py = Math.min(rows * TILE - 2, Math.max(0, Math.floor(fy)));
      const u = fx - px,
        v = fy - py;
      const h =
        at(px, py) * (1 - u) * (1 - v) +
        at(px + 1, py) * u * (1 - v) +
        at(px, py + 1) * (1 - u) * v +
        at(px + 1, py + 1) * u * v;
      heights[j * n + i] = h;
      min = Math.min(min, h);
      max = Math.max(max, h);
    }
  return { n, heights, min, max };
}

/** A flat grid, used when elevation tiles cannot be reached. */
export function flatTerrain(n: number): Terrain {
  return { n, heights: new Float32Array(n * n), min: 0, max: 0 };
}

/** Bilinear height in meters at local (x, z), matching the rendered surface. */
export function heightAt(t: Terrain, f: Frame, x: number, z: number) {
  const gx = Math.min(t.n - 1.001, Math.max(0, (x / f.size + 0.5) * (t.n - 1))),
    gz = Math.min(t.n - 1.001, Math.max(0, (z / f.size + 0.5) * (t.n - 1)));
  const i = Math.floor(gx),
    j = Math.floor(gz),
    u = gx - i,
    v = gz - j;
  const h = (a: number, b: number) => t.heights[b * t.n + a];
  return (
    h(i, j) * (1 - u) * (1 - v) +
    h(i + 1, j) * u * (1 - v) +
    h(i, j + 1) * (1 - u) * v +
    h(i + 1, j + 1) * u * v
  );
}

/** Levels the ground under each lake or pond to its lowest point, so water lies flat. */
export function flattenWater(
  source: Terrain,
  f: Frame,
  rings: Point[][],
): Terrain {
  const t = { ...source, heights: source.heights.slice() };
  for (const ring of rings) {
    const inside: number[] = [];
    let low = Infinity,
      high = -Infinity;
    for (let j = 0; j < t.n; j++)
      for (let i = 0; i < t.n; i++) {
        const p: Point = [
          (i / (t.n - 1) - 0.5) * f.size,
          (j / (t.n - 1) - 0.5) * f.size,
        ];
        if (!pointInRing(p, ring)) continue;
        inside.push(j * t.n + i);
        low = Math.min(low, t.heights[j * t.n + i]);
        high = Math.max(high, t.heights[j * t.n + i]);
      }
    // Rivers run downhill; levelling them would carve a trench, so leave steep water alone.
    if (high - low > 12) continue;
    for (const k of inside) t.heights[k] = low;
  }
  return t;
}
