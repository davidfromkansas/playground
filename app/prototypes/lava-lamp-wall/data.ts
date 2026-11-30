import type { Settings } from "./types";

export const storageKey = "playground:lava-lamp-wall:v1";

/** 20 lamps across, 5 shelves high: the "about 100" lamps of the lobby wall. */
export const COLS = 20;
export const ROWS = 5;
export const LAMPS = COLS * ROWS;
export const MAX_BLOBS = 7;

/** Size of the "lobby camera" photo that gets hashed. */
export const CAPTURE_W = 160;
export const CAPTURE_H = 120;

export const defaults: Settings = { speed: 5, heat: 5, blobs: 5, interval: 3 };

export const controls = [
  { key: "speed", label: "Lava speed", min: 1, max: 10 },
  { key: "heat", label: "Heat", min: 1, max: 10 },
  { key: "blobs", label: "Blobs per lamp", min: 2, max: MAX_BLOBS },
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
 * Lamp colours for the WebGL scene only (shaders cannot read CSS tokens).
 * Each pair is [wax, liquid], echoing the mixed colours on the real wall.
 */
export const lampColors: [number, number][] = [
  [0xff4a1c, 0xffb347],
  [0xff2d6f, 0x7a2cff],
  [0xffd21f, 0xff6a00],
  [0x3df27a, 0x0b8fff],
  [0xff5ad1, 0x2a6bff],
  [0xff7b00, 0xff2a2a],
  [0x9b5cff, 0x00c2ff],
  [0x2ee6d6, 0x1e3cff],
];

export const scene = {
  dark: { room: 0x0b0d10, wall: 0x15181c, shelf: 0x2a2420, metal: 0x9aa0a8 },
  light: { room: 0xd9d6cf, wall: 0xc8c3b9, shelf: 0x7a6a58, metal: 0xb8bcc2 },
};

/** Glass radius (in lamp units) at height y in 0..1. Shared by sim and shader. */
export function glassRadius(y: number) {
  return 0.11 + 0.07 * Math.sin(Math.PI * Math.min(1, y * 1.15 + 0.08)) - 0.04 * y;
}
