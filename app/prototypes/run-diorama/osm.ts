import type {
  Area,
  AreaKind,
  Building,
  Frame,
  LatLng,
  MapFeatures,
  Point,
} from "./types";
import { clipRing, pointInRing, project, ringArea } from "./geo";
import { buildingSpec } from "./building-tags";

/**
 * Public Overpass servers. All allow browser requests. Free servers are often
 * overloaded: some answer 502 at once, others hang, so they are raced.
 */
export const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
/** A server that hasn't answered by then is given up on. */
const REQUEST_MS = 45_000;
/** Another server joins the race this often while none has answered. */
const STAGGER_MS = 6_000;

export function overpassQuery(f: Frame) {
  const b = `(${f.south},${f.west},${f.north},${f.east})`;
  return `[out:json][timeout:40];
(
  way["building"]${b};
  way["building:part"]${b};
  way["highway"]${b};
  way["railway"~"^(rail|light_rail|tram)$"]${b};
  way["waterway"~"^(river|stream|canal)$"]${b};
  way["natural"]${b};
  way["landuse"]${b};
  way["leisure"]${b};
  way["amenity"="parking"]${b};
  way["man_made"~"^(pier|breakwater|groyne)$"]${b};
  relation["type"="multipolygon"]["natural"]${b};
  relation["type"="multipolygon"]["landuse"]${b};
  relation["type"="multipolygon"]["leisure"]${b};
  relation["type"="multipolygon"]["building"]${b};
  relation["type"="multipolygon"]["building:part"]${b};
  node["natural"="tree"]${b};
);
out geom qt;`;
}

/** Loads a frame's map features from the fastest Overpass server. */
export function loadFeatures(f: Frame): Promise<MapFeatures> {
  return overpass(overpassQuery(f)).then((json) => parseFeatures(json, f));
}

/**
 * Asks the servers in a staggered race: the next one starts when one fails or
 * every few seconds, and the first good answer wins and cancels the rest.
 */
export function overpass(query: string): Promise<{ elements?: Element[] }> {
  const body = new URLSearchParams({ data: query });
  const controllers: AbortController[] = [];
  let next = 0,
    failed = 0,
    settled = false;
  return new Promise((resolve, reject) => {
    const tick = setInterval(() => launch(), STAGGER_MS);
    const finish = () => {
      settled = true;
      clearInterval(tick);
      controllers.forEach((c) => c.abort());
    };
    const launch = () => {
      if (settled || next >= OVERPASS.length) return;
      const url = OVERPASS[next++];
      const c = new AbortController();
      controllers.push(c);
      const timer = setTimeout(() => c.abort(), REQUEST_MS);
      fetch(url, { method: "POST", body, signal: c.signal })
        .then(async (res) => {
          if (!res.ok) throw new Error(`Overpass ${res.status}`);
          const json = await res.json();
          if (!Array.isArray(json.elements)) throw new Error("Bad answer");
          if (settled) return;
          finish();
          resolve(json);
        })
        .catch(() => {
          if (settled) return;
          if (++failed === OVERPASS.length) {
            finish();
            reject(new Error("Map servers are busy."));
          } else launch();
        })
        .finally(() => clearTimeout(timer));
    };
    launch();
  });
}

export type Tags = Record<string, string>;
export type Geom = { lat: number; lon: number }[];
export type Element =
  | { type: "node"; lat: number; lon: number; tags?: Tags }
  | { type: "way"; geometry?: Geom; tags?: Tags }
  | {
      type: "relation";
      tags?: Tags;
      members?: { type: string; role: string; geometry?: Geom }[];
    };

const ROAD_WIDTH: Record<string, number> = {
  motorway: 16,
  trunk: 14,
  primary: 12,
  secondary: 10,
  tertiary: 9,
  motorway_link: 7,
  trunk_link: 7,
  primary_link: 7,
  secondary_link: 7,
  residential: 7,
  unclassified: 7,
  living_street: 6,
  pedestrian: 6,
  service: 4,
  track: 3,
};
const PIERS = new Set(["pier", "breakwater", "groyne"]);

const PATHS = new Set([
  "footway",
  "path",
  "cycleway",
  "steps",
  "bridleway",
  "corridor",
]);

export function areaKind(t: Tags): AreaKind | null {
  const n = t.natural,
    l = t.landuse,
    s = t.leisure;
  if (
    n === "water" ||
    l === "reservoir" ||
    l === "basin" ||
    s === "swimming_pool" ||
    t.waterway === "riverbank"
  )
    return "water";
  if (n === "wood" || l === "forest" || s === "nature_reserve") return "forest";
  if (n === "beach" || n === "sand" || n === "bare_rock" || n === "scree")
    return "sand";
  if (s === "pitch" || s === "track" || s === "golf_course") return "pitch";
  if (
    s === "park" ||
    s === "garden" ||
    s === "playground" ||
    l === "recreation_ground" ||
    l === "cemetery" ||
    l === "village_green"
  )
    return "park";
  if (
    n === "scrub" ||
    n === "grassland" ||
    n === "heath" ||
    n === "wetland" ||
    l === "grass" ||
    l === "meadow"
  )
    return "grass";
  if (
    l === "farmland" ||
    l === "orchard" ||
    l === "vineyard" ||
    l === "allotments" ||
    l === "farmyard"
  )
    return "farm";
  if (l === "residential") return "residential";
  if (
    l === "industrial" ||
    l === "commercial" ||
    l === "retail" ||
    l === "railway" ||
    l === "construction"
  )
    return "industrial";
  if (t.amenity === "parking") return "parking";
  return null;
}

/** Joins open member ways of a multipolygon into closed rings. */
export function joinRings(parts: LatLng[][]): LatLng[][] {
  const rings: LatLng[][] = [];
  const open = parts.filter((p) => p.length > 1).map((p) => [...p]);
  const same = (a: LatLng, b: LatLng) => a[0] === b[0] && a[1] === b[1];
  while (open.length) {
    const ring = open.shift()!;
    let grew = true;
    while (!same(ring[0], ring[ring.length - 1]) && grew) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const p = open[i],
          end = ring[ring.length - 1];
        if (same(p[0], end)) ring.push(...p.slice(1));
        else if (same(p[p.length - 1], end)) ring.push(...p.reverse().slice(1));
        else continue;
        open.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (ring.length > 3) rings.push(ring);
  }
  return rings;
}

/** Turns an Overpass response into features in local meters, clipped to the square. */
export function parseFeatures(
  json: { elements?: Element[] },
  f: Frame,
): MapFeatures {
  const half = f.size / 2;
  const out: MapFeatures = {
    areas: [],
    roads: [],
    buildings: [],
    trees: [],
    waterways: [],
    piers: [],
  };
  const outlines: Building[] = [],
    parts: Building[] = [];
  const toLocal = (g: Geom): Point[] =>
    g.map((p) => project(f, [p.lat, p.lon]));
  const open = (ring: Point[]) => {
    if (ring.length > 1) {
      const a = ring[0],
        b = ring[ring.length - 1];
      if (a[0] === b[0] && a[1] === b[1]) return ring.slice(0, -1);
    }
    return ring;
  };
  const addRing = (raw: Point[], t: Tags, rawHoles: Point[][] = []) => {
    const ring = open(raw);
    if (ring.length < 3) return;
    const clipped = clipRing(ring, half);
    if (clipped.length < 3) return;
    const isPart = !!t["building:part"] && t["building:part"] !== "no";
    if ((t.building && t.building !== "no") || isPart) {
      const area = Math.abs(ringArea(clipped));
      if (area < 4) return;
      const holes = rawHoles
        .map((h) => clipRing(open(h), half))
        .filter((h) => h.length >= 3 && Math.abs(ringArea(h)) > 2);
      (isPart ? parts : outlines).push({
        ring: clipped,
        holes,
        part: isPart,
        ...buildingSpec(t, clipped, area),
      } satisfies Building);
      return;
    }
    const kind = areaKind(t);
    if (kind) out.areas.push({ kind, ring: clipped } satisfies Area);
  };
  for (const el of json.elements ?? []) {
    const t = el.tags ?? {};
    if (el.type === "node") {
      out.trees.push(project(f, [el.lat, el.lon]));
    } else if (el.type === "way" && el.geometry) {
      const line = toLocal(el.geometry);
      const closed =
        el.geometry.length > 3 &&
        el.geometry[0].lat === el.geometry[el.geometry.length - 1].lat &&
        el.geometry[0].lon === el.geometry[el.geometry.length - 1].lon;
      const bridge = !!t.bridge && t.bridge !== "no";
      // A passage through a building stays on the street; real tunnels don't.
      const tunnel =
        !!t.tunnel && t.tunnel !== "no" && t.tunnel !== "building_passage";
      if (PIERS.has(t.man_made ?? "")) {
        const width = t.man_made === "pier" ? 5 : 7;
        if (closed) {
          const ring = clipRing(open(line), half);
          if (ring.length >= 3) out.piers!.push({ ring, width });
        } else out.piers!.push({ line, width });
      } else if (t.highway && !t.area) {
        if (PATHS.has(t.highway))
          out.roads.push({ width: 2.2, kind: "path", line, bridge, tunnel });
        else if (ROAD_WIDTH[t.highway])
          out.roads.push({
            width: ROAD_WIDTH[t.highway],
            kind: "road",
            line,
            bridge,
            tunnel,
          });
      } else if (t.railway && !closed) {
        out.roads.push({ width: 4, kind: "rail", line, bridge, tunnel });
      } else if (t.waterway && !closed && !t.tunnel) {
        out.waterways.push({
          width: t.waterway === "river" ? 18 : t.waterway === "canal" ? 10 : 4,
          kind: "road",
          line,
        });
      } else if (closed) {
        addRing(line, t);
      }
    } else if (el.type === "relation" && el.members) {
      const list = el.members;
      const members = (inner: boolean) =>
        joinRings(
          list
            .filter(
              (m) =>
                m.type === "way" &&
                (m.role === "inner") === inner &&
                m.geometry,
            )
            .map((m) => m.geometry!.map((p) => [p.lat, p.lon] as LatLng)),
        ).map((r) => r.map((p) => project(f, p)));
      const inners = members(true);
      for (const ring of members(false))
        addRing(
          ring,
          t,
          inners.filter((h) => pointInRing(h[0], ring)),
        );
    }
  }
  // An outline with separate parts is drawn through its parts instead.
  const covered = (b: Building) =>
    parts.some((p) => pointInRing(centroid(p.ring), b.ring));
  out.buildings = [...outlines.filter((b) => !covered(b)), ...parts];
  // Large areas first so small ones draw on top of them.
  out.areas.sort(
    (a, b) => Math.abs(ringArea(b.ring)) - Math.abs(ringArea(a.ring)),
  );
  return out;
}

function centroid(ring: Point[]): Point {
  let x = 0,
    z = 0;
  for (const p of ring) {
    x += p[0];
    z += p[1];
  }
  return [x / ring.length, z / ring.length];
}
