/** One run, baked in from Strava. `polyline` is Google's encoded polyline format. */
export type Run = {
  id: string;
  name: string;
  date: string;
  distanceKm: number;
  polyline: string;
};

export type Settings = {
  run: string;
  padding: number;
  relief: number;
  buildings: boolean;
  trees: boolean;
  spin: boolean;
  animate: boolean;
};

export type Point = [number, number];
export type LatLng = [number, number];

/** A square cutout in local meters, centred on (lat0, lng0). x grows east, z grows south. */
export type Frame = {
  lat0: number;
  lng0: number;
  size: number;
  south: number;
  west: number;
  north: number;
  east: number;
};

export type AreaKind =
  | "water"
  | "forest"
  | "park"
  | "grass"
  | "farm"
  | "sand"
  | "pitch"
  | "residential"
  | "industrial"
  | "parking";

export type Area = { kind: AreaKind; ring: Point[] };
export type Road = {
  width: number;
  kind: "road" | "path" | "rail";
  line: Point[];
  /** Carried on a bridge or viaduct (OSM bridge=*). */
  bridge?: boolean;
  /** Deck height (diorama meters) at each point of `line`, for bridges. */
  heights?: number[];
};
export type RoofShape =
  | "flat"
  | "gabled"
  | "hipped"
  | "pyramidal"
  | "dome"
  | "onion"
  | "round"
  | "skillion"
  | "gambrel"
  | "mansard";

/**
 * One building or building part, following OpenStreetMap's Simple 3D
 * Buildings tags. Heights are meters above the ground.
 */
export type Building = {
  ring: Point[];
  holes: Point[][];
  /** Top of the walls. */
  wallTop: number;
  /** Bottom of the walls (above ground for upper parts of a tower). */
  minHeight: number;
  roofShape: RoofShape;
  roofHeight: number;
  /** True when the ridge runs across the long side (roof:orientation=across). */
  across: boolean;
  wallColor: string;
  roofColor: string;
  /** Draw window rows on the walls. */
  windows: boolean;
  /** An outline that has separate parts; hidden when its parts are drawn. */
  part: boolean;
  /** Window spacing along the wall in meters (default BAY). */
  bay?: number;
  /** Coloured stripes wrapped around the walls, such as a shopfront or cornice. */
  bands?: { from: number; to: number; color: string }[];
};

export type MapFeatures = {
  areas: Area[];
  roads: Road[];
  buildings: Building[];
  trees: Point[];
  waterways: Road[];
};

/** Elevation grid in meters, `n` × `n` samples spanning the whole square. */
export type Terrain = {
  n: number;
  heights: Float32Array;
  min: number;
  max: number;
};

export type SceneData = {
  frame: Frame;
  route: Point[];
  terrain: Terrain;
  features: MapFeatures | null;
};
