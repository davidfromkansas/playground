import * as THREE from "three";
import { canvasTexture, cyl, rng, tube } from "./model-kit";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Polished black marble with thin white veins. */
function blackMarble(seed: number) {
  const r = rng(seed);
  const map = canvasTexture(512, 512, (c, w, h) => {
    c.fillStyle = "#1c1c1e";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      c.strokeStyle = `rgba(216,216,216,${0.25 + r() * 0.35})`;
      c.lineWidth = 0.5 + r() * 1.2;
      c.beginPath();
      let x = r() * w;
      let y = 0;
      c.moveTo(x, y);
      while (y < h) {
        x += (r() - 0.5) * 30;
        y += 12 + r() * 20;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  });
  return new THREE.MeshStandardMaterial({ map, roughness: 0.15, metalness: 0.05 });
}

/** Open fabric drum with a soft inner glow and thin bands top and bottom. */
function drum(radius: number, height: number, outside: number, band: THREE.Material, glow = 0.12) {
  const g = new THREE.Group();
  const linen = canvasTexture(256, 256, (c, w, h) => {
    const r = rng(radius * 1000);
    c.fillStyle = "#" + outside.toString(16).padStart(6, "0");
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)";
      c.fillRect(r() * w, r() * h, 1 + r() * 3, 1);
    }
  });
  linen.repeat.set(4, 1);
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, height, 64, 1, true),
    new THREE.MeshStandardMaterial({
      map: linen,
      roughness: 0.95,
      side: THREE.DoubleSide,
      emissive: 0xfff1d6,
      emissiveIntensity: glow,
    }),
  );
  g.add(shell);
  for (const y of [-height / 2 + 0.005, height / 2 - 0.005]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.003, 6, 64), band);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    g.add(ring);
  }
  // A frosted bulb glowing inside.
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.22, 20, 12),
    new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xffe2a8, emissiveIntensity: 1.6 }),
  );
  bulb.position.y = -height * 0.1;
  g.add(bulb);
  return g;
}

// Brightech Logan LED arc floor lamp, brass (Amazon B074QH891N): up to
// 76 in tall, a black marble block 14 × 11 × 1.5 in, a 1 in pole rising to
// about 43 in, a slimmer arc reaching about 35 in out, and a white 17 × 10 in
// drum shade whose bottom hangs about 62 in up.
export function logan() {
  const g = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0xb8975a, metalness: 1, roughness: 0.3 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.356, 0.038, 0.279), blackMarble(4));
  base.position.y = 0.019;
  g.add(base);
  const px = -0.178 + 0.05;
  g.add(cyl(0.0125, 0.0125, 1.05, brass, px, 0.038 + 0.525, 0, 24));
  g.add(cyl(0.016, 0.016, 0.03, brass, px, 1.09, 0, 24)); // collar where the arc slides in
  const arc = [
    v(px, 1.09, 0),
    v(px, 1.3, 0),
    v(px + 0.04, 1.55, 0),
    v(px + 0.17, 1.76, 0),
    v(px + 0.4, 1.865, 0),
    v(px + 0.65, 1.88, 0),
    v(px + 0.83, 1.862, 0),
    v(px + 0.9, 1.84, 0),
  ];
  g.add(tube(arc, 0.0085, brass, 160));
  const curve = new THREE.CatmullRomCurve3(arc);
  const knob = curve.getPointAt(0.6);
  const thumb = cyl(0.013, 0.013, 0.025, brass, knob.x, knob.y, knob.z, 20);
  thumb.quaternion.setFromUnitVectors(v(0, 1, 0), curve.getTangentAt(0.6));
  g.add(thumb);
  g.add(cyl(0.012, 0.012, 0.03, brass, px + 0.9, 1.84, 0, 20)); // socket cap
  const shade = drum(0.216, 0.254, 0xf1eee6, new THREE.MeshStandardMaterial({ color: 0xe9e5da, roughness: 0.9 }));
  shade.position.set(px + 0.9, 1.57 + 0.127, 0);
  g.add(shade);
  return g;
}

// Brightech Trilage three-light arc floor lamp, dark (oil-rubbed) bronze
// (Amazon B079G7V8HS): 84 in tall, a round black marble base 12.5 × 2 in, a
// pole to about 39 in with a rotary switch, then three slim arcs ending in
// hooked drops to beige 11.5 × 7.25 in drums at about 78, 75 and 71 in.
export function trilage() {
  const g = new THREE.Group();
  const bronze = new THREE.MeshStandardMaterial({ color: 0x4a2e24, metalness: 0.9, roughness: 0.4 });
  const marble = blackMarble(9);
  g.add(cyl(0.159, 0.159, 0.035, marble, 0, 0.0175, 0, 64));
  g.add(cyl(0.135, 0.15, 0.015, marble, 0, 0.0425, 0, 64)); // bevelled step
  g.add(cyl(0.011, 0.011, 0.94, bronze, 0, 0.05 + 0.47, 0, 20));
  const sw = cyl(0.009, 0.009, 0.03, bronze, 0.016, 0.83, 0, 16);
  sw.rotation.z = Math.PI / 2;
  g.add(sw);
  g.add(cyl(0.016, 0.016, 0.04, bronze, 0, 0.99, 0, 20)); // collar where the arms start
  const shadeBand = new THREE.MeshStandardMaterial({ color: 0xcdbd9e, roughness: 0.9 });
  const arms: [number, number, number, number][] = [
    // azimuth, reach, shade top, apex
    [0, 0.84, 1.98, 2.13],
    [0.62, 0.47, 1.905, 2.04],
    [-0.62, 0.51, 1.8, 1.95],
  ];
  for (const [az, reach, top, apex] of arms) {
    const arm = new THREE.Group();
    const drop = 0.12;
    arm.add(
      tube(
        [
          v(0, 1.0, 0),
          v(0.01, 1.3, 0),
          v(0.07, 1.62, 0),
          v(reach * 0.35, apex - 0.05, 0),
          v(reach * 0.72, apex, 0),
          v(reach * 0.97, apex - 0.06, 0),
          v(reach, top + drop, 0),
        ],
        0.005,
        bronze,
        140,
      ),
    );
    arm.add(cyl(0.005, 0.005, drop, bronze, reach, top + drop / 2, 0, 10));
    arm.add(cyl(0.012, 0.012, 0.02, bronze, reach, top + 0.005, 0, 16));
    const shade = drum(0.146, 0.184, 0xc9b896, shadeBand, 0.04);
    shade.position.set(reach, top - 0.092, 0);
    arm.add(shade);
    arm.rotation.y = az;
    g.add(arm);
  }
  return g;
}
