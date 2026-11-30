import * as THREE from "three";
import { palette, room } from "./data";

/**
 * The SPC room: polished concrete floor, ceiling with light panels, and
 * floor-to-ceiling windows on all four sides. Mullions and the ceiling cast
 * real shadows from the sun; the glass shows rain when it's raining.
 */
export function buildRoom() {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const { half, floor, height, mullion } = room;
  const ceilingY = floor + height;

  const floorMat = new THREE.MeshStandardMaterial({
    color: palette.floor,
    roughness: 0.48,
    metalness: 0.0,
  });
  const ceilMat = new THREE.MeshStandardMaterial({ color: palette.ceiling, roughness: 0.9 });
  const frameMat = new THREE.MeshStandardMaterial({
    color: palette.mullion,
    roughness: 0.5,
    metalness: 0.6,
  });
  const panelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff4e6,
    emissiveIntensity: 1.2,
  });
  disposables.push(floorMat, ceilMat, frameMat, panelMat);

  const plane = new THREE.PlaneGeometry(half * 2, half * 2);
  const floorMesh = new THREE.Mesh(plane, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = floor;
  floorMesh.receiveShadow = true;
  const ceil = new THREE.Mesh(plane, ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = ceilingY;
  ceil.castShadow = true;
  // A slab above the ceiling so low sun can't sneak in from above.
  const slab = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 2, 2, half * 2 + 2), frameMat);
  slab.position.y = ceilingY + 1.08;
  slab.castShadow = true;
  const under = slab.clone();
  under.position.y = floor - 1.08;
  disposables.push(plane, slab.geometry);
  group.add(floorMesh, ceil, slab, under);

  // Ceiling light panels.
  const panelGeo = new THREE.PlaneGeometry(2.4, 2.4);
  disposables.push(panelGeo);
  for (let x = -14; x <= 14; x += 9.5)
    for (let z = -14; z <= 14; z += 9.5) {
      const p = new THREE.Mesh(panelGeo, panelMat);
      p.rotation.x = Math.PI / 2;
      p.position.set(x, ceilingY - 0.02, z);
      group.add(p);
    }

  // Mullions every 1.5 m on all four walls, plus sill and head rails.
  const post = new THREE.BoxGeometry(0.22, height, 0.5);
  const rail = new THREE.BoxGeometry(half * 2, 0.4, 0.5);
  disposables.push(post, rail);
  const count = Math.floor((half * 2) / mullion);
  const posts = new THREE.InstancedMesh(post, frameMat, (count + 1) * 4);
  const m = new THREE.Matrix4();
  let k = 0;
  for (let side = 0; side < 4; side++) {
    const rot = new THREE.Matrix4().makeRotationY((side * Math.PI) / 2);
    for (let i = 0; i <= count; i++) {
      const t = -half + i * ((half * 2) / count);
      m.makeTranslation(t, floor + height / 2, -half).premultiply(rot);
      posts.setMatrixAt(k++, m);
    }
    for (const y of [floor + 0.2, ceilingY - 0.2]) {
      const r = new THREE.Mesh(rail, frameMat);
      r.position.set(0, y, -half);
      r.position.applyMatrix4(rot);
      r.rotation.y = (side * Math.PI) / 2;
      r.castShadow = true;
      group.add(r);
    }
  }
  posts.castShadow = true;
  group.add(posts);

  // Glass, one plane per wall.
  const glassMat = windowMaterial();
  const glassGeo = new THREE.PlaneGeometry(half * 2, height);
  disposables.push(glassMat, glassGeo);
  for (let side = 0; side < 4; side++) {
    const g = new THREE.Mesh(glassGeo, glassMat);
    const a = (side * Math.PI) / 2;
    g.position.set(Math.sin(a) * -half, floor + height / 2, Math.cos(a) * -half);
    g.rotation.y = a;
    g.renderOrder = 3;
    group.add(g);
  }

  return { group, glassMat, panelMat, disposables };
}

/** Window glass: faint reflection tint plus rain drops and trickles. */
function windowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRain: { value: 0 },
      uTint: { value: new THREE.Color(0.5, 0.6, 0.65) },
      uDay: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uRain;
      uniform vec3 uTint;
      uniform float uDay;
      varying vec2 vUv;
      varying vec3 vWorld;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

      // One layer of drops: each cell holds a drop that sometimes slides down.
      float drops(vec2 uv, float scale, float speed) {
        vec2 g = uv * scale;
        vec2 id = floor(g);
        float h = hash(id);
        float slide = fract(uTime * speed * (0.3 + h) + h * 7.0);
        vec2 c = vec2(0.2 + 0.6 * hash(id + 3.1), 1.0 - slide * step(0.6, h));
        vec2 d = (fract(g) - c) * vec2(1.0, 0.7);
        float drop = smoothstep(0.12, 0.05, length(d));
        // Trail left behind a sliding drop.
        float trail = step(0.6, h) * smoothstep(0.04, 0.0, abs(d.x)) *
          step(0.0, d.y) * (1.0 - smoothstep(0.0, 0.6, d.y)) * 0.4;
        return drop + trail;
      }

      void main() {
        vec2 uv = vec2(vUv.x * 6.0, vUv.y * 2.0);
        float rain = 0.0;
        if (uRain > 0.01) {
          rain = drops(uv, 9.0, 0.35) + drops(uv + 0.37, 17.0, 0.6) * 0.6;
          rain *= uRain;
        }
        vec3 col = uTint * (0.04 + 0.05 * uDay) + vec3(0.9) * rain * (0.15 + 0.35 * uDay);
        float a = 0.06 + rain * 0.35;
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}
