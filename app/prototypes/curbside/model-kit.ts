import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// Shared primitive helpers for the procedural product models.
// Units are meters; every model stands on y = 0 and is centered on x/z.

export function shadowed<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return o;
}

export function box(
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  radius = 0,
) {
  const geo =
    radius > 0
      ? new RoundedBoxGeometry(w, h, d, 3, radius)
      : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  return mesh;
}

export function cyl(
  rTop: number,
  rBottom: number,
  h: number,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  segments = 32,
) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(rTop, rBottom, h, segments),
    m,
  );
  mesh.position.set(x, y, z);
  return mesh;
}

/** A round tube following the given points (smoothed). */
export function tube(
  points: THREE.Vector3[],
  radius: number,
  m: THREE.Material,
  segments = 64,
) {
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.Mesh(
    new THREE.TubeGeometry(curve, segments, radius, 12, false),
    m,
  );
}

/**
 * A bar along +x from 0 to `length` whose width (z) and height taper from
 * the first to the second value, its far end dropping by `drop`.
 */
export function taperedBar(
  length: number,
  [w0, w1]: [number, number],
  [h0, h1]: [number, number],
  drop = 0,
) {
  const geo = new THREE.BoxGeometry(length, 1, 1, 12, 1, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getX(i) / length + 0.5;
    const w = w0 + (w1 - w0) * t;
    const h = h0 + (h1 - h0) * t;
    pos.setXYZ(i, t * length, pos.getY(i) * h - drop * t * t, pos.getZ(i) * w);
  }
  geo.computeVertexNormals();
  return geo;
}

/** A canvas-drawn texture (sRGB, repeat-wrapped). */
export function canvasTexture(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D, w: number, h: number) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Deterministic pseudo-random numbers, so textures are identical every render. */
export function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** A flat profile (x along, y up) extruded `depth` along z, centered on z. */
export function profile(shape: THREE.Shape, depth: number, m: THREE.Material) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 24,
  });
  geo.translate(0, 0, -depth / 2);
  return new THREE.Mesh(geo, m);
}
