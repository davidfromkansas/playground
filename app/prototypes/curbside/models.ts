import * as THREE from "three";
import type { ModelId } from "./types";
import { shadowed } from "./model-kit";
import { aeron } from "./model-chair";
import { jarvis } from "./model-desk";
import { hagernas } from "./model-dining";
import { logan, trilage } from "./model-lamps";
import { beautyrest, semiRoundCan, ultrasharp } from "./model-home";

// Each model matches its real product's published dimensions, shapes and
// finishes (see the comment above each builder). Meters; on y = 0.

const builders: Record<ModelId, () => THREE.Object3D> = {
  desk: jarvis,
  chair: aeron,
  dining: hagernas,
  trashcan: semiRoundCan,
  "lamp-single": logan,
  "lamp-triple": trilage,
  mattress: beautyrest,
  monitor: ultrasharp,
};

export function buildModel(id: ModelId): THREE.Object3D {
  return shadowed(builders[id]());
}

export function disposeModel(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      for (const value of Object.values(m))
        if (value instanceof THREE.Texture) value.dispose();
      m.dispose();
    }
  });
}
