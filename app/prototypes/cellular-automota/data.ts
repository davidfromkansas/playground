import type { Settings } from "./types";
export const storageKey = "playground:cellular-automota:v1";
export const defaults: Settings = {
  speed: 3,
  cellSize: 44,
  density: 28,
  reseed: true,
};
export const controls = [
  { key: "speed", label: "Generations / sec", min: 1, max: 10 },
  { key: "cellSize", label: "Plot size", min: 30, max: 80 },
  { key: "density", label: "Seed density %", min: 10, max: 50 },
] as const;
export function isSettings(value: unknown): value is Settings {
  if (!value || typeof value !== "object") return false;
  const v = value as Settings;
  return (
    typeof v.reseed === "boolean" &&
    controls.every((c) => {
      const n = v[c.key];
      return Number.isInteger(n) && n >= c.min && n <= c.max;
    })
  );
}
/** Scene palette. WebGL materials need literal colors, so they live here. */
export const scene = {
  grass: [0x3d7426, 0x447d2a, 0x3a6e24, 0x4a852e],
  blade: [0x7cc447, 0x8fd055, 0x6ab83d, 0xa2d860, 0x5ea935],
  soil: 0x6b4a2b,
  wilt: 0x8a6a3c,
  grid: {
    dark: { color: 0x5ff6ff, strength: 0.425 },
    light: { color: 0xd8fff6, strength: 0.25 },
  },
  light: {
    light: {
      sky: 0xdfefff,
      ground: 0x4a6b2a,
      sun: 0xfff2d6,
      sunI: 2.4,
      hemiI: 1.25,
    },
    dark: {
      sky: 0x8fa6d8,
      ground: 0x223018,
      sun: 0xc9d6ff,
      sunI: 1.5,
      hemiI: 0.75,
    },
  },
} as const;
/** Flower model colours (sRGB hex), used by species.ts. */
export const flowerColors = {
  stem: 0x4f8f34,
  stemDark: 0x2c5a1f,
  leafDark: 0x2a6420,
  leafLight: 0x5fae40,
  vein: 0x86c463,
  sunBase: 0xd9780a,
  sunMid: 0xffb81c,
  sunTip: 0xffd94a,
  sunSeedDark: 0x2a1505,
  sunSeed: 0x4a2a0c,
  sunRim: 0x7a6a1a,
  tulipBase: 0xf2c230,
  tulipDeep: 0xb0102c,
  tulip: 0xe02a3c,
  tulipTip: 0xff5a5f,
  roseBase: 0x5a0014,
  rose: 0xb3102b,
  roseTip: 0xe0283f,
  roseLeafDark: 0x1f4f1a,
  roseLeaf: 0x3f8030,
  fmnEye: 0xfff0a0,
  fmnLight: 0x9cc4ff,
  fmn: 0x4f86ee,
  lavDeep: 0x5a2fb0,
  lav: 0xa47cf0,
  lavLeafDark: 0x52694a,
  lavLeaf: 0x8fa883,
  daisyBase: 0xe8e4c8,
  daisy: 0xfbfbf5,
  daisyTip: 0xffffff,
  daisyEyeDark: 0xc98a00,
  daisyEye: 0xffcc1f,
  poppyEye: 0x1a0a0a,
  poppyDeep: 0xc8200f,
  poppy: 0xff4a1f,
  poppyStamen: 0x231222,
  poppyPod: 0x8c9a55,
  lilyThroat: 0xfff0a8,
  lilyLight: 0xffd6e2,
  lily: 0xff7fa6,
  lilyTip: 0xe84a7f,
  lilySpot: 0x9c1240,
  lilyFilament: 0xd8e6a6,
  lilyAnther: 0xb8481a,
  hydBlue: 0x6f8ff0,
  hydViolet: 0xb08ae6,
  hydEye: 0xeef2ff,
  hydLeafDark: 0x1f5a22,
  hydLeaf: 0x4a8f3a,
  mariDeep: 0xd04a00,
  mari: 0xff8a0a,
  mariTip: 0xffc23a,
} as const;
