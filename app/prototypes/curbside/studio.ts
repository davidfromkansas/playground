import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildModel, disposeModel } from "./models";
import type { ModelId } from "./types";

// A small photo studio shared by the stills and the interactive viewer:
// soft room reflections, key / fill / rim lights and a shadow-only floor,
// so models sit on whatever background the page uses.

/** Three-quarter view from the front right, a little above. */
const VIEW = new THREE.Vector3(1, 0.62, 1.35).normalize();
const FOV = 30;
const MARGIN = 0.9; // share of the frame the model may fill

export type Framing = { target: THREE.Vector3; distance: number };

export type Studio = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Adds the model, fits lights, floor and camera to it. */
  place: (model: THREE.Object3D, aspect: number) => Framing;
  /** Refits the camera after a resize, keeping its current direction. */
  refit: (aspect: number) => void;
  remove: (model: THREE.Object3D) => void;
  dispose: () => void;
};

export function configureRenderer(renderer: THREE.WebGLRenderer) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
}

/** Distance along the view direction that fits every box corner in frame. */
function fitDistance(
  box: THREE.Box3,
  target: THREE.Vector3,
  dir: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
) {
  const start = box.getBoundingSphere(new THREE.Sphere()).radius * 3;
  camera.position.copy(target).addScaledVector(dir, start);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * MARGIN;
  const tanH = tanV * camera.aspect;
  const view = camera.matrixWorldInverse;
  let delta = -Infinity;
  const p = new THREE.Vector3();
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        p.set(x, y, z).applyMatrix4(view);
        const depth = -p.z;
        delta = Math.max(
          delta,
          Math.abs(p.x) / tanH - depth,
          Math.abs(p.y) / tanV - depth,
        );
      }
  return start + delta;
}

export function createStudio(renderer: THREE.WebGLRenderer): Studio {
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  scene.environment = env;
  scene.environmentIntensity = 0.55;

  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  const fill = new THREE.DirectionalLight(0xffffff, 0.7);
  // The rim light sits behind the model so dark pieces (the black Aeron,
  // the monitor bezel) keep a bright outline against a dark page.
  const rim = new THREE.DirectionalLight(0xffffff, 3);
  scene.add(key, key.target, fill, fill.target, rim, rim.target);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShadowMaterial({ opacity: 0.24 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const camera = new THREE.PerspectiveCamera(FOV, 4 / 3, 0.01, 100);
  let box = new THREE.Box3();
  const target = new THREE.Vector3();

  function refit(aspect: number) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const dir = camera.position.clone().sub(target);
    const unit = dir.lengthSq() > 0 ? dir.normalize() : VIEW.clone();
    const distance = fitDistance(box, target, unit, camera);
    camera.position.copy(target).addScaledVector(unit, distance);
    camera.lookAt(target);
  }

  function place(model: THREE.Object3D, aspect: number): Framing {
    scene.add(model);
    model.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(model);
    box.getCenter(target);
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) / 2 + 0.05;

    ground.scale.setScalar(radius * 12);
    ground.position.set(target.x, 0, target.z);

    key.position.copy(target).add(new THREE.Vector3(-1, 3.4, 1.4).multiplyScalar(radius * 2));
    key.target.position.copy(target);
    const cam = key.shadow.camera;
    cam.left = cam.bottom = -radius * 2.4;
    cam.right = cam.top = radius * 2.4;
    cam.near = 0.1;
    cam.far = radius * 12;
    cam.updateProjectionMatrix();

    fill.position.copy(target).add(new THREE.Vector3(2, 0.8, 1.2).multiplyScalar(radius * 2));
    fill.target.position.copy(target);
    rim.position.copy(target).add(new THREE.Vector3(0.6, 1.4, -2).multiplyScalar(radius * 2));
    rim.target.position.copy(target);

    camera.near = radius * 0.05;
    camera.far = radius * 40;
    camera.position.copy(target).add(VIEW);
    refit(aspect);
    return { target: target.clone(), distance: camera.position.distanceTo(target) };
  }

  return {
    scene,
    camera,
    place,
    refit,
    remove: (model) => scene.remove(model),
    dispose() {
      ground.geometry.dispose();
      ground.material.dispose();
      env.dispose();
      pmrem.dispose();
      key.shadow.map?.dispose();
    },
  };
}

// ---- Stills ----------------------------------------------------------------
// One offscreen renderer draws every still, so the page holds at most one
// WebGL context for all eight photos.

export const STILL_WIDTH = 1440;
export const STILL_HEIGHT = 1080;

let shared: { renderer: THREE.WebGLRenderer; studio: Studio } | null = null;
let queue: Promise<unknown> = Promise.resolve();
const stills = new Map<ModelId, Promise<string>>();

function sharedStudio() {
  if (!shared) {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    configureRenderer(renderer);
    renderer.setPixelRatio(1);
    renderer.setSize(STILL_WIDTH, STILL_HEIGHT, false);
    shared = { renderer, studio: createStudio(renderer) };
  }
  return shared;
}

async function draw(id: ModelId): Promise<string> {
  // Yield between stills so the page stays responsive while they render.
  await new Promise((resolve) => setTimeout(resolve, 0));
  const { renderer, studio } = sharedStudio();
  const model = buildModel(id);
  try {
    studio.place(model, STILL_WIDTH / STILL_HEIGHT);
    renderer.render(studio.scene, studio.camera);
    const blob = await new Promise<Blob | null>((resolve) =>
      renderer.domElement.toBlob(resolve, "image/png"),
    );
    if (!blob) throw new Error("Could not encode the still");
    return URL.createObjectURL(blob);
  } finally {
    studio.remove(model);
    disposeModel(model);
  }
}

/** Renders one studio still as a transparent PNG and returns its URL (cached). */
export function renderStill(id: ModelId): Promise<string> {
  let still = stills.get(id);
  if (!still) {
    still = queue.then(() => draw(id));
    queue = still.catch(() => undefined);
    stills.set(id, still);
    still.catch(() => stills.delete(id));
  }
  return still;
}
