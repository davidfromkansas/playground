import * as THREE from "three";
import { room } from "./data";
import { STREET } from "./skyline";

const RANGE = 260; // falls in a box around the building, ~65 m each way
const TOP = room.floor + 120;

/** Rain streaks and snowflakes falling outside the windows. */
export function buildPrecipitation() {
  const count = 6000;
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    let x = 0;
    let z = 0;
    // Keep it outside the room.
    do {
      x = (Math.random() * 2 - 1) * RANGE;
      z = (Math.random() * 2 - 1) * RANGE;
    } while (Math.abs(x) < room.half + 2 && Math.abs(z) < room.half + 2);
    seeds[i * 3] = x;
    seeds[i * 3 + 1] = Math.random();
    seeds[i * 3 + 2] = z;
  }

  // Rain: each drop is a short vertical line (two vertices share a seed).
  const rainGeo = new THREE.BufferGeometry();
  const rainSeeds = new Float32Array(count * 2 * 3);
  const end = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 2; k++) {
      rainSeeds.set(seeds.subarray(i * 3, i * 3 + 3), (i * 2 + k) * 3);
      end[i * 2 + k] = k;
    }
  }
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainSeeds, 3));
  rainGeo.setAttribute("aEnd", new THREE.BufferAttribute(end, 1));
  const uniforms = {
    uTime: { value: 0 },
    uAmount: { value: 0 },
    uWind: { value: new THREE.Vector2(0, 0) },
    uLight: { value: 1 },
  };
  const common = /* glsl */ `
    uniform float uTime;
    uniform float uAmount;
    uniform vec2 uWind;
    float fallY(float seed, float speed) {
      float span = ${(TOP - STREET).toFixed(1)};
      return ${STREET.toFixed(1)} + mod(seed * span - uTime * speed, span);
    }
  `;
  const rain = new THREE.LineSegments(
    rainGeo,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        ${common}
        attribute float aEnd;
        varying float vA;
        void main() {
          float y = fallY(position.y, 38.0);
          vec3 p = vec3(position.x, y, position.z);
          vec2 slant = uWind * 0.06;
          p.xz += slant * (y - ${STREET.toFixed(1)}) * 0.02;
          p.y += aEnd * 2.4;
          p.xz -= aEnd * slant * 2.4;
          vA = step(fract(position.x * 13.1 + position.z * 7.7), uAmount);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uLight;
        varying float vA;
        void main() {
          if (vA < 0.5) discard;
          gl_FragColor = vec4(vec3(0.75, 0.8, 0.85) * uLight, 0.35);
        }
      `,
    }),
  );

  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
  const snow = new THREE.Points(
    snowGeo,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        ${common}
        varying float vA;
        void main() {
          float y = fallY(position.y, 5.0);
          float sway = sin(uTime * 0.7 + position.x) * 1.5;
          vec3 p = vec3(position.x + sway + uWind.x * 0.02 * y, y, position.z + uWind.y * 0.02 * y);
          vA = step(fract(position.x * 13.1 + position.z * 7.7), uAmount);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(90.0 / -mv.z, 1.0, 9.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uLight;
        varying float vA;
        void main() {
          if (vA < 0.5) discard;
          float d = length(gl_PointCoord - 0.5);
          gl_FragColor = vec4(vec3(0.95) * uLight, smoothstep(0.5, 0.2, d) * 0.85);
        }
      `,
    }),
  );
  rain.frustumCulled = snow.frustumCulled = false;
  rain.visible = snow.visible = false;
  const group = new THREE.Group();
  group.add(rain, snow);
  return {
    group,
    rain,
    snow,
    uniforms,
    disposables: [rainGeo, snowGeo, rain.material, snow.material],
  };
}
