import * as THREE from "three";

/**
 * A glowing curtain of light standing on the route, in the route's own
 * colour and see-through: strongest at the line, fading to nothing as it
 * rises, with soft bands drifting up it and a brighter crest where the
 * route is being drawn. Unlit, so it reads as light.
 */
export class LightWall {
  readonly mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;

  constructor(
    curve: THREE.Curve<THREE.Vector3>,
    samples: number,
    height: number,
    color: string,
    /** How far below the line the wall starts, so it meets the tube. */
    sink: number,
  ) {
    const n = Math.max(2, samples);
    const pts = curve.getSpacedPoints(n - 1);
    const pos = new Float32Array(n * 2 * 3);
    const uv = new Float32Array(n * 2 * 2);
    pts.forEach((p, i) => {
      pos.set([p.x, p.y - sink, p.z, p.x, p.y + height, p.z], i * 6);
      const u = i / (n - 1);
      uv.set([u, 0, u, 1], i * 4);
    });
    const index: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    // The route's length in the same units, so bands keep a steady size.
    const length = curve.getLength();
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        time: { value: 0 },
        progress: { value: 1 },
        color: { value: new THREE.Color(color) },
        aspect: { value: length / height },
      },
      vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform float time, progress, aspect;
uniform vec3 color;
varying vec2 vUv;
float h(float x) { return fract(sin(x * 91.7) * 43758.5); }
void main() {
  float u = vUv.x, v = vUv.y;
  if (u > progress) discard;
  // A fairly solid ribbon that thins gently with height, softer right at the
  // bottom where it meets the line.
  float rise = mix(0.35, 1.0, pow(1.0 - v, 1.3)) * smoothstep(0.0, 0.04, v + 0.02);
  // Bands of light drifting upward, broken into soft columns along the route.
  float along = u * aspect;
  float col = 0.8 + 0.2 * sin(along * 0.9 + time * 0.7 + sin(along * 0.23) * 2.0);
  float bands = 0.85 + 0.15 * sin((v * 6.0 - time * 0.9) * 6.2831 + along * 0.15);
  // Sparks rising up the wall.
  float cell = floor(along * 1.5);
  float sx = fract(along * 1.5);
  float sy = fract(h(cell) - time * (0.25 + 0.3 * h(cell + 3.1)));
  float spark = (1.0 - smoothstep(0.0, 0.12, abs(sx - 0.5))) * (1.0 - smoothstep(0.0, 0.06, abs(v - sy)))
    * step(0.55, h(cell + 7.7)) * (1.0 - v);
  // A brighter crest where the route is still being drawn.
  float head = (1.0 - smoothstep(0.0, 0.03, progress - u)) * step(progress, 0.999);
  // A bright edge along the top, so the ribbon has a clear outline.
  float edge = smoothstep(0.9, 0.95, v) * (1.0 - smoothstep(0.97, 1.0, v));
  // A pulse that runs the length of the route every 7/3 seconds, with a tail.
  float d = fract(time * 3.0 / 7.0) - u;
  float pulse = step(progress, 1.0) * smoothstep(0.12, 0.0, d) * step(0.0, d) * step(0.999, progress);
  float glow = rise * col * bands * 0.75 + spark * 0.6 + head * (1.0 - v) * 0.6 + pulse * 0.9;
  vec3 c = mix(color, vec3(1.0), clamp(edge * 0.7 + pulse * 0.6, 0.0, 1.0));
  gl_FragColor = vec4(c, clamp(max(glow, edge), 0.0, 0.95));
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.renderOrder = 2;
  }

  /** Time (ms) and how much of the route is drawn (0–1). */
  update(now: number, progress: number) {
    this.material.uniforms.time.value = now / 1000;
    this.material.uniforms.progress.value = progress;
  }
}
