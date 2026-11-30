import type { Settings } from "./types";

export const storageKey = "playground:lava-lamp-wall:v2";

/** 20 lamps across, 5 shelves high: the "about 100" lamps of the lobby wall. */
export const COLS = 20;
export const ROWS = 5;
export const LAMPS = COLS * ROWS;
/** Wax particles per lamp at the largest "Wax" setting. */
export const MAX_PARTICLES = 64;

/** Wax density volume per lamp (voxels), packed into one 3D texture atlas. */
export const VOX = { x: 12, y: 32, z: 12 } as const;
/** Half-width of a lamp's volume box and its vertical range, in lamp units. */
export const VOL_R = 0.19;
export const VOL_Y0 = -0.02;
export const VOL_Y1 = 1.02;

/** Size of the "lobby camera" photo that gets hashed. */
export const CAPTURE_W = 160;
export const CAPTURE_H = 120;

export const defaults: Settings = { speed: 5, heat: 5, wax: 6, interval: 3 };

export const controls = [
  { key: "speed", label: "Time speed", min: 1, max: 10 },
  { key: "heat", label: "Bulb heat", min: 1, max: 10 },
  { key: "wax", label: "Wax", min: 3, max: 8 },
  { key: "interval", label: "Photo every (s)", min: 1, max: 10 },
] as const;

export function isSettings(value: unknown): value is Settings {
  return (
    !!value &&
    typeof value === "object" &&
    controls.every((c) => {
      const n = (value as Settings)[c.key];
      return Number.isInteger(n) && n >= c.min && n <= c.max;
    })
  );
}

/**
 * South Park Commons NYC: 650 Broadway, 5th floor (NoHo).
 * The room is aligned with the Manhattan street grid, which runs about 29°
 * east of true north, and the lobby camera looks "uptown" along it.
 */
export const site = {
  name: "South Park Commons",
  address: "650 Broadway, 5th floor",
  lat: 40.7262,
  lon: -73.996,
  timeZone: "America/New_York",
  gridBearing: 29,
  floorHeightM: 18,
};

/** World scale: 1 unit = 0.25 m (a lava lamp's glass is 1 unit tall). */
export const M = 4;
export const room = {
  half: 22,
  floor: -5.2,
  height: 12.8,
  mullion: 6,
};

/**
 * Lamp colours for the WebGL scene only (shaders cannot read CSS tokens).
 * Each pair is [wax, liquid], echoing the mixed colours on the real wall.
 */
export const lampColors: [number, number][] = [
  [0xff3b12, 0xffa040],
  [0xff2d6f, 0x6a28e8],
  [0xffc21a, 0xff5a00],
  [0x3df27a, 0x0b7bff],
  [0xff4fc8, 0x2a5bff],
  [0xff6a00, 0xff2222],
  [0x9b5cff, 0x00b2ff],
  [0x2ee6d6, 0x1e3cff],
];

export const palette = {
  floor: 0x6a6660,
  ceiling: 0xe8e6e1,
  mullion: 0x2b2d30,
  shelf: 0x3a2c22,
  metal: 0xb4b8be,
};

/** Glass radius (in lamp units) at height y in 0..1. Shared by sim and shader. */
export function glassRadius(y: number) {
  return 0.11 + 0.07 * Math.sin(Math.PI * Math.min(1, y * 1.15 + 0.08)) - 0.04 * y;
}
