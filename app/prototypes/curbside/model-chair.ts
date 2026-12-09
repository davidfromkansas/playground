import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { cyl, taperedBar, tube } from "./model-kit";

// Herman Miller Aeron, size B, Onyx Ultra Matte, adjustable lumbar and fully
// adjustable arms. Proportions follow Herman Miller's size B figures: 27 in
// wide across the arms, about 17 in seat depth, a 41–45 in overall height and
// a 27 in five-star base. The sitter faces +z.

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Points along a closed outline, offset inward by `inset` (outline is convex). */
function inset(points: THREE.Vector2[], by: number) {
  const n = points.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  const sign = area > 0 ? 1 : -1; // inward is left of travel for CCW
  return points.map((p, i) => {
    const prev = points[(i - 1 + n) % n];
    const next = points[(i + 1) % n];
    const t = next.clone().sub(prev).normalize();
    return new THREE.Vector2(p.x - t.y * by * sign, p.y + t.x * by * sign);
  });
}

/** A frame ring and its mesh panel from one outline, in the XY plane. */
function framedPanel(outline: THREE.Shape, band: number, thickness: number) {
  const outer = outline.getSpacedPoints(160).slice(0, -1);
  const inner = inset(outer, band);
  const ring = new THREE.Shape(outer);
  ring.holes.push(new THREE.Path([...inner].reverse()));
  const frame = new THREE.ExtrudeGeometry(ring, {
    depth: thickness,
    bevelEnabled: true,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    bevelSegments: 2,
    curveSegments: 1,
  });
  frame.translate(0, 0, -thickness / 2);
  const panel = new THREE.ShapeGeometry(new THREE.Shape(inner));
  return { frame, panel };
}

function bend(geo: THREE.BufferGeometry, fn: (p: THREE.Vector3) => void) {
  const pos = geo.attributes.position;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    fn(p);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** The see-through 8Z Pellicle weave: dense horizontal strands. */
function pellicle() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const c = canvas.getContext("2d");
  if (c) {
    // alphaMap reads luminance: white strands, grey see-through gaps.
    c.fillStyle = "#9a9a9a";
    c.fillRect(0, 0, 64, 64);
    c.fillStyle = "#ffffff";
    for (let y = 0; y < 64; y += 8) c.fillRect(0, y, 64, 4);
    for (let x = 0; x < 64; x += 16) c.fillRect(x, 0, 2, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(90, 110);
  tex.anisotropy = 8;
  return new THREE.MeshStandardMaterial({
    color: 0x141416,
    alphaMap: tex,
    transparent: true,
    roughness: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

/** Shield-shaped back outline: narrow at the seat, widest near the top. */
function backOutline() {
  // About 50 cm across the top, pinched to 36 cm at the lumbar waist,
  // a broad rounded U at the bottom; 64 cm tall.
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(0.13, 0);
  s.quadraticCurveTo(0.2, 0, 0.2, 0.07);
  s.bezierCurveTo(0.2, 0.15, 0.18, 0.2, 0.18, 0.26);
  s.bezierCurveTo(0.18, 0.36, 0.25, 0.45, 0.25, 0.54);
  s.bezierCurveTo(0.25, 0.61, 0.21, 0.635, 0.14, 0.638);
  s.quadraticCurveTo(0, 0.65, -0.14, 0.638);
  s.bezierCurveTo(-0.21, 0.635, -0.25, 0.61, -0.25, 0.54);
  s.bezierCurveTo(-0.25, 0.45, -0.18, 0.36, -0.18, 0.26);
  s.bezierCurveTo(-0.18, 0.2, -0.2, 0.15, -0.2, 0.07);
  s.quadraticCurveTo(-0.2, 0, -0.13, 0);
  s.closePath();
  return s;
}

/** Seat outline in plan (x across, y = depth toward the back). */
function seatOutline() {
  // 43 cm deep, 40 cm across the front, 51 cm at the widest (rear third).
  const s = new THREE.Shape();
  s.moveTo(0, -0.215);
  s.quadraticCurveTo(0.15, -0.222, 0.2, -0.19);
  s.bezierCurveTo(0.235, -0.15, 0.255, -0.02, 0.255, 0.06);
  s.bezierCurveTo(0.255, 0.15, 0.22, 0.205, 0.15, 0.21);
  s.lineTo(-0.15, 0.21);
  s.bezierCurveTo(-0.22, 0.205, -0.255, 0.15, -0.255, 0.06);
  s.bezierCurveTo(-0.255, -0.02, -0.235, -0.15, -0.2, -0.19);
  s.quadraticCurveTo(-0.15, -0.222, 0, -0.215);
  return s;
}

function base(onyx: THREE.Material, wheel: THREE.Material) {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
    const leg = new THREE.Mesh(
      taperedBar(0.31, [0.078, 0.04], [0.05, 0.026], 0.028),
      onyx,
    );
    leg.position.set(0, 0.105, 0);
    leg.rotation.y = -a;
    g.add(leg);
    // Twin-wheel caster with a hood, under the leg tip.
    const tip = v(Math.cos(a) * 0.335, 0, Math.sin(a) * 0.335);
    const caster = new THREE.Group();
    for (const side of [-0.011, 0.011]) {
      const w = cyl(0.03, 0.03, 0.016, wheel, 0, 0.03, side, 24);
      w.rotation.x = Math.PI / 2;
      caster.add(w);
    }
    const hood = new THREE.Mesh(
      new THREE.CylinderGeometry(0.034, 0.034, 0.02, 24, 1, false, 0, Math.PI),
      onyx,
    );
    hood.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    hood.position.set(0, 0.03, 0);
    caster.add(hood);
    caster.add(cyl(0.008, 0.008, 0.05, onyx, 0.012, 0.07, 0, 10));
    caster.position.copy(tip);
    caster.rotation.y = -a + 0.4;
    g.add(caster);
  }
  g.add(cyl(0.048, 0.056, 0.07, onyx, 0, 0.115, 0, 40)); // hub
  g.add(cyl(0.031, 0.031, 0.17, onyx, 0, 0.23, 0, 32)); // cylinder shroud
  g.add(cyl(0.022, 0.022, 0.08, onyx, 0, 0.35, 0, 24));
  return g;
}

export function aeron() {
  const g = new THREE.Group();
  const onyx = new THREE.MeshStandardMaterial({
    color: 0x2b2a2b,
    roughness: 0.85,
    metalness: 0,
  });
  const satin = new THREE.MeshStandardMaterial({
    color: 0x2e2e2e,
    roughness: 0.5,
  });
  const weave = pellicle();
  g.add(base(onyx, satin));

  // Tilt mechanism under the seat, with the tilt-limiter rod and knob.
  g.add(new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.07, 0.3, 3, 0.02), onyx).translateY(0.41));
  g.add(new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.035, 0.2, 3, 0.012), onyx).translateY(0.445).translateZ(-0.02));
  g.add(tube([v(0.06, 0.4, 0.1), v(0.07, 0.395, 0.2), v(0.08, 0.395, 0.24)], 0.008, onyx, 12));
  const knob = cyl(0.022, 0.022, 0.03, onyx, 0.08, 0.395, 0.255, 24);
  knob.rotation.x = Math.PI / 2;
  g.add(knob);
  g.add(cyl(0.03, 0.03, 0.05, onyx, 0.15, 0.41, -0.02, 24).rotateZ(Math.PI / 2)); // tension knob

  // Seat: Onyx frame ring with the pellicle, front edge rolling down.
  const seat = framedPanel(seatOutline(), 0.03, 0.026);
  const shapeSeat = (p: THREE.Vector3) => {
    // XY plane → plan: x across, shape y → back (−z), z → up.
    const x = p.x;
    const back = p.y;
    const up = p.z;
    const front = Math.max(0, (-back - 0.13) / 0.1); // last 10 cm toward the front
    const dish = (x / 0.25) ** 2 * 0.018; // sides lift a little
    p.set(x, 0.475 + up + dish - front * front * 0.04 - back * 0.06, -back);
  };
  g.add(new THREE.Mesh(bend(seat.frame, shapeSeat), onyx));
  g.add(new THREE.Mesh(bend(seat.panel, shapeSeat), weave));

  // Back: shield frame with pellicle, wrapped toward the sitter and reclined.
  const back = framedPanel(backOutline(), 0.026, 0.024);
  const shapeBack = (p: THREE.Vector3) => {
    const wrap = (p.x / 0.25) ** 2 * 0.07;
    const lumbar = Math.sin(Math.min(p.y / 0.42, 1) * Math.PI) * 0.025;
    p.z += wrap + lumbar;
  };
  const backGroup = new THREE.Group();
  backGroup.add(new THREE.Mesh(bend(back.frame, shapeBack), onyx));
  backGroup.add(new THREE.Mesh(bend(back.panel, shapeBack), weave));
  // Adjustable lumbar: a pad behind the pellicle with a paddle each side.
  const lumbar = new THREE.Mesh(new RoundedBoxGeometry(0.33, 0.07, 0.02, 3, 0.009), onyx);
  lumbar.position.set(0, 0.25, -0.012); // behind the mesh at the waist
  backGroup.add(lumbar);
  for (const s of [-1, 1]) {
    const paddle = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.05, 0.016, 2, 0.007), onyx);
    paddle.position.set(s * 0.2, 0.25, -0.01);
    backGroup.add(paddle);
  }
  backGroup.position.set(0, 0.53, -0.215);
  backGroup.rotation.x = -0.2;
  g.add(backGroup);

  for (const s of [-1, 1]) {
    // Back supports wrap forward from the back's lower corners to the
    // round Harmonic tilt hubs at the seat's rear sides.
    g.add(
      tube(
        [v(s * 0.19, 0.55, -0.22), v(s * 0.205, 0.47, -0.19), v(s * 0.2, 0.43, -0.13), v(s * 0.12, 0.41, -0.06)],
        0.019,
        onyx,
        24,
      ),
    );
    g.add(cyl(0.032, 0.032, 0.035, onyx, s * 0.2, 0.43, -0.13, 32).rotateZ(Math.PI / 2));
    // Swan-neck arm stalk from beside the hub up to the pad.
    g.add(
      tube(
        [v(s * 0.21, 0.445, -0.12), v(s * 0.265, 0.5, -0.11), v(s * 0.29, 0.58, -0.08), v(s * 0.29, 0.65, -0.05)],
        0.018,
        onyx,
        24,
      ),
    );
    // Slider housing under the pad (fully adjustable arms).
    g.add(new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.03, 0.1, 2, 0.01), onyx).translateX(s * 0.29).translateY(0.655).translateZ(-0.02));
    const pad = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.026, 0.25, 4, 0.012), satin);
    pad.position.set(s * 0.292, 0.682, 0.0);
    pad.rotation.y = s * 0.08;
    g.add(pad);
  }
  return g;
}
