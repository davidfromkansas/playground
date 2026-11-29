import * as THREE from "three";
import { hash } from "./geo";
import type { Frame, MapFeatures, Point } from "./types";

/*
 * Ocean water, following two write-ups:
 * - Tessendorf's statistical model as explained by Antonio
 *   (antoniospg.github.io/2020/realistic-ocean-simulation): wave amplitudes
 *   drawn from a Phillips spectrum, deep-water dispersion ω = √(g·k),
 *   choppy horizontal displacement, and foam where the surface folds
 *   (the Jacobian of the displacement drops).
 * - Alex Tardif's water walkthrough (alextardif.com/Water.html): Gerstner
 *   summation with analytic normals, Schlick Fresnel between water and sky,
 *   a tight sun specular, crest foam and shoreline foam.
 * Without compute shaders, the spectrum is sampled into a few dozen waves on
 * the CPU and summed per vertex (shape) and per pixel (normals and foam).
 */

const WAVES = 28;
const G = 9.81;

type Wave = {
  dir: Point;
  k: number;
  amp: number;
  omega: number;
  phase: number;
};

/** Samples a Phillips spectrum into discrete waves for a fixed wind. */
function oceanWaves(size: number): Wave[] {
  const wind: Point = [0.86, 0.5];
  // Wind speed sets the dominant wavelength (L = v²/g); scaled with the
  // cutout so the swell reads at diorama size.
  const v = Math.sqrt((G * size) / 14);
  const Lw = (v * v) / G;
  const longest = size / 6,
    shortest = size / 260;
  const out: Wave[] = [];
  for (let i = 0; i < WAVES; i++) {
    const t = i / (WAVES - 1);
    const lambda = longest * Math.pow(shortest / longest, t);
    const k = (2 * Math.PI) / lambda;
    // Directions spread around the wind, wider for shorter waves.
    const spread = (hash(i, 1.7) - 0.5) * (0.9 + t * 1.6);
    const a = Math.atan2(wind[1], wind[0]) + spread;
    const dir: Point = [Math.cos(a), Math.sin(a)];
    const align = dir[0] * wind[0] + dir[1] * wind[1];
    // Phillips: exp(-1/(kL)²)/k⁴·|k̂·ŵ|², with the tiniest ripples damped.
    const phillips =
      (Math.exp(-1 / (k * Lw) ** 2) / k ** 4) *
      align ** 2 *
      Math.exp(-((k * shortest * 0.5) ** 2));
    // A Gaussian-distributed draw for the amplitude, as in the statistical model.
    const xi = Math.sqrt(-2 * Math.log(hash(i, 9.1) * 0.98 + 0.01));
    out.push({
      dir,
      k,
      amp: Math.sqrt(phillips) * xi,
      omega: Math.sqrt(G * k),
      phase: hash(i, 4.2) * Math.PI * 2,
    });
  }
  // Scale so the tallest combined swell is about size/220 (visible as a toy).
  const total = out.reduce((s, w) => s + w.amp, 0) || 1;
  const target = size / 220;
  for (const w of out) w.amp *= target / total;
  return out;
}

/** Paints the map's water (areas and rivers) white on black, softly blurred. */
export function waterMask(f: Frame, features: MapFeatures, size = 512) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, size, size);
  const k = size / f.size;
  const px = ([x, z]: Point) =>
    [(x + f.size / 2) * k, (z + f.size / 2) * k] as const;
  g.filter = "blur(2.5px)";
  g.fillStyle = g.strokeStyle = "#fff";
  g.lineCap = g.lineJoin = "round";
  let any = false;
  for (const a of features.areas) {
    if (a.kind !== "water") continue;
    any = true;
    g.beginPath();
    a.ring.forEach((p, i) => (i ? g.lineTo(...px(p)) : g.moveTo(...px(p))));
    g.closePath();
    g.fill();
  }
  for (const w of features.waterways) {
    any = true;
    g.beginPath();
    w.line.forEach((p, i) => (i ? g.lineTo(...px(p)) : g.moveTo(...px(p))));
    g.lineWidth = Math.max(1.5, w.width * k);
    g.stroke();
  }
  return any ? c : null;
}

const WAVE_UNIFORMS = /* glsl */ `
#define WAVES ${WAVES}
uniform vec4 waveA[WAVES]; // dir.x, dir.y, k, amp
uniform vec2 waveB[WAVES]; // omega, phase
uniform float time, chop, timeScale;
`;

export class LiveWater {
  readonly mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;
  private mask: THREE.CanvasTexture;

  constructor(
    f: Frame,
    maskCanvas: HTMLCanvasElement,
    /** Ground height (diorama meters) at a local point. */
    y: (x: number, z: number) => number,
  ) {
    this.mask = new THREE.CanvasTexture(maskCanvas);
    this.mask.colorSpace = THREE.NoColorSpace;
    const waves = oceanWaves(f.size);
    const n = 256;
    const geo = new THREE.PlaneGeometry(f.size, f.size, n - 1, n - 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++)
      pos.setY(i, y(pos.getX(i), pos.getZ(i)) + 0.8);
    const col = (c: string) => new THREE.Color(c);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        waveA: {
          value: waves.map(
            (w) => new THREE.Vector4(w.dir[0], w.dir[1], w.k, w.amp),
          ),
        },
        waveB: {
          value: waves.map((w) => new THREE.Vector2(w.omega, w.phase)),
        },
        time: { value: 0 },
        chop: { value: 0.9 },
        tMask: { value: this.mask },
        // Real-speed swell looks frozen at diorama scale, so time runs faster.
        timeScale: { value: Math.sqrt(f.size / 60) },
        deep: { value: col("#1b6fb3") },
        shallow: { value: col("#38c0d8") },
        sss: { value: col("#3fe0c8") },
        skyHorizon: { value: col("#eaf6ff") },
        skyZenith: { value: col("#8cc8f2") },
        foamColor: { value: col("#ffffff") },
        sun: { value: new THREE.Vector3(-0.45, 0.78, 0.3).normalize() },
        sunColor: { value: col("#fff4e0") },
      },
      vertexShader:
        WAVE_UNIFORMS +
        /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec2 vBase;
varying float vHeight;
void main() {
  vUv = uv;
  vec3 p = position;
  vBase = p.xz;
  float t = time * timeScale;
  vec3 d = vec3(0.0);
  for (int i = 0; i < WAVES; i++) {
    vec4 a = waveA[i];
    float th = a.z * dot(a.xy, p.xz) - waveB[i].x * t + waveB[i].y;
    // Gerstner: a vertical sine plus a choppy pull toward the crests.
    d.y += a.w * sin(th);
    d.xz -= chop * a.xy * a.w * cos(th);
  }
  vHeight = d.y;
  p += d;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader:
        WAVE_UNIFORMS +
        /* glsl */ `
uniform sampler2D tMask;
uniform vec3 deep, shallow, sss, skyHorizon, skyZenith, foamColor, sun, sunColor;
varying vec2 vUv;
varying vec3 vWorld;
varying vec2 vBase;
varying float vHeight;
void main() {
  float m = texture2D(tMask, vUv).r;
  if (m < 0.3) discard;
  float t = time * timeScale;
  // Slope and Jacobian per pixel from the same waves, so normals and foam
  // carry detail finer than the mesh.
  vec2 grad = vec2(0.0);
  float jxx = 1.0, jzz = 1.0, jxz = 0.0, maxH = 0.0;
  for (int i = 0; i < WAVES; i++) {
    vec4 a = waveA[i];
    float th = a.z * dot(a.xy, vBase) - waveB[i].x * t + waveB[i].y;
    float c = cos(th), s = sin(th);
    float ka = a.z * a.w;
    grad += a.xy * ka * c;
    jxx += chop * a.x * a.x * ka * s;
    jzz += chop * a.y * a.y * ka * s;
    jxz += chop * a.x * a.y * ka * s;
    maxH += a.w;
  }
  vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));
  float J = jxx * jzz - jxz * jxz;

  vec3 v = normalize(cameraPosition - vWorld);
  float ndv = max(dot(n, v), 0.0);
  // Schlick Fresnel for water (IOR 1.33, so R0 is about 0.02).
  float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  vec3 r = reflect(-v, n);
  vec3 sky = mix(skyHorizon, skyZenith, smoothstep(0.0, 0.6, r.y));

  // Body colour: shallow near the shore (soft mask edge), deep offshore, and
  // a subsurface glow through crests lit from behind.
  float depth = smoothstep(0.45, 1.0, m);
  vec3 body = mix(shallow, deep, depth);
  float crest = clamp(vHeight / maxH * 1.6 + 0.3, 0.0, 1.0);
  float through = pow(max(dot(v, -sun), 0.0) * 0.5 + 0.5, 3.0);
  body += sss * crest * through * 0.35;

  vec3 c = mix(body, sky, fresnel);
  // Sun: a tight glint with a soft halo, stepped slightly for the toy look.
  vec3 h = normalize(sun + v);
  float nh = max(dot(n, h), 0.0);
  c += sunColor * (smoothstep(0.2, 0.6, pow(nh, 380.0)) * 1.4 + pow(nh, 60.0) * 0.12);

  // Foam where the surface folds over (Jacobian below 1) and at the shore.
  float fold = clamp((1.05 - J) * 3.0, 0.0, 1.0);
  float shore = 1.0 - smoothstep(0.3, 0.55, m);
  float breakup = 0.5 + 0.5 * sin(vBase.x * 0.9 + t * 1.3) * sin(vBase.y * 0.8 - t);
  float foam = max(fold * (0.6 + 0.4 * breakup), shore * (0.7 + 0.3 * breakup));
  c = mix(c, foamColor, smoothstep(0.35, 0.55, foam));

  gl_FragColor = vec4(c, smoothstep(0.3, 0.4, m));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
  }

  /** Points the glint and subsurface glow at the scene's sun. */
  setSun(position: THREE.Vector3) {
    (this.material.uniforms.sun.value as THREE.Vector3)
      .copy(position)
      .normalize();
  }

  /** Advances the waves to time `now` (ms). */
  update(now: number) {
    this.material.uniforms.time.value = now / 1000;
  }

  dispose() {
    this.mask.dispose();
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}
