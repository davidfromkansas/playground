import * as THREE from "three";

/**
 * A transparent sheet that draws faint glowing cell borders, floating just
 * above the grass so blades do not hide it. After the user plants a stroke, a
 * brighter ring travels outward along a distance field from that stroke, so the
 * pulse keeps the stroke's shape.
 */
export function gridLines(
  cols: number,
  rows: number,
  depth: number,
  height: number,
  tilt: number,
) {
  // Distance from the last stroke, in cells, packed into a byte (÷4, up to 63 cells).
  const field = new THREE.DataTexture(
    new Uint8Array(cols * rows).fill(255),
    cols,
    rows,
    THREE.RedFormat,
  );
  field.magFilter = THREE.LinearFilter;
  field.minFilter = THREE.LinearFilter;
  field.unpackAlignment = 1; // Rows are not padded to 4 bytes.
  field.needsUpdate = true;
  const uniforms = {
    uCols: { value: cols },
    uRows: { value: rows },
    uDepth: { value: depth },
    uColor: { value: new THREE.Color() },
    uStrength: { value: 1 },
    uMotion: { value: 1 },
    uPulseAge: { value: 99 },
    uField: { value: field },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vCell;
      uniform float uCols;
      uniform float uRows;
      uniform float uDepth;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        // Undo the sheet's shift so lines line up with the cells on the ground.
        vCell = vec2(world.x + uCols * 0.5, (world.z - ${(height / Math.tan(tilt)).toFixed(4)}) / uDepth + uRows * 0.5);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vCell;
      uniform float uCols;
      uniform float uRows;
      uniform vec3 uColor;
      uniform float uStrength;
      uniform float uMotion;
      uniform float uPulseAge;
      uniform sampler2D uField;
      void main() {
        vec2 f = abs(fract(vCell) - 0.5);
        vec2 edge = 0.5 - f; // Distance to the nearest border, in cells.
        vec2 px = fwidth(vCell);
        vec2 core = 1.0 - smoothstep(vec2(0.0), px * 1.5, edge);
        vec2 glow = 1.0 - smoothstep(vec2(0.0), px * 7.0, edge);
        float line = max(core.x, core.y) + 0.35 * max(glow.x, glow.y);
        float dist = texture2D(uField, vCell / vec2(uCols, uRows)).r * 255.0 / 4.0;
        float front = uPulseAge * 9.0; // Cells per second.
        float ring = exp(-pow(dist - front, 2.0) * 0.35);
        float fade = clamp(1.0 - uPulseAge / 3.0, 0.0, 1.0);
        float a = line * (0.4 + 1.6 * ring * fade * uMotion) * uStrength;
        gl_FragColor = vec4(uColor, a);
      }`,
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(cols, rows * depth),
    material,
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, height, height / Math.tan(tilt));
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  /** Starts a pulse shaped like the given distance field (cells from the stroke). */
  function pulse(dist: Float32Array) {
    const data = field.image.data as Uint8Array;
    for (let i = 0; i < dist.length; i++)
      data[i] = Math.min(255, Math.round(dist[i] * 4));
    field.needsUpdate = true;
    uniforms.uPulseAge.value = 0;
  }
  return { mesh, uniforms, pulse, field };
}
