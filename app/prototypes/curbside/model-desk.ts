import * as THREE from "three";
import { box, canvasTexture, cyl, rng } from "./model-kit";

// Jarvis Bamboo Standing Desk: 60 × 30 in bamboo top (David's desk),
// 3/4 in thick, white 3-stage C-frame, two rear grommets and an up/down
// handset. Shown near sitting height. Front faces +z.

const W = 1.524;
const D = 0.762;
const T = 0.019;
const TOP = 0.74; // top surface height

/** Lengthwise bamboo strips on the top face. */
function topGrain() {
  const r = rng(7);
  return canvasTexture(2048, 512, (c, w, h) => {
    c.fillStyle = "#9e5f2d";
    c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 6 + r() * 10) {
      const light = r();
      c.fillStyle = light > 0.5 ? "rgba(196,128,66,0.35)" : "rgba(170,110,55,0.22)";
      c.fillRect(0, y, w, 2 + r() * 5);
    }
    for (let i = 0; i < 260; i++) {
      c.fillStyle = "rgba(150,95,45,0.18)";
      c.fillRect(r() * w, r() * h, 40 + r() * 160, 1);
    }
  });
}

/** The edge's densely packed vertical stripes, caramel and light. */
function edgeStripes() {
  const r = rng(3);
  return canvasTexture(1024, 32, (c, w, h) => {
    let x = 0;
    while (x < w) {
      const width = 3 + r() * 4;
      c.fillStyle = r() > 0.5 ? "#c98a4e" : "#e8b47a";
      c.fillRect(x, 0, width, h);
      if (r() > 0.7) {
        c.fillStyle = "#9a6234";
        c.fillRect(x + width - 1, 0, 1, h);
      }
      x += width;
    }
  });
}

function bambooTop() {
  const grain = topGrain();
  const face = new THREE.MeshStandardMaterial({ map: grain, roughness: 0.5 });
  const long = edgeStripes();
  long.repeat.set(W / 0.35, 1);
  const short = long.clone();
  short.repeat.set(D / 0.35, 1);
  const edge = (map: THREE.Texture) =>
    new THREE.MeshStandardMaterial({ map, roughness: 0.5 });
  // BoxGeometry face order: +x, −x, +y, −y, +z, −z.
  const top = new THREE.Mesh(new THREE.BoxGeometry(W, T, D), [
    edge(short),
    edge(short),
    face,
    face,
    edge(long),
    edge(long),
  ]);
  top.position.y = TOP - T / 2;
  return top;
}

/** A foot bar running front to back, flat underneath, its top sloping to the ends. */
function foot(m: THREE.Material) {
  const len = 0.7; // long foot, for tops 27–31.5 in deep
  const geo = new THREE.BoxGeometry(0.075, 1, len, 1, 1, 16);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = Math.abs(z) / (len / 2);
    const h = 0.03 - 0.015 * t * t;
    pos.setY(i, pos.getY(i) > 0 ? h : 0);
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, m);
}

/** The bracket under the top: a flat plate with angled ends. */
function bracket(m: THREE.Material) {
  const len = 0.65;
  const s = new THREE.Shape();
  s.moveTo(-len / 2, 0);
  s.lineTo(len / 2, 0);
  s.lineTo(len / 2 - 0.05, -0.025);
  s.lineTo(-len / 2 + 0.05, -0.025);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false });
  geo.translate(0, 0, -0.025);
  geo.rotateY(Math.PI / 2); // length runs front to back
  return new THREE.Mesh(geo, m);
}

export function jarvis() {
  const g = new THREE.Group();
  g.add(bambooTop());
  const white = new THREE.MeshStandardMaterial({
    color: 0xecebe8,
    roughness: 0.6,
    metalness: 0.1,
  });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.9 });
  const under = TOP - T;
  for (const x of [-(W / 2 - 0.12), W / 2 - 0.12]) {
    const f = foot(white);
    f.position.set(x, 0.01, 0);
    g.add(f);
    for (const z of [-0.31, 0.31]) g.add(cyl(0.02, 0.02, 0.01, rubber, x, 0.005, z, 20));
    // Three stages, widest at the bottom, with small collars at the joints.
    const stages: [number, number, number, number][] = [
      [0.076, 0.051, 0.04, 0.3],
      [0.07, 0.045, 0.3, 0.5],
      [0.064, 0.039, 0.5, under - 0.025],
    ];
    for (const [w, d, y0, y1] of stages) {
      g.add(box(w, y1 - y0, d, white, x, (y0 + y1) / 2, 0, 0.004));
      g.add(box(w + 0.002, 0.006, d + 0.002, white, x, y0 + 0.003, 0, 0.002));
    }
    const b = bracket(white);
    b.position.set(x, under, 0);
    g.add(b);
  }
  g.add(box(1.2, 0.03, 0.05, white, 0, under - 0.015, -0.05)); // center rail
  // Rear grommets with white caps.
  for (const x of [-(W / 2 - 0.1), W / 2 - 0.1]) {
    const cap = cyl(0.03, 0.03, 0.003, white, x, TOP + 0.0005, -(D / 2 - 0.1), 40);
    g.add(cap);
  }
  // Up/down handset under the front edge, 60% across.
  g.add(
    box(0.09, 0.02, 0.04, new THREE.MeshStandardMaterial({ color: 0x1e1e1e, roughness: 0.45 }), -W / 2 + 0.6 * W, under - 0.01, D / 2 - 0.03, 0.005),
  );
  return g;
}
