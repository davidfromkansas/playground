import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Pier } from "./types";

const DECK = "#d6ccbc";
/** How far a pier's deck stands above the water, in meters. */
const FREEBOARD = 1.8;

/**
 * Piers, breakwaters and groynes as solid slabs standing just above the
 * water, so the water's foam line wraps around them.
 */
export function pierMesh(
  piers: Pier[],
  y: (x: number, z: number) => number,
): THREE.Mesh | null {
  const parts: THREE.BufferGeometry[] = [];
  for (const p of piers) {
    if (p.ring && p.ring.length >= 3) {
      const hs = p.ring.map(([x, z]) => y(x, z));
      const low = Math.min(...hs);
      const top = low + 0.8 + FREEBOARD;
      const shape = new THREE.Shape(
        p.ring.map(([x, z]) => new THREE.Vector2(x, -z)),
      );
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: top - (low - 2),
        bevelEnabled: false,
      });
      g.rotateX(-Math.PI / 2);
      g.translate(0, low - 2, 0);
      parts.push(g.toNonIndexed());
    } else if (p.line && p.line.length >= 2) {
      for (let i = 1; i < p.line.length; i++) {
        const [ax, az] = p.line[i - 1],
          [bx, bz] = p.line[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.5) continue;
        const low = Math.min(y(ax, az), y(bx, bz));
        const top = low + 0.8 + FREEBOARD;
        const h = top - (low - 2);
        // Slightly long so joints between segments close up.
        const g = new THREE.BoxGeometry(len + p.width * 0.5, h, p.width);
        g.rotateY(Math.atan2(-(bz - az), bx - ax));
        g.translate((ax + bx) / 2, low - 2 + h / 2, (az + bz) / 2);
        parts.push(g.toNonIndexed());
      }
    }
  }
  if (!parts.length) return null;
  const merged = mergeGeometries(
    parts.map((g) => {
      g.deleteAttribute("uv");
      return g;
    }),
  )!;
  parts.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  const mesh = new THREE.Mesh(
    merged,
    new THREE.MeshStandardMaterial({ color: DECK, roughness: 0.9 }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
