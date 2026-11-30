import * as THREE from "three";
import { M, room, site } from "./data";
import { mulberry32 } from "./fluid-sim";

/** Street level in scene units: the office is on the 5th floor. */
export const STREET = room.floor - site.floorHeightM * M;

type Box = { x: number; z: number; w: number; d: number; h: number; style: number };

/** Place a real landmark by compass bearing and distance (km) from the office. */
function landmark(bearing: number, km: number) {
  const a = ((bearing - site.gridBearing) * Math.PI) / 180;
  const d = km * 1000 * M;
  return { x: Math.sin(a) * d, z: -Math.cos(a) * d };
}

/**
 * NoHo around 650 Broadway: cast-iron mid-rises on the street grid nearby,
 * a denser and taller city further out, the Empire State Building uptown
 * and One World Trade Center downtown at their real bearings.
 */
function layout(): Box[] {
  const rand = mulberry32(650);
  const out: Box[] = [];
  const floorM = 4 * M;
  // Near blocks on the street grid (streets every ~80 m, avenues ~150 m).
  const blockX = 150 * M;
  const blockZ = 80 * M;
  const streetX = 24 * M;
  const streetZ = 18 * M;
  for (let bx = -6; bx <= 6; bx++) {
    for (let bz = -10; bz <= 10; bz++) {
      const x0 = bx * blockX - blockX / 2 + streetX / 2;
      const z0 = bz * blockZ - blockZ / 2 + streetZ / 2;
      const w = blockX - streetX;
      const dz = blockZ - streetZ;
      // Lots along both sides of the block.
      for (const zs of [0, 1]) {
        let x = x0;
        while (x < x0 + w - 10) {
          const lw = Math.min(x0 + w - x, (18 + rand() * 22) * M);
          const cx = x + lw / 2;
          const cz = z0 + (zs + 0.5) * (dz / 2);
          x += lw;
          // Our own building sits here; we're inside it.
          if (Math.abs(cx) < 40 * M && Math.abs(cz) < 30 * M) continue;
          const dist = Math.hypot(cx, cz);
          const floors =
            dist < 600 * M ? 5 + Math.floor(rand() * 8) : 6 + Math.floor(rand() * rand() * 30);
          out.push({ x: cx, z: cz, w: lw - 1, d: dz / 2 - 1, h: floors * floorM, style: rand() });
        }
      }
    }
  }
  // Further out: the rest of Manhattan, taller toward Midtown and FiDi.
  for (let i = 0; i < 2400; i++) {
    const a = rand() * Math.PI * 2;
    const r = (1000 + rand() * 5000) * M;
    const x = Math.cos(a) * r * 0.45; // Manhattan is narrow crosstown
    const z = Math.sin(a) * r;
    if (Math.abs(x) < 900 * M && Math.abs(z) < 800 * M) continue;
    const towerZone = z < -2000 * M || z > 1800 * M ? 1 : 0;
    const floors = 8 + Math.floor(rand() * rand() * (towerZone ? 70 : 30));
    const s = (25 + rand() * 40) * M;
    out.push({ x, z, w: s, d: s * (0.6 + rand() * 0.8), h: floors * floorM, style: rand() });
  }
  // Empire State Building: bearing ~19°, 2.6 km; 381 m roof, tiered.
  const esb = landmark(19, 2.64);
  out.push({ ...esb, w: 130 * M, d: 60 * M, h: 25 * M, style: 0.9 });
  out.push({ ...esb, w: 60 * M, d: 45 * M, h: 320 * M, style: 0.9 });
  out.push({ ...esb, w: 30 * M, d: 30 * M, h: 381 * M, style: 0.9 });
  out.push({ ...esb, w: 4 * M, d: 4 * M, h: 443 * M, style: 0.9 });
  // One World Trade Center: bearing ~224°, 2.1 km; 417 m roof, 541 m spire.
  const wtc = landmark(224, 2.1);
  out.push({ ...wtc, w: 60 * M, d: 60 * M, h: 417 * M, style: 0.05 });
  out.push({ ...wtc, w: 3 * M, d: 3 * M, h: 541 * M, style: 0.05 });
  return out;
}

export function buildSkyline() {
  const boxes = layout();
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const mat = facadeMaterial();
  const mesh = new THREE.InstancedMesh(geo, mat, boxes.length);
  const style = new Float32Array(boxes.length);
  const m = new THREE.Matrix4();
  boxes.forEach((b, i) => {
    m.makeScale(b.w, b.h, b.d).setPosition(b.x, STREET, b.z);
    mesh.setMatrixAt(i, m);
    style[i] = b.style;
  });
  geo.setAttribute("aStyle", new THREE.InstancedBufferAttribute(style, 1));
  mesh.frustumCulled = false;

  const groundGeo = new THREE.PlaneGeometry(60000, 60000);
  const ground = new THREE.Mesh(groundGeo, mat.clone());
  ground.material.uniforms.uGround.value = 1;
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = STREET;

  const group = new THREE.Group();
  group.add(mesh, ground);
  return {
    group,
    materials: [mat, ground.material as THREE.ShaderMaterial],
    disposables: [geo, mat, groundGeo, ground.material],
  };
}

/**
 * Facades with a window grid. By day the glass reflects the sky; at night a
 * share of windows glow. Distance haze matches the weather.
 */
function facadeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(1, 1, 1) },
      uSunI: { value: 1 },
      uSky: { value: new THREE.Color(0.6, 0.7, 0.85) },
      uHaze: { value: new THREE.Color(0.7, 0.75, 0.8) },
      uHazeDensity: { value: 0.00004 },
      uNight: { value: 0 },
      uWet: { value: 0 },
      uGround: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aStyle;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying float vStyle;
      varying vec3 vSize;
      void main() {
        #ifdef USE_INSTANCING
          mat4 im = instanceMatrix;
          vStyle = aStyle;
          vSize = vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz));
        #else
          mat4 im = mat4(1.0);
          vStyle = 0.0;
          vSize = vec3(1.0);
        #endif
        vec4 w = modelMatrix * im * vec4(position, 1.0);
        vWorld = w.xyz;
        vNormal = normalize(mat3(modelMatrix * im) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunI;
      uniform vec3 uSky;
      uniform vec3 uHaze;
      uniform float uHazeDensity;
      uniform float uNight;
      uniform float uWet;
      uniform float uGround;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying float vStyle;
      varying vec3 vSize;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }

      void main() {
        vec3 n = normalize(vNormal);
        float dist = length(vWorld - cameraPosition);
        vec3 col;
        if (uGround > 0.5) {
          // Asphalt; shiny when wet, with a warm streetlight wash at night.
          col = vec3(0.05) * (0.4 + uSunI * 0.5 + uSky * 0.6);
          col += uWet * uSky * 0.15;
          col += vec3(1.0, 0.6, 0.3) * 0.08 * uNight;
        } else {
          // Brick, limestone, cast iron or glass tower by style.
          vec3 brick = vec3(0.42, 0.2, 0.14);
          vec3 stone = vec3(0.62, 0.58, 0.5);
          vec3 iron = vec3(0.35, 0.36, 0.36);
          vec3 glassT = vec3(0.18, 0.24, 0.3);
          vec3 base = vStyle < 0.35 ? brick : vStyle < 0.6 ? stone : vStyle < 0.85 ? iron : glassT;
          float diffuse = max(dot(n, uSunDir), 0.0) * uSunI;
          float skyl = 0.35 + 0.25 * n.y;
          col = base * (uSunColor * diffuse + uSky * skyl);

          // Window grid on the walls (3 m bays, 4 m floors), not the roof.
          if (abs(n.y) < 0.5) {
            float hz = abs(n.x) > 0.5 ? vWorld.z : vWorld.x;
            vec2 g = vec2(hz / 12.0, (vWorld.y + 1000.0) / 16.0);
            vec2 f = fract(g);
            float ww = 0.22 + 0.12 * fract(vStyle * 13.0);
            float frame = step(ww - 0.05, f.x) * step(f.x, 1.0 - ww + 0.05) * step(0.2, f.y) * step(f.y, 0.86);
            float win = step(ww, f.x) * step(f.x, 1.0 - ww) * step(0.25, f.y) * step(f.y, 0.82);
            // Mullion splitting each window in two.
            win *= 1.0 - step(abs(f.x - 0.5), 0.012);
            // Cornice line at each floor.
            col *= 1.0 + 0.12 * step(0.93, f.y);
            col = mix(col, col * 0.45, frame - win);
            vec3 cellId = vec3(floor(g), floor(vStyle * 97.0));
            float h = hash(cellId);
            float lit = step(0.6, h) * uNight;
            vec3 v = normalize(vWorld - cameraPosition);
            float fres = 0.04 + 0.45 * pow(1.0 - abs(dot(n, -v)), 4.0);
            vec3 glass = mix(vec3(0.02, 0.025, 0.03), uSky * 0.7, fres);
            // By day some windows show blinds or a lit office.
            glass += vec3(0.32, 0.3, 0.27) * step(0.82, hash(cellId + 2.0)) * (1.0 - uNight) * 0.6;
            vec3 warm = mix(vec3(1.0, 0.76, 0.48), vec3(0.8, 0.88, 1.0), hash(cellId + 5.0));
            warm *= 0.55 + 0.6 * hash(cellId + 9.0);
            col = mix(col, mix(glass, warm, lit), win);
          }
        }
        float haze = 1.0 - exp(-dist * uHazeDensity);
        gl_FragColor = vec4(mix(col, uHaze, haze), 1.0);
      }
    `,
  });
}
