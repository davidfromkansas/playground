import * as THREE from "three";
import { TilesRenderer } from "3d-tiles-renderer";
import {
  GLTFExtensionsPlugin,
  GoogleCloudAuthPlugin,
  ReorientationPlugin,
} from "3d-tiles-renderer/plugins";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { ClayPainter, type ClayFrame } from "./clay-material";

const DRACO = "https://www.gstatic.com/draco/versioned/decoders/1.5.7/";

type Options = {
  key: string;
  lat: number;
  lng: number;
  /** Approximate ground height for the origin; refined by `align`. */
  height: number;
  /** Half the square's width in world units, for the clipping planes. */
  halfWorld: number;
  /** Points (local meters) on the route with their diorama heights, for alignment. */
  probes: THREE.Vector3[];
  /** How the diorama is scaled and where its ground lies, for the clay paint. */
  clay: ClayFrame;
  onChange: () => void;
  onCredits: (text: string) => void;
  /** The root tileset failed: usually a missing, wrong or restricted key. */
  onFail: () => void;
};

/**
 * Google Photorealistic 3D Tiles repainted as clay, positioned in the diorama's local frame
 * (x east, z south, meters), clipped to the square, and nudged vertically so
 * the scanned ground meets the route.
 */
export class GoogleCity {
  readonly group = new THREE.Group();
  private tiles: TilesRenderer;
  private draco = new DRACOLoader().setDecoderPath(DRACO);
  private planes: THREE.Plane[];
  private raycaster = new THREE.Raycaster();
  private aligned = 0;
  private loadedAny = false;
  private failTimer?: ReturnType<typeof setTimeout>;
  private painter: ClayPainter;

  constructor(
    private camera: THREE.Camera,
    private renderer: THREE.WebGLRenderer,
    private opts: Options,
  ) {
    const h = opts.halfWorld;
    this.planes = [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), h),
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), h),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), h),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), h),
    ];
    renderer.localClippingEnabled = true;
    this.painter = new ClayPainter(opts.clay);
    let failed = false;
    const fail = () => {
      if (failed || this.loadedAny) return;
      failed = true;
      opts.onFail();
    };
    // A bad key can fail inside the auth step without a root load-error, so
    // also give up if nothing at all has loaded after a while.
    this.failTimer = setTimeout(fail, 25_000);
    const tiles = new TilesRenderer();
    tiles.registerPlugin(
      new GoogleCloudAuthPlugin({ apiToken: opts.key, autoRefreshToken: true }),
    );
    tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: this.draco }));
    tiles.registerPlugin(
      new ReorientationPlugin({
        lat: THREE.MathUtils.degToRad(opts.lat),
        lon: THREE.MathUtils.degToRad(opts.lng),
        height: opts.height,
        recenter: true,
      }),
    );
    // Coarse tiles are enough: the shapes are repainted, so detail in the
    // photos is wasted download. The library measures orthographic pixels in
    // scene units but tile error in meters, hence the scale.
    tiles.errorTarget = 16 / opts.clay.scale;
    tiles.setCamera(camera);
    tiles.setResolutionFromRenderer(camera, renderer);
    tiles.addEventListener(
      "load-model",
      ({ scene }: { scene: THREE.Object3D }) => {
        this.loadedAny = true;
        this.painter.paint(scene, this.planes);
      },
    );
    tiles.addEventListener("needs-render", opts.onChange);
    tiles.addEventListener("load-error", ({ tile }: { tile: unknown }) => {
      if (tile === null) fail();
    });
    tiles.addEventListener("tiles-load-end", () => {
      this.align();
      const credits = tiles
        .getAttributions()
        .map((a) => (typeof a.value === "string" ? a.value : ""))
        .filter(Boolean)
        .join(" ");
      opts.onCredits(credits);
      opts.onChange();
    });
    // The tiles' frame has x west and z north; ours has x east and z south.
    this.group.rotation.y = Math.PI;
    this.group.add(tiles.group);
    this.tiles = tiles;
  }

  /** Must run every frame while shown. */
  update() {
    this.camera.updateMatrixWorld();
    this.tiles.update();
  }

  resize() {
    this.tiles.setResolutionFromRenderer(this.camera, this.renderer);
  }

  /**
   * Casts down at points along the route and shifts the scan so its ground
   * matches the diorama there. Heights differ by the geoid (about 30 m) and
   * elevation model error, so this is measured rather than computed.
   */
  private align() {
    if (this.aligned >= 3) return;
    const parent = this.group.parent;
    if (!parent) return;
    parent.updateMatrixWorld(true);
    const offsets: number[] = [];
    const down = new THREE.Vector3(0, -1, 0);
    for (const p of this.opts.probes) {
      const from = parent.localToWorld(p.clone().setY(p.y + 2000));
      this.raycaster.set(from, down);
      const hit = this.raycaster.intersectObject(this.tiles.group, true)[0];
      if (!hit) continue;
      const local = parent.worldToLocal(hit.point.clone());
      offsets.push(p.y - local.y);
    }
    if (offsets.length < 3) return;
    offsets.sort((a, b) => a - b);
    // A low percentile favours the street over trees and cars on top of it.
    this.group.position.y += offsets[Math.floor(offsets.length * 0.25)];
    this.aligned++;
  }

  dispose() {
    clearTimeout(this.failTimer);
    this.tiles.dispose();
    this.draco.dispose();
    this.painter.dispose();
    this.group.removeFromParent();
  }
}
