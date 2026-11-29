import * as THREE from "three";

/**
 * Claymation finish for every lit surface in the diorama, after hand-made
 * plasticine miniatures (David pointed at Hudson Christie's work): slightly
 * wobbly shapes, bolder candy colours, soft hand-pressed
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
  transformed += inverse(mat3(wm)) * (wob * vec3(0.4, 0.22, 0.4));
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
  // Candy-bright plasticine: push colours a little bolder.
  float clayLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb = max(mix(vec3(clayLum), diffuseColor.rgb, 1.2), 0.0);`,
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
  float f = 0.9, w = 0.26;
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
  totalEmissiveRadiance += diffuseColor.rgb * (0.05 + 0.18 * rim);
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
      m.customProgramCacheKey = () => `${key()}|clay2`;
      m.needsUpdate = true;
    }
  });
}
