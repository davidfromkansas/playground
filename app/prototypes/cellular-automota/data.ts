import type { Settings } from "./types";
export const storageKey = "playground:cellular-automota:v1";
export const defaults: Settings = {
  speed: 3,
  cellSize: 44,
  density: 28,
  reseed: true,
  flowers: Array.from({ length: 16 }, (_, i) => i),
};
/** Species names, in the order species.ts builds them. */
export const flowerNames = [
  "Sunflower",
  "Tulip",
  "Rose",
  "Lotus",
  "Orchid",
  "Daisy",
  "Poppy",
  "Lily",
  "Bird of paradise",
  "Iris",
  "Dahlia",
  "Peony",
  "Hibiscus",
  "Gerbera",
  "Protea",
  "Chrysanthemum",
] as const;
export const controls = [
  { key: "speed", label: "Generations / sec", min: 1, max: 10 },
  { key: "cellSize", label: "Plot size", min: 30, max: 80 },
  { key: "density", label: "Seed density %", min: 10, max: 50 },
] as const;
export function isSettings(value: unknown): value is Settings {
  if (!value || typeof value !== "object") return false;
  const v = value as Settings;
  const f = v.flowers;
  return (
    typeof v.reseed === "boolean" &&
    Array.isArray(f) &&
    f.length > 0 &&
    f.every((k) => Number.isInteger(k) && k >= 0 && k < flowerNames.length) &&
    controls.every((c) => {
      const n = v[c.key];
      return Number.isInteger(n) && n >= c.min && n <= c.max;
    })
  );
}
/** Pixel-art ground colours (sRGB hex), used by ground.ts. */
export const pixelGround = {
  dirt: 0xd9ac70,
  dirtLight: 0xe6bf88,
  dirtDark: 0xc49662,
  dirtSpeck: 0xb08552,
  pebble: 0xbfae94,
  pebbleLight: 0xdcccb0,
  pebbleShade: 0x927f64,
  tuft: 0x6aa43c,
  tuftDark: 0x4f8a2e,
  tuftLight: 0x8cc455,
  soil: 0x6e4a2c,
  soilSpeck: 0x654227,
  furrow: 0x5a3a21,
  ridge: 0x7a5534,
  rim: 0x3e2614,
  twig: 0x8a6237,
} as const;
/** Scene palette. WebGL materials need literal colors, so they live here. */
export const scene = {
  wilt: 0x8a6a3c,
  grid: {
    dark: { color: 0x5ff6ff, strength: 0.425 },
    light: { color: 0xd8fff6, strength: 0.25 },
  },
  light: {
    light: {
      sky: 0xdfefff,
      ground: 0x9a7444,
      sun: 0xfff2d6,
      sunI: 2.4,
      hemiI: 1.25,
    },
    dark: {
      sky: 0x8fa6d8,
      ground: 0x2e2216,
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
  tulipBase: 0xffe066,
  tulipDeep: 0xd0186e,
  tulip: 0xff3d96,
  tulipTip: 0xff8cc4,
  roseBase: 0x5a0014,
  rose: 0xb3102b,
  roseTip: 0xe0283f,
  roseLeafDark: 0x1f4f1a,
  roseLeaf: 0x3f8030,
  daisyBase: 0xe8e4c8,
  daisy: 0xfbfbf5,
  daisyTip: 0xffffff,
  daisyEyeDark: 0xc98a00,
  daisyEye: 0xffcc1f,
  poppyEye: 0x1a0a0a,
  poppyDeep: 0xe0340a,
  poppy: 0xff6a14,
  poppyStamen: 0x231222,
  poppyPod: 0x8c9a55,
  lilyThroat: 0xfff0a8,
  lilyLight: 0xffd6e2,
  lily: 0xff7fa6,
  lilyTip: 0xe84a7f,
  lilySpot: 0x9c1240,
  lilyFilament: 0xd8e6a6,
  lilyAnther: 0xb8481a,
  lotusBase: 0xfff6ec,
  lotusLight: 0xffd0e2,
  lotusTip: 0xff5c9e,
  lotusStamen: 0xffd23a,
  lotusStamenDark: 0xe8a500,
  lotusPod: 0xd8e04a,
  lotusSeed: 0x8a8a20,
  orchidEye: 0xffffff,
  orchidDeep: 0xf06ad8,
  orchid: 0xd0249f,
  orchidLipEye: 0xffd84a,
  orchidLip: 0x8a0a5c,
  orchidColumn: 0xfff4f8,
  orchidLeafDark: 0x1f5a2a,
  orchidLeaf: 0x3e8a3e,
  bopBeakBase: 0x2e5a3a,
  bopBeak: 0x6a3a6a,
  bopBeakTip: 0xc0306a,
  bopOrangeDeep: 0xff6a00,
  bop: 0xffb020,
  bopBlueDeep: 0x1f2fb0,
  bopBlue: 0x4a7aff,
  irisLight: 0xb9a8ff,
  iris: 0x7a5cff,
  irisDeep: 0x4a22c8,
  irisVein: 0xffffff,
  irisBeard: 0xffc21a,
  dahliaDeep: 0xb0081f,
  dahlia: 0xf0322a,
  dahliaTip: 0xffd23a,
  peonyDeep: 0xe0447e,
  peony: 0xff86b0,
  peonyLight: 0xffd0e0,
  hibEye: 0xb0102a,
  hibDeep: 0xffb000,
  hib: 0xffe14a,
  hibColumn: 0xffe9a8,
  hibPollen: 0xffb800,
  gerberaDeep: 0xe0204a,
  gerbera: 0xff4f6e,
  gerberaTip: 0xff8a9c,
  gerberaFringe: 0xffd84a,
  gerberaEyeDark: 0x1e2a10,
  gerberaEye: 0x5a6a1a,
  proteaDeep: 0xc0305a,
  protea: 0xff7aa0,
  proteaTip: 0xffd0de,
  proteaFluff: 0xf6eef2,
  proteaFluffTip: 0xd8b8c8,
  proteaLeafDark: 0x3a5a2a,
  proteaLeaf: 0x7a9a5a,
  mumDeep: 0x8a2ec8,
  mum: 0xc07ae8,
  mumTip: 0xf0d0ff,
} as const;
