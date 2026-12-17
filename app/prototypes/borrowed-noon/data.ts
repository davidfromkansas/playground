export const eras = [
  {
    start: 0,
    name: "Mild season",
    short: "Mild",
    detail: "One nearby sun keeps the seas open.",
  },
  {
    start: 90,
    name: "Long freeze",
    short: "Freeze",
    detail: "All three suns recede. Ice spreads toward the equator.",
  },
  {
    start: 270,
    name: "Three-sun heat wave",
    short: "Heat",
    detail: "Three suns converge. The ice vanishes and oceans boil.",
  },
  {
    start: 360,
    name: "Recovery",
    short: "Recovery",
    detail: "Two suns drift away. Rain returns to the lowlands.",
  },
];

export const duration = 450;
export const speeds = [0.2, 2, 8, 40];
export const events = [
  {
    at: 55,
    name: "Syzygy",
    detail: "Three suns line up. A moon cuts a dark disc into their light.",
  },
  {
    at: 125,
    name: "Eternal night",
    detail: "The last sun sinks below the ridge. The valley freezes over.",
  },
  {
    at: 187,
    name: "False spring",
    detail: "A brief thaw opens the river. The glaciers outlast the warmth.",
  },
  {
    at: 241,
    name: "Gravitational slingshot",
    detail: "A close pass whips the planet into a new arc.",
  },
  {
    at: 284,
    name: "Triple sunrise",
    detail:
      "Three dawns break over the same valley, each casting its own shadow.",
  },
  {
    at: 315,
    name: "Solar inferno",
    detail: "The seas boil into towers of steam.",
  },
  {
    at: 351,
    name: "Tidal catastrophe",
    detail: "The crust buckles and a wall of water sweeps inland.",
  },
];
export const shots = [
  "Tour",
  "Celestial",
  "System",
  "Orbit",
  "Clouds",
  "Surface",
  "Free",
] as const;

// Decade, surface temperature, depth of each sun, camera distance.
export const keys = [
  [0, 18, 4, 18, 11, 5],
  [23, 22, 3.8, 14, 15, 4.6],
  [45, 20, 4, 8, 12, 1.009],
  [65, 13, 4, 8, 12, 1.009],
  [90, 0, 8, 18, 17, 5],
  [119, -73, 27, 25, 30, 1.009],
  [135, -91, 32, 28, 36, 1.009],
  [160, -85, 25, 27, 32, 6.2],
  [181, 4, 6, 18, 21, 1.009],
  [187, 15, 5, 16, 20, 1.009],
  [196, -7, 10, 20, 24, 1.009],
  [218, -74, 25, 35, 24, 25],
  [241, -45, 2, 14, 16, 19],
  [255, -24, 10, 9, 10, 5.2],
  [270, 32, 6, 7, 6, 1.009],
  [291, 64, 5, 6, 6, 1.009],
  [315, 154, 2.4, 2, 2.7, 5],
  [345, 105, 3, 5, 6, 1.009],
  [357, 81, 3, 6, 5, 1.009],
  [380, 46, 4, 11, 9, 1.14],
  [415, 23, 4.2, 16, 10, 5.4],
  [duration, 18, 4, 18, 11, 5],
];
