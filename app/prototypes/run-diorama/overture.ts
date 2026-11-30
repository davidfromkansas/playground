import { PMTiles, type Source } from "pmtiles";
import { VectorTile, type VectorTileFeature } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import type { Frame, MapFeatures } from "./types";
import { parseFeatures } from "./osm";

/**
 * Overture Maps (free, open map data from OpenStreetMap, Microsoft, Google
 * and others, cleaned up and released monthly). Read straight from its
 * published PMTiles archives with HTTP range requests, a few small vector
 * tiles per square, instead of asking a busy Overpass server.
 *
 * Overture's features are turned into the same shapes Overpass returns
 * (ways with tags and geometry), so one parser builds the map for both.
 */
const TILES = "https://tiles.overturemaps.org";
const STAC = "https://stac.overturemaps.org/catalog.json";
/** Used when the release list can't be read. */
const FALLBACK_RELEASE = "2026-11-18.0";
const ZOOM = 14;
/** Whole-load budget; a single slow tile gets its own, shorter one. */
const TIMEOUT_MS = 90_000;
const TILE_TIMEOUT_MS = 40_000;

/**
 * Range requests to the tile host. It turns away requests that carry this
 * site's address as the referrer, so none is sent.
 */
class TileSource implements Source {
  constructor(private url: string) {}
  getKey() {
    return this.url;
  }
  async getBytes(offset: number, length: number, signal?: AbortSignal) {
    const res = await fetch(this.url, {
      headers: { Range: `bytes=${offset}-${offset + length - 1}` },
      referrerPolicy: "no-referrer",
      signal,
    });
    if (!res.ok) throw new Error(`Overture ${res.status}`);
    return {
      data: await res.arrayBuffer(),
      etag: res.headers.get("etag") ?? undefined,
    };
  }
}

let release: Promise<string> | null = null;
/** The newest release named in Overture's catalogue. */
function latestRelease() {
  release ??= fetch(STAC, {
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(5000),
  })
    .then((r) => r.json())
    .then((c: { links?: { href: string }[] }) => {
      const names = (c.links ?? [])
        .map(
          (l) => /(\d{4}-\d{2}-\d{2}\.\d+)\/catalog\.json$/.exec(l.href)?.[1],
        )
        .filter((v): v is string => !!v)
        .sort();
      return names[names.length - 1] ?? FALLBACK_RELEASE;
    })
    .catch(() => FALLBACK_RELEASE);
  return release;
}

type Tags = Record<string, string>;
type Geom = { lat: number; lon: number }[];
type Element =
  | { type: "node"; lat: number; lon: number; tags: Tags }
  | { type: "way"; geometry: Geom; tags: Tags }
  | {
      type: "relation";
      tags: Tags;
      members: { type: "way"; role: string; geometry: Geom }[];
    };
type LngLat = [number, number];
type Box = { w: number; s: number; e: number; n: number };

const tileX = (lng: number, z: number) =>
  Math.floor(((lng + 180) / 360) * 2 ** z);
const tileY = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z,
  );
};
const tileLng = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const tileLat = (y: number, z: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

/** Clips a closed ring to a box (Sutherland–Hodgman), so features cut at
 * tile edges meet instead of overlapping in the tiles' buffers. */
function clipPolygon(ring: LngLat[], b: Box): LngLat[] {
  const edges: [(p: LngLat) => boolean, (a: LngLat, c: LngLat) => LngLat][] = [
    [(p) => p[0] >= b.w, (a, c) => at(a, c, 0, b.w)],
    [(p) => p[0] <= b.e, (a, c) => at(a, c, 0, b.e)],
    [(p) => p[1] >= b.s, (a, c) => at(a, c, 1, b.s)],
    [(p) => p[1] <= b.n, (a, c) => at(a, c, 1, b.n)],
  ];
  let out = ring;
  for (const [inside, cross] of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i],
        prev = input[(i + input.length - 1) % input.length];
      if (inside(cur)) {
        if (!inside(prev)) out.push(cross(prev, cur));
        out.push(cur);
      } else if (inside(prev)) out.push(cross(prev, cur));
    }
    if (!out.length) break;
  }
  return out;
}
function at(a: LngLat, c: LngLat, axis: 0 | 1, v: number): LngLat {
  const t = (v - a[axis]) / (c[axis] - a[axis] || 1e-12);
  return [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];
}

/** Clips a line to a box, returning the pieces inside. */
function clipLine(line: LngLat[], b: Box): LngLat[][] {
  const inside = (p: LngLat) =>
    p[0] >= b.w && p[0] <= b.e && p[1] >= b.s && p[1] <= b.n;
  const pieces: LngLat[][] = [];
  let cur: LngLat[] = [];
  for (let i = 0; i < line.length; i++) {
    const p = line[i];
    if (i > 0) {
      const q = line[i - 1];
      // Liang–Barsky on the segment q→p.
      let t0 = 0,
        t1 = 1;
      const dx = p[0] - q[0],
        dy = p[1] - q[1];
      const tests: [number, number][] = [
        [-dx, q[0] - b.w],
        [dx, b.e - q[0]],
        [-dy, q[1] - b.s],
        [dy, b.n - q[1]],
      ];
      let visible = true;
      for (const [pp, qq] of tests) {
        if (pp === 0) {
          if (qq < 0) visible = false;
        } else {
          const t = qq / pp;
          if (pp < 0) t0 = Math.max(t0, t);
          else t1 = Math.min(t1, t);
        }
      }
      if (!visible || t0 > t1) {
        if (cur.length > 1) pieces.push(cur);
        cur = [];
        continue;
      }
      const a: LngLat = [q[0] + dx * t0, q[1] + dy * t0],
        c: LngLat = [q[0] + dx * t1, q[1] + dy * t1];
      if (!cur.length) cur.push(a);
      cur.push(c);
      if (t1 < 1) {
        pieces.push(cur);
        cur = [];
      }
    } else if (inside(p)) cur.push(p);
  }
  if (cur.length > 1) pieces.push(cur);
  return pieces;
}

const geom = (pts: LngLat[]): Geom => pts.map(([lon, lat]) => ({ lat, lon }));
const closed = (r: LngLat[]) =>
  r.length > 2 &&
  (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1])
    ? [...r, r[0]]
    : r;

/** Every scalar property, and the text of nested ones, for flag checks. */
const text = (p: Record<string, unknown>) =>
  Object.entries(p)
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");

/** OSM-style tags for an Overture building or building part. */
function buildingTags(p: Record<string, unknown>, part: boolean): Tags {
  const t: Tags = part
    ? { "building:part": "yes" }
    : { building: String(p.class ?? p.subtype ?? "yes") };
  const copy: [string, string][] = [
    ["height", "height"],
    ["min_height", "min_height"],
    ["num_floors", "building:levels"],
    ["min_floor", "building:min_level"],
    ["roof_shape", "roof:shape"],
    ["roof_height", "roof:height"],
    ["roof_direction", "roof:direction"],
    ["roof_orientation", "roof:orientation"],
    ["facade_color", "building:colour"],
    ["roof_color", "roof:colour"],
    ["facade_material", "building:material"],
    ["roof_material", "roof:material"],
  ];
  for (const [from, to] of copy)
    if (p[from] !== undefined && p[from] !== null) t[to] = String(p[from]);
  return t;
}

/** OSM-style tags for a transportation segment, or null to skip it. */
function segmentTags(p: Record<string, unknown>): Tags | null {
  const all = text(p);
  if (/is_underground/.test(all)) return null;
  const bridge: Tags = /is_bridge/.test(all)
    ? { bridge: "yes" }
    : /is_tunnel/.test(all)
      ? { tunnel: "yes" }
      : {};
  const cls = String(p.class ?? "");
  if (p.subtype === "rail") {
    if (cls === "subway" || cls === "funicular") return null;
    return {
      railway: cls === "tram" || cls === "light_rail" ? cls : "rail",
      ...bridge,
    };
  }
  if (p.subtype === "water") return null;
  if (!cls || cls === "unknown") return null;
  const link = p.subclass === "link" ? "_link" : "";
  return { highway: cls + link, ...bridge };
}

/** OSM-style tags for Overture's land, land use and water, by class. */
function baseTags(layer: string, p: Record<string, unknown>): Tags | null {
  const cls = String(p.class ?? ""),
    sub = String(p.subtype ?? "");
  if (layer === "water") {
    if (["river", "stream", "canal"].includes(cls))
      // Piped underground (a culvert): nothing shows on the surface.
      return /culvert|tunnel|underground/.test(text(p)) || Number(p.level) < 0
        ? null
        : { waterway: cls };
    return { natural: "water" };
  }
  if (layer === "land") {
    if (cls === "tree") return { natural: "tree" };
    if (["wood", "forest", "tree_row"].includes(cls) || sub === "forest")
      return { natural: "wood" };
    if (["sand", "beach", "dune", "bare_rock", "scree"].includes(cls))
      return { natural: cls === "dune" ? "sand" : cls };
    if (
      ["grass", "grassland", "meadow", "scrub", "heath", "wetland"].includes(
        cls,
      )
    )
      return { natural: cls === "meadow" ? "grassland" : cls };
    return null;
  }
  if (layer === "infrastructure") {
    for (const kind of ["pier", "breakwater", "groyne"])
      if (cls === kind || sub === kind) return { man_made: kind };
    return null;
  }
  if (layer === "land_use") {
    const map: Record<string, Tags> = {
      park: { leisure: "park" },
      garden: { leisure: "garden" },
      playground: { leisure: "playground" },
      pitch: { leisure: "pitch" },
      track: { leisure: "track" },
      golf_course: { leisure: "golf_course" },
      cemetery: { landuse: "cemetery" },
      grave_yard: { landuse: "cemetery" },
      recreation_ground: { landuse: "recreation_ground" },
      village_green: { landuse: "village_green" },
      grass: { landuse: "grass" },
      meadow: { landuse: "meadow" },
      forest: { landuse: "forest" },
      nature_reserve: { leisure: "nature_reserve" },
      farmland: { landuse: "farmland" },
      orchard: { landuse: "orchard" },
      vineyard: { landuse: "vineyard" },
      allotments: { landuse: "allotments" },
      residential: { landuse: "residential" },
      industrial: { landuse: "industrial" },
      commercial: { landuse: "commercial" },
      retail: { landuse: "retail" },
      railway: { landuse: "railway" },
      construction: { landuse: "construction" },
      parking: { amenity: "parking" },
      reservoir: { landuse: "reservoir" },
      basin: { landuse: "basin" },
      swimming_pool: { leisure: "swimming_pool" },
    };
    return map[cls] ?? map[sub] ?? null;
  }
  return null;
}

/** Turns one tile feature into Overpass-style elements, clipped to its tile. */
function toElements(
  f: VectorTileFeature,
  x: number,
  y: number,
  z: number,
  box: Box,
  tags: Tags,
): Element[] {
  const g = f.toGeoJSON(x, y, z).geometry;
  const out: Element[] = [];
  const polygon = (rings: LngLat[][]) => {
    const [outer, ...holes] = rings
      .map((r) => clipPolygon(r, box))
      .filter((r) => r.length >= 3);
    if (!outer) return;
    if (!holes.length)
      out.push({ type: "way", tags, geometry: geom(closed(outer)) });
    else
      out.push({
        type: "relation",
        tags: { ...tags, type: "multipolygon" },
        members: [
          { type: "way", role: "outer", geometry: geom(closed(outer)) },
          ...holes.map((h) => ({
            type: "way" as const,
            role: "inner",
            geometry: geom(closed(h)),
          })),
        ],
      });
  };
  const line = (pts: LngLat[]) => {
    for (const piece of clipLine(pts, box))
      if (piece.length > 1)
        out.push({ type: "way", tags, geometry: geom(piece) });
  };
  switch (g.type) {
    case "Point": {
      const [lon, lat] = g.coordinates as LngLat;
      if (lon >= box.w && lon < box.e && lat >= box.s && lat < box.n)
        out.push({ type: "node", lat, lon, tags });
      break;
    }
    case "LineString":
      line(g.coordinates as LngLat[]);
      break;
    case "MultiLineString":
      for (const l of g.coordinates as LngLat[][]) line(l);
      break;
    case "Polygon":
      polygon(g.coordinates as LngLat[][]);
      break;
    case "MultiPolygon":
      for (const p of g.coordinates as LngLat[][][]) polygon(p);
      break;
  }
  return out;
}

/** Archives are kept between runs so their directory caches are reused. */
const archives = new Map<string, PMTiles>();
const archive = (url: string) => {
  let pm = archives.get(url);
  if (!pm) archives.set(url, (pm = new PMTiles(new TileSource(url))));
  return pm;
};

/**
 * One tile, tried twice, each try with its own time limit. A tile that still
 * fails is left out (a small gap) instead of failing the whole square.
 */
async function tileWithRetry(
  pm: PMTiles,
  z: number,
  x: number,
  y: number,
  signal: AbortSignal,
) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal.aborted) throw signal.reason;
    try {
      const s = AbortSignal.any([signal, AbortSignal.timeout(TILE_TIMEOUT_MS)]);
      return await pm.getZxy(z, x, y, s);
    } catch (e) {
      if (signal.aborted) throw e;
    }
  }
  console.warn(`Run Diorama: Overture tile ${z}/${x}/${y} skipped`);
  return undefined;
}

/** Reads the square's tiles from one Overture theme archive. */
async function readTheme(
  name: string,
  rel: string,
  f: Frame,
  each: (layer: string, feature: VectorTileFeature) => Tags | null,
  signal: AbortSignal,
) {
  const pm = archive(`${TILES}/${rel}/${name}.pmtiles`);
  const header = await pm.getHeader();
  const z = Math.min(ZOOM, header.maxZoom);
  const x0 = tileX(f.west, z),
    x1 = tileX(f.east, z),
    y0 = tileY(f.north, z),
    y1 = tileY(f.south, z);
  const jobs: Promise<Element[]>[] = [];
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++)
      jobs.push(
        tileWithRetry(pm, z, x, y, signal).then((tile) => {
          if (!tile) return [];
          const vt = new VectorTile(new PbfReader(new Uint8Array(tile.data)));
          const box: Box = {
            w: tileLng(x, z),
            e: tileLng(x + 1, z),
            n: tileLat(y, z),
            s: tileLat(y + 1, z),
          };
          const els: Element[] = [];
          for (const [layerName, layer] of Object.entries(vt.layers))
            for (let i = 0; i < layer.length; i++) {
              const feature = layer.feature(i);
              const tags = each(layerName, feature);
              if (tags) els.push(...toElements(feature, x, y, z, box, tags));
            }
          return els;
        }),
      );
  return (await Promise.all(jobs)).flat();
}

/** Logs the property names Overture's tiles carry, once, to tune the mapping. */
let logged = false;
function note(
  layer: string,
  p: Record<string, unknown>,
  seen: Map<string, Set<string>>,
) {
  if (logged) return;
  const set = seen.get(layer) ?? new Set<string>();
  for (const [k, v] of Object.entries(p))
    if (set.size < 40) set.add(`${k}=${String(v).slice(0, 30)}`);
  seen.set(layer, set);
}

const elementsCount = (b: unknown[], r: unknown[], a: unknown[]) =>
  `${b.length} building pieces, ${r.length} street pieces, ${a.length} land and water pieces`;

/** Streets, buildings, land use, water and trees for the square from Overture. */
export async function loadOverture(f: Frame): Promise<MapFeatures> {
  const c = new AbortController();
  const timer = setTimeout(() => c.abort(), TIMEOUT_MS);
  const seen = new Map<string, Set<string>>();
  try {
    const rel = await latestRelease();
    const [buildings, roads, base] = await Promise.all([
      readTheme(
        "buildings",
        rel,
        f,
        (layer, feat) => {
          note(layer, feat.properties, seen);
          if (feat.properties.is_underground === true) return null;
          if (layer === "building") return buildingTags(feat.properties, false);
          if (layer === "building_part")
            return buildingTags(feat.properties, true);
          return null;
        },
        c.signal,
      ),
      readTheme(
        "transportation",
        rel,
        f,
        (layer, feat) => {
          note(layer, feat.properties, seen);
          return layer === "segment" && feat.type === 2
            ? segmentTags(feat.properties)
            : null;
        },
        c.signal,
      ),
      readTheme(
        "base",
        rel,
        f,
        (layer, feat) => {
          note(layer, feat.properties, seen);
          const t = baseTags(layer, feat.properties);
          // Points are only kept for trees; lines only for waterways.
          if (!t) return null;
          if (feat.type === 1 && t.natural !== "tree") return null;
          if (feat.type === 2 && !t.waterway && !t.man_made) return null;
          if (feat.type === 3 && t.natural === "tree") return null;
          // A river or canal drawn as an area (its banks) is open water;
          // dropping it left wide rivers like the Willamette as a thin line.
          if (feat.type === 3 && t.waterway) return { natural: "water" };
          return t;
        },
        c.signal,
      ),
    ]);
    if (!logged) {
      logged = true;
      const keys = Object.fromEntries(
        [...seen].map(([k, v]) => [k, [...v].join(" | ")]),
      );
      // Kept on window for checking the tag mapping in devtools.
      (window as unknown as { __overture?: unknown }).__overture = keys;
      console.info(
        `Run Diorama: Overture ${rel}, ${elementsCount(buildings, roads, base)}`,
      );
    }
    const elements = [...base, ...roads, ...buildings];
    if (!elements.length) throw new Error("Overture has nothing here.");
    return parseFeatures({ elements }, f);
  } finally {
    clearTimeout(timer);
  }
}
