import * as THREE from "three";
import { COLS, glassRadius, lampColors, LAMPS, palette, room, ROWS } from "./data";
import { lampMaterial } from "./lamp-material";

export const SPACING = 0.62;
export const ROW_H = 1.95;
const BASE_H = 0.42;
export const WALL_W = COLS * SPACING;
export const WALL_H = ROWS * ROW_H;
const DEPTH = 0.75;

export const shelfY = (row: number) => (row - (ROWS - 1) / 2) * ROW_H - 0.8;

function lathe(points: [number, number][], segments = 32) {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
}

/**
 * Open-backed shelving with ~100 lamps: metal bases and caps, glass bottles
 * that ray-march the wax volume, and one soft coloured light per shelf for
 * the glow the lamps throw onto the wood and floor.
 */
export function buildLamps(volume: THREE.Data3DTexture, seed: number) {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const centers: THREE.Vector3[] = [];

  const wood = new THREE.MeshStandardMaterial({ color: palette.shelf, roughness: 0.6 });
  const metal = new THREE.MeshStandardMaterial({
    color: palette.metal,
    metalness: 0.9,
    roughness: 0.28,
  });
  const glassMat = lampMaterial(volume);
  disposables.push(wood, metal, glassMat);

  // Shelves, side panels and a floor plinth.
  const board = new THREE.BoxGeometry(WALL_W + 0.4, 0.07, DEPTH);
  const top = shelfY(ROWS - 1) + ROW_H - 0.1;
  const bottom = room.floor;
  const height = top - bottom;
  const sideGeo = new THREE.BoxGeometry(0.1, height, DEPTH);
  disposables.push(board, sideGeo);
  for (let r = 0; r <= ROWS; r++) {
    const y = r < ROWS ? shelfY(r) - 0.035 : top;
    const m = new THREE.Mesh(board, wood);
    m.position.set(0, y, 0);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  for (const x of [-WALL_W / 2 - 0.25, WALL_W / 2 + 0.25]) {
    const m = new THREE.Mesh(sideGeo, wood);
    m.position.set(x, bottom + height / 2, 0);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }

  const glassPts: [number, number][] = [];
  for (let i = 0; i <= 32; i++) glassPts.push([glassRadius(i / 32), i / 32]);
  const glassGeo = lathe(glassPts, 40);
  const baseGeo = lathe([
    [0, -BASE_H],
    [0.22, -BASE_H],
    [0.22, -BASE_H + 0.03],
    [0.15, -0.04],
    [0.135, 0],
    [0, 0],
  ]);
  const capGeo = lathe([
    [0, 1],
    [glassRadius(1) + 0.012, 0.995],
    [0.055, 1.2],
    [0, 1.2],
  ]);
  disposables.push(glassGeo, baseGeo, capGeo);

  const glass = new THREE.InstancedMesh(glassGeo, glassMat, LAMPS);
  const bases = new THREE.InstancedMesh(baseGeo, metal, LAMPS);
  const caps = new THREE.InstancedMesh(capGeo, metal, LAMPS);
  bases.castShadow = caps.castShadow = true;
  bases.receiveShadow = true;
  const cell = new Float32Array(LAMPS * 2);
  const wax = new Float32Array(LAMPS * 3);
  const liquid = new Float32Array(LAMPS * 3);
  const rowGlow = Array.from({ length: ROWS }, () => new THREE.Color(0, 0, 0));
  const c = new THREE.Color();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const m = new THREE.Matrix4();
  let h = seed >>> 0;
  const rand = () =>
    ((h = (Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
  for (let i = 0; i < LAMPS; i++) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const x = (col - (COLS - 1) / 2) * SPACING + (rand() - 0.5) * 0.05;
    const y = shelfY(row) + BASE_H;
    const pos = new THREE.Vector3(x, y, (rand() - 0.5) * 0.08);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);
    m.compose(pos, q, one);
    glass.setMatrixAt(i, m);
    bases.setMatrixAt(i, m);
    caps.setMatrixAt(i, m);
    centers.push(new THREE.Vector3(x, y + 0.5, 0));
    const [w, l] = lampColors[Math.floor(rand() * lampColors.length)];
    cell[i * 2] = col;
    cell[i * 2 + 1] = row;
    c.setHex(w).toArray(wax, i * 3);
    rowGlow[row].add(c.clone().multiplyScalar(1 / COLS));
    c.setHex(l).toArray(liquid, i * 3);
  }
  glassGeo.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 2));
  glassGeo.setAttribute("aWax", new THREE.InstancedBufferAttribute(wax, 3));
  glassGeo.setAttribute("aLiquid", new THREE.InstancedBufferAttribute(liquid, 3));
  glass.renderOrder = 2;
  for (const mesh of [glass, bases, caps]) mesh.frustumCulled = false;
  group.add(bases, caps, glass);

  // Light the lamps throw onto their surroundings, one strip per shelf.
  const glows: THREE.PointLight[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (const x of [-WALL_W / 4, WALL_W / 4]) {
      const p = new THREE.PointLight(rowGlow[r], 2.2, 9, 2);
      p.position.set(x, shelfY(r) + 0.95, 0.5);
      group.add(p);
      glows.push(p);
    }
  }

  return { group, glassMat, centers, glows, disposables };
}
