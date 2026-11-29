import * as THREE from "three";
import type { Frame, MapFeatures, Point } from "./types";

/*
 * Calm water: a still mirror broken by gentle, wind-driven ripples.
 * - The surface stays almost flat; the ripples live in the normals, built per
 *   pixel from a few soft wavelets along the wind plus flowing gradient noise
 *   (with analytic derivatives, so no extra samples). Octaves too fine for the
 *   pixel fade out, so nothing shimmers or aliases.
 * - A planar reflection (the scene drawn again from a camera mirrored under
 *   the water) puts buildings, trees, bridges and clouds in the water, wobbled
 *   by the ripples. Where nothing is reflected, the sky shows.
 * - Colour comes from depth (a wide blur of the water shape stands in for
 *   distance from shore), with soft caustics in the shallows, Fresnel, a sun
 *   glint with glitter, and a thin lapping foam line at the shore.
 */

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
    const n = 192;
    const geo = new THREE.PlaneGeometry(f.size, f.size, n - 1, n - 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const md = maskCanvas
      .getContext("2d")!
      .getImageData(0, 0, maskCanvas.width, maskCanvas.height).data;
    const wet: number[] = [];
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
    }
    wet.sort((a, b) => a - b);
    this.level = wet.length ? wet[Math.floor(wet.length / 2)] : 0.8;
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
        rippleScale: { value: f.size / 55 },
        wind: { value: new THREE.Vector2(0.86, 0.5) },
        calm: { value: 0.5 },
        deep: { value: col("#1a63a8") },
        shallow: { value: col("#3cc3d6") },
        skyHorizon: { value: col("#e6f3ff") },
        skyZenith: { value: col("#86c2ef") },
        foamColor: { value: col("#f7fbff") },
        sun: { value: new THREE.Vector3(-0.45, 0.78, 0.3).normalize() },
        sunColor: { value: col("#fff4e0") },
      },
      vertexShader: /* glsl */ `
uniform float time, rippleScale;
uniform mat4 reflectMatrix;
varying vec2 vUv;
varying vec3 vWorld;
varying vec2 vBase;
varying vec4 vReflect;
void main() {
  vUv = uv;
  vec3 p = position;
  vBase = p.xz;
  // A slow, barely-there breathing of the whole surface.
  float L = rippleScale * 9.0;
  p.y += rippleScale * 0.012 * (sin(dot(p.xz, vec2(0.8, 0.6)) / L * 6.283 - time * 0.35)
    + 0.6 * sin(dot(p.xz, vec2(-0.5, 0.86)) / L * 9.0 - time * 0.27));
  vReflect = reflectMatrix * vec4(p, 1.0);
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader:
        NOISE +
        /* glsl */ `
uniform sampler2D tMask, tReflect;
uniform float time, rippleScale, hasReflect, calm;
uniform vec2 wind;
uniform vec3 deep, shallow, skyHorizon, skyZenith, foamColor, sun, sunColor;
varying vec2 vUv;
varying vec3 vWorld;
varying vec2 vBase;
varying vec4 vReflect;

// Slope of the ripple field at p (model meters), faded by pixel footprint.
vec2 ripples(vec2 p, float px, out float crest) {
  vec2 g = vec2(0.0);
  crest = 0.0;
  vec2 wd = normalize(wind);
  vec2 side = vec2(-wd.y, wd.x);
  // Wavelets running with the wind, their crests bent by slow noise.
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float ang = (fract(sin(fi * 12.9898) * 43758.5) - 0.5) * 1.1;
    vec2 d = normalize(wd * cos(ang) + side * sin(ang));
    float lambda = rippleScale * (1.0 - fi * 0.17);
    float k = 6.2831 / lambda;
    float fade = 1.0 - smoothstep(0.25, 0.5, px / lambda);
    vec3 warp = noised(p / (rippleScale * 3.0) + fi * 7.3);
    float ph = k * dot(d, p) - time * sqrt(9.81 * k) * 0.9 + warp.x * 2.4 + fi * 1.7;
    float a = 0.07 / k * fade;
    g += a * cos(ph) * (k * d + warp.yz * 2.4 / (rippleScale * 3.0));
    crest += a * k * sin(ph);
  }
  // Fine cat's-paw chop from flowing noise, two octaves.
  float s = rippleScale * 0.42;
  for (int i = 0; i < 2; i++) {
    float fade = 1.0 - smoothstep(0.25, 0.5, px / s);
    vec2 flow = wd * time * (0.6 + float(i) * 0.5) / s;
    vec3 nz = noised(p / s + flow + float(i) * 19.1);
    g += nz.yz * 0.05 * fade;
    s *= 0.48;
  }
  return g;
}

void main() {
  vec4 mk = texture2D(tMask, vUv);
  float m = mk.r;
  if (m < 0.3) discard;
  float px = length(fwidth(vBase));
  float crest;
  vec2 grad = ripples(vBase, px, crest);
  // Wind sets how rough the surface is; a calm day is close to a mirror.
  float rough = mix(0.5, 1.0, calm);
  // Gusts: wide patches of ripples drifting over glassy calm (cat's paws).
  vec3 gust = noised(vBase / (rippleScale * 14.0) - normalize(wind) * time * 0.03);
  rough *= 0.25 + 0.75 * smoothstep(-0.35, 0.45, gust.x);
  vec3 n = normalize(vec3(-grad.x * rough, 1.0, -grad.y * rough));

  vec3 v = normalize(cameraPosition - vWorld);
  float ndv = max(dot(n, v), 0.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);

  // Depth: shallow turquoise at the shore, deep blue offshore.
  float depth = smoothstep(0.35, 0.95, mk.g);
  vec3 body = mix(shallow, deep, depth);
  // Soft caustics dancing on the bottom of the shallows.
  vec3 c1 = noised(vBase / (rippleScale * 0.7) + vec2(time * 0.21, -time * 0.17));
  vec3 c2 = noised(vBase / (rippleScale * 0.55) - vec2(time * 0.15, time * 0.23) + 3.1);
  float caustic = pow(1.0 - abs(c1.x + c2.x), 6.0);
  body += vec3(0.75, 0.95, 1.0) * caustic * (1.0 - depth) * 0.22
    * (1.0 - smoothstep(0.3, 0.6, px / rippleScale));
  // A touch brighter where ripples face the light.
  body *= 0.92 + 0.16 * clamp(dot(n, sun) * 1.4 - 0.25, 0.0, 1.0);

  // Reflection: the mirrored scene, wobbled by the ripples, else the sky.
  vec3 r = reflect(-v, n);
  vec3 sky = mix(skyHorizon, skyZenith, smoothstep(0.0, 0.7, r.y));
  vec3 refl = sky;
  if (hasReflect > 0.5) {
    vec2 ruv = vReflect.xy / vReflect.w + n.xz * 0.02;
    vec4 scene = texture2D(tReflect, ruv);
    refl = mix(sky, scene.rgb, scene.a);
  }
  // Stylised: more mirror than real water at this angle, so the city reads in it.
  float mirror = clamp(0.28 + fresnel * 1.6, 0.0, 0.85);
  vec3 c = mix(body, refl, mirror);

  // Sun glint: a soft sheen plus sparkles where ripple facets catch the sun.
  vec3 h = normalize(sun + v);
  float nh = max(dot(n, h), 0.0);
  float sheen = pow(nh, 90.0) * 0.35;
  vec3 gl = noised(vBase / (rippleScale * 0.08) + time * vec2(1.3, -0.9));
  float sparkle = smoothstep(0.55, 0.8, gl.x) * pow(nh, 18.0)
    * (1.0 - smoothstep(0.3, 0.6, px / (rippleScale * 0.08)));
  c += sunColor * (sheen + pow(nh, 900.0) * 2.5 + sparkle * 1.6) * max(sun.y, 0.0);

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
