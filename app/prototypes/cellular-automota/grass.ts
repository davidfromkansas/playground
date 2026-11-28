import * as THREE from "three";

/**
 * One curved, tapered grass blade, one unit tall. Both faces are built with
 * upward-leaning normals so the lawn stays bright from any side.
 */
export function bladeGeometry(segments = 4, width = 0.05, bend = 0.22) {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const w = i === segments ? 0 : width * (1 - t) ** 0.8;
    const z = bend * t * t;
    const shade = 0.42 + 0.58 * t; // Dark roots, light tips.
    for (const side of [-1, 1]) {
      pos.push(side * w, t, z);
      nrm.push(0, 0.85, 0.5);
      col.push(shade, shade, shade);
    }
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    // Front and back faces.
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Lambert material whose vertex shader bends each blade in rolling gusts of wind. */
export function windMaterial() {
  const uniforms = { uTime: { value: 0 }, uAmp: { value: 1 } };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uTime;\nuniform float uAmp;",
      )
      .replace(
        "#include <project_vertex>",
        `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  vec2 root = instanceMatrix[3].xz;
#else
  vec2 root = vec2(0.0);
#endif
  float tip = position.y * position.y;
  float gust = sin(root.x * 0.45 + root.y * 0.3 - uTime * 1.4) * 0.5 + 0.5;
  float flutter = sin(uTime * 3.1 + root.x * 7.3 + root.y * 5.1) * 0.35;
  float push = (gust * gust * 1.2 + flutter + 0.25) * tip * uAmp * 0.06;
  mvPosition.x += push;
  mvPosition.z += push * 0.45;
  mvPosition.y -= abs(push) * 0.25;
  mvPosition = modelViewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  return { material, uniforms };
}
