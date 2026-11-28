import * as THREE from "three";

/**
 * A transparent sheet that draws glowing cell borders, floating just above the
 * grass so blades do not hide it. A slow breath plus a ring travelling out from
 * the centre gives the lines a soft pulse.
 */
export function gridLines(
  cols: number,
  rows: number,
  depth: number,
  height: number,
  tilt: number,
) {
  const uniforms = {
    uTime: { value: 0 },
    uCols: { value: cols },
    uRows: { value: rows },
    uDepth: { value: depth },
    uColor: { value: new THREE.Color() },
    uStrength: { value: 1 },
    uMotion: { value: 1 },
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
      uniform float uTime;
      uniform float uCols;
      uniform float uRows;
      uniform vec3 uColor;
      uniform float uStrength;
      uniform float uMotion;
      void main() {
        vec2 f = abs(fract(vCell) - 0.5);
        vec2 edge = 0.5 - f; // Distance to the nearest border, in cells.
        vec2 px = fwidth(vCell);
        vec2 core = 1.0 - smoothstep(vec2(0.0), px * 1.5, edge);
        vec2 glow = 1.0 - smoothstep(vec2(0.0), px * 7.0, edge);
        float line = max(core.x, core.y) + 0.35 * max(glow.x, glow.y);
        float t = uTime * uMotion;
        float breath = 0.65 + 0.35 * sin(t * 1.6);
        float r = length(vCell - vec2(uCols, uRows) * 0.5);
        float ring = exp(-pow(mod(r - t * 6.0, 28.0) - 3.0, 2.0) * 0.12);
        float a = line * (0.4 * breath + 0.6 * ring) * uStrength;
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
  return { mesh, uniforms };
}
