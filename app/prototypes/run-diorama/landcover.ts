import type { Frame, LandCover } from "./types";

/**
 * ESA WorldCover classes for the square, from our own endpoint (the source
 * files can't be read from the browser). Rows run north to south.
 */
export async function loadLandcover(f: Frame): Promise<LandCover> {
  const q = new URLSearchParams({
    s: f.south.toFixed(6),
    w: f.west.toFixed(6),
    n: f.north.toFixed(6),
    e: f.east.toFixed(6),
  });
  const res = await fetch(`/api/run-diorama/landcover?${q}`);
  if (!res.ok) throw new Error(`Land cover ${res.status}`);
  const json = (await res.json()) as { n: number; data: string };
  const bytes = Uint8Array.from(atob(json.data), (c) => c.charCodeAt(0));
  if (bytes.length !== json.n * json.n) throw new Error("Bad land cover");
  return { n: json.n, data: bytes };
}

/** The class at a local point (x east, z south, meters from the centre). */
export function coverAt(c: LandCover, f: Frame, x: number, z: number) {
  const i = Math.floor((x / f.size + 0.5) * c.n),
    j = Math.floor((z / f.size + 0.5) * c.n);
  if (i < 0 || j < 0 || i >= c.n || j >= c.n) return 0;
  return c.data[j * c.n + i];
}
