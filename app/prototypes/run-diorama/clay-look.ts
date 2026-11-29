import * as THREE from "three";

/**
 * Claymation finish for every lit surface in the diorama, after hand-made
 * plasticine miniatures (David pointed at Hudson Christie's work): slightly
 * wobbly shapes, fine grain, gentle hand-pressed
 * lumps and finger smudges in the surface, a slight unevenness in colour, a
 * waxy sheen, and a little light glowing through at the edges like real
 * plasticine. It patches each MeshStandardMaterial in place (keeping any
 * patch the material already has), so it works for buildings, ground, trees,
 * bridges, cars and clouds alike. Glowing and see-through effects (water,
 * light wall) use their own shaders and are left as they are.
 */

const GLSL_NOISE = /* glsl */ `
float clayHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
// Value noise in [0,1] with its gradient (Inigo Quilez's noised).
vec4 clayNoised(vec3 x) {
  vec3 i = floor(x), w = fract(x);
  vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0);
  vec3 du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
  float a = clayHash(i), b = clayHash(i + vec3(1, 0, 0));
  float c = clayHash(i + vec3(0, 1, 0)), d = clayHash(i + vec3(1, 1, 0));
  float e = clayHash(i + vec3(0, 0, 1)), f = clayHash(i + vec3(1, 0, 1));
  float g = clayHash(i + vec3(0, 1, 1)), h = clayHash(i + vec3(1, 1, 1));
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d;
  float k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
  return vec4(
    a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z +
      k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3(
      k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z,
      k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x,
      k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y
    )
  );
}
`;

function patch(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      `#include <common>\nvarying vec3 vClayP;\n${GLSL_NOISE}`,
    )
    .replace(
      "#include <begin_vertex>",
      /* glsl */ `#include <begin_vertex>
{
  // Nothing hand-made is perfectly straight: walls, edges and roofs wobble a
  // little, the same way wherever two pieces meet, so nothing cracks apart.
  mat4 wm = modelMatrix;
  #ifdef USE_BATCHING
    wm = wm * batchingMatrix;
  #endif
  #ifdef USE_INSTANCING
    wm = wm * instanceMatrix;
  #endif
  vec3 wp = (wm * vec4(transformed, 1.0)).xyz;
  vec3 wob = vec3(
    clayNoised(wp * 0.3 + 1.7).x,
    clayNoised(wp * 0.3 + 9.2).x,
    clayNoised(wp * 0.3 + 4.4).x
  ) - 0.5;
  transformed += inverse(mat3(wm)) * (wob * vec3(0.25, 0.14, 0.25));
}`,
    )
    .replace(
      "#include <project_vertex>",
      /* glsl */ `#include <project_vertex>
{
  vec4 cp = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    cp = batchingMatrix * cp;
  #endif
  #ifdef USE_INSTANCING
    // Moving or repeated things carry their lumps with them.
    mat4 cm = modelMatrix * instanceMatrix;
    vClayP = transformed * length(cm[0].xyz) + vec3(cm[3].x * 0.13, 0.0, cm[3].z * 0.17);
  #else
    vClayP = (modelMatrix * cp).xyz;
  #endif
}`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>\nvarying vec3 vClayP;\n${GLSL_NOISE}`,
    )
    .replace(
      "#include <color_fragment>",
      /* glsl */ `#include <color_fragment>
  // Hand-mixed clay is never perfectly even in colour.
  float clayTint = clayNoised(vClayP * 0.3 + 3.1).x;
  diffuseColor.rgb *= 0.95 + 0.09 * clayTint;
  // Fine grain pressed into the clay, like sanded plasticine. Fades out
  // before it gets smaller than a pixel.
  float grainFade = 1.0 - smoothstep(0.03, 0.09, length(fwidth(vClayP)));
  float grain = clayNoised(vClayP * 22.0).x - 0.5;
  diffuseColor.rgb *= 1.0 + grain * 0.14 * grainFade;`,
    )
    .replace(
      "#include <roughnessmap_fragment>",
      /* glsl */ `#include <roughnessmap_fragment>
  // Plasticine has a soft, waxy sheen rather than a dead matte.
  roughnessFactor = min(roughnessFactor, 0.6);`,
    )
    .replace(
      "#include <normal_fragment_maps>",
      /* glsl */ `#include <normal_fragment_maps>
{
  // Pressed lumps, then thumb smudges, then fine tool marks; each fades out
  // once it gets smaller than a few pixels so it never shimmers.
  float px = length(fwidth(vClayP));
  vec3 g = vec3(0.0);
  float f = 0.9, w = 0.1;
  for (int k = 0; k < 3; k++) {
    float fade = 1.0 - smoothstep(0.12, 0.35, px * f);
    g += clayNoised(vClayP * f + float(k) * 7.3).yzw * w * fade;
    f *= 2.8;
    w *= 0.42;
  }
  vec3 gv = mat3(viewMatrix) * g;
  normal = normalize(normal - (gv - dot(gv, normal) * normal));
}`,
    )
    .replace(
      "#include <emissivemap_fragment>",
      /* glsl */ `#include <emissivemap_fragment>
{
  // Light glowing through the clay at grazing angles.
  vec3 clayView = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
  float rim = pow(1.0 - saturate(dot(normal, clayView)), 3.0);
  totalEmissiveRadiance += diffuseColor.rgb * (0.04 + 0.12 * rim);
}`,
    );
}

/** Gives every standard material under `root` the clay finish, once. */
export function clayify(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o.userData.noClay) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of list) {
      if (!(m instanceof THREE.MeshStandardMaterial) || m.userData.clay)
        continue;
      m.userData.clay = true;
      const before = m.onBeforeCompile.bind(m);
      const key = m.customProgramCacheKey.bind(m);
      m.onBeforeCompile = (shader, renderer) => {
        before(shader, renderer);
        patch(shader);
      };
      m.customProgramCacheKey = () => `${key()}|clay3`;
      m.needsUpdate = true;
    }
  });
}

/**
 * Final pass for a photographed-clay look. Reads the view-space normals and
 * depth the ambient-occlusion pass already drew, and brightens a few pixels
 * on each side of every outward (convex) edge, so corners read as soft,
 * rounded bevels catching the light, the way sculpted clay and sanded wood
 * toys do. Then a gentle grade (a touch of teal in the shadows, peach in the
 * highlights, slightly lifted blacks) and a fixed fine film grain. Runs after
 * tone mapping, in display colours.
 */
export const ClayGradeShader = {
  name: "ClayGradeShader",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tNormal: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
    bevel: { value: 3.0 },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse, tNormal, tDepth;
uniform vec2 resolution;
uniform float bevel;
varying vec2 vUv;
float grainHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 nAt(vec2 uv) { return texture2D(tNormal, uv).xyz * 2.0 - 1.0; }
void main() {
  vec4 src = texture2D(tDiffuse, vUv);
  vec3 c = src.rgb;
  // Rounded edges: how much the surface bends outward within a few pixels.
  float d0 = texture2D(tDepth, vUv).x;
  vec3 n0 = nAt(vUv);
  float round = 0.0, crease = 0.0;
  if (d0 < 1.0) {
    vec2 px = 1.0 / resolution;
    for (int r = 1; r <= 2; r++) {
      float rad = bevel * float(r) * 0.5;
      for (int k = 0; k < 8; k++) {
        float a = float(k) * 0.7853982;
        vec2 dir = vec2(cos(a), sin(a));
        vec2 uv = vUv + dir * px * rad;
        float d = texture2D(tDepth, uv).x;
        // Skip silhouettes: the neighbour belongs to something else.
        if (d >= 1.0 || abs(d - d0) > 0.002) continue;
        float bend = dot(nAt(uv) - n0, vec3(dir, 0.0));
        round += max(bend, 0.0);
        crease += max(-bend, 0.0);
      }
    }
    round = clamp(round / 8.0, 0.0, 1.0);
    crease = clamp(crease / 8.0, 0.0, 1.0);
  }
  c += (vec3(1.0, 0.96, 0.9) - c) * round * 0.55;
  c *= 1.0 - crease * 0.25;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 1.05);
  c = mix(vec3(0.5), c, 0.95) + 0.015;
  c = mix(c, c * 0.8 + vec3(0.1, 0.24, 0.27) * 0.2, (1.0 - l) * 0.3);
  c = mix(c, c * vec3(1.0, 0.95, 0.9), l * 0.35);
  float g = grainHash(floor(vUv * resolution)) - 0.5;
  c += g * 0.045;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), src.a);
}`,
};
