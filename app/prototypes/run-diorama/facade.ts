import { Color } from "three";
import { hash } from "./geo";
import type { FacadeLook } from "./types";

type Rgb = [number, number, number];

/**
 * Builds one building's facade design. Measurements from the scan set the
 * main proportions (how much of the wall is glass, the glass colour, how
 * patchy and how tall it is); per-building seeds vary the details, so no
 * two facades come out the same.
 */
export function makeLook(
  seed: number,
  height: number,
  scan?: {
    /** Share of wall samples darker than the wall (window glass). */
    glassShare: number;
    /** Average colour of those dark samples. */
    glass: Rgb | null;
    /** Luminance spread across the wall (patchy = many small windows). */
    patchy: number;
    curtain: boolean;
    brown: boolean;
  },
): FacadeLook {
  const r = (k: number) => hash(seed * 97.1, k);
  if (scan?.curtain)
    return {
      winW: 0.9 + r(1) * 0.08,
      winH: 0.82 + r(2) * 0.12,
      winY: 0.04 + r(3) * 0.06,
      arch: 0,
      mullions: Math.floor(r(4) * 3),
      sill: 0.1,
      band: 0.2 + r(5) * 0.5,
      pilaster: r(6) * 0.4,
      glass: glassHex(scan.glass, r(7)),
      floor: 3.6 + r(8) * 0.8,
    };
  const share = Math.min(
    0.7,
    Math.max(0.16, scan ? scan.glassShare * 0.9 + 0.1 : 0.25 + r(9) * 0.3),
  );
  // Split the glass share into a width and height with a per-building lean.
  const lean = 0.65 + r(10) * 0.7;
  let winW = Math.sqrt(share) * lean;
  let winH = share / winW;
  winW = Math.min(0.86, Math.max(0.22, winW));
  winH = Math.min(0.78, Math.max(0.3, winH));
  const brown = scan?.brown ?? r(11) < 0.3;
  return {
    winW,
    winH,
    winY: Math.min(0.92 - winH, 0.16 + r(12) * 0.14),
    arch: brown && height < 30 ? (r(13) < 0.55 ? 1 : 0) : r(13) < 0.08 ? 1 : 0,
    mullions:
      height > 40 ? 1 + Math.floor(r(14) * 3) : Math.floor(r(14) * r(15) * 4),
    sill: brown ? 0.6 + r(16) * 0.4 : r(16) * 0.8,
    band: (scan?.patchy ?? 0) > 0.09 ? 0.6 + r(17) * 0.4 : r(17) * 0.7,
    pilaster: r(18) < 0.35 ? 0.4 + r(19) * 0.6 : 0,
    glass: glassHex(scan?.glass ?? null, r(20)),
    floor: height < 20 ? 2.9 + r(21) * 0.8 : 3.2 + r(21) * 0.9,
  };
}

/** A toy glass colour: the scan's window colour pushed toward sky blue. */
function glassHex(rgb: Rgb | null, t: number) {
  const c = new Color().setHSL(0.55 + t * 0.06, 0.5, 0.42);
  if (rgb) {
    const scanned = new Color().setRGB(...rgb);
    const hsl = { h: 0, s: 0, l: 0 };
    scanned.getHSL(hsl);
    if (hsl.s > 0.1) c.setHSL(hsl.h, Math.min(0.6, hsl.s + 0.25), 0.4);
  }
  return "#" + c.getHexString();
}
