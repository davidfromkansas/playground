import * as THREE from "three";
import type { Terrain } from "./types";

/** Clay colours (sRGB) that the scanned colours are sorted into. */
const CLAY = {
  grass: "#8fc272",
  canopy: "#5f9e4d",
  water: "#6fb4d6",
  road: "#8f8b85",
  paving: "#d8d1c4",
  sand: "#dcc8a8",
};

export type ClayFrame = {
  /** World units per meter (the diorama root's scale). */
  scale: number;
  /** The diorama root's world height. */
  rootY: number;
  /** Ground under the scan, from the elevation tiles (meters above t.min). */
  terrain: Terrain;
  /** Square width in meters. */
  size: number;
};

/**
 * Turns Google's photo-textured scan into a matte clay model. The shapes stay
 * Google's; each surface takes a flat clay colour picked from what the photo
 * shows there (green, water, asphalt, brick, glass…) and whether it is ground,
 * roof or wall. The photo is read at a blurry mip level so fine detail and
 * noise don't come through.
 */
export class ClayPainter {
  private uniforms: Record<string, THREE.IUniform>;
  private ground: THREE.DataTexture;

  constructor(frame: ClayFrame) {
    const { terrain: t } = frame;
    const data = new Uint16Array(t.n * t.n);
    for (let i = 0; i < data.length; i++)
      data[i] = THREE.DataUtils.toHalfFloat(t.heights[i] - t.min);
    this.ground = new THREE.DataTexture(
      data,
      t.n,
      t.n,
      THREE.RedFormat,
      THREE.HalfFloatType,
    );
    this.ground.magFilter = this.ground.minFilter = THREE.LinearFilter;
    this.ground.needsUpdate = true;
    this.uniforms = {
      clayGround: { value: this.ground },
      clayScale: { value: frame.scale },
      clayRootY: { value: frame.rootY },
      claySize: { value: frame.size },
      clayN: { value: t.n },
    };
    for (const [k, v] of Object.entries(CLAY))
      this.uniforms[`clay_${k}`] = { value: new THREE.Color(v) };
  }

  /** Swaps a loaded tile's materials for clay ones that keep its texture. */
  paint(scene: THREE.Object3D, planes: THREE.Plane[]) {
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const old = mesh.material as THREE.MeshBasicMaterial;
      const m = new THREE.MeshStandardMaterial({
        map: old.map ?? null,
        roughness: 1,
        metalness: 0,
        flatShading: true,
        clippingPlanes: planes,
      });
      m.onBeforeCompile = (shader) => this.patch(shader);
      m.customProgramCacheKey = () => "clay-v1";
      old.dispose();
      mesh.material = m;
      // Shadow passes ignore the clipping box, so the scan casts none.
      mesh.castShadow = false;
      mesh.receiveShadow = true;
    });
  }

  private patch(shader: THREE.WebGLProgramParametersWithUniforms) {
    Object.assign(shader.uniforms, this.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vClayWorld;",
      )
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvClayWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    const colours = Object.keys(CLAY)
      .map((k) => `uniform vec3 clay_${k};`)
      .join("\n");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vClayWorld;
uniform sampler2D clayGround;
uniform float clayScale, clayRootY, claySize, clayN;
${colours}`,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
#ifdef USE_MAP
  // A blurry read: the photo only hints at what a surface is.
  vec3 p = sqrt(texture(map, vMapUv, 4.5).rgb);
#else
  vec3 p = vec3(0.6);
#endif
  float lum = dot(p, vec3(0.299, 0.587, 0.114));
  float green = p.g - max(p.r, p.b);
  float blue = p.b - max(p.r, p.g);
  float red = p.r - p.b;
  vec3 wn = normalize(cross(dFdx(vClayWorld), dFdy(vClayWorld)));
  float up = abs(wn.y);
  // Height above the bare ground, in meters.
  vec3 local = vec3(vClayWorld.x, vClayWorld.y - clayRootY, vClayWorld.z) / clayScale;
  vec2 guv = (local.xz + claySize * 0.5) / claySize;
  guv = guv * (clayN - 1.0) / clayN + 0.5 / clayN;
  float above = local.y - texture(clayGround, guv).r;
  vec3 clay;
  if (up > 0.72 && above < 2.5) {
    if (green > 0.015) clay = clay_grass;
    else if (p.b - p.r > 0.015 && lum < 0.5) clay = clay_water;
    else if (lum < 0.4) clay = clay_road;
    else if (red > 0.08) clay = clay_sand;
    else clay = clay_paving;
  } else if (green > 0.02) {
    clay = clay_canopy;
  } else {
    // Buildings keep their own colour, pushed brighter and bolder like a toy
    // and snapped to a few steps, so each one stays recognisable.
    vec3 toy = clamp(mix(vec3(lum), p, 2.6), 0.0, 1.0);
    toy = mix(toy, vec3(1.0), up > 0.55 ? 0.25 : 0.4);
    toy = floor(toy * 6.0 + 0.5) / 6.0;
    clay = toy * toy;
  }
  // Two soft shade steps keep a little of the scan's light and dark.
  clay *= 0.88 + 0.16 * step(0.45, lum) + 0.08 * step(0.65, lum);
  diffuseColor.rgb = clay;
`,
      );
  }

  dispose() {
    this.ground.dispose();
  }
}
