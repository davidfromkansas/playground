import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * The moving-life models (cars, boats, trains, people, birds, aircraft,
 * chimneys), built in Blender by landmarks-src/props.py and stored as one
 * small .glb. Each prop becomes a single geometry carrying:
 * - `color`: its material colours baked per vertex;
 * - `paint`: 1 where the instance colour tints it (car and hull paint);
 * - `glow`: 1 on lamps and windows, which light up after dark;
 * - `flap`: 0–1 out along a bird's wing, for the flapping shader.
 */
export type PropId =
  | "car_sedan"
  | "car_hatch"
  | "car_suv"
  | "car_taxi"
  | "car_pickup"
  | "car_van"
  | "car_bus"
  | "car_truck"
  | "boat_speed"
  | "boat_sail"
  | "boat_yacht"
  | "boat_tug"
  | "boat_ferry"
  | "train_cab"
  | "train_car"
  | "person_body"
  | "person_legs"
  | "bird"
  | "plane"
  | "balloon"
  | "chimney";

export type Props = Record<PropId, THREE.BufferGeometry>;

let ready: Props | null = null;
let loading: Promise<Props> | null = null;

/** The props if they've loaded already. */
export const propsNow = () => ready;

/** Loads (once) and returns the props. */
export function loadProps(): Promise<Props> {
  loading ??= new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync("/run-diorama/props.glb")
    .then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      const out = {} as Props;
      for (const node of gltf.scene.children) {
        const parts: THREE.BufferGeometry[] = [];
        node.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          parts.push(bake(mesh));
        });
        if (!parts.length) continue;
        const g = mergeGeometries(parts)!;
        parts.forEach((p) => p.dispose());
        g.computeBoundingBox();
        g.computeBoundingSphere();
        out[node.name as PropId] = g;
      }
      // Bird wings flap from the body out: 0 at the shoulder, 1 at the tip.
      const bird = out.bird;
      if (bird) {
        const pos = bird.attributes.position,
          flap = bird.attributes.flap;
        let span = 0;
        for (let i = 0; i < pos.count; i++)
          span = Math.max(span, Math.abs(pos.getZ(i)));
        for (let i = 0; i < pos.count; i++)
          if (flap.getX(i) > 0)
            flap.setX(i, Math.abs(pos.getZ(i)) / (span || 1));
      }
      ready = out;
      return out;
    });
  return loading;
}

/** One glTF mesh as plain attributes, in its node's world frame. */
function bake(mesh: THREE.Mesh) {
  const src = mesh.geometry.index
    ? mesh.geometry.toNonIndexed()
    : mesh.geometry.clone();
  src.applyMatrix4(mesh.matrixWorld);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", src.attributes.position);
  if (src.attributes.normal) g.setAttribute("normal", src.attributes.normal);
  else g.computeVertexNormals();
  const material = mesh.material as THREE.MeshStandardMaterial;
  const name = material.name ?? "";
  const c = material.color ?? new THREE.Color(1, 1, 1);
  const n = g.attributes.position.count;
  const color = new Float32Array(n * 3),
    paint = new Float32Array(n),
    glow = new Float32Array(n),
    flap = new Float32Array(n);
  const isPaint = name === "paint" ? 1 : 0,
    isGlow = name.startsWith("glow_") ? 1 : 0,
    isWing = name === "wing" ? 1 : 0;
  for (let i = 0; i < n; i++) {
    color[i * 3] = c.r;
    color[i * 3 + 1] = c.g;
    color[i * 3 + 2] = c.b;
    paint[i] = isPaint;
    glow[i] = isGlow;
    flap[i] = isWing;
  }
  g.setAttribute("color", new THREE.BufferAttribute(color, 3));
  g.setAttribute("paint", new THREE.BufferAttribute(paint, 1));
  g.setAttribute("glow", new THREE.BufferAttribute(glow, 1));
  g.setAttribute("flap", new THREE.BufferAttribute(flap, 1));
  src.dispose();
  return g;
}

/** A prop's geometry scaled so its longest side along x (or height) is 1. */
export function unit(g: THREE.BufferGeometry, axis: "x" | "y" = "x") {
  const b = g.boundingBox!;
  const len = axis === "x" ? b.max.x - b.min.x : b.max.y - b.min.y;
  return g.clone().scale(1 / len, 1 / len, 1 / len);
}

/** How much lamps and lit windows glow: 0 by day, 1 at night. Shared by every prop. */
export const nightGlow = { value: 0 };

/**
 * The material all props share: vertex colours, instance colour on painted
 * parts only (so tyres and glass stay dark on a red car), and lamps and
 * windows that glow after dark (picked up by the bloom).
 */
export function propMaterial(opts: { flap?: { value: number } } = {}) {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
    metalness: 0.08,
    side: opts.flap ? THREE.DoubleSide : THREE.FrontSide,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.nightGlow = nightGlow;
    if (opts.flap) shader.uniforms.flapTime = opts.flap;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float paint;
attribute float glow;
attribute float flap;
${opts.flap ? "attribute float phase;\nuniform float flapTime;" : ""}
varying float vGlow;
varying vec3 vGlowColor;`,
      )
      .replace(
        "#include <color_vertex>",
        `vColor = vec3(1.0);
#ifdef USE_COLOR
  vColor = color.rgb;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor *= mix(vec3(1.0), instanceColor.rgb, paint);
#endif
vGlow = glow;
vGlowColor = color.rgb;`,
      );
    if (opts.flap)
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
transformed.y += flap * sin(flapTime * 9.0 + phase) * 0.45;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float nightGlow;
varying float vGlow;
varying vec3 vGlowColor;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += vGlowColor * vGlow * nightGlow * 4.0;`,
      );
  };
  // Every prop material compiles to the same program.
  m.customProgramCacheKey = () => (opts.flap ? "prop-flap" : "prop");
  return m;
}

/**
 * Instanced copies of several prop variants (sedans, vans, buses…): one
 * InstancedMesh per variant, addressed by an overall index.
 */
export class Fleet {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  /** For each item: [variant, slot in that variant's mesh]. */
  private where: [number, number][] = [];

  constructor(
    geometries: THREE.BufferGeometry[],
    variantOf: number[],
    material: THREE.Material,
  ) {
    const counts = geometries.map(() => 0);
    for (const v of variantOf) this.where.push([v, counts[v]++]);
    this.meshes = geometries.map((g, v) => {
      const m = new THREE.InstancedMesh(g, material, Math.max(1, counts[v]));
      m.count = counts[v];
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    });
  }

  setMatrix(i: number, m: THREE.Matrix4) {
    const [v, k] = this.where[i];
    this.meshes[v].setMatrixAt(k, m);
  }

  setColor(i: number, c: THREE.Color) {
    const [v, k] = this.where[i];
    this.meshes[v].setColorAt(k, c);
  }

  /** Shows only the first `n` items of each variant's share (by overall order). */
  limit(n: number) {
    const shown = this.meshes.map(() => 0);
    for (let i = 0; i < Math.min(n, this.where.length); i++)
      shown[this.where[i][0]]++;
    this.meshes.forEach((m, v) => (m.count = shown[v]));
  }

  commit() {
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  /** Frees the geometries when they're this fleet's own copies. */
  dispose(geometries = false) {
    if (geometries) for (const m of this.meshes) m.geometry.dispose();
  }
}
