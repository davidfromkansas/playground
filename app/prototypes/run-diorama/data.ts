import type { Run, Settings } from "./types";

export const storageKey = "playground:run-diorama:v1";

/**
 * Fallback run, shown until the signed-in runs load (or if none are set).
 * Real Strava runs come from /api/run-diorama/runs, never from the repo.
 */
export const sampleRuns: Run[] = [
  {
    id: "sample",
    name: "Sample loop (Central Park Reservoir)",
    date: "2026-11-29",
    distanceKm: 2.5,
    polyline:
      "uq|wFhdlbMk@]i@[k@Yk@Wk@Um@Sk@Ok@Ok@Kk@Ik@Gk@Ei@Ci@?g@@g@Be@De@Hc@Ja@Ja@N]R]R[TYXWXU\\S\\Q^O`@Mb@Kd@Gd@Gh@Cf@Ah@?j@@j@Dl@Dj@Hl@Jn@Ll@Nl@Pn@Rl@Vl@Vl@Xl@Zj@\\j@^h@`@h@`@h@b@d@d@d@d@d@f@`@h@`@f@^j@\\h@Zj@Xj@Vj@Tl@Rj@Nj@Nj@Jj@Hj@Fj@Dh@Bh@?f@Af@Cd@Ed@Ib@K`@K`@O\\S\\SZUXYVYT]R]P_@Na@Lc@Je@Fe@Fi@Bg@@i@?k@Ak@Em@Ek@Im@Ko@Mm@Om@Qo@Sm@Wm@Wm@Ym@[k@]k@_@i@a@i@a@i@c@e@e@e@e@e@g@a@i@a@g@_@",
  },
];

export const defaults: Settings = {
  run: sampleRuns[0].id,
  // The square fits the run's longest side plus a small margin, so the
  // city isn't built far beyond where the run went.
  padding: 8,
  relief: 2,
  buildings: true,
  trees: true,
  spin: false,
  animate: true,
};

export const ranges = [
  {
    key: "padding",
    label: "Surroundings",
    unit: "%",
    min: 4,
    max: 80,
    step: 2,
  },
  { key: "relief", label: "Hill height", unit: "×", min: 1, max: 6, step: 0.5 },
] as const;

export const toggles = [
  { key: "buildings", label: "Buildings" },
  { key: "trees", label: "Trees" },
  { key: "animate", label: "Draw the run" },
  { key: "spin", label: "Turntable" },
] as const;

export function isSettings(v: unknown): v is Settings {
  if (!v || typeof v !== "object") return false;
  const s = v as Settings;
  return (
    typeof s.run === "string" &&
    ranges.every(
      (r) =>
        typeof s[r.key] === "number" && s[r.key] >= r.min && s[r.key] <= r.max,
    ) &&
    toggles.every((t) => typeof s[t.key] === "boolean")
  );
}

/**
 * Model colours. WebGL and the map texture need literal colours, so they live
 * here rather than in theme tokens; the diorama looks the same in both themes.
 */
export const palette = {
  land: "#a6d37a",
  grass: "#98d36c",
  park: "#7fcc5c",
  forest: "#4fa34f",
  farm: "#d6cf8f",
  sand: "#eee4c8",
  snow: "#f4f7f8",
  wetland: "#7fbf8f",
  pitch: "#7dbb6a",
  pitchLine: "#e9f3df",
  residential: "#b3cc8e",
  industrial: "#cfc9bd",
  paving: "#cdc8be",
  water: "#3fa6e0",
  road: "#5d636c",
  curb: "#e4e0d6",
  roadLine: "#ffffff",
  centreLine: "#f2c230",
  path: "#ead9ae",
  rail: "#8c7f74",
  railTie: "#5b5049",
  footprint: "#d6d0c4",
  soil: ["#6b8f4a", "#8a6a48", "#755a3e", "#5f4a35"],
  base: "#3f3328",
  wall: ["#efe7da", "#e6d8c5", "#d9cdbd", "#f3eee6", "#d8c3a8", "#c9b8a3"],
  roof: ["#b7695a", "#8f8d89", "#a8a29a", "#c98f6a", "#7d7a76"],
  canopy: ["#4f9447", "#5e9f4a", "#41853f", "#6fa852"],
  trunk: "#7a5a3c",
  rooftop: "#e6e2da",
  tank: "#b07a4f",
  tankRoof: "#5e4a3a",
  tankLegs: "#4a4542",
  glassDark: "#6fa3cf",
  glassLight: "#cde6f7",
  route: "#fc5200",
  runner: "#ffffff",
  start: "#2fb36b",
  finish: "#1f1f1f",
};
