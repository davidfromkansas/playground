import { cornerRadius, roundCorner } from "./geo";
import * as THREE from "three";
import type { Frame, MapFeatures, Point } from "./types";

/*
 * Rolling water: a real surface of soft swells with fine ripples on top.
 * - Shape: a dozen long, round-crested Gerstner swells (little horizontal
 *   pull, so crests stay soft and never break) running with the wind, moved
 *   in the vertex shader on a dense grid.
 * - Detail: per pixel, the same swells' exact slopes plus three octaves of
 *   flowing gradient noise (analytic derivatives) for the fine ripple
 *   texture. Octaves too fine for the pixel fade out, so nothing shimmers.
 * - Light: deep teal body that lifts toward turquoise on crests, wrapped sun
 *   diffuse, Fresnel sky, a planar reflection of the scene (a camera
 *   mirrored under the water) wobbled by the waves, and long sun streaks
 *   from a tight plus broad specular. A lapping foam line runs at the shore.
 */

const WAVES = 12;
type Wave = {
  dir: [number, number];
  k: number;
  amp: number;
  omega: number;
  phase: number;
};

/** Long soft swells around the wind direction, scaled to the cutout. */
function swells(
  size: number,
  wind: [number, number],
  strength: number,
): Wave[] {
  const base = Math.atan2(wind[1], wind[0]);
  const out: Wave[] = [];
  for (let i = 0; i < WAVES; i++) {
    const t = i / (WAVES - 1);
    const lambda = (size / 9) * Math.pow(1 / 9, t);
    const k = (2 * Math.PI) / lambda;
    const r = (n: number) => {
      const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
      return x - Math.floor(x);
    };
    const a = base + (r(1) - 0.5) * (0.8 + t * 1.6);
    out.push({
      dir: [Math.cos(a), Math.sin(a)],
      k,
      // Gentle, equal steepness at every scale.
      amp: (lambda / (2 * Math.PI)) * 0.09 * (0.6 + 0.8 * r(2)),
      omega: Math.sqrt(9.81 * k),
      phase: r(3) * Math.PI * 2,
    });
  }
  // Tallest combined swell about size/320, more on windy days.
  const total = out.reduce((s, w) => s + w.amp, 0) || 1;
  const target = (size / 320) * strength;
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
  // Piers stand in the water: cut them out so the shore foam wraps them.
  g.fillStyle = g.strokeStyle = "#000";
  for (const p of features.piers ?? []) {
    g.beginPath();
    if (p.ring) {
      p.ring.forEach((q, i) => (i ? g.lineTo(...px(q)) : g.moveTo(...px(q))));
      g.closePath();
      g.fill();
    } else if (p.line) {
      p.line.forEach((q, i) => (i ? g.lineTo(...px(q)) : g.moveTo(...px(q))));
      g.lineWidth = Math.max(1, p.width * k);
      g.stroke();
    }
  }
  return any ? c : null;
}

/** Red: the water shape. Green: a wide blur of it, read as depth. */
function maskAndDepth(mask: HTMLCanvasElement) {
  const c = document.createElement("canvas");
  c.width = mask.width;
  c.height = mask.height;
  const g = c.getContext("2d")!;
  g.filter = `blur(${Math.round(mask.width / 28)}px)`;
  g.drawImage(mask, 0, 0);
  const deep = g.getImageData(0, 0, c.width, c.height);
  const src = mask
    .getContext("2d")!
    .getImageData(0, 0, mask.width, mask.height).data;
  for (let i = 0; i < deep.data.length; i += 4) {
    deep.data[i + 1] = Math.min(src[i], deep.data[i]);
    deep.data[i] = src[i];
    deep.data[i + 2] = 0;
    deep.data[i + 3] = 255;
  }
  g.filter = "none";
  g.putImageData(deep, 0, 0);
  return c;
}

const NOISE = /* glsl */ `
vec2 h2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
// Gradient noise: value and its derivatives (after Inigo Quilez).
vec3 noised(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = h2(i), gb = h2(i + vec2(1, 0)), gc = h2(i + vec2(0, 1)), gd = h2(i + vec2(1, 1));
  float va = dot(ga, f), vb = dot(gb, f - vec2(1, 0)), vc = dot(gc, f - vec2(0, 1)), vd = dot(gd, f - vec2(1, 1));
  return vec3(
    va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * (va - vb - vc + vd),
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) +
      du * (u.yx * (va - vb - vc + vd) + vec2(vb, vc) - va));
}
`;

export class LiveWater {
  readonly mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;
  private mask: THREE.CanvasTexture;
  private target: THREE.WebGLRenderTarget;
  private mirror = new THREE.OrthographicCamera();
  /** Typical water height in the model's own units (sea level, mostly). */
  private level: number;

  constructor(
    f: Frame,
    maskCanvas: HTMLCanvasElement,
    /** Ground height (diorama meters) at a local point. */
    y: (x: number, z: number) => number,
  ) {
    this.mask = new THREE.CanvasTexture(maskAndDepth(maskCanvas));
    this.mask.colorSpace = THREE.NoColorSpace;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const n = 288;
    const geo = new THREE.PlaneGeometry(f.size, f.size, n - 1, n - 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const md = maskCanvas
      .getContext("2d")!
      .getImageData(0, 0, maskCanvas.width, maskCanvas.height).data;
    const wet: number[] = [];
    const dry: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        z = pos.getZ(i);
      const h = y(x, z) + 0.8;
      pos.setY(i, h);
      const u = Math.min(
          maskCanvas.width - 1,
          Math.floor((x / f.size + 0.5) * maskCanvas.width),
        ),
        v = Math.min(
          maskCanvas.height - 1,
          Math.floor((z / f.size + 0.5) * maskCanvas.height),
        );
      if (md[(v * maskCanvas.width + u) * 4] > 200) wet.push(h);
      else dry.push(i);
    }
    wet.sort((a, b) => a - b);
    this.level = wet.length ? wet[Math.floor(wet.length / 2)] : 0.8;
    // Off the water, the sheet must not climb the shore: where land rises
    // steeply (a sea wall, a pier, a hillside) the swells would otherwise
    // throw spikes up through the blurred edge of the water shape.
    for (const i of dry) pos.setY(i, Math.min(pos.getY(i), this.level));
    // Round the corners like the slab under it.
    const half = f.size / 2,
      round = cornerRadius(f.size);
    for (let i = 0; i < pos.count; i++) {
      const [x, z] = roundCorner(pos.getX(i), pos.getZ(i), half, round);
      pos.setX(i, x);
      pos.setZ(i, z);
    }
    const col = (c: string) => new THREE.Color(c);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        time: { value: 0 },
        tMask: { value: this.mask },
        tReflect: { value: this.target.texture },
        reflectMatrix: { value: new THREE.Matrix4() },
        hasReflect: { value: 0 },
        // Ripple size in model meters, and how fast and which way they run.
        rippleScale: { value: f.size / 160 },
        waveA: {
          value: Array.from({ length: WAVES }, () => new THREE.Vector4()),
        },
        waveB: {
          value: Array.from({ length: WAVES }, () => new THREE.Vector2()),
        },
        timeScale: { value: Math.sqrt(f.size / 60) * 0.55 },
        // Total swell height: the surface rides this far up so its troughs
        // never dip below the ground and let the flat map show through.
        lift: { value: 0 },
        wind: { value: new THREE.Vector2(0.86, 0.5) },
        calm: { value: 0.5 },
        deep: { value: col("#0c3d5e") },
        shallow: { value: col("#1f7f99") },
        crestColor: { value: col("#3fb3c4") },
        skyHorizon: { value: col("#e6f3ff") },
        skyZenith: { value: col("#86c2ef") },
        foamColor: { value: col("#f7fbff") },
        sun: { value: new THREE.Vector3(-0.45, 0.78, 0.3).normalize() },
        sunColor: { value: col("#fff4e0") },
      },
      vertexShader: /* glsl */ `
#define WAVES 12
uniform vec4 waveA[WAVES]; // dir.x, dir.y, k, amp
uniform vec2 waveB[WAVES]; // omega, phase
uniform float timeScale;
uniform float time;
uniform float lift;
uniform sampler2D tMask;
uniform mat4 reflectMatrix;
varying vec2 vUv;
varying vec3 vWorld;
varying vec2 vBase;
varying vec4 vReflect;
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
    d.y += a.w * sin(th);
    // A light pull toward the crests rounds the troughs without sharp peaks.
    d.xz -= 0.35 * a.xy * a.w * cos(th);
  }
  // Swells die down toward the shore, where the water is shallow.
  float open = smoothstep(0.0, 0.6, texture2D(tMask, uv).g);
  d *= open;
  vHeight = d.y;
  p += d;
  p.y += lift * open;
  vReflect = reflectMatrix * vec4(p, 1.0);
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader:
        NOISE +
        /* glsl */ `
#define WAVES 12
uniform vec4 waveA[WAVES]; // dir.x, dir.y, k, amp
uniform vec2 waveB[WAVES]; // omega, phase
uniform float timeScale;
uniform sampler2D tMask, tReflect;
uniform float time, rippleScale, hasReflect, calm;
uniform vec2 wind;
uniform vec3 deep, shallow, crestColor, skyHorizon, skyZenith, foamColor, sun, sunColor;
varying vec2 vUv;
varying vec3 vWorld;
varying vec2 vBase;
varying vec4 vReflect;
varying float vHeight;

// Slope of the swells and the fine ripples at p, faded by pixel footprint.
vec2 slope(vec2 p, float px, out float maxH) {
  float t = time * timeScale;
  vec2 g = vec2(0.0);
  maxH = 0.0;
  for (int i = 0; i < WAVES; i++) {
    vec4 a = waveA[i];
    float th = a.z * dot(a.xy, p) - waveB[i].x * t + waveB[i].y;
    float fade = 1.0 - smoothstep(0.3, 0.6, px * a.z / 6.2831);
    g += a.xy * a.z * a.w * cos(th) * fade;
    maxH += a.w;
  }
  // Fine ripple texture: flowing noise in three octaves along the wind.
  vec2 wd = normalize(wind);
  float s = rippleScale;
  float amp = 0.16;
  for (int i = 0; i < 3; i++) {
    // Faded well before a pixel: at the overview they read as scratchy noise.
    float fade = 1.0 - smoothstep(0.1, 0.3, px / s);
    vec2 q = p / s;
    q = vec2(dot(q, wd), dot(q, vec2(-wd.y, wd.x)) * 1.8);
    vec3 nz = noised(q - vec2(time * (0.35 + float(i) * 0.25), 0.0) + float(i) * 17.3);
    vec2 gq = nz.yz / s;
    // Back from the stretched, wind-aligned frame.
    g += (wd * gq.x + vec2(-wd.y, wd.x) * gq.y * 1.8) * s * amp * fade;
    s *= 0.47;
    amp *= 0.8;
  }
  return g;
}

void main() {
  vec4 mk = texture2D(tMask, vUv);
  float m = mk.r;
  if (m < 0.3) discard;
  float px = length(fwidth(vBase));
  float maxH;
  vec2 grad = slope(vBase, px, maxH);
  float rough = mix(0.8, 1.2, calm);
  vec3 n = normalize(vec3(-grad.x * rough, 1.0, -grad.y * rough));

  vec3 v = normalize(cameraPosition - vWorld);
  float ndv = max(dot(n, v), 0.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  float crest = clamp(vHeight / max(maxH, 1e-3) * 0.8 + 0.5, 0.0, 1.0);

  // Body: deep teal offshore, lighter in the shallows, turquoise glow
  // through the crests, wrapped sun on the slopes facing it.
  float depth = smoothstep(0.35, 0.95, mk.g);
  vec3 body = mix(shallow, deep, depth);
  body = mix(body, crestColor, pow(crest, 3.0) * 0.4);
  float wrap = clamp((dot(n, sun) + 0.3) / 1.3, 0.0, 1.0);
  body *= 0.75 + 0.4 * wrap;

  // Reflection: the mirrored scene, wobbled by the waves, else the sky.
  vec3 r = reflect(-v, n);
  vec3 sky = mix(skyHorizon, skyZenith, smoothstep(0.0, 0.7, r.y));
  vec3 refl = sky;
  if (hasReflect > 0.5) {
    vec2 ruv = vReflect.xy / vReflect.w + n.xz * 0.05;
    vec4 scene = texture2D(tReflect, ruv);
    refl = mix(sky, scene.rgb, scene.a * 0.8);
  }
  float mirror = clamp(0.08 + fresnel * 1.2, 0.0, 0.45);
  vec3 c = mix(body, refl, mirror);

  // Sun: long bright streaks on the ripple facets plus a broad sheen.
  vec3 h = normalize(sun + v);
  float nh = max(dot(n, h), 0.0);
  // Where ripples get smaller than a pixel, widen the highlight instead of
  // letting it sparkle into noise (specular anti-aliasing).
  vec3 dn = fwidth(n);
  float spread = dot(dn, dn);
  float shine = 260.0 / (1.0 + 260.0 * spread * 6.0);
  float glint = pow(nh, shine) * 2.2 * (shine / 260.0);
  c += sunColor * (glint + pow(nh, 40.0) * 0.18) * max(sun.y, 0.0);

  // Shore: a thin foam line that laps in and out, with a fainter ring behind.
  vec3 sn = noised(vBase / (rippleScale * 0.5) + time * 0.15);
  float lap = 0.04 * sin(time * 0.9 + sn.x * 3.0);
  float line1 = 1.0 - smoothstep(0.0, 0.04, abs(m - (0.38 + lap)));
  float line2 = 1.0 - smoothstep(0.0, 0.03, abs(m - (0.52 + lap * 1.6 + 0.03 * sin(time * 0.6))));
  float edge = 1.0 - smoothstep(0.3, 0.36, m);
  float foam = max(max(line1, edge) * (0.65 + 0.35 * sn.x), line2 * 0.3 * (0.5 + 0.5 * sn.y));
  c = mix(c, foamColor, clamp(foam, 0.0, 1.0) * 0.85);

  gl_FragColor = vec4(c, smoothstep(0.3, 0.38, m));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.size = f.size;
    this.setWaves([0.86, 0.5], 1);
  }

  private size: number;

  private setWaves(wind: [number, number], strength: number) {
    const u = this.material.uniforms;
    swells(this.size, wind, strength).forEach((w, i) => {
      (u.waveA.value as THREE.Vector4[])[i].set(w.dir[0], w.dir[1], w.k, w.amp);
      (u.waveB.value as THREE.Vector2[])[i].set(w.omega, w.phase);
    });
    u.lift.value = swells(this.size, wind, strength).reduce(
      (s, w) => s + w.amp,
      0,
    );
  }

  /** Points the glint at the scene's sun. */
  setSun(position: THREE.Vector3) {
    (this.material.uniforms.sun.value as THREE.Vector3)
      .copy(position)
      .normalize();
  }

  /**
   * Weather on the water: wind (toward x east, z south, m/s) sets ripple
   * direction and roughness; cloud cover greys the reflected sky.
   */
  setWeather(wind: [number, number] | null, cloud = 0) {
    const u = this.material.uniforms;
    if (wind && Math.hypot(...wind) > 0.2)
      (u.wind.value as THREE.Vector2).set(wind[0], wind[1]).normalize();
    u.calm.value = wind ? Math.min(1, Math.hypot(...wind) / 9) : 0.5;
    const wv = u.wind.value as THREE.Vector2;
    this.setWaves([wv.x, wv.y], 0.7 + 0.6 * u.calm.value);
    const grey = new THREE.Color("#c9d0d6");
    (u.skyHorizon.value as THREE.Color).set("#e6f3ff").lerp(grey, cloud * 0.7);
    (u.skyZenith.value as THREE.Color).set("#86c2ef").lerp(grey, cloud * 0.8);
  }

  /**
   * Draws the scene mirrored under the water into the reflection texture.
   * Call before the main render.
   */
  reflect(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.OrthographicCamera,
  ) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(1, Math.round(size.x * 0.5)),
      h = Math.max(1, Math.round(size.y * 0.5));
    if (this.target.width !== w || this.target.height !== h)
      this.target.setSize(w, h);

    this.mesh.updateWorldMatrix(true, false);
    const level = new THREE.Vector3(0, this.level, 0).applyMatrix4(
      this.mesh.matrixWorld,
    ).y;
    const camPos = camera.getWorldPosition(new THREE.Vector3());
    if (camPos.y <= level) return;
    const rot = new THREE.Matrix4().extractRotation(camera.matrixWorld);
    const look = new THREE.Vector3(0, 0, -1).applyMatrix4(rot).add(camPos);
    const up = new THREE.Vector3(0, 1, 0).applyMatrix4(rot);
    const flip = (p: THREE.Vector3) => p.setY(2 * level - p.y);
    const m = this.mirror;
    m.copy(camera);
    m.position.copy(flip(camPos.clone()));
    m.up.set(up.x, -up.y, up.z);
    m.lookAt(flip(look));
    m.updateMatrixWorld();
    m.projectionMatrix.copy(camera.projectionMatrix);
    m.projectionMatrixInverse.copy(camera.projectionMatrixInverse);

    // Texture lookup: model space → mirrored clip space → 0..1.
    (this.material.uniforms.reflectMatrix.value as THREE.Matrix4)
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(m.projectionMatrix)
      .multiply(m.matrixWorldInverse)
      .multiply(this.mesh.matrixWorld);

    const prev = {
      target: renderer.getRenderTarget(),
      planes: renderer.clippingPlanes,
      shadows: renderer.shadowMap.autoUpdate,
      color: renderer.getClearColor(new THREE.Color()),
      alpha: renderer.getClearAlpha(),
      fog: scene.fog,
      bg: scene.background,
    };
    this.mesh.visible = false;
    renderer.clippingPlanes = [
      new THREE.Plane(new THREE.Vector3(0, 1, 0), -level + 0.02),
    ];
    renderer.shadowMap.autoUpdate = false;
    scene.fog = null;
    scene.background = null;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, m);
    renderer.setRenderTarget(prev.target);
    renderer.setClearColor(prev.color, prev.alpha);
    renderer.clippingPlanes = prev.planes;
    renderer.shadowMap.autoUpdate = prev.shadows;
    scene.fog = prev.fog;
    scene.background = prev.bg;
    this.mesh.visible = true;
    this.material.uniforms.hasReflect.value = 1;
  }

  /** Advances the ripples to time `now` (ms). */
  update(now: number) {
    this.material.uniforms.time.value = now / 1000;
  }

  dispose() {
    this.mask.dispose();
    this.target.dispose();
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}
