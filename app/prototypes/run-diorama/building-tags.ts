import { Color } from "three";
import { hash } from "./geo";
import type { Point, RoofShape } from "./types";

type Tags = Record<string, string>;

/** Real-world-ish facade colours for common materials. */
const WALL_MATERIAL: Record<string, string> = {
  brick: "#9a5643",
  stone: "#c8bfac",
  sandstone: "#cdb184",
  limestone: "#ddd5c2",
  concrete: "#b9b5ad",
  plaster: "#ece3d3",
  stucco: "#e8dcc6",
  wood: "#a57c55",
  timber_framing: "#e9e0cf",
  glass: "#7f9fb3",
  metal: "#9ea4aa",
  steel: "#9ea4aa",
  vinyl: "#e4e1da",
  cement_block: "#b4b0a8",
  marble: "#e6e2da",
};
const ROOF_MATERIAL: Record<string, string> = {
  roof_tiles: "#a4523a",
  tile: "#a4523a",
  slate: "#545a64",
  metal: "#8c949b",
  copper: "#6f9d8a",
  concrete: "#9d9991",
  asphalt: "#5b5c60",
  tar_paper: "#5b5c60",
  eternit: "#8f9093",
  glass: "#90b2c4",
  grass: "#6f9a4f",
  gravel: "#a8a39a",
  thatch: "#b8a067",
  wood: "#7b5a3c",
  stone: "#8d8780",
};
/** Fallback facades: brick, brownstone, painted render, limestone, grey. */
const WALLS = [
  "#a65f48",
  "#8a5a44",
  "#e7dfd1",
  "#d6c9b3",
  "#c3beb5",
  "#b88a6a",
  "#f1ece3",
];
const FLAT_ROOFS = ["#8e8b86", "#9d9a94", "#7f7d7a", "#a7a39b"];
const PITCHED_ROOFS = ["#7a4636", "#585d66", "#8a4c38", "#6b6e72"];

const SHAPES: Record<string, RoofShape> = {
  flat: "flat",
  gabled: "gabled",
  hipped: "hipped",
  "half-hipped": "hipped",
  side_hipped: "hipped",
  pyramidal: "pyramidal",
  cone: "pyramidal",
  dome: "dome",
  onion: "onion",
  round: "round",
  skillion: "skillion",
  lean_to: "skillion",
  gambrel: "gambrel",
  mansard: "mansard",
  saltbox: "gabled",
  crosspitched: "hipped",
};
const HOUSES = new Set([
  "house",
  "detached",
  "semidetached_house",
  "bungalow",
  "farm",
  "cabin",
  "hut",
  "shed",
  "barn",
  "church",
  "chapel",
  "garage",
]);

/** Accepts hex colours and CSS colour names, as OSM's *:colour tags use. */
export function parseColour(v: string | undefined) {
  if (!v) return null;
  const s = v
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
  if (/^#?([0-9a-f]{3}|[0-9a-f]{6})$/.test(s))
    return s.startsWith("#") ? s : "#" + s;
  return s in Color.NAMES ? s : null;
}

const num = (v: string | undefined) => {
  const n = parseFloat((v || "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};

/** Half the short side of the footprint, used to size pitched roofs. */
function halfWidth(ring: Point[]) {
  let best = 0,
    ux = 1,
    uz = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i],
      [x2, z2] = ring[(i + 1) % ring.length];
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len > best) [best, ux, uz] = [len, (x2 - x1) / len, (z2 - z1) / len];
  }
  let lo = Infinity,
    hi = -Infinity;
  for (const [x, z] of ring) {
    const d = -uz * x + ux * z;
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  return (hi - lo) / 2;
}

/** Resolves heights, roof shape and colours for one building from its tags. */
export function buildingSpec(t: Tags, ring: Point[], area: number) {
  const seed = hash(ring[0][0], ring[0][1]);
  const kind = t["building:part"] || t.building;
  const small = HOUSES.has(kind) || (kind === "residential" && area < 160);
  let roofShape: RoofShape =
    SHAPES[t["roof:shape"]] ??
    (small && area < 400
      ? kind === "church" || kind === "barn"
        ? "gabled"
        : "hipped"
      : "flat");
  const hw = halfWidth(ring);

  const levels = num(t["building:levels"]);
  const minLevel = num(t["building:min_level"]);
  let minHeight = num(t.min_height);
  if (!(minHeight >= 0)) minHeight = minLevel > 0 ? minLevel * 3.2 : 0;

  let roofHeight = num(t["roof:height"]);
  if (!(roofHeight >= 0)) {
    const roofLevels = num(t["roof:levels"]);
    if (roofLevels > 0) roofHeight = roofLevels * 2.8;
    else if (roofShape === "dome") roofHeight = hw;
    else if (roofShape === "onion") roofHeight = hw * 1.6;
    else if (roofShape === "pyramidal") roofHeight = Math.min(hw * 1.1, 30);
    else if (roofShape === "flat") roofHeight = 0;
    else roofHeight = Math.min(hw * 0.75, 7);
  }

  const height = num(t.height);
  let wallTop: number;
  if (height > 0) wallTop = Math.min(height, 600) - roofHeight;
  else if (levels > 0)
    wallTop =
      (minLevel > 0 ? 0 : minHeight) +
      Math.min(levels, 150) * 3.2 +
      (small ? 0 : 1);
  else if (small) wallTop = minHeight + 3 + seed * 3;
  else if (
    kind === "apartments" ||
    kind === "commercial" ||
    kind === "office" ||
    kind === "hotel"
  )
    wallTop = minHeight + 12 + seed * 10;
  else if (kind === "roof" || kind === "carport") wallTop = minHeight + 3;
  else wallTop = minHeight + 6 + seed * 5;
  if (wallTop < minHeight + 0.5) {
    // Height tag smaller than the roof: shrink the roof instead of the walls.
    roofHeight = Math.max(0, wallTop + roofHeight - minHeight - 0.5);
    wallTop = minHeight + 0.5;
  }
  if (roofHeight < 0.3) roofShape = "flat";

  const material = (t["building:material"] || "").toLowerCase();
  const roofMaterial = (t["roof:material"] || "").toLowerCase();
  const wallColor =
    parseColour(t["building:colour"]) ??
    WALL_MATERIAL[material] ??
    WALLS[Math.floor(seed * WALLS.length)];
  const roofColor =
    parseColour(t["roof:colour"]) ??
    ROOF_MATERIAL[roofMaterial] ??
    (roofShape === "flat"
      ? FLAT_ROOFS[Math.floor(hash(seed, 3) * FLAT_ROOFS.length)]
      : PITCHED_ROOFS[Math.floor(hash(seed, 5) * PITCHED_ROOFS.length)]);

  return {
    wallTop,
    minHeight,
    roofShape,
    roofHeight,
    across: t["roof:orientation"] === "across",
    wallColor,
    roofColor,
    windows:
      kind !== "roof" &&
      kind !== "carport" &&
      kind !== "garage" &&
      wallTop - minHeight > 2.5 &&
      material !== "glass",
  };
}
