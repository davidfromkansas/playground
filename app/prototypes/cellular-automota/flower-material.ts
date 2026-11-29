import * as THREE from "three";

/**
 * Flower shading plus the growth, wilt and wind animation, all on the GPU.
 * Per instance, aAnim = (grow 0..1, die 0..1, droop direction, colour seed).
 * Per vertex, aPivot and aInfo come from species.ts.
 */
const head = `
uniform float uTime;
uniform float uAmp;
uniform float uTop;
uniform vec3 uWilt;
attribute vec4 aPivot;
attribute vec4 aInfo;
attribute vec4 aAnim;
float easeOut(float t) { t = clamp(t, 0.0, 1.0); return 1.0 - pow(1.0 - t, 3.0); }
`;

const animate = `
vec3 transformed = vec3(position);
{
  float grow = aAnim.x;
  float die = aAnim.y;
  float part = aInfo.x;
  float h = aPivot.w;
  vec3 piv = aPivot.xyz;
  if (die <= 0.0) {
    // The stem stretches up while leaves, then the bloom, unfold from their joints.
    float stretch = 0.3 + 0.7 * easeOut(grow / 0.7);
    float open = part < 0.5 ? 1.0
      : part < 1.5 ? easeOut((grow - 0.12) / 0.45)
      : 0.08 + 0.92 * easeOut((grow - 0.35) / 0.65);
    vec3 p = vec3(piv.x, piv.y * stretch, piv.z);
    transformed = p + (transformed - piv) * open;
    // The whole plant pushes up out of the soil.
    transformed.y -= (1.0 - easeOut(grow / 0.55)) * uTop * 0.75;
  } else {
    float droop = easeOut(die / 0.55);
    float bend = droop * h * h * uTop;
    transformed.xz += vec2(cos(aAnim.z), sin(aAnim.z)) * bend * 0.55;
    transformed.y -= bend * 0.4;
    // Loose outer petals drift down into the grass.
    if (part > 1.5 && aInfo.y > 0.0) {
      float fall = clamp((die - 0.18 - aInfo.y * 0.3) / 0.45, 0.0, 1.0);
      transformed = mix(transformed, piv + (transformed - piv) * 0.7, fall);
      transformed.xz += aInfo.zw * fall * 0.22;
      transformed.y -= fall * fall * max(transformed.y - 0.02, 0.0);
    }
    float sink = easeOut((die - 0.62) / 0.38);
    transformed *= 1.0 - sink;
    transformed.y -= sink * 0.08;
  }
#ifdef USE_COLOR
  float fade = clamp((die - (1.0 - h) * 0.25) / 0.45, 0.0, 1.0);
  vColor.rgb = mix(vColor.rgb * (0.9 + aAnim.w * 0.2), uWilt, fade);
#endif
}
`;

const project = `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  vec2 root = instanceMatrix[3].xz;
#else
  vec2 root = vec2(0.0);
#endif
  // Same rolling gusts as the grass, so flowers lean with the lawn.
  float gust = sin(root.x * 0.45 + root.y * 0.3 - uTime * 1.4) * 0.5 + 0.5;
  float sway = ((gust * gust * 1.2 + 0.25) * 0.06 + sin(uTime * 2.1 + aAnim.w * 6.28) * 0.012) * uAmp;
  float lift = max(transformed.y, 0.0);
  mvPosition.x += sway * lift;
  mvPosition.z += sway * 0.45 * lift;
  mvPosition = modelViewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;
`;

function patch(
  shader: THREE.WebGLProgramParametersWithUniforms,
  uniforms: object,
) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\n" + head)
    .replace("#include <begin_vertex>", animate)
    .replace("#include <project_vertex>", project);
}

export function flowerMaterials(wilt: number) {
  const uniforms = {
    uTime: { value: 0 },
    uAmp: { value: 1 },
    uTop: { value: 1 },
    uWilt: { value: new THREE.Color(wilt) },
  };
  const make = (top: number) => {
    const u = { ...uniforms, uTop: { value: top } };
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.62,
      metalness: 0,
    });
    material.onBeforeCompile = (s) => {
      patch(s, u);
      // A little light passes through thin petals, so shaded sides still glow softly.
      s.fragmentShader = s.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.12;",
      );
    };
    const depth = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      side: THREE.DoubleSide,
    });
    depth.onBeforeCompile = (s) => patch(s, u);
    return { material, depth };
  };
  return { uniforms, make };
}
