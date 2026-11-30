import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";

/**
 * Physically based sky (Rayleigh + Mie scattering, three.js Sky) with a
 * cloud layer on top. Cloud cover, rain and night come from live weather;
 * at night the clouds pick up Manhattan's orange light pollution.
 */
export function buildSkyDome() {
  const sky = new Sky();
  sky.scale.setScalar(90000);
  const u = sky.material.uniforms;
  u.mieDirectionalG.value = 0.8;

  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(80000, 48, 24),
    new THREE.ShaderMaterial({
      uniforms: {
        uSun: { value: new THREE.Vector3(0, 1, 0) },
        uCover: { value: 0.3 },
        uDark: { value: 0 },
        uNight: { value: 0 },
        uTime: { value: 0 },
        uWind: { value: new THREE.Vector2(1, 0) },
        uHaze: { value: new THREE.Color(0.7, 0.75, 0.8) },
        uFog: { value: 0 },
      },
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSun;
        uniform float uCover;
        uniform float uDark;
        uniform float uNight;
        uniform float uTime;
        uniform vec2 uWind;
        uniform vec3 uHaze;
        uniform float uFog;
        varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
                     mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 6; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
          return v;
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          // Project onto a cloud deck overhead.
          vec2 uv = d.xz / (h + 0.08) * 0.9 + uWind * uTime * 0.004;
          float n = fbm(uv);
          float cover = smoothstep(1.0 - uCover, 1.0 - uCover + 0.35, n + uCover * 0.35);
          cover = max(cover, smoothstep(0.85, 1.0, uCover));
          // Sunlit tops vs grey undersides; darker for rain.
          float sunLit = max(dot(d, uSun), 0.0);
          vec3 day = mix(vec3(0.92), vec3(0.55), uDark) * (0.6 + 0.6 * clamp(uSun.y * 3.0, 0.0, 1.0));
          day += vec3(1.0, 0.85, 0.7) * pow(sunLit, 8.0) * 0.6 * (1.0 - uDark);
          // Low sun tints clouds warm.
          day = mix(day, day * vec3(1.15, 0.8, 0.6), smoothstep(0.25, 0.0, uSun.y) * (1.0 - uNight));
          vec3 night = vec3(0.09, 0.055, 0.04) * (0.6 + 0.8 * cover);
          vec3 col = mix(day, night, uNight);
          float fade = smoothstep(0.0, 0.12, d.y);
          float a = cover * fade;
          // Haze/fog toward the horizon and below.
          float horizon = 1.0 - smoothstep(0.0, 0.25 + uFog * 0.6, d.y);
          col = mix(col, uHaze, horizon * 0.7);
          a = max(a, horizon * (0.25 + uFog * 0.7));
          // At night the sky glows faintly orange over the city.
          if (uNight > 0.0) {
            vec3 glow = vec3(0.12, 0.06, 0.035) * (1.0 - smoothstep(0.0, 0.5, d.y));
            col += glow * uNight;
            a = max(a, uNight * 0.3 * (1.0 - smoothstep(0.0, 0.4, d.y)));
          }
          gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
        }
      `,
    }),
  );
  clouds.renderOrder = -1;
  const group = new THREE.Group();
  group.add(sky, clouds);
  const cloudMat = clouds.material as THREE.ShaderMaterial;

  return {
    group,
    sky,
    cloudMat,
    disposables: [sky.geometry, sky.material, clouds.geometry, cloudMat],
  };
}
