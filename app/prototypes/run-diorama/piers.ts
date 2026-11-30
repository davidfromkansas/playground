import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Pier, Point } from "./types";

const DECK = "#d6ccbc";
const BODY = "#5b5148";
const PILE = "#4a4139";
/** How far a pier's deck stands above the water, in meters. */
const FREEBOARD = 1.8;
const SLAB = 0.9;
const PILE_GAP = 5;

/**
 * Piers, breakwaters and groynes: a light deck slab standing just above the
 * water on a dark, shadowed body ringed with pilings. The body is solid, so
 * the water's foam line wraps around it.
 */
export function pierMesh(
  piers: Pier[],
  y: (x: number, z: number) => number,
  size: number,
): THREE.Group | null {
  // Only what stands on the model: map data runs past the square's edge,
  // and out there it would float in the air.
  const half = size / 2;
  const inside = ([x, z]: Point) => Math.abs(x) <= half && Math.abs(z) <= half;
  const decks: THREE.BufferGeometry[] = [];
  const bodies: THREE.BufferGeometry[] = [];
  const piles: THREE.BufferGeometry[] = [];
  // Posts along an outline, set a little proud of it.
  const pile = (ring: Point[], low: number, top: number, closed: boolean) => {
    const n = ring.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [ax, az] = ring[i],
        [bx, bz] = ring[(i + 1) % n];
      const len = Math.hypot(bx - ax, bz - az);
      const count = Math.floor(len / PILE_GAP);
      for (let k = 0; k <= count; k++) {
        const t = count ? k / count : 0;
        piles.push(
          new THREE.CylinderGeometry(0.35, 0.35, top - low, 6)
            .translate(0, (top + low) / 2, 0)
            .translate(ax + (bx - ax) * t, 0, az + (bz - az) * t)
            .deleteAttribute("uv"),
        );
      }
    }
  };
  const prism = (ring: Point[], y0: number, y1: number) => {
    const g = new THREE.ExtrudeGeometry(
      new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z))),
      { depth: y1 - y0, bevelEnabled: false },
    );
    g.rotateX(-Math.PI / 2);
    g.translate(0, y0, 0);
    return g.toNonIndexed().deleteAttribute("uv");
  };
  for (const p of piers) {
    if (p.ring && p.ring.length >= 3) {
      if (!p.ring.every(inside)) continue;
      const low = Math.min(...p.ring.map(([x, z]) => y(x, z)));
      const top = low + 0.8 + FREEBOARD;
      decks.push(prism(p.ring, top - SLAB, top));
      bodies.push(prism(p.ring, low - 2, top - SLAB));
      pile(p.ring, low - 0.5, top - SLAB, true);
    } else if (p.line && p.line.length >= 2) {
      for (let i = 1; i < p.line.length; i++) {
        const [ax, az] = p.line[i - 1],
          [bx, bz] = p.line[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.5 || !inside([ax, az]) || !inside([bx, bz])) continue;
        const low = Math.min(y(ax, az), y(bx, bz));
        const top = low + 0.8 + FREEBOARD;
        const box = (y0: number, y1: number, w: number) =>
          new THREE.BoxGeometry(len + p.width * 0.5, y1 - y0, w)
            .rotateY(Math.atan2(-(bz - az), bx - ax))
            .translate((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2)
            .toNonIndexed()
            .deleteAttribute("uv");
        // Slightly long so joints between segments close up.
        decks.push(box(top - SLAB, top, p.width));
        bodies.push(box(low - 2, top - SLAB, p.width - 0.6));
        const nx = -(bz - az) / len,
          nz = (bx - ax) / len,
          o = p.width / 2 - 0.2;
        for (const s of [-o, o])
          pile(
            [
              [ax + nx * s, az + nz * s],
              [bx + nx * s, bz + nz * s],
            ],
            low - 0.5,
            top - SLAB,
            false,
          );
      }
    }
  }
  if (!decks.length) return null;
  const group = new THREE.Group();
  const add = (geos: THREE.BufferGeometry[], color: string) => {
    if (!geos.length) return;
    const g = mergeGeometries(geos)!;
    geos.forEach((x) => x.dispose());
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({ color, roughness: 0.9 }),
    );
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  add(decks, DECK);
  add(bodies, BODY);
  add(piles, PILE);
  return group;
}
