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
};
export type Building = { ring: Point[]; height: number };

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
