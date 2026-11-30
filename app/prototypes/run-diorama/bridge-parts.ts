import { project } from "./geo";
import { overpass, type Element } from "./osm";
import type { BridgeParts, Frame, Point } from "./types";

/**
 * What the map knows about the bridges in a square, beyond their roads:
 * towers ("bridge:support=pylon"), anchorages and abutments, piers, and each
 * bridge's outline with its structure type (suspension, cable-stayed, arch,
 * beam…). Mappers record towers with their real footprint, height and
 * colour, so these are drawn as they are instead of guessed from the scan.
 */
export function loadBridgeParts(f: Frame): Promise<BridgeParts> {
  // A little beyond the square, so a tower just outside it still holds up
  // the cables that cross into it.
  const m = 0.012;
  const b = `(${f.south - m},${f.west - m},${f.north + m},${f.east + m})`;
  const query = `[out:json][timeout:25];
(
  way["bridge:support"]${b};
  way["man_made"="bridge"]${b};
);
out geom qt;`;
  return overpass(query).then((json) =>
    parseBridgeParts(json.elements ?? [], f),
  );
}

const STRUCTURES = new Set([
  "suspension",
  "simple-suspension",
  "cable-stayed",
  "arch",
  "truss",
  "beam",
  "cantilever",
]);

export function parseBridgeParts(elements: Element[], f: Frame): BridgeParts {
  const half = f.size / 2;
  const out: BridgeParts = { supports: [], outlines: [] };
  for (const el of elements) {
    if (el.type !== "way" || !el.geometry || el.geometry.length < 4) continue;
    const t = el.tags ?? {};
    const ring: Point[] = el.geometry.map((g) => project(f, [g.lat, g.lon]));
    ring.pop();
    // Outlines far outside the square don't matter.
    if (
      !ring.some(
        ([x, z]) => Math.abs(x) < half + 1500 && Math.abs(z) < half + 1500,
      )
    )
      continue;
    const support = t["bridge:support"];
    if (support) {
      const material = t.material ?? "";
      out.supports.push({
        kind:
          support === "pylon" || support === "tower"
            ? "pylon"
            : support === "abutment" || support === "anchorage"
              ? "abutment"
              : "pier",
        ring,
        height: parseFloat(t.height ?? "") || undefined,
        color:
          t["building:colour"] ??
          t.colour ??
          (material === "steel" ? "#8f9aa6" : material ? "#d6d0c4" : undefined),
      });
    } else {
      const s = t["bridge:structure"] ?? t.bridge ?? "";
      out.outlines.push({
        ring,
        structure: STRUCTURES.has(s) ? s : undefined,
        name: t.name,
      });
    }
  }
  return out;
}
