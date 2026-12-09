import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// Shared materials and primitive helpers for the procedural product models.
// Units are meters; every model stands on y = 0 and is centered on x/z.

export const mat = {
  bamboo: () =>
    new THREE.MeshStandardMaterial({ color: 0xd9b27c, roughness: 0.55 }),
  bambooEdge: () =>
    new THREE.MeshStandardMaterial({ color: 0xc69a62, roughness: 0.6 }),
  steelDark: () =>
    new THREE.MeshStandardMaterial({
      color: 0x2b2d30,
      roughness: 0.45,
      metalness: 0.7,
    }),
  brushed: () =>
    new THREE.MeshStandardMaterial({
      color: 0xc9ccd0,
      roughness: 0.32,
      metalness: 0.95,
    }),
  chrome: () =>
    new THREE.MeshStandardMaterial({
      color: 0xe8e8e8,
      roughness: 0.12,
      metalness: 1,
    }),
  onyx: () =>
    new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.75 }),
  mesh: () =>
    new THREE.MeshStandardMaterial({
      color: 0x18191b,
      roughness: 0.9,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    }),
  plasticBlack: () =>
    new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.4 }),
  pine: () =>
    new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.6 }),
  pineLight: () =>
    new THREE.MeshStandardMaterial({ color: 0x9c6a40, roughness: 0.6 }),
  marble: () =>
    new THREE.MeshStandardMaterial({
      color: 0xf1efea,
      roughness: 0.18,
      metalness: 0.05,
    }),
  shadeOuter: () =>
    new THREE.MeshStandardMaterial({
      color: 0xd8d8d8,
      roughness: 0.2,
      metalness: 1,
      side: THREE.DoubleSide,
    }),
  bulb: () =>
    new THREE.MeshStandardMaterial({
      color: 0xfff4d6,
      emissive: 0xffe2a8,
      emissiveIntensity: 2.2,
    }),
  fabric: () =>
    new THREE.MeshStandardMaterial({ color: 0xf4f3f0, roughness: 0.95 }),
  fabricSide: () =>
    new THREE.MeshStandardMaterial({ color: 0xe2e4e8, roughness: 0.95 }),
  piping: () =>
    new THREE.MeshStandardMaterial({ color: 0x4a5160, roughness: 0.8 }),
  bezel: () =>
    new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.5 }),
  silver: () =>
    new THREE.MeshStandardMaterial({
      color: 0xb8bcc2,
      roughness: 0.35,
      metalness: 0.85,
    }),
};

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

/** A straight rod between two points. */
export function rod(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  m: THREE.Material,
) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, dir.length(), 12),
    m,
  );
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize(),
  );
  return mesh;
}

/** A dome lamp shade opening downward, with a glowing bulb inside. */
export function domeShade(radius: number) {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
    mat.shadeOuter(),
  );
  g.add(shell);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.32, 20, 12),
    mat.bulb(),
  );
  bulb.position.y = radius * 0.25;
  g.add(bulb);
  return g;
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
