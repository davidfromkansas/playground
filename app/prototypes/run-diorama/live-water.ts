import * as THREE from "three";
import { palette } from "./data";
import type { Frame, MapFeatures, Point } from "./types";

/*
 * Live water: a GPU ripple simulation on a height grid, adapted from
 * threejs-water by Yong Su (github.com/jeantimex/threejs-water), itself a port
 * of Evan Wallace's WebGL Water. MIT licence. Only the wave solver (drop,
 * step, normals) is used; the surface is shaded here in the toy style and
 * masked to the map's water.
 */

const SIM = 256;

const quadVert = /* glsl */ `
varying vec2 coord;
void main() {
  coord = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xyz, 1.0);
}`;

const dropFrag = /* glsl */ `
precision highp float;
const float PI = 3.141592653589793;
uniform sampler2D tInput;
uniform vec2 center;
uniform float radius;
uniform float strength;
varying vec2 coord;
void main() {
  vec4 info = texture2D(tInput, coord);
  float drop = max(0.0, 1.0 - length(center - coord) / radius);
  drop = 0.5 - cos(drop * PI) * 0.5;
  info.r += drop * strength;
  gl_FragColor = info;
}`;

const stepFrag = /* glsl */ `
precision highp float;
uniform sampler2D tInput;
uniform vec2 delta;
varying vec2 coord;
void main() {
  vec4 info = texture2D(tInput, coord);
  vec2 dx = vec2(delta.x, 0.0);
  vec2 dy = vec2(0.0, delta.y);
  float average = (
    texture2D(tInput, coord - dx).r +
    texture2D(tInput, coord - dy).r +
    texture2D(tInput, coord + dx).r +
    texture2D(tInput, coord + dy).r
  ) * 0.25;
  info.g += (average - info.r) * 2.0;
  info.g *= 0.995;
  info.r += info.g;
  gl_FragColor = info;
}`;

const normalFrag = /* glsl */ `
precision highp float;
uniform sampler2D tInput;
uniform vec2 delta;
varying vec2 coord;
void main() {
  vec4 info = texture2D(tInput, coord);
  vec3 dx = vec3(delta.x, texture2D(tInput, vec2(coord.x + delta.x, coord.y)).r - info.r, 0.0);
  vec3 dy = vec3(0.0, texture2D(tInput, vec2(coord.x, coord.y + delta.y)).r - info.r, delta.y);
  info.ba = normalize(cross(dy, dx)).xz;
  gl_FragColor = info;
}`;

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
  g.filter = "blur(1.5px)";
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

export class LiveWater {
  readonly mesh: THREE.Mesh;
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private drop: THREE.ShaderMaterial;
  private step: THREE.ShaderMaterial;
  private normal: THREE.ShaderMaterial;
  private surface: THREE.ShaderMaterial;
  private mask: THREE.CanvasTexture;
  private frame = 0;

  constructor(
    f: Frame,
    maskCanvas: HTMLCanvasElement,
    /** Ground height (diorama units, meters) at a local point. */
    y: (x: number, z: number) => number,
  ) {
    const opts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    };
    this.a = new THREE.WebGLRenderTarget(SIM, SIM, opts);
    this.b = new THREE.WebGLRenderTarget(SIM, SIM, opts);
    const delta = new THREE.Vector2(1 / SIM, 1 / SIM);
    const mat = (fragmentShader: string, extra: Record<string, unknown>) =>
      new THREE.ShaderMaterial({
        vertexShader: quadVert,
        fragmentShader,
        uniforms: Object.fromEntries(
          Object.entries({ tInput: null, ...extra }).map(([k, v]) => [
            k,
            { value: v },
          ]),
        ),
      });
    this.drop = mat(dropFrag, {
      center: new THREE.Vector2(),
      radius: 0.02,
      strength: 0.02,
    });
    this.step = mat(stepFrag, { delta });
    this.normal = mat(normalFrag, { delta });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.step);
    this.quadScene.add(this.quad);

    this.mask = new THREE.CanvasTexture(maskCanvas);
    this.mask.colorSpace = THREE.NoColorSpace;

    // The surface follows the (flattened) ground under the water, slightly raised.
    const n = 256;
    const geo = new THREE.PlaneGeometry(f.size, f.size, n - 1, n - 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++)
      pos.setY(i, y(pos.getX(i), pos.getZ(i)) + 0.6);
    const col = (c: string) => new THREE.Color(c);
    this.surface = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        tSim: { value: this.a.texture },
        tMask: { value: this.mask },
        time: { value: 0 },
        amp: { value: Math.max(0.4, f.size / 1500) },
        // Ocean swell: wavelength (meters) scales with the cutout so waves
        // read at diorama size.
        waveLen: { value: f.size / 11 },
        deep: { value: col(palette.water) },
        shallow: { value: col(palette.waterLight) },
        sky: { value: col(palette.waterSky) },
        foam: { value: col("#ffffff") },
        sun: { value: new THREE.Vector3(-0.45, 0.78, 0.3).normalize() },
      },
      vertexShader: /* glsl */ `
uniform sampler2D tSim;
uniform float amp, time, waveLen;
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vWaveNormal;
varying float vCrest;
// One Gerstner wave: rolling crests that bunch up and troughs that widen.
void gerstner(vec2 dir, float len, float steep, float speed, vec3 p0,
              inout vec3 offset, inout vec3 tx, inout vec3 tz) {
  float k = 6.2831853 / len;
  float a = steep / k;
  vec2 d = normalize(dir);
  float f = k * (dot(d, p0.xz) - speed * time);
  float c = cos(f), s = sin(f);
  offset += vec3(d.x * a * c, a * s, d.y * a * c);
  tx += vec3(-d.x * d.x * steep * s, d.x * steep * c, -d.x * d.y * steep * s);
  tz += vec3(-d.x * d.y * steep * s, d.y * steep * c, -d.y * d.y * steep * s);
}
void main() {
  vUv = uv;
  vec3 p = position;
  float h = texture2D(tSim, vec2(uv.x, 1.0 - uv.y)).r;
  vec3 offset = vec3(0.0);
  vec3 tx = vec3(1.0, 0.0, 0.0), tz = vec3(0.0, 0.0, 1.0);
  float L = waveLen;
  float v = sqrt(9.8 * L / 6.2831853) * 0.35;
  gerstner(vec2(1.0, 0.35), L, 0.22, v, p, offset, tx, tz);
  gerstner(vec2(0.7, -0.6), L * 0.62, 0.18, v * 0.8, p, offset, tx, tz);
  gerstner(vec2(-0.25, 1.0), L * 0.41, 0.14, v * 0.65, p, offset, tx, tz);
  gerstner(vec2(0.9, 0.9), L * 0.27, 0.1, v * 0.5, p, offset, tx, tz);
  vWaveNormal = normalize(cross(tz, tx));
  vCrest = offset.y / (L * 0.22 / 6.2831853 + 0.001);
  p += offset;
  p.y += h * amp * 3.0;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D tSim, tMask;
uniform vec3 deep, shallow, sky, foam, sun;
uniform float time;
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vWaveNormal;
varying float vCrest;
void main() {
  float m = texture2D(tMask, vUv).r;
  if (m < 0.35) discard;
  vec4 info = texture2D(tSim, vec2(vUv.x, 1.0 - vUv.y));
  vec2 slope = info.ba * 2.0;
  vec3 n = normalize(vWaveNormal + vec3(slope.x, 0.0, slope.y));
  vec3 view = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - max(dot(n, view), 0.0), 3.0);
  // Toon steps: body colour, a bright band where it faces the sky, and a
  // crisp sun glint.
  float facing = smoothstep(0.55, 0.95, n.y + n.x * 0.35);
  vec3 c = mix(deep, shallow, step(0.5, facing + 0.25 * sin(vWorld.x * 0.3 + time)) * 0.5);
  c = mix(c, sky, clamp(fres * 1.4, 0.0, 0.6));
  float glint = pow(max(dot(reflect(-sun, n), view), 0.0), 40.0);
  c += step(0.5, glint) * 0.55;
  // Whitecaps on the highest crests.
  c = mix(c, foam, step(1.25, vCrest + 0.08 * sin(vWorld.x * 0.7 + vWorld.z * 0.5 + time * 3.0)) * 0.85);
  // Foam along the shore, where the soft mask fades.
  float shore = 1.0 - smoothstep(0.35, 0.62, m);
  c = mix(c, foam, step(0.45, shore + 0.15 * sin(time * 2.0 + vWorld.x + vWorld.z)));
  gl_FragColor = vec4(c, smoothstep(0.35, 0.45, m) * 0.95);
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(geo, this.surface);
    this.mesh.receiveShadow = false;
  }

  private pass(renderer: THREE.WebGLRenderer, m: THREE.ShaderMaterial) {
    m.uniforms.tInput.value = this.a.texture;
    this.quad.material = m;
    renderer.setRenderTarget(this.b);
    renderer.render(this.quadScene, this.quadCam);
    [this.a, this.b] = [this.b, this.a];
  }

  /** Advances the ripples by one frame. Call before rendering the scene. */
  update(renderer: THREE.WebGLRenderer, time: number) {
    const prev = renderer.getRenderTarget();
    const prevAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    // Rain: a few drops a second at random spots; land ones are masked away.
    if (this.frame++ % 6 === 0) {
      (this.drop.uniforms.center.value as THREE.Vector2).set(
        Math.random(),
        Math.random(),
      );
      this.drop.uniforms.radius.value = 0.008 + Math.random() * 0.012;
      this.drop.uniforms.strength.value = (Math.random() - 0.5) * 0.025;
      this.pass(renderer, this.drop);
    }
    this.pass(renderer, this.step);
    this.pass(renderer, this.normal);
    renderer.setRenderTarget(prev);
    renderer.shadowMap.autoUpdate = prevAuto;
    this.surface.uniforms.tSim.value = this.a.texture;
    this.surface.uniforms.time.value = time / 1000;
  }

  dispose() {
    this.a.dispose();
    this.b.dispose();
    this.mask.dispose();
    for (const m of [this.drop, this.step, this.normal, this.surface])
      m.dispose();
    this.quad.geometry.dispose();
    this.mesh.geometry.dispose();
  }
}
