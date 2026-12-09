import * as THREE from "three";
import type { ModelId } from "./types";
import { box, cyl, domeShade, mat, rod, shadowed, tube } from "./model-kit";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function canvasTexture(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function desk() {
  const g = new THREE.Group();
  const top = box(1.52, 0.028, 0.76, mat.bamboo(), 0, 0.746, 0, 0.008);
  g.add(top);
  // Laminated edge strip reads as bamboo ply.
  g.add(box(1.521, 0.01, 0.761, mat.bambooEdge(), 0, 0.738, 0));
  const steel = mat.steelDark();
  for (const x of [-0.6, 0.6]) {
    g.add(box(0.06, 0.035, 0.66, steel, x, 0.018, 0, 0.01)); // foot
    g.add(box(0.085, 0.34, 0.065, steel, x, 0.2, 0, 0.006)); // outer stage
    g.add(box(0.07, 0.36, 0.05, steel, x, 0.53, 0, 0.006)); // inner stage
    g.add(box(0.05, 0.03, 0.62, steel, x, 0.717, 0)); // top bracket
    for (const z of [-0.3, 0.3]) g.add(cyl(0.018, 0.018, 0.01, steel, x, 0.004, z));
  }
  g.add(box(1.2, 0.04, 0.05, steel, 0, 0.71, 0)); // crossbar
  // Programmable handset under the front-right edge.
  g.add(box(0.14, 0.022, 0.06, mat.plasticBlack(), 0.48, 0.72, 0.36, 0.006));
  return g;
}

function curvedBack(width: number, height: number) {
  const geo = new THREE.PlaneGeometry(width, height, 24, 24);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = (y + height / 2) / height; // 0 bottom → 1 top
    const taper = 0.78 + 0.22 * Math.sin(t * Math.PI * 0.85);
    const nx = x * taper;
    const wrap = Math.pow(nx / (width / 2), 2) * 0.07;
    const lumbar = Math.sin(t * Math.PI) * 0.035;
    pos.setXYZ(i, nx, y, wrap + lumbar);
  }
  geo.computeVertexNormals();
  return geo;
}

function chair() {
  const g = new THREE.Group();
  const black = mat.onyx();
  const chrome = mat.chrome();
  // Five-star base with casters.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const end = v(Math.cos(a) * 0.33, 0.075, Math.sin(a) * 0.33);
    g.add(rod(v(0, 0.1, 0), end, 0.022, black));
    const caster = cyl(0.03, 0.03, 0.025, mat.plasticBlack(), end.x, 0.032, end.z, 16);
    caster.rotation.z = Math.PI / 2;
    caster.rotation.y = a;
    g.add(caster);
  }
  g.add(cyl(0.05, 0.06, 0.06, black, 0, 0.1, 0));
  g.add(cyl(0.028, 0.028, 0.22, black, 0, 0.23, 0));
  g.add(cyl(0.02, 0.02, 0.1, chrome, 0, 0.38, 0));
  g.add(box(0.2, 0.05, 0.22, black, 0, 0.43, 0, 0.015)); // tilt housing
  // Seat: frame plus pellicle mesh.
  g.add(box(0.5, 0.035, 0.46, black, 0, 0.465, 0.02, 0.016));
  const seatMesh = box(0.46, 0.012, 0.42, mat.mesh(), 0, 0.486, 0.02, 0.005);
  g.add(seatMesh);
  // Spine up to the back.
  g.add(rod(v(0, 0.45, -0.18), v(0, 0.62, -0.27), 0.022, black));
  // Back: curved pellicle with a perimeter frame.
  const backGroup = new THREE.Group();
  const bw = 0.46;
  const bh = 0.56;
  const back = new THREE.Mesh(curvedBack(bw, bh), mat.mesh());
  backGroup.add(back);
  const edge = back.geometry.attributes.position;
  const ring: THREE.Vector3[] = [];
  const cols = 25;
  const pick = (c: number, r: number) =>
    new THREE.Vector3().fromBufferAttribute(edge, r * cols + c);
  for (let c = 0; c < cols; c++) ring.push(pick(c, 0));
  for (let r = 0; r < cols; r++) ring.push(pick(cols - 1, r));
  for (let c = cols - 1; c >= 0; c--) ring.push(pick(c, cols - 1));
  for (let r = cols - 1; r >= 0; r--) ring.push(pick(0, r));
  backGroup.add(tube(ring, 0.014, black, 200));
  // Adjustable lumbar pad.
  backGroup.add(box(0.3, 0.06, 0.03, black, 0, -0.12, 0.05, 0.012));
  backGroup.position.set(0, 0.86, -0.27);
  backGroup.rotation.x = -0.14;
  g.add(backGroup); // edges and lumbar bulge toward +z, the sitter
  // Arms.
  for (const s of [-1, 1]) {
    g.add(rod(v(s * 0.24, 0.47, -0.12), v(s * 0.27, 0.56, -0.06), 0.018, black));
    g.add(rod(v(s * 0.27, 0.56, -0.06), v(s * 0.27, 0.65, 0.0), 0.018, black));
    g.add(box(0.075, 0.028, 0.24, black, s * 0.27, 0.67, 0.04, 0.012));
  }
  return g;
}

function diningChair(wood: THREE.Material) {
  const g = new THREE.Group();
  g.add(box(0.42, 0.03, 0.4, wood, 0, 0.45, 0, 0.006));
  for (const x of [-0.18, 0.18])
    for (const z of [-0.17, 0.17]) {
      const h = z < 0 ? 0.9 : 0.44;
      g.add(box(0.035, h, 0.035, wood, x, h / 2, z, 0.004));
    }
  g.add(box(0.4, 0.06, 0.025, wood, 0, 0.86, -0.17, 0.006));
  g.add(box(0.36, 0.04, 0.02, wood, 0, 0.6, -0.17, 0.004));
  for (let i = -2; i <= 2; i++) g.add(box(0.016, 0.24, 0.016, wood, i * 0.065, 0.73, -0.17));
  g.add(box(0.36, 0.025, 0.02, wood, 0, 0.16, 0.17));
  return g;
}

function dining() {
  const g = new THREE.Group();
  const wood = mat.pine();
  const light = mat.pineLight();
  g.add(box(1.4, 0.032, 0.78, light, 0, 0.744, 0, 0.008));
  g.add(box(1.28, 0.08, 0.66, wood, 0, 0.688, 0));
  for (const x of [-0.63, 0.63])
    for (const z of [-0.32, 0.32]) g.add(box(0.06, 0.72, 0.06, wood, x, 0.36, z, 0.006));
  const spots: [number, number, number][] = [
    [-0.34, 0.62, Math.PI],
    [0.34, 0.62, Math.PI],
    [-0.34, -0.62, 0],
    [0.34, -0.62, 0],
  ];
  for (const [x, z, rot] of spots) {
    const c = diningChair(wood);
    c.position.set(x, 0, z);
    c.rotation.y = rot;
    g.add(c);
  }
  return g;
}

function semiRound(width: number, depth: number) {
  const r = width / 2;
  const s = new THREE.Shape();
  s.moveTo(-r, -(depth - r));
  s.lineTo(r, -(depth - r));
  s.lineTo(r, 0);
  s.absarc(0, 0, r, 0, Math.PI, false);
  s.lineTo(-r, -(depth - r));
  return s;
}

function extrudeUp(shape: THREE.Shape, height: number, m: THREE.Material, y: number) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    bevelSegments: 3,
    curveSegments: 40,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.rotation.x = Math.PI / 2; // extrude downward, front arc toward +z
  mesh.position.y = y + height;
  return mesh;
}

function trashcan() {
  const g = new THREE.Group();
  const shape = semiRound(0.4, 0.34);
  g.add(extrudeUp(shape, 0.035, mat.plasticBlack(), 0.008));
  g.add(extrudeUp(shape, 0.58, mat.brushed(), 0.045));
  const lid = extrudeUp(semiRound(0.412, 0.35), 0.03, mat.brushed(), 0.632);
  g.add(lid);
  g.add(extrudeUp(semiRound(0.414, 0.352), 0.008, mat.plasticBlack(), 0.626));
  // Hinge band at the back and the step pedal at the front.
  g.add(box(0.3, 0.03, 0.03, mat.plasticBlack(), 0, 0.64, -0.17, 0.01));
  g.add(box(0.14, 0.022, 0.09, mat.brushed(), 0, 0.03, 0.235, 0.01));
  const g2 = new THREE.Group();
  g2.add(g);
  g2.position.z = -0.03;
  return g2;
}

function marbleBase() {
  const g = new THREE.Group();
  const veins = canvasTexture(512, 512, (c) => {
    c.fillStyle = "#f3f1ec";
    c.fillRect(0, 0, 512, 512);
    c.strokeStyle = "rgba(120,120,125,0.35)";
    for (let i = 0; i < 14; i++) {
      c.lineWidth = 0.6 + (i % 3) * 0.7;
      c.beginPath();
      let x = (i * 97) % 512;
      let y = 0;
      c.moveTo(x, y);
      while (y < 512) {
        x += Math.sin(y * 0.03 + i) * 14;
        y += 18;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  });
  const m = mat.marble();
  m.map = veins;
  g.add(box(0.3, 0.07, 0.3, m, 0, 0.035, 0, 0.012));
  return g;
}

function arc(reach: number, height: number, angle: number, shadeR: number) {
  const g = new THREE.Group();
  const pole = mat.chrome();
  const pts = [
    v(0, 0.06, 0),
    v(0, height * 0.55, 0),
    v(reach * 0.12, height * 0.86, 0),
    v(reach * 0.42, height, 0),
    v(reach * 0.78, height * 0.97, 0),
    v(reach, height * 0.86, 0),
  ];
  g.add(tube(pts, 0.012, pole, 120));
  const shade = domeShade(shadeR);
  shade.position.set(reach, height * 0.86 - shadeR - 0.01, 0);
  g.add(shade);
  g.rotation.y = angle;
  return g;
}

function lampSingle() {
  const g = new THREE.Group();
  g.add(marbleBase());
  g.add(arc(1.2, 1.95, 0, 0.2));
  g.position.x = -0.5;
  return g;
}

function lampTriple() {
  const g = new THREE.Group();
  g.add(marbleBase());
  g.add(arc(1.05, 1.95, 0.55, 0.14));
  g.add(arc(0.85, 1.7, -0.6, 0.14));
  g.add(arc(1.2, 1.82, Math.PI * 0.95, 0.14));
  return g;
}

function quiltTexture() {
  return canvasTexture(1024, 1024, (c) => {
    c.fillStyle = "#808080";
    c.fillRect(0, 0, 1024, 1024);
    c.strokeStyle = "#3c3c3c";
    c.lineWidth = 3;
    const step = 64;
    for (let i = -1024; i < 2048; i += step) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + 1024, 1024);
      c.moveTo(i, 1024);
      c.lineTo(i + 1024, 0);
      c.stroke();
    }
  });
}

function mattress() {
  const g = new THREE.Group();
  const side = mat.fabricSide();
  g.add(box(1.52, 0.25, 2.03, side, 0, 0.125, 0, 0.03));
  const top = mat.fabric();
  const bump = quiltTexture();
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(1.6, 2.1);
  top.bumpMap = bump;
  top.bumpScale = 2.5;
  g.add(box(1.5, 0.09, 2.01, top, 0, 0.295, 0, 0.04));
  const pipe = mat.piping();
  g.add(box(1.525, 0.012, 2.035, pipe, 0, 0.25, 0, 0.006));
  g.add(box(1.525, 0.012, 2.035, pipe, 0, 0.006, 0, 0.006));
  return g;
}

function monitor() {
  const g = new THREE.Group();
  const silver = mat.silver();
  g.add(box(0.27, 0.014, 0.21, silver, 0, 0.007, -0.02, 0.006));
  const neck = box(0.07, 0.42, 0.028, silver, 0, 0.22, -0.09, 0.008);
  neck.rotation.x = -0.12;
  g.add(neck);
  const head = new THREE.Group();
  head.add(box(0.715, 0.412, 0.018, mat.bezel(), 0, 0, 0, 0.004));
  head.add(box(0.48, 0.28, 0.035, silver, 0, -0.01, -0.024, 0.02));
  const wallpaper = canvasTexture(1280, 720, (c) => {
    const grad = c.createLinearGradient(0, 0, 1280, 720);
    grad.addColorStop(0, "#1b2b5a");
    grad.addColorStop(0.5, "#3a6fd8");
    grad.addColorStop(1, "#8fd0ff");
    c.fillStyle = grad;
    c.fillRect(0, 0, 1280, 720);
    c.fillStyle = "rgba(255,255,255,0.14)";
    c.beginPath();
    c.ellipse(900, 560, 620, 260, -0.35, 0, Math.PI * 2);
    c.fill();
  });
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 0.394),
    new THREE.MeshStandardMaterial({
      map: wallpaper,
      emissive: 0xffffff,
      emissiveMap: wallpaper,
      emissiveIntensity: 0.55,
      roughness: 0.15,
    }),
  );
  screen.position.z = 0.0095;
  screen.position.y = 0.006;
  head.add(screen);
  head.position.set(0, 0.42, -0.05);
  head.rotation.x = -0.05;
  g.add(head);
  return g;
}

const builders: Record<ModelId, () => THREE.Object3D> = {
  desk,
  chair,
  dining,
  trashcan,
  "lamp-single": lampSingle,
  "lamp-triple": lampTriple,
  mattress,
  monitor,
};

export function buildModel(id: ModelId): THREE.Object3D {
  return shadowed(builders[id]());
}

export function disposeModel(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      for (const value of Object.values(m))
        if (value instanceof THREE.Texture) value.dispose();
      m.dispose();
    }
  });
}
