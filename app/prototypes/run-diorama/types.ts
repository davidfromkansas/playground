/** One run, baked in from Strava. `polyline` is Google's encoded polyline format. */
export type Run = {
  id: string;
  name: string;
  date: string;
  /** Local start time from Strava, e.g. "2026-11-07T11:30:48". */
  start?: string;
  distanceKm: number;
  /** From Strava when connected; older saved runs may lack them. */
  movingSec?: number;
  elapsedSec?: number;
  /** Total climb in meters. */
  climbM?: number;
  /** Average heart rate, when recorded. */
  heartRate?: number;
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
  /** Runs underground (OSM tunnel=*): hidden, with a portal where it surfaces. */
  tunnel?: boolean;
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
  /** This building's own facade design, drawn procedurally (see facade.ts). */
  look?: FacadeLook;
  /** Window spacing along the wall in meters (default BAY). */
  bay?: number;
  /** Coloured stripes wrapped around the walls, such as a shopfront or cornice. */
  bands?: { from: number; to: number; color: string }[];
};

/**
 * One building's facade, as numbers a shader draws from. Sizes are fractions
 * of a window cell (one bay wide, one floor tall).
 */
export type FacadeLook = {
  /** Window width and height, and sill height, as fractions of the cell. */
  winW: number;
  winH: number;
  winY: number;
  /** 0 square-headed, 1 round-arched. */
  arch: number;
  /** Vertical glazing bars per window (0–3). */
  mullions: number;
  /** Strength of sills/lintels, floor bands and pilasters between bays (0–1). */
  sill: number;
  band: number;
  pilaster: number;
  /** Glass colour (sRGB hex). */
  glass: string;
  /** Floor height in meters. */
  floor: number;
};

/**
 * ESA WorldCover classes over the square (n × n, rows north to south):
 * 10 trees, 20 shrubs, 30 grass, 40 crops, 50 built-up, 60 bare, 70 snow,
 * 80 water, 90 wetland, 95 mangroves, 100 moss; 0 unknown.
 */
export type LandCover = { n: number; data: Uint8Array };

export type MapFeatures = {
  /** Satellite land cover, painted under the mapped areas where it loaded. */
  cover?: LandCover | null;
  areas: Area[];
  roads: Road[];
  buildings: Building[];
  trees: Point[];
  waterways: Road[];
  /** Piers, breakwaters and groynes: decks standing just above the water. */
  piers?: Pier[];
  /** Bridge towers, anchorages and outlines from OpenStreetMap, if loaded. */
  bridgeParts?: BridgeParts | null;
};

/** A mapped bridge support: tower, anchorage or abutment, or pier. */
export type BridgeSupport = {
  kind: "pylon" | "abutment" | "pier";
  ring: Point[];
  /** Meters above the ground or water, where mapped. */
  height?: number;
  color?: string;
};
export type BridgeParts = {
  supports: BridgeSupport[];
  /** Bridge outlines (man_made=bridge) and their structure type. */
  outlines: { ring: Point[]; structure?: string; name?: string }[];
};

/** A pier as an outline (`ring`) or, for narrow ones, a centre line. */
export type Pier = { ring?: Point[]; line?: Point[]; width: number };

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
