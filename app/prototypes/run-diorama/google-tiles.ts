import * as THREE from "three";
import { TilesRenderer } from "3d-tiles-renderer";
import {
  GLTFExtensionsPlugin,
  GoogleCloudAuthPlugin,
  ReorientationPlugin,
} from "3d-tiles-renderer/plugins";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { ClayPainter, type ClayFrame } from "./clay-material";
import { capture, type Capture } from "./google-samples";
import { lowMemory } from "./device";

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
  /**
   * Probe mode: the scan is never drawn. It loads for a top-down view of the
   * square and is captured as measurements, which build the toy city.
   */
  onCapture?: (c: Capture, fine: boolean) => void;
};

/** Hidden scans live on this layer, so only the capture cameras see them. */
const PROBE_LAYER = 1;
const MAX_CAPTURES = 6;
/** Probe detail, in pixels of error at 1024 px. */
const FINE = 2.5;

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
  private probeCam?: THREE.OrthographicCamera;
  private captures = 0;
  private captureTimer?: ReturnType<typeof setTimeout>;
  private pump?: ReturnType<typeof setInterval>;
  /** The newest capture, so a rebuild of the same square can use it at once. */
  latest?: { capture: Capture; fine: boolean };
  keep(capture: Capture, fine: boolean) {
    this.latest = { capture, fine };
  }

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
    const probe = !!opts.onCapture;
    this.raycaster.layers.set(probe ? PROBE_LAYER : 0);
    let failed = false;
    const fail = () => {
      if (failed || this.loadedAny) return;
      failed = true;
      opts.onFail();
    };
    // A bad key can fail inside the auth step without a root load-error, so
    // also give up if nothing at all has loaded after a while.
    // The clock only runs while the page is visible: hidden tabs pause
    // drawing, so tiles can't load there and that isn't a failure.
    let waited = 0;
    const check = () => {
      if (!document.hidden) waited += 5_000;
      if (waited >= 25_000) fail();
      else this.failTimer = setTimeout(check, 5_000);
    };
    this.failTimer = setTimeout(check, 5_000);
    const tiles = new TilesRenderer();
    // The library's shared queues are sized for a streaming globe viewer;
    // the scan wants its whole square at once, so download and decode wider.
    // The cache must also hold a dense square without stalling new requests.
    // Phones get a cache a quarter the size: the scan is only measured, and
    // nearly a gigabyte of it is what made mobile browsers close the tab.
    tiles.downloadQueue.maxJobsPerOrigin = lowMemory ? 24 : 64;
    tiles.parseQueue.maxJobs = lowMemory ? 4 : 12;
    tiles.lruCache.minBytesSize = (lowMemory ? 0.15 : 0.6) * 2 ** 30;
    tiles.lruCache.maxBytesSize = (lowMemory ? 0.25 : 0.9) * 2 ** 30;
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
    if (probe) {
      // Detail is driven by the top-down capture view, not the screen.
      const { scale: s, rootY, size } = opts.clay;
      const cam = new THREE.OrthographicCamera(
        (-size / 2) * s,
        (size / 2) * s,
        (size / 2) * s,
        (-size / 2) * s,
        0,
        4000 * s,
      );
      cam.position.set(0, rootY + 2000 * s, 0);
      cam.up.set(0, 0, -1);
      cam.lookAt(0, rootY, 0);
      cam.updateMatrixWorld();
      this.probeCam = cam;
      this.camera = cam;
      // Full detail straight away: a coarser first pass measured almost
      // nothing (building tops only come in the finer tiles) and only
      // delayed the real one.
      tiles.errorTarget = FINE / s;
      tiles.setCamera(cam);
      tiles.setResolution(cam, 1024, 1024);
    } else {
      tiles.setCamera(camera);
      tiles.setResolutionFromRenderer(camera, renderer);
    }
    tiles.addEventListener(
      "load-model",
      ({ scene }: { scene: THREE.Object3D }) => {
        this.loadedAny = true;
        if (!probe) {
          this.painter.paint(scene, this.planes);
          return;
        }
        scene.traverse((o) => {
          o.layers.set(PROBE_LAYER);
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          for (const m of Array.isArray(mesh.material)
            ? mesh.material
            : [mesh.material])
            m.clippingPlanes = this.planes;
        });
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
      if (probe) this.scheduleCapture();
    });
    if (probe) {
      // The library advances its queues once per animation frame, so a
      // busy or background page crawls down Google's tile tree one level
      // every few hundred milliseconds. The scan isn't drawn, so drive it
      // on its own clock until its captures are done.
      const queues = () => [
        tiles.parseQueue,
        tiles.processNodeQueue,
        ...tiles.downloadQueue.originQueues.values(),
      ];
      this.pump = setInterval(() => {
        if (this.captures >= MAX_CAPTURES) {
          clearInterval(this.pump);
          return;
        }
        this.update();
        for (const q of queues()) q.tryRunJobs();
      }, 30);
    }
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
    if (!this.probeCam)
      this.tiles.setResolutionFromRenderer(this.camera, this.renderer);
  }

  private scheduleCapture() {
    if (this.captures >= MAX_CAPTURES) return;
    clearTimeout(this.captureTimer);
    this.captureTimer = setTimeout(() => {
      let scene: THREE.Object3D = this.group;
      while (scene.parent) scene = scene.parent;
      if (!(scene as THREE.Scene).isScene) return;
      // Loading can pause between levels of Google's tile tree. Look once
      // more: if finer tiles are wanted, wait for those instead of capturing
      // a half-loaded scan.
      this.update();
      // `stats` is public at runtime but missing from the library's types.
      const st = (
        this.tiles as unknown as {
          stats: { queued: number; downloading: number; parsing: number };
        }
      ).stats;
      if (st.queued + st.downloading + st.parsing > 0) return;
      this.captures++;
      const { scale, rootY, size } = this.opts.clay;
      const result = capture(this.renderer, scene as THREE.Scene, {
        scale,
        rootY,
        size,
        planes: this.planes,
      });
      this.opts.onCapture?.(result, true);
      // The square is fully loaded: no need to keep driving the queues.
      clearInterval(this.pump);
    }, 120);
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
    clearTimeout(this.captureTimer);
    clearInterval(this.pump);
    this.tiles.dispose();
    this.draco.dispose();
    this.painter.dispose();
    this.group.removeFromParent();
  }
}
