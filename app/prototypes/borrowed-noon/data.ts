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
export const speeds = [2, 6, 18];

// Day, surface temperature, depth of each sun, camera distance.
export const keys = [
  [0, 18, 4, 18, 11, 5],
  [65, 22, 3.8, 14, 15, 4.6],
  [90, 0, 8, 18, 17, 5],
  [170, -91, 32, 28, 36, 6.2],
  [235, -76, 25, 35, 24, 5.7],
  [270, 32, 6, 7, 6, 5.2],
  [315, 154, 2.4, 2, 2.7, 4.6],
  [360, 79, 3, 6, 5, 4.9],
  [415, 23, 4.2, 16, 10, 5.4],
  [duration, 18, 4, 18, 11, 5],
];
