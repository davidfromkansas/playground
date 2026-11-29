import type { Frame, MapFeatures, Point, Road } from "./types";
import { palette } from "./data";

const AREA_COLOR = {
  water: palette.water,
  forest: palette.forest,
  park: palette.park,
  grass: palette.grass,
  farm: palette.farm,
  sand: palette.sand,
  pitch: palette.pitch,
  residential: palette.residential,
  industrial: palette.industrial,
  parking: palette.paving,
} as const;

/**
 * Paints the top of the diorama as a flat map: land cover, water, roads and
 * footprints. The terrain mesh drapes this texture, so roads follow the hills.
 * Returns the colour canvas plus a small mask of places trees must avoid.
 */
export function paintMap(f: Frame, features: MapFeatures | null, size = 2048) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const k = size / f.size;
  const px = ([x, z]: Point): Point => [
    (x + f.size / 2) * k,
    (z + f.size / 2) * k,
  ];
  const mask = document.createElement("canvas");
  mask.width = mask.height = 512;
  const m = mask.getContext("2d")!;
  const mk = 512 / size;
  ctx.fillStyle = palette.land;
  ctx.fillRect(0, 0, size, size);
  if (!features) return { canvas, mask: m };
  if (features.cover) paintCover(ctx, features.cover, size);

  const ringPath = (c: CanvasRenderingContext2D, ring: Point[], scale = 1) => {
    c.beginPath();
    ring.forEach((p, i) => {
      const [x, y] = px(p);
      if (i) c.lineTo(x * scale, y * scale);
      else c.moveTo(x * scale, y * scale);
    });
    c.closePath();
  };
  const linePath = (c: CanvasRenderingContext2D, line: Point[], scale = 1) => {
    c.beginPath();
    line.forEach((p, i) => {
      const [x, y] = px(p);
      if (i) c.lineTo(x * scale, y * scale);
      else c.moveTo(x * scale, y * scale);
    });
  };
  ctx.lineJoin = m.lineJoin = "round";
  ctx.lineCap = m.lineCap = "round";
  m.fillStyle = m.strokeStyle = "#000";

  for (const a of features.areas) {
    ringPath(ctx, a.ring);
    ctx.fillStyle = AREA_COLOR[a.kind];
    ctx.fill();
    if (a.kind === "water" || a.kind === "parking") {
      ringPath(m, a.ring, mk);
      m.fill();
    }
    if (a.kind === "pitch") {
      ctx.strokeStyle = palette.pitchLine;
      ctx.lineWidth = Math.max(1, 0.6 * k);
      ctx.stroke();
    }
  }
  const stroke = (r: Road, color: string, extra: number) => {
    linePath(ctx, r.line);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.2, (r.width + extra) * k);
    ctx.stroke();
  };
  for (const w of features.waterways) stroke(w, palette.water, 0);
  // Bridges are built in 3D, so they aren't painted on the ground.
  const onGround = features.roads.filter((r) => !r.bridge);
  const roads = onGround
    .filter((r) => r.kind === "road")
    .sort((a, b) => a.width - b.width);
  const paths = onGround.filter((r) => r.kind === "path");
  for (const r of paths) {
    stroke(r, palette.path, 0);
    linePath(m, r.line, mk);
    m.lineWidth = Math.max(1, r.width * k * mk);
    m.stroke();
  }
  for (const r of roads) stroke(r, palette.curb, 5);
  for (const r of roads) {
    stroke(r, palette.road, 0);
    linePath(m, r.line, mk);
    m.lineWidth = Math.max(1, (r.width + 3) * k * mk);
    m.stroke();
  }
  // Centre lines on the wider roads.
  ctx.setLineDash([5 * k, 5 * k]);
  for (const r of roads.filter((r) => r.width >= 7))
    stroke(r, palette.roadLine, -r.width + 0.5);
  ctx.setLineDash([]);
  for (const r of onGround.filter((r) => r.kind === "rail")) {
    stroke(r, palette.rail, 0);
    ctx.setLineDash([2 * k, 2 * k]);
    stroke(r, palette.railTie, -1.5);
    ctx.setLineDash([]);
  }
  for (const b of features.buildings) {
    ringPath(ctx, b.ring);
    ctx.fillStyle = palette.footprint;
    ctx.fill();
    ringPath(m, b.ring, mk);
    m.fill();
  }
  return { canvas, mask: m };
}

/** Ground colour for each WorldCover class; water is left to the map. */
const COVER: Record<number, string> = {
  10: palette.forest,
  20: palette.grass,
  30: palette.grass,
  40: palette.farm,
  50: palette.residential,
  60: palette.sand,
  70: palette.snow,
  90: palette.wetland,
  95: palette.wetland,
  100: palette.grass,
};

/** Paints satellite land cover as the base layer, softened at the edges. */
function paintCover(
  ctx: CanvasRenderingContext2D,
  cover: NonNullable<MapFeatures["cover"]>,
  size: number,
) {
  const small = document.createElement("canvas");
  small.width = small.height = cover.n;
  const g = small.getContext("2d")!;
  const img = g.createImageData(cover.n, cover.n);
  const rgb = (hex: string) => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
  const lut = new Map(Object.entries(COVER).map(([k, v]) => [+k, rgb(v)]));
  const land = rgb(palette.land);
  for (let i = 0; i < cover.data.length; i++) {
    const c = lut.get(cover.data[i]) ?? land;
    img.data.set([c[0], c[1], c[2], 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.filter = `blur(${Math.max(1, size / cover.n / 2)}px)`;
  ctx.drawImage(small, 0, 0, size, size);
  ctx.restore();
}

/** True where the mask marks a road, path, building or water. */
export function blocked(
  mask: CanvasRenderingContext2D,
  data: Uint8ClampedArray,
  f: Frame,
  [x, z]: Point,
) {
  const s = mask.canvas.width;
  const i = Math.floor((x / f.size + 0.5) * s),
    j = Math.floor((z / f.size + 0.5) * s);
  if (i < 0 || j < 0 || i >= s || j >= s) return true;
  return data[(j * s + i) * 4 + 3] > 40;
}
