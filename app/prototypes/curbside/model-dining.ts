import * as THREE from "three";
import { box, canvasTexture, profile, rng } from "./model-kit";

// IKEA HÄGERNÄS table and 4 chairs, antique stain pine (705.759.47).
// Table 118 × 74 cm, 75 cm high, with a scalloped apron and plain square
// legs. Chairs 87 cm high, seat 40 × 41 cm at 45 cm, a two-rail ladder back
// with an arched top rail and an H stretcher. Front of the table faces +z.

/** Edge-glued pine strips in the warm honey "antique stain". */
function pine(strips: number, seed: number) {
  const r = rng(seed);
  const tex = canvasTexture(1024, 512, (c, w, h) => {
    const strip = h / strips;
    for (let i = 0; i < strips; i++) {
      const tone = r();
      c.fillStyle = tone > 0.66 ? "#a06e3a" : tone > 0.33 ? "#946233" : "#8a5a2f";
      c.fillRect(0, i * strip, w, strip + 1);
      // Grain lines along each strip, with the odd darker streak.
      for (let k = 0; k < 10; k++) {
        c.strokeStyle = r() > 0.85 ? "rgba(122,82,48,0.55)" : "rgba(122,82,48,0.22)";
        c.lineWidth = 0.6 + r() * 1.4;
        c.beginPath();
        const y0 = i * strip + r() * strip;
        c.moveTo(0, y0);
        for (let x = 0; x <= w; x += 64)
          c.lineTo(x, Math.min(i * strip + strip - 1, Math.max(i * strip + 1, y0 + Math.sin(x * 0.006 + k) * 3)));
        c.stroke();
      }
      // Finger joints and knots, sparingly.
      if (r() > 0.6) {
        c.fillStyle = "rgba(122,82,48,0.5)";
        c.beginPath();
        c.ellipse(r() * w, i * strip + strip / 2, 6 + r() * 6, 3, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
  });
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
}

/** Apron profile: deep near the legs, a shallow S-curve up to a flat middle. */
function apronShape(length: number) {
  const s = new THREE.Shape();
  const deep = 0.085;
  const shallow = 0.05;
  s.moveTo(0, 0);
  s.lineTo(length, 0);
  s.lineTo(length, -deep);
  s.lineTo(length - 0.05, -deep);
  s.bezierCurveTo(length - 0.09, -deep, length - 0.1, -shallow, length - 0.14, -shallow);
  s.lineTo(0.14, -shallow);
  s.bezierCurveTo(0.1, -shallow, 0.09, -deep, 0.05, -deep);
  s.lineTo(0, -deep);
  s.closePath();
  return s;
}

function table(top: THREE.Material, wood: THREE.Material) {
  const g = new THREE.Group();
  const W = 1.18;
  const D = 0.74;
  const H = 0.75;
  const t = 0.028;
  g.add(box(W, t, D, top, 0, H - t / 2, 0, 0.004));
  const leg = 0.045;
  const lx = W / 2 - 0.02 - leg / 2;
  const lz = D / 2 - 0.02 - leg / 2;
  for (const x of [-lx, lx])
    for (const z of [-lz, lz]) g.add(box(leg, H - t, leg, wood, x, (H - t) / 2, z, 0.003));
  const under = H - t;
  const long = 2 * lx - leg;
  const short = 2 * lz - leg;
  for (const z of [-(lz + leg / 2 - 0.026), lz + leg / 2 - 0.026]) {
    const a = profile(apronShape(long), 0.02, wood);
    a.position.set(-long / 2, under, z);
    g.add(a);
  }
  for (const x of [-(lx + leg / 2 - 0.026), lx + leg / 2 - 0.026]) {
    const a = profile(apronShape(short), 0.02, wood);
    a.rotation.y = Math.PI / 2;
    a.position.set(x, under, short / 2);
    g.add(a);
  }
  return g;
}

/** Top back rail: a raised center hump, dips, and small ears at the posts. */
function crestShape(width: number) {
  const s = new THREE.Shape();
  const half = width / 2;
  s.moveTo(-half, 0);
  s.lineTo(half, 0);
  for (let i = 0; i <= 40; i++) {
    const u = half - (i / 40) * width;
    s.lineTo(u, 0.06 + 0.014 * Math.cos((Math.PI * u) / (half * 0.62)));
  }
  s.closePath();
  return s;
}

function chair(seatWood: THREE.Material, wood: THREE.Material) {
  const g = new THREE.Group();
  const leg = 0.036;
  const x = 0.2 - leg / 2;
  const zf = 0.205 - leg / 2;
  const zb = -0.205 + leg / 2;
  const seatY = 0.45;
  g.add(box(0.4, 0.022, 0.41, seatWood, 0, seatY - 0.011, 0.005, 0.004));
  for (const sx of [-x, x]) {
    g.add(box(leg, seatY - 0.022, leg, wood, sx, (seatY - 0.022) / 2, zf, 0.003));
    g.add(box(leg, seatY - 0.022, leg, wood, sx, (seatY - 0.022) / 2, zb, 0.003));
    // Side apron and the low side stretcher.
    g.add(box(0.018, 0.06, zf - zb - leg, wood, sx, seatY - 0.052, 0));
    g.add(box(0.02, 0.03, zf - zb - leg, wood, sx, 0.14, 0));
  }
  g.add(box(2 * x - leg, 0.06, 0.018, wood, 0, seatY - 0.052, zf));
  g.add(box(2 * x - leg, 0.06, 0.018, wood, 0, seatY - 0.052, zb));
  g.add(box(2 * x - leg, 0.03, 0.02, wood, 0, 0.14, 0)); // cross stretcher (the H)
  // Ladder back, raked slightly back above the seat.
  const back = new THREE.Group();
  const postH = 0.87 - seatY - 0.06;
  for (const sx of [-x, x]) back.add(box(leg, postH, leg, wood, sx, postH / 2, 0, 0.003));
  const crest = profile(crestShape(2 * x + leg), 0.02, wood);
  crest.position.set(0, postH - 0.012, 0);
  back.add(crest);
  back.add(box(2 * x - leg, 0.05, 0.018, wood, 0, postH - 0.17, 0, 0.003));
  back.position.set(0, seatY - 0.022, zb);
  back.rotation.x = -0.08;
  g.add(back);
  return g;
}

export function hagernas() {
  const g = new THREE.Group();
  const top = pine(9, 11);
  const wood = pine(3, 5);
  g.add(table(top, wood));
  const seatWood = pine(4, 17);
  for (const [x, z, rot] of [
    [-0.3, 0.5, Math.PI],
    [0.3, 0.5, Math.PI],
    [-0.3, -0.5, 0],
    [0.3, -0.5, 0],
  ] as const) {
    const c = chair(seatWood, wood);
    c.position.set(x, 0, z);
    c.rotation.y = rot;
    g.add(c);
  }
  return g;
}
