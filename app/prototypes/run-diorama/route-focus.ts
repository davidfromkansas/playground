import * as THREE from "three";
import type { Point } from "./types";

/** The model's square, in world units (DioramaScene scales it to this). */
const WORLD = 100;
const MASK = 512;

/**
 * Keeps the eye on the run: everything lit in the model is softened, paler
 * and greyer, the further it stands from the route, while the streets the
 * route passes keep their full colour. A blurred top-down drawing of the
 * route (`mask`) says how near each point is; every standard material in
 * the model reads it by its world position, after lighting.
 */
export class RouteFocus {
  private canvas = document.createElement("canvas");
  private texture: THREE.CanvasTexture;
  private uniform: { value: THREE.Texture };
  private done = new WeakSet<THREE.Material>();

  constructor() {
    this.canvas.width = this.canvas.height = MASK;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.uniform = { value: this.texture };
    this.setRoute([], 1);
  }

  /** Redraws the mask for a route in the square's local meters. */
  setRoute(route: Point[], size: number) {
    const g = this.canvas.getContext("2d")!;
    g.filter = "none";
    // No route: nothing fades.
    g.fillStyle = route.length < 2 ? "#fff" : "#000";
    g.fillRect(0, 0, MASK, MASK);
    if (route.length >= 2) {
      const k = MASK / size;
      g.filter = `blur(${MASK * 0.035}px)`;
      g.strokeStyle = "#fff";
      g.lineCap = g.lineJoin = "round";
      g.lineWidth = MASK * 0.09;
      g.beginPath();
      route.forEach(([x, z], i) =>
        i
          ? g.lineTo((x + size / 2) * k, (z + size / 2) * k)
          : g.moveTo((x + size / 2) * k, (z + size / 2) * k),
      );
      g.stroke();
    }
    this.texture.needsUpdate = true;
  }

  /** Adds the fade to every lit material under `root` that doesn't have it. */
  apply(root: THREE.Object3D) {
    // The route, runner and flags (marked keepColor) stay as they are.
    if (root.userData.keepColor) return;
    const mesh = root as THREE.Mesh;
    if (mesh.isMesh)
      for (const m of Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material]) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std.isMeshStandardMaterial || this.done.has(std)) continue;
        this.done.add(std);
        this.patch(std);
      }
    for (const child of root.children) this.apply(child);
  }

  private patch(m: THREE.MeshStandardMaterial) {
    const before = m.onBeforeCompile.bind(m);
    const key = m.customProgramCacheKey.bind(m);
    m.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer);
      shader.uniforms.routeMask = this.uniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec2 vRouteUv;",
        )
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
vec4 rfWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
rfWorld = instanceMatrix * rfWorld;
#endif
rfWorld = modelMatrix * rfWorld;
vRouteUv = rfWorld.xz / ${WORLD.toFixed(1)} + 0.5;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform sampler2D routeMask;\nvarying vec2 vRouteUv;",
        )
        .replace(
          "#include <opaque_fragment>",
          `float rfNear = texture2D(routeMask, clamp(vRouteUv, 0.0, 1.0)).r;
vec3 rfGrey = vec3(dot(outgoingLight, vec3(0.299, 0.587, 0.114)));
vec3 rfFar = mix(rfGrey, outgoingLight, 0.3) * 0.8 + 0.16;
outgoingLight = mix(rfFar, outgoingLight, smoothstep(0.05, 0.75, rfNear));
#include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => `${key()}|route-focus`;
    m.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}
