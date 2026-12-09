import * as THREE from "three";
import { box, canvasTexture, cyl, rng } from "./model-kit";

/** Vertical brushing for stainless steel, as a roughness map. */
function brushed(seed: number) {
  const r = rng(seed);
  const tex = canvasTexture(512, 64, (c, w, h) => {
    c.fillStyle = "#5a5a5a";
    c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x++) {
      const g = 70 + Math.floor(r() * 70);
      c.fillStyle = `rgb(${g},${g},${g})`;
      c.fillRect(x, 0, 1, h);
    }
  });
  tex.colorSpace = THREE.NoColorSpace;
  tex.repeat.set(3, 1);
  return tex;
}

/** The can's "D": flat back with rounded corners, a semicircular front. */
function dShape(width: number, depth: number, corner: number) {
  const r = width / 2;
  const back = -(depth - r);
  const s = new THREE.Shape();
  s.moveTo(-r + corner, back);
  s.lineTo(r - corner, back);
  s.quadraticCurveTo(r, back, r, back + corner);
  s.lineTo(r, 0);
  s.absarc(0, 0, r, 0, Math.PI, false);
  s.lineTo(-r, back + corner);
  s.quadraticCurveTo(-r, back, -r + corner, back);
  return s;
}

/** Extrudes a plan shape upward between y0 and y1 (shape y → world +z). */
function plan(shape: THREE.Shape, y0: number, y1: number, m: THREE.Material, bevel = 0.003) {
  const h = y1 - y0 - bevel * 2;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: h,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
    curveSegments: 64,
  });
  geo.rotateX(Math.PI / 2); // extrusion now runs downward, shape y → +z
  geo.translate(0, y1 - bevel, 0);
  return new THREE.Mesh(geo, m);
}

// simplehuman 60 L semi-round liner-rim step can, brushed stainless
// (CW2029): 45.5 W × 41.7 D × 67 cm, a gray plastic foot ring, a deep lid
// band hinged at the flat back, and a wide steel pedal at the front.
export function semiRoundCan() {
  const g = new THREE.Group();
  const W = 0.455;
  const D = 0.417;
  const steel = new THREE.MeshStandardMaterial({
    color: 0xd2d5d7,
    metalness: 1,
    roughness: 0.3,
    roughnessMap: brushed(5),
  });
  const gray = new THREE.MeshStandardMaterial({ color: 0x5e6265, roughness: 0.8 });
  g.add(plan(dShape(W + 0.006, D + 0.006, 0.038), 0, 0.05, gray, 0.004));
  g.add(plan(dShape(W, D, 0.035), 0.05, 0.585, steel, 0.002));
  g.add(plan(dShape(W + 0.004, D + 0.004, 0.037), 0.585, 0.655, steel, 0.004));
  // Shallow dome on top of the lid band.
  g.add(plan(dShape(W - 0.01, D - 0.01, 0.03), 0.65, 0.67, steel, 0.01));
  // Pedal: a wide curved bar wrapping the front, front edge turned down.
  const r = W / 2 + 0.03;
  const pedal = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, 0.012, 48, 1, false, -0.42, 0.84),
    new THREE.MeshStandardMaterial({ color: 0xc8cbce, metalness: 1, roughness: 0.22 }),
  );
  pedal.position.y = 0.034;
  g.add(pedal);
  const lip = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, 0.022, 48, 1, true, -0.42, 0.84),
    pedal.material,
  );
  lip.position.y = 0.024;
  g.add(lip);
  // Centre the D's footprint on the origin.
  g.position.z = (D - W / 2) / 2 - W / 4;
  const wrap = new THREE.Group();
  wrap.add(g);
  return wrap;
}

/** Wavy quilting for the pillow top, as a bump map. */
function quilt() {
  const tex = canvasTexture(512, 512, (c, w, h) => {
    c.fillStyle = "#909090";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#404040";
    c.lineWidth = 3;
    for (let y = 0; y < h; y += 32) {
      c.beginPath();
      for (let x = 0; x <= w; x += 4) c.lineTo(x, y + Math.sin((x / w) * Math.PI * 8) * 8);
      c.stroke();
    }
  });
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/** Piping cord running around a W × L rectangle at height y. */
function piping(w: number, l: number, y: number, m: THREE.Material) {
  const g = new THREE.Group();
  const r = 0.006;
  for (const z of [-l / 2, l / 2]) {
    const c = cyl(r, r, w, m, 0, y, z, 8);
    c.rotation.z = Math.PI / 2;
    g.add(c);
  }
  for (const x of [-w / 2, w / 2]) {
    const c = cyl(r, r, l, m, x, y, 0, 8);
    c.rotation.x = Math.PI / 2;
    g.add(c);
  }
  return g;
}

// Beautyrest BR800 Greenwood 13.5 in Plush Pillow Top, full size:
// 54 × 75 × 13.5 in. A 10 in body with charcoal side panels and dark piping,
// a recessed light gray gusset, and a 3.5 in quilted white pillow top.
// Cover colors follow Beautyrest's usual BR800 styling.
export function beautyrest() {
  const g = new THREE.Group();
  const W = 1.372;
  const L = 1.905;
  const body = 0.254;
  const side = new THREE.MeshStandardMaterial({ color: 0x5a5d61, roughness: 0.95 });
  const pipe = new THREE.MeshStandardMaterial({ color: 0x3a3c3f, roughness: 0.85 });
  const gusset = new THREE.MeshStandardMaterial({ color: 0xc9cbcc, roughness: 0.95 });
  const topMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ef, roughness: 0.95 });
  const bump = quilt();
  bump.repeat.set(3, 4);
  topMat.bumpMap = bump;
  topMat.bumpScale = 2;
  g.add(box(W, body, L, side, 0, body / 2, 0, 0.025));
  for (const y of [0.006, body - 0.004]) g.add(piping(W + 0.008, L + 0.008, y, pipe));
  g.add(box(W - 0.02, 0.02, L - 0.02, gusset, 0, body + 0.008, 0, 0.008));
  const pillowH = 0.089;
  const pillow = new THREE.Mesh(
    new THREE.BoxGeometry(W + 0.004, pillowH, L + 0.004, 1, 1, 1),
    [gusset, gusset, topMat, gusset, gusset, gusset],
  );
  pillow.position.y = body + 0.012 + pillowH / 2;
  g.add(pillow);
  for (const y of [body + 0.012, body + 0.012 + pillowH]) g.add(piping(W + 0.01, L + 0.01, y, pipe));
  // Two flat strap handles on each long side.
  for (const x of [-W / 2 - 0.004, W / 2 + 0.004])
    for (const z of [-0.45, 0.45]) g.add(box(0.008, 0.035, 0.16, pipe, x, body * 0.55, z, 0.003));
  return g;
}

/** Rounded-rectangle plan, extruded up by `h` (used for the stand base). */
function roundedPlate(w: number, d: number, h: number, radius: number, m: THREE.Material) {
  const s = new THREE.Shape();
  const x = w / 2 - radius;
  const z = d / 2 - radius;
  s.moveTo(-x, -d / 2);
  s.lineTo(x, -d / 2);
  s.quadraticCurveTo(w / 2, -d / 2, w / 2, -z);
  s.lineTo(w / 2, z);
  s.quadraticCurveTo(w / 2, d / 2, x, d / 2);
  s.lineTo(-x, d / 2);
  s.quadraticCurveTo(-w / 2, d / 2, -w / 2, z);
  s.lineTo(-w / 2, -z);
  s.quadraticCurveTo(-w / 2, -d / 2, -x, -d / 2);
  return plan(s, 0, h, m, 0.003);
}

/** The stand column: a flat slab with a rounded cable cut-out low down. */
function column(m: THREE.Material) {
  const w = 0.085;
  const h = 0.33;
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.closePath();
  const hole = new THREE.Path();
  const hw = 0.022;
  hole.absarc(0, 0.06, hw, Math.PI, 0, true);
  hole.lineTo(hw, 0.14);
  hole.absarc(0, 0.14, hw, 0, Math.PI, true);
  hole.lineTo(-hw, 0.06);
  s.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.025,
    bevelEnabled: true,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    bevelSegments: 2,
    curveSegments: 24,
  });
  geo.translate(0, 0, -0.0125);
  return new THREE.Mesh(geo, m);
}

// Dell UltraSharp 32 4K Thunderbolt Hub Monitor U3225QE: a 713.7 × 411.5 mm
// panel with ~8 mm black bezels and an 11 mm chin, a light gray back with a
// deeper lower-center housing, and a silver slab stand on a 287.5 × 215 mm
// rounded base.
export function ultrasharp() {
  const g = new THREE.Group();
  const PW = 0.7137;
  const PH = 0.4115;
  const bottom = 0.1;
  const cy = bottom + PH / 2;
  const silver = new THREE.MeshStandardMaterial({ color: 0xb8bbbe, metalness: 0.8, roughness: 0.45 });
  const back = new THREE.MeshStandardMaterial({ color: 0xc9cbcd, roughness: 0.7 });
  const bezel = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.6 });
  // Front bezel and the slim back shell.
  g.add(box(PW, PH, 0.006, bezel, 0, cy, 0.027, 0.002));
  g.add(box(PW - 0.002, PH - 0.002, 0.012, back, 0, cy, 0.018, 0.004));
  g.add(box(0.44, 0.25, 0.045, back, 0, bottom + 0.15, -0.006, 0.02)); // electronics bulge
  // Screen: muted wallpaper on a slightly glossy surface.
  const wall = canvasTexture(1024, 576, (c, w, h) => {
    const grad = c.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#0d1a33");
    grad.addColorStop(0.6, "#1f4f9e");
    grad.addColorStop(1, "#5ea4e6");
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);
  });
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.6973, 0.3922),
    new THREE.MeshStandardMaterial({
      map: wall,
      emissive: 0xffffff,
      emissiveMap: wall,
      emissiveIntensity: 0.5,
      roughness: 0.25,
    }),
  );
  screen.position.set(0, bottom + 0.011 + 0.3922 / 2, 0.0302);
  g.add(screen);
  // Stand.
  const base = roundedPlate(0.2875, 0.215, 0.012, 0.045, silver);
  base.position.z = 0.0;
  g.add(base);
  const col = column(silver);
  col.position.set(0, 0.012, -0.05);
  g.add(col);
  // Joystick at the rear lower right.
  g.add(cyl(0.004, 0.004, 0.01, bezel, PW / 2 - 0.05, bottom + 0.004, 0.014, 10));
  return g;
}
