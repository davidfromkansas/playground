import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Point, Road } from "./types";

const WALL = "#cdc6b8";
const MOUTH = "#1d1f22";

/**
 * Tunnel portals: where a tunnel meets a street on the surface, a concrete
 * headwall with a dark mouth, facing the street. The tunnel itself stays
 * hidden underground.
 */
export function tunnelPortals(
  roads: Road[],
  y: (x: number, z: number) => number,
  size: number,
) {
  const group = new THREE.Group();
  const key = ([x, z]: Point) => `${Math.round(x)},${Math.round(z)}`;
  // Every point a surface road passes, so a portal sits only where the
  // tunnel really comes up to the street.
  const surface = new Set<string>();
  for (const r of roads)
    if (!r.tunnel) for (const p of r.line) surface.add(key(p));
  const half = size / 2 - 4;
  const walls: THREE.BufferGeometry[] = [];
  const mouths: THREE.BufferGeometry[] = [];
  const seen = new Set<string>();
  for (const r of roads) {
    if (!r.tunnel || r.kind === "path" || r.line.length < 2) continue;
    const L = r.line;
    for (const [end, next] of [
      [L[0], L[1]],
      [L[L.length - 1], L[L.length - 2]],
    ]) {
      const k = key(end);
      if (!surface.has(k) || seen.has(k)) continue;
      if (Math.abs(end[0]) > half || Math.abs(end[1]) > half) continue;
      seen.add(k);
      // Into the hill: from the portal toward the tunnel's next point.
      const dx = next[0] - end[0],
        dz = next[1] - end[1];
      const l = Math.hypot(dx, dz) || 1;
      const ang = Math.atan2(-dz / l, dx / l);
      const w = (r.kind === "rail" ? 8 : r.width) + 1;
      const g = y(end[0], end[1]);
      const place = (geo: THREE.BufferGeometry, along: number) =>
        geo
          .rotateY(ang)
          .translate(end[0] + (dx / l) * along, g, end[1] + (dz / l) * along);
      // Headwall: wider and taller than the opening, set just inside.
      walls.push(
        place(new THREE.BoxGeometry(2, 8, w + 8).translate(0, 3.5, 0), 1.2),
      );
      // The opening: a dark face on the street side of the wall.
      mouths.push(
        place(new THREE.BoxGeometry(0.2, 5.2, w).translate(0, 2.6, 0), 0.1),
      );
    }
  }
  const add = (geos: THREE.BufferGeometry[], color: string) => {
    if (!geos.length) return;
    const m = new THREE.Mesh(
      mergeGeometries(geos)!,
      new THREE.MeshStandardMaterial({ color, roughness: 0.9 }),
    );
    geos.forEach((x) => x.dispose());
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  };
  add(walls, WALL);
  add(mouths, MOUTH);
  return group;
}
