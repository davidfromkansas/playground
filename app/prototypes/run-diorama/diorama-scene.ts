import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { heightAt } from "./elevation";
import { blocked, paintMap } from "./map-texture";
import { freeAfterUpload, lowMemory } from "./device";
import { recallScan, rememberScan, scanKey } from "./scene-cache";
import { tunnelPortals } from "./tunnels";
import {
  cornerRadius,
  hash,
  pointInRing,
  ringArea,
  roundCorner,
  trimCorners,
} from "./geo";
import { palette } from "./data";
import type { Building, Point, SceneData } from "./types";
import { BuildingMesh } from "./building-geometry";
import { GoogleCity } from "./google-tiles";
import { LiveWater, waterMask } from "./live-water";
import { pierMesh } from "./piers";
import {
  clearFor,
  landmarksIn,
  edgePlanes,
  loadLandmark,
  place,
  type Placement,
} from "./landmarks";
import { LightWall } from "./light-wall";
import { Traffic } from "./traffic";
import { CityLife } from "./life";
import {
  loadProps,
  nightGlow,
  propMaterial,
  propsNow,
  type Props,
} from "./props";
import type { Soundscape } from "./ambience";
import { Bridges } from "./bridges";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { WeatherFx } from "./weather-fx";
import { coverAt } from "./landcover";
import type { Sky } from "./sky";
import {
  applyReadings,
  readBuilding,
  type Capture,
  type Reading,
} from "./google-samples";

/** The model is built in meters, then scaled so the square is this many units wide. */
const WORLD = 100;
const ARROWS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);
/** Buildings and trees are slightly oversized so they read at diorama scale. */
const PROP_SCALE = 1.4;
const MAX_TREES = 7000;
const MAX_BUILDINGS = 20000;
const DRAW_MS = 7000;
const NO_FEATURES = {
  areas: [],
  roads: [],
  buildings: [],
  trees: [],
  waterways: [],
};
const HOLD_MS = 2500;
/** How long the finished line takes to rise to the top of the wall. */
const RISE_MS = 1100;
/** The opening shot: chase the ball as the route draws, then pull back. */
const CHASE_MS = 8000;
const PULL_MS = 2200;

export type Options = {
  buildings: boolean;
  trees: boolean;
  spin: boolean;
  animate: boolean;
};

const pick = <T>(list: readonly T[], t: number) =>
  list[Math.floor(t * list.length) % list.length];

export class DioramaScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera();
  /** The opening shot's own camera: a drone just behind and above the ball. */
  private chaseCam = new THREE.PerspectiveCamera(55, 1, 0.05, 3000);
  private renderPass!: RenderPass;
  private controls: OrbitControls;
  private root = new THREE.Group();
  private sun = new THREE.DirectionalLight(0xfff0d8, 3.1);
  private hemi = new THREE.HemisphereLight(0xcfe4ff, 0x8a9a6a, 1.25);
  private sky?: Sky;
  private weather?: WeatherFx;
  private composer: EffectComposer;
  private buildingsMesh?: THREE.Object3D;
  private treesGroup?: THREE.Group;
  private tube?: THREE.Mesh<THREE.TubeGeometry>;
  private curve?: THREE.Curve<THREE.Vector3>;
  private runner?: THREE.Mesh;
  /** How far the route tube is pulled in toward its centre line, in meters. */
  private routeShrink = { value: 0 };
  /** How far the finished line has risen toward the top of the wall. */
  private routeLift = { value: 0 };
  private wallHeight = 0;
  /** When the route last finished drawing, to time its rise. */
  private drawnAt?: number;
  /** The route's soft ground shadow (a child of the tube). */
  private routeShadow?: THREE.Mesh;
  /** How far the dark rim stands out from the line. */
  private routeEdge = { value: 0 };
  /** Reel mode: the reel steers the camera and the route, not the viewer. */
  private film?: { progress: number; wall?: boolean };
  /** The opening shot, while it plays: when it began and where the camera faces. */
  private intro?: {
    t0: number;
    az?: number;
    pull?: number;
    fly?: number;
    /** The route, rounded off for the camera to glide along (world). */
    path?: THREE.Vector3[];
    /** Where the camera is following, lagging the path a little. */
    at?: THREE.Vector3;
    look?: THREE.Vector3;
    last?: number;
  };
  /** Side of the current square in meters. */
  private frameSize = 0;
  /** Called before each reel frame, to place the camera. */
  onBeforeFrame?: (now: number) => void;
  /** Called right after each frame is drawn (the reel records from here). */
  onFrame?: () => void;
  /** Lengths of the opening shot; the demo recorder shortens them. */
  introTiming = { chase: CHASE_MS, pull: PULL_MS };
  /** Called once the opening shot has handed the camera back. */
  onIntroEnd?: () => void;
  /** 0 by day, 1 at night: how many windows are lit, and how bright. */
  private glow = { value: 0 };
  private bloom: UnrealBloomPass;
  private routeRadius = 0;
  /** Start and finish flags. */
  private pins: THREE.Object3D[] = [];
  private wall?: LightWall;
  private google?: GoogleCity;
  /** Which square (and key) the Google scan is loading for, so a rebuild of the same square keeps it. */
  private googleFor = "";
  private rooftopGroup?: THREE.Group;
  private water?: LiveWater;
  private traffic?: Traffic;
  /** Boats, trains, walkers and birds. */
  private life?: CityLife;
  private trafficMaterial?: THREE.Material;
  /** Bumped on every clear, so models that finish loading late skip an old build. */
  private lifeGen = 0;
  /** Seconds, for the trees swaying in the wind. */
  private sway = {
    time: { value: 0 },
    wind: { value: 0.6 },
    dir: { value: new THREE.Vector2(1, 0) },
  };
  private bridges?: Bridges;
  /** What the toy buildings were built from, to rebuild them from Google's scan. */
  private toy?: {
    features: NonNullable<SceneData["features"]>;
    y: (x: number, z: number) => number;
  };
  /** Receives Google's required data credits while photoreal tiles show. */
  onCredits: (text: string) => void = () => {};
  /** Called when what the square sounds like changes (new build or weather). */
  onSoundscape: (mix: Soundscape) => void = () => {};
  private counts = { buildings: 0, trees: 0 };
  private soundscape() {
    const sky = this.sky;
    const size = this.frameSize || 1000;
    // Per square kilometre, so big and small cutouts compare fairly.
    const km2 = (size / 1000) ** 2;
    this.onSoundscape({
      city: Math.min(1, this.counts.buildings / km2 / 900),
      water: this.life?.wet ?? 0,
      green: Math.min(1, this.counts.trees / km2 / 1200),
      night: this.glow.value,
      rain: sky ? Math.min(1, sky.rain / 2 + sky.snow / 2) : 0,
      wind: sky ? Math.hypot(...sky.wind) : 8,
      trains: this.life?.trains ?? 0,
      boats: this.life?.boats ?? 0,
    });
  }
  /** Called when photoreal tiles can't load, so the page can fall back. */
  onTilesFailed: () => void = () => {};
  /**
   * Called once per build when the model looks finished: straight away for
   * map models, or after Google's scan has first shaped the toy buildings.
   */
  onSettled: () => void = () => {};
  private settled = false;
  private settle() {
    if (this.settled) return;
    this.settled = true;
    this.onSettled();
  }
  private opts: Options = {
    buildings: true,
    trees: true,
    spin: false,
    animate: true,
  };
  private reduced = false;
  private dirty = true;
  private frame = 0;
  private start = performance.now();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer.setPixelRatio(pixelRatio());
    // Landmark models are clipped at the square's edges.
    this.renderer.localClippingEnabled = true;
    // Filmic but colour-true, so the toy palette keeps its hues.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Start fetching the moving-life models straight away.
    loadProps().catch(() => {});
    // For poking at the scene from devtools while tuning.
    (window as unknown as { __diorama?: unknown }).__diorama = this;

    // Cool sky fill and a green bounce from the ground, against a warm sun.
    this.sun.position.set(-70, 120, 45);
    this.scene.add(this.hemi, this.sun, this.root);
    // Soft studio reflections, so glass, water towers and cars pick up
    // highlights instead of reading as flat paint.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    this.scene.environmentIntensity = 0.35;
    pmrem.dispose();

    // Isometric view: equal angles to all three axes.
    this.camera.position.set(200, 163, 200);
    // Positive near/far so the ambient-occlusion pass can read depth.
    this.camera.position.setLength(900);
    this.camera.near = 1;
    this.camera.far = 2400;
    // Start a little closer than the whole block so the detail reads.
    this.camera.zoom = 1.2;
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.zoomToCursor = true;
    this.controls.enableDamping = !this.reduced;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = 1.3;
    this.controls.minZoom = 0.7;
    // No limit going in (David, Dec 1).
    this.controls.maxZoom = Infinity;
    this.controls.autoRotateSpeed = 0.8;
    this.controls.addEventListener("change", () => (this.dirty = true));
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKey);
    window.addEventListener("blur", this.dropKeys);
    // Multisampled, so edges stay crisp through the post passes.
    this.composer = new EffectComposer(
      this.renderer,
      new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        samples: lowMemory ? 2 : 4,
      }),
    );
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    // A soft bloom after dark, so lit windows, the route and headlights glow.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0, 0.5, 0.82);
    this.bloom.enabled = false;
    // Add light only, keep the canvas see-through around the model.
    const blend = this.bloom.blendMaterial;
    blend.blending = THREE.CustomBlending;
    blend.blendSrc = blend.blendDst = THREE.OneFactor;
    blend.blendSrcAlpha = THREE.ZeroFactor;
    blend.blendDstAlpha = THREE.OneFactor;
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.frame = requestAnimationFrame(this.loop);
  }

  resize(width: number, height: number) {
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    // Full screen resolution (up to 2×), so zoomed-out detail stays sharp.
    this.composer.setPixelRatio(pixelRatio());
    this.composer.setSize(width, height);
    const aspect = width / height;
    this.chaseCam.aspect = aspect;
    this.chaseCam.updateProjectionMatrix();
    const halfH = Math.max(50, 74 / aspect);
    Object.assign(this.camera, {
      left: -halfH * aspect,
      right: halfH * aspect,
      top: halfH,
      bottom: -halfH,
    });
    this.camera.updateProjectionMatrix();
    this.google?.resize();
    this.dirty = true;
  }

  setOptions(o: Options) {
    this.opts = o;
    this.controls.autoRotate = o.spin && !this.reduced && !this.intro;
    if (this.buildingsMesh) this.buildingsMesh.visible = o.buildings;
    if (this.rooftopGroup) this.rooftopGroup.visible = o.buildings;
    if (this.treesGroup) this.treesGroup.visible = o.trees;
    this.start = performance.now();
    this.dirty = true;
  }

  /**
   * Lights the diorama like the moment of the run: the sun from where it
   * really stood, dimmed and greyed by cloud, with toy clouds, rain or snow.
   */
  setSky(sky: Sky | null) {
    this.sky = sky ?? undefined;
    if (this.weather) {
      this.scene.remove(this.weather.group);
      this.weather.dispose();
      this.weather = undefined;
    }
    this.scene.fog = null;
    this.renderer.toneMappingExposure = 1.05;
    if (!sky) {
      this.sun.position.set(-70, 120, 45);
      this.sun.color.set(0xfff0d8);
      this.sun.intensity = 3.1;
      this.hemi.intensity = 1.25;
      this.hemi.color.set(0xcfe4ff);
      this.water?.setSun(this.sun.position);
      this.water?.setWeather(null);
      this.setGlow(0);
      this.scene.environmentIntensity = 0.35;
      this.dirty = true;
      return;
    }
    const night = sky.elevation < -4;
    // Keep the light high enough that the model never goes dim at dusk.
    const el = (Math.max(night ? 35 : 22, sky.elevation) * Math.PI) / 180;
    const az = (sky.azimuth * Math.PI) / 180;
    this.sun.position
      .set(
        Math.sin(az) * Math.cos(el),
        Math.sin(el),
        -Math.cos(az) * Math.cos(el),
      )
      .multiplyScalar(150);
    // Warm and low near sunrise and sunset, white at midday, blue moonlight at night.
    const warm = THREE.MathUtils.smoothstep(sky.elevation, 2, 30);
    if (night) this.sun.color.set(0x9db4ff);
    else this.sun.color.set(0xffa860).lerp(new THREE.Color(0xfff0d8), warm);
    const clouds = Math.min(1, sky.cloud);
    const dusk = night ? 0.25 : 0.55 + 0.45 * warm;
    this.sun.intensity = 3.1 * dusk * (1 - 0.7 * clouds);
    this.hemi.intensity = (night ? 0.55 : 1.25) * (1 + 0.35 * clouds);
    this.hemi.color
      .set(night ? 0x5a6a9a : 0xcfe4ff)
      .lerp(new THREE.Color(0xd8dde2), clouds * 0.7);
    if (night) this.renderer.toneMappingExposure = 0.8;
    this.scene.environmentIntensity = night ? 0.1 : 0.35 * (1 - 0.4 * clouds);
    // Windows light up from sunset through the night.
    this.setGlow(1 - THREE.MathUtils.smoothstep(sky.elevation, -6, 4));
    if (sky.fog) this.scene.fog = new THREE.Fog(0xdfe5ea, 780, 1150);
    this.water?.setSun(this.sun.position);
    this.water?.setWeather(sky.wind, sky.cloud);
    const gust = Math.hypot(sky.wind[0], sky.wind[1]);
    this.sway.wind.value = THREE.MathUtils.clamp(0.35 + gust / 22, 0.35, 1.8);
    if (gust > 0.1)
      this.sway.dir.value.set(sky.wind[0] / gust, sky.wind[1] / gust);
    this.life?.setWind(sky.wind);
    this.weather = new WeatherFx(sky);
    this.scene.add(this.weather.group);
    this.dirty = true;
  }

  private setGlow(v: number) {
    this.glow.value = v;
    this.life?.setNight(v);
    nightGlow.value = v;
    this.soundscape();
    this.bloom.strength = 0.7 * v;
    this.bloom.enabled = v > 0.05;
  }

  /** Rebuilds the whole model for a run's cutout. */
  build(data: SceneData, relief: number, tilesKey?: string) {
    const { frame: f, terrain: t } = data;
    // Rounded corners (David, Dec 1): what stands in them is left out.
    const features = data.features && trimCorners(data.features, f.size);
    // The scan starts loading with the first, bare build of a square and
    // carries on through the full build, so it loads alongside the map data
    // instead of after it.
    const scanAt = scanKey(f.lat0, f.lng0, f.size);
    const keepFor = `${scanAt}|${tilesKey ?? ""}`;
    let kept: GoogleCity | undefined;
    if (this.google && tilesKey && this.googleFor === keepFor) {
      kept = this.google;
      kept.group.removeFromParent();
      this.google = undefined;
    }
    this.clear();
    this.settled = false;
    this.frameSize = f.size;
    const half = f.size / 2;
    const y = (x: number, z: number) => (heightAt(t, f, x, z) - t.min) * relief;
    // A thin slab, so the city reads as the subject rather than the soil.
    const thickness = f.size * 0.025;
    this.root.scale.setScalar(WORLD / f.size);
    this.root.position.y = -((t.max - t.min) * relief * WORLD) / f.size / 2;
    // Spin around the ground in the middle of the diorama, not a point
    // buried inside it (David, Dec 1).
    const s = WORLD / f.size,
      rootY = this.root.position.y;
    this.groundAt = (wx, wz) => rootY + y(wx / s, wz / s) * s;
    const mid: number[] = [];
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++)
        mid.push(this.groundAt(i * WORLD * 0.08, j * WORLD * 0.08));
    mid.sort((a, b) => a - b);
    this.setPivotHeight(mid[mid.length >> 1]);

    // Top surface: a height field draped with the painted map.
    // A sharper map where the GPU allows, so street markings stay crisp
    // when zoomed in.
    // Phones keep 2048: a 4096 map alone holds about 150 MB, which is
    // enough for iOS Safari to close the tab.
    const sharp =
      !lowMemory && this.renderer.capabilities.maxTextureSize >= 8192;
    const { canvas, mask } = paintMap(f, features, sharp ? 4096 : 2048);
    const map = new THREE.CanvasTexture(canvas);
    freeAfterUpload(map);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const n = t.n;
    const top = new THREE.PlaneGeometry(f.size, f.size, n - 1, n - 1);
    top.rotateX(-Math.PI / 2);
    const pos = top.attributes.position as THREE.BufferAttribute;
    const round = cornerRadius(f.size);
    for (let k = 0; k < pos.count; k++) {
      pos.setY(k, (t.heights[k] - t.min) * relief);
      // Corners fold onto their curve, so the slab's outline is rounded.
      const [x, z] = roundCorner(pos.getX(k), pos.getZ(k), half, round);
      pos.setX(k, x);
      pos.setZ(k, z);
    }
    top.computeVertexNormals();
    const surface = new THREE.Mesh(
      top,
      new THREE.MeshStandardMaterial({ map, roughness: 0.95 }),
    );
    this.root.add(surface);
    // Google's scan is only measured, never shown: it shapes the toy city
    // built from the map data.
    const toy = !!tilesKey && !!features;
    // Seen this square earlier in the visit: reuse its scan measurements.
    const remembered = tilesKey ? recallScan(scanAt) : undefined;
    const known = toy ? remembered : undefined;
    let credits = known?.credits ?? "";
    if (known) this.onCredits(known.credits);
    // A scan still loading keeps going: its later, finer captures refine
    // the buildings.
    if (kept) {
      this.google = kept;
      this.googleFor = keepFor;
      this.root.add(kept.group);
    } else if (tilesKey && !remembered) {
      const step = Math.max(1, Math.floor(data.route.length / 30));
      const probes = data.route
        .filter((_, i) => i % step === 0)
        .map(([x, z]) => new THREE.Vector3(x, y(x, z), z));
      this.google = new GoogleCity(this.camera, this.renderer, {
        key: tilesKey,
        lat: f.lat0,
        lng: f.lng0,
        height: t.min,
        halfWorld: WORLD / 2,
        probes,
        clay: {
          scale: WORLD / f.size,
          rootY: this.root.position.y,
          terrain: t,
          size: f.size,
        },
        onChange: () => (this.dirty = true),
        onCredits: (text) => {
          credits = text;
          this.onCredits(text);
        },
        // Remembered even before the map data arrives; applied to whichever
        // toy city is built for this square.
        onCapture: (c, fine) => {
          // Only the full-detail scan is kept for coming back to this run.
          if (fine) rememberScan(scanAt, c, credits);
          this.google?.keep(c, fine);
          this.applyCapture(c, fine);
        },
        onFail: () => {
          console.warn(
            "Google 3D tiles failed to load; falling back to map models.",
          );
          this.onTilesFailed();
          this.settle();
        },
      });
      this.googleFor = keepFor;
      this.root.add(this.google.group);
    }

    // Cut sides: soil strata that follow the surface down to a flat base.
    const sides = this.sides(t.heights, n, half, relief, t.min, thickness);
    this.root.add(sides);

    // Stored landmark models stand in for the city's own versions; they
    // show even when the map data couldn't load.
    const landmarks = landmarksIn(f).map((l) =>
      place(l, f, features ?? NO_FEATURES),
    );
    this.addLandmarks(landmarks, y);
    if (features && (!tilesKey || toy)) {
      this.toy = { features, y };
      // Bridges first: they resample their roads and set deck heights,
      // which the traffic then drives on.
      const wet = waterMask(f, features);
      const wetPx = wet
        ?.getContext("2d")!
        .getImageData(0, 0, wet.width, wet.height).data;
      const isWater = (x: number, z: number) => {
        if (!wet || !wetPx) return false;
        const i = Math.floor(((x + f.size / 2) / f.size) * wet.width),
          j = Math.floor(((z + f.size / 2) / f.size) * wet.height);
        if (i < 0 || j < 0 || i >= wet.width || j >= wet.height) return false;
        return wetPx[(j * wet.width + i) * 4] > 128;
      };
      // Dense old cities (Amsterdam, Kyoto) map tens of thousands of
      // buildings. Over the cap, drop the smallest (sheds, kiosks) rather
      // than whatever happens to come last, which left whole districts bare.
      if (features.buildings.length > MAX_BUILDINGS)
        features.buildings = features.buildings
          .map((b) => ({ b, a: Math.abs(ringArea(b.ring)) }))
          .sort((p, q) => q.a - p.a)
          .slice(0, MAX_BUILDINGS)
          .map((p) => p.b);
      // Mapped bridge towers and anchorages are drawn by the bridges, so the
      // same outlines aren't drawn again as buildings.
      const supports = features.bridgeParts?.supports ?? [];
      if (supports.length)
        features.buildings = features.buildings.filter((b) => {
          let cx = 0,
            cz = 0;
          for (const [x, z] of b.ring) {
            cx += x / b.ring.length;
            cz += z / b.ring.length;
          }
          return !supports.some((s) => pointInRing([cx, cz], s.ring));
        });
      clearFor(landmarks, features);
      this.bridges = new Bridges(
        features.roads,
        y,
        f.size,
        isWater,
        features.bridgeParts?.supports.length ? features.bridgeParts : null,
      );
      this.root.add(this.bridges.group);
      this.root.add(tunnelPortals(features.roads, y, f.size));
      // Cars, boats, trains and people use the Blender-made models; they
      // join as soon as those have loaded (usually before the map has).
      const spawn = (props: Props) => {
        this.trafficMaterial = propMaterial();
        this.traffic = new Traffic(
          features.roads,
          y,
          f.size,
          props,
          this.trafficMaterial,
        );
        this.root.add(this.traffic.mesh);
        this.life = new CityLife({
          roads: features.roads,
          areas: features.areas,
          y,
          size: f.size,
          isWater,
          props,
        });
        this.life.setNight(this.glow.value);
        if (this.sky) this.life.setWind(this.sky.wind);
        this.root.add(this.life.group);
        this.soundscape();
        this.dirty = true;
      };
      const props = propsNow();
      if (props) spawn(props);
      else {
        const gen = this.lifeGen;
        loadProps()
          .then((p) => gen === this.lifeGen && spawn(p))
          .catch((e) => console.warn("Run Diorama: props failed to load", e));
      }
      if (wet) {
        this.water = new LiveWater(f, wet, y);
        this.water.setSun(this.sun.position);
        this.water.setWeather(this.sky?.wind ?? null, this.sky?.cloud ?? 0);
        this.root.add(this.water.mesh);
      }
      const piers = pierMesh(features.piers ?? [], y, f.size);
      if (piers) this.root.add(piers);
      this.buildingsMesh = this.buildings(features.buildings, y);
      if (this.buildingsMesh) this.root.add(this.buildingsMesh);
      const data = mask.getImageData(
        0,
        0,
        mask.canvas.width,
        mask.canvas.height,
      ).data;
      this.treesGroup = this.trees(data, mask, features, f, y);
      this.root.add(this.treesGroup);
    }
    this.routeMeshes(data.route, f.size, y);
    this.counts.buildings = features?.buildings.length ?? 0;
    this.setOptions(this.opts);
    this.soundscape();
    // A known scan, or what the still-loading one has captured so far.
    if (known) this.applyCapture(known.capture);
    else if (toy && this.google?.latest)
      this.applyCapture(this.google.latest.capture, this.google.latest.fine);
    if (!toy) this.settle();
  }

  /** Rebuilds the toy buildings from what Google's scan shows. */
  /**
   * `final` marks the last capture this scan will make (full detail): an
   * earlier, partial one only shows the city once most buildings are
   * measured, so the first view isn't a half-guessed one.
   */
  private applyCapture(cap: Capture, final = true) {
    if (!this.toy) return;
    const { features, y } = this.toy;
    const roofs: (Reading["rooftop"][number] & { ground: number })[] = [];
    let measured = 0;
    const list = applyReadings(
      features.buildings.slice(0, MAX_BUILDINGS),
      (b) => {
        let lo = Infinity;
        for (const [x, z] of b.ring) lo = Math.min(lo, y(x, z));
        const r = readBuilding(cap, b, lo);
        if (r) measured++;
        if (r) for (const t of r.rooftop) roofs.push({ ...t, ground: lo });
        return r;
      },
    );
    this.bridges?.measure(cap);
    console.info(
      `Run Diorama: scan applied at ${Math.round(performance.now())} ms; measured ${measured} of ${Math.min(features.buildings.length, MAX_BUILDINGS)} buildings from Google's scan, ${roofs.length} rooftop items.`,
    );
    const visible = this.opts.buildings;
    for (const old of [this.buildingsMesh, this.rooftopGroup]) {
      if (!old) continue;
      this.root.remove(old);
      old.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
      });
    }
    this.buildingsMesh = this.buildings(list, y);
    if (this.buildingsMesh) {
      this.buildingsMesh.visible = visible;
      this.root.add(this.buildingsMesh);
    }
    this.rooftopGroup = this.rooftops(roofs);
    this.rooftopGroup.visible = visible;
    this.root.add(this.rooftopGroup);
    this.dirty = true;
    const total = Math.min(features.buildings.length, MAX_BUILDINGS);
    if (final || measured >= 0.6 * total) this.settle();
  }

  /** Roof clutter where the scan shows it: boxy housings and water towers. */
  private rooftops(items: (Reading["rooftop"][number] & { ground: number })[]) {
    const group = new THREE.Group();
    const boxes = items.filter((t) => !t.round),
      towers = items.filter((t) => t.round);
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      v = new THREE.Vector3(),
      sc = new THREE.Vector3();
    const box = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({
        color: palette.rooftop,
        roughness: 0.8,
      }),
      Math.max(1, boxes.length),
    );
    boxes.forEach((t, i) => {
      const w = Math.min(t.w, 14);
      m.compose(
        v.set(t.p[0], t.ground + t.base, t.p[1]),
        q,
        sc.set(w, Math.min(t.h, 10), w * 0.8),
      );
      box.setMatrixAt(i, m);
    });
    box.count = boxes.length;
    const tank = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.5, 0.5, 1, 14).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({ color: palette.tank, roughness: 0.9 }),
      Math.max(1, towers.length),
    );
    const cap = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.55, 1, 14).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({
        color: palette.tankRoof,
        roughness: 0.9,
      }),
      Math.max(1, towers.length),
    );
    const legs = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.42, 0.42, 1, 6, 1, true).translate(
        0,
        0.5,
        0,
      ),
      new THREE.MeshStandardMaterial({ color: palette.tankLegs, roughness: 1 }),
      Math.max(1, towers.length),
    );
    towers.forEach((t, i) => {
      const base = t.ground + t.base,
        d = Math.max(3, Math.min(t.w, 6));
      const legH = t.h * 0.3,
        bodyH = t.h * 0.55;
      m.compose(v.set(t.p[0], base, t.p[1]), q, sc.set(d, legH, d));
      legs.setMatrixAt(i, m);
      m.compose(v.set(t.p[0], base + legH, t.p[1]), q, sc.set(d, bodyH, d));
      tank.setMatrixAt(i, m);
      m.compose(
        v.set(t.p[0], base + legH + bodyH, t.p[1]),
        q,
        sc.set(d, t.h * 0.2, d),
      );
      cap.setMatrixAt(i, m);
    });
    for (const mesh of [tank, cap, legs]) mesh.count = towers.length;
    for (const mesh of [box, tank, cap, legs]) {
      group.add(mesh);
    }
    return group;
  }

  private sides(
    h: Float32Array,
    n: number,
    half: number,
    relief: number,
    min: number,
    thickness: number,
  ) {
    const bands = [
      [0, 0.06, 0],
      [0.06, 0.4, 1],
      [0.4, 0.75, 2],
      [0.75, 1, 3],
    ] as const;
    const colors = palette.soil.map((c) => new THREE.Color(c));
    // The slab's floor sits a little under the lowest point of its rim, not
    // under the lowest point anywhere, so a valley inside doesn't make every
    // side deep. The floor is never seen from above.
    let rim = Infinity;
    for (let k = 0; k < n; k++)
      rim = Math.min(rim, h[k], h[(n - 1) * n + k], h[k * n], h[k * n + n - 1]);
    const floor = (rim - min) * relief - thickness;
    const p: number[] = [],
      c: number[] = [],
      idx: number[] = [];
    const edges: ((i: number) => [number, number, number])[] = [
      (i) => [i, 0, 0],
      (i) => [n - 1, i, 1],
      (i) => [n - 1 - i, n - 1, 2],
      (i) => [0, n - 1 - i, 3],
    ];
    for (const edge of edges) {
      for (const [a, b, band] of bands) {
        const first = p.length / 3;
        for (let s = 0; s < n; s++) {
          const [i, j] = edge(s);
          const [x, z] = roundCorner(
            -half + (2 * half * i) / (n - 1),
            -half + (2 * half * j) / (n - 1),
            half,
            cornerRadius(half * 2),
          );
          const topY = (h[j * n + i] - min) * relief;
          const span = topY - floor;
          for (const frac of [a, b]) {
            p.push(x, topY - span * frac, z);
            const col = colors[band];
            c.push(col.r, col.g, col.b);
          }
        }
        for (let s = 0; s < n - 1; s++) {
          const v = first + s * 2;
          idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 1,
        side: THREE.DoubleSide,
      }),
    );
    const r = cornerRadius(half * 2),
      e = half - r;
    const outline = new THREE.Shape()
      .absarc(e, e, r, 0, Math.PI / 2)
      .absarc(-e, e, r, Math.PI / 2, Math.PI)
      .absarc(-e, -e, r, Math.PI, Math.PI * 1.5)
      .absarc(e, -e, r, Math.PI * 1.5, Math.PI * 2);
    const base = new THREE.Mesh(
      new THREE.ShapeGeometry(outline, 12).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: palette.base }),
    );
    base.position.y = floor;
    const group = new THREE.Group();
    group.add(mesh, base);
    return group;
  }

  private buildings(list: Building[], y: (x: number, z: number) => number) {
    if (!list.length) return undefined;
    const mesh = new BuildingMesh();
    for (const b of list.slice(0, MAX_BUILDINGS)) {
      let lo = Infinity;
      for (const [x, z] of b.ring) lo = Math.min(lo, y(x, z));
      mesh.add(b, lo);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(mesh.positions, 3),
    );
    g.setAttribute("normal", new THREE.Float32BufferAttribute(mesh.normals, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(mesh.colors, 3));
    const attr = (name: string, data: number[], n: number) =>
      g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
    attr("fuv", mesh.uvs, 2);
    attr("facadeA", mesh.facadeA, 4);
    attr("facadeB", mesh.facadeB, 4);
    attr("glassColor", mesh.glass, 3);
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.8,
    });
    material.customProgramCacheKey = () => "facade-v3";
    // Each building's facade is drawn here from its own numbers (window size,
    // shape, mullions, sills, bands, pillars, glass tint), one cell per bay
    // and floor, so no two buildings share a pattern.
    material.onBeforeCompile = (shader) => {
      shader.uniforms.glow = this.glow;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
attribute vec2 fuv;
attribute vec4 facadeA, facadeB;
attribute vec3 glassColor;
varying vec2 vFuv;
varying vec4 vFacA, vFacB;
varying vec3 vGlass;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
vFuv = fuv; vFacA = facadeA; vFacB = facadeB; vGlass = glassColor;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
varying vec2 vFuv;
varying vec4 vFacA, vFacB;
varying vec3 vGlass;
uniform float glow;
float boxMask(vec2 c, vec2 lo, vec2 hi, vec2 aa) {
  vec2 d = min(c - lo, hi - c) / max(aa, vec2(1e-4));
  return clamp(min(d.x, d.y) + 0.5, 0.0, 1.0);
}`,
        )
        .replace(
          "#include <color_fragment>",
          /* glsl */ `#include <color_fragment>
  float glassAmt = 0.0;
  vec3 roomLight = vec3(0.0);
  if (vFacA.x > 0.01) {
    vec3 wallC = diffuseColor.rgb;
    vec2 cellId = floor(vFuv);
    vec2 c = fract(vFuv);
    vec2 aa = fwidth(vFuv);
    float w = vFacA.x, h = vFacA.y, y0 = vFacA.z;
    float x0 = 0.5 - w * 0.5, x1 = 0.5 + w * 0.5, y1 = y0 + h;
    // Window shape: a rectangle, or a round-headed arch.
    float win = boxMask(c, vec2(x0, y0), vec2(x1, y1), aa);
    if (vFacA.w > 0.5) {
      float ry = min(h * 0.35, w * 0.5);
      float yc = y1 - ry;
      vec2 e = vec2((c.x - 0.5) / (w * 0.5), (c.y - yc) / ry);
      float arch = clamp((1.0 - length(e)) * ry / max(aa.y, 1e-4) + 0.5, 0.0, 1.0);
      win = c.y > yc ? min(win, arch) : win;
    }
    float frame = boxMask(c, vec2(x0 - 0.035, y0 - 0.03), vec2(x1 + 0.035, y1 + 0.03), aa);
    // Mullions split the window into panes; tall windows get a transom.
    float panes = vFacB.x + 1.0;
    float px = (c.x - x0) / w * panes;
    float dm = min(fract(px), 1.0 - fract(px)) * w / panes;
    float mull = vFacB.x > 0.5 ? 1.0 - smoothstep(0.012, 0.012 + aa.x, dm) : 0.0;
    float ty = abs(c.y - (y0 + h * 0.72));
    mull = max(mull, h > 0.5 ? 1.0 - smoothstep(0.012, 0.012 + aa.y, ty) : 0.0);
    // Glass: tinted per building, lighter toward the top like a sky
    // reflection, each window a touch different.
    float rnd = fract(sin(dot(cellId, vec2(12.9898, 78.233))) * 43758.5453);
    float g = clamp((c.y - y0) / max(h, 1e-3), 0.0, 1.0);
    vec3 glass = mix(vGlass * 0.4, min(vGlass * 1.4 + 0.1, vec3(1.0)), smoothstep(0.15, 0.95, g));
    glass *= 0.85 + 0.3 * rnd;
    float streak = smoothstep(0.05, 0.0, abs(fract((c.x - x0) / w + g * 0.6) - 0.5) - 0.12);
    glass += 0.06 * streak;
    vec3 col = wallC;
    // Pilasters at the bay edges, a band at each floor line, a sill under each window.
    float edge = 0.5 - abs(c.x - 0.5);
    col = mix(col, wallC * 1.12, vFacB.w * (1.0 - smoothstep(0.06, 0.06 + aa.x, edge)));
    col = mix(col, wallC * 0.82, vFacB.z * (1.0 - smoothstep(0.05, 0.05 + aa.y, c.y)));
    float sill = boxMask(c, vec2(x0 - 0.05, y0 - 0.06), vec2(x1 + 0.05, y0 - 0.01), aa);
    col = mix(col, min(wallC * 1.25 + 0.05, vec3(1.0)), sill * vFacB.y);
    col = mix(col, wallC * 0.7, frame * (1.0 - win));
    vec3 pane = mix(glass, wallC * 0.75, mull);
    col = mix(col, pane, win);
    // Far away the pattern shrinks below a pixel: fade to its average.
    float far = smoothstep(0.45, 0.9, max(aa.x, aa.y));
    vec3 avg = mix(wallC * 0.95, vGlass, w * h * 0.75);
    diffuseColor.rgb = mix(col, avg, far);
    glassAmt = win * (1.0 - mull) * (1.0 - far);
    // After dark some rooms are lit: warm or cool, each window its own.
    float on = step(0.55, fract(rnd * 7.31)) * glow;
    vec3 lamp = mix(vec3(1.0, 0.72, 0.38), vec3(0.85, 0.9, 1.0), step(0.8, fract(rnd * 3.7)));
    roomLight = lamp * on * win * (1.0 - mull) * mix(1.0, 0.45, far) * (0.7 + 0.6 * rnd);
  }`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
  totalEmissiveRadiance += roomLight * 1.6;`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.2, glassAmt);`,
        );
    };
    const result = new THREE.Mesh(g, material);
    return result;
  }

  private trees(
    data: Uint8ClampedArray,
    mask: CanvasRenderingContext2D,
    features: NonNullable<SceneData["features"]>,
    f: SceneData["frame"],
    y: (x: number, z: number) => number,
  ) {
    const half = f.size / 2;
    const spots: { p: Point; conifer: boolean }[] = [];
    for (const p of features.trees)
      if (Math.abs(p[0]) < half && Math.abs(p[1]) < half)
        spots.push({ p, conifer: false });
    // Larger cutouts get bigger, sparser trees so they still read as trees.
    const grow = Math.max(1, f.size / 1200);
    // Street trees line the sidewalks of smaller streets.
    for (const r of features.roads) {
      if (
        r.kind !== "road" ||
        r.width > 9 ||
        r.tunnel ||
        spots.length > MAX_TREES / 2
      )
        continue;
      const gap = 17 * grow,
        off = r.width / 2 + 3.2;
      let carry = gap / 2,
        side = 1;
      for (let i = 1; i < r.line.length; i++) {
        const [ax, az] = r.line[i - 1],
          [bx, bz] = r.line[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (!len) continue;
        const ux = (bx - ax) / len,
          uz = (bz - az) / len;
        for (let d = carry; d < len; d += gap) {
          side = -side;
          const p: Point = [
            ax + ux * d - uz * off * side,
            az + uz * d + ux * off * side,
          ];
          if (
            Math.abs(p[0]) < half &&
            Math.abs(p[1]) < half &&
            !blocked(mask, data, f, p)
          )
            spots.push({ p, conifer: false });
        }
        carry = (carry - len) % gap;
        if (carry < 0) carry += gap;
      }
    }
    const spacing = {
      forest: 11,
      park: 26,
      grass: 60,
      residential: 38,
    } as Record<string, number>;
    for (const a of features.areas) {
      const step = spacing[a.kind] * grow;
      if (!step) continue;
      let x0 = Infinity,
        x1 = -Infinity,
        z0 = Infinity,
        z1 = -Infinity;
      for (const [x, z] of a.ring) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      for (let x = Math.ceil(x0 / step) * step; x < x1; x += step)
        for (let z = Math.ceil(z0 / step) * step; z < z1; z += step) {
          const r = hash(x, z);
          if (a.kind !== "forest" && r < 0.35) continue;
          const p: Point = [
            x + (hash(z, x) - 0.5) * step,
            z + (r - 0.5) * step,
          ];
          if (!pointInRing(p, a.ring) || blocked(mask, data, f, p)) continue;
          spots.push({
            p,
            conifer: a.kind === "forest" && hash(p[0], 3) < 0.45,
          });
          if (spots.length >= MAX_TREES) break;
        }
    }
    // Satellite tree cover fills in canopy the map doesn't list: back
    // gardens, wooded lots, street trees over sidewalks.
    const cover = features.cover;
    if (cover) {
      const step = 13 * grow;
      for (let x = -half + step / 2; x < half; x += step)
        for (let z = -half + step / 2; z < half; z += step) {
          if (spots.length >= MAX_TREES) break;
          const r = hash(x * 1.3, z * 0.7);
          const p: Point = [
            x + (hash(z, x * 2) - 0.5) * step * 0.8,
            z + (r - 0.5) * step * 0.8,
          ];
          if (coverAt(cover, f, p[0], p[1]) !== 10 || r < 0.25) continue;
          if (blocked(mask, data, f, p)) continue;
          spots.push({ p, conifer: hash(p[0], 3) < 0.2 });
        }
    }
    const group = new THREE.Group();
    const list = spots.slice(0, MAX_TREES);
    this.counts.trees = list.length;
    const leafy = list.filter((s) => !s.conifer),
      pines = list.filter((s) => s.conifer);
    const mat = new THREE.MeshStandardMaterial({
      roughness: 0.9,
      flatShading: true,
    });
    // Crowns sway in the wind: gusts roll across the square, so neighbours
    // move together and the canopy ripples rather than shaking at random.
    const sway = this.sway;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.swayTime = sway.time;
      shader.uniforms.swayWind = sway.wind;
      shader.uniforms.swayDir = sway.dir;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform float swayTime;\nuniform float swayWind;\nuniform vec2 swayDir;",
        )
        .replace(
          "#include <project_vertex>",
          `vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  vec3 ip = instanceMatrix[3].xyz;
  float lift = max(0.0, mvPosition.y - ip.y + length(instanceMatrix[1].xyz) * 0.6);
  float ph = dot(ip.xz, swayDir) * 0.035 + ip.x * 0.011 - ip.z * 0.017;
  float g = sin(swayTime * 0.9 - ph) * 0.7 + sin(swayTime * 2.3 + ph * 2.1) * 0.25 + sin(swayTime * 5.1 + ph * 4.0) * 0.08;
  mvPosition.xz += swayDir * (0.4 + g) * lift * 0.03 * swayWind;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,
        );
    };
    const trunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.3, 0.45, 1, 5).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({ color: palette.trunk, roughness: 1 }),
      list.length,
    );
    const crowns = new THREE.InstancedMesh(
      leafyCrown(),
      mat,
      Math.max(1, leafy.length),
    );
    const cones = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0),
      mat,
      Math.max(1, pines.length),
    );
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      s = new THREE.Vector3(),
      v = new THREE.Vector3(),
      color = new THREE.Color();
    let ti = 0;
    const place = (
      items: typeof list,
      mesh: THREE.InstancedMesh,
      conifer: boolean,
    ) => {
      items.forEach(({ p: [x, z] }, i) => {
        const r = hash(x * 3, z * 5);
        const ground = y(x, z);
        const height = (7 + r * 7) * PROP_SCALE * grow;
        const trunkH = height * (conifer ? 0.18 : 0.38);
        q.setFromAxisAngle(v.set(0, 1, 0), r * 6.28);
        m.compose(v.set(x, ground, z), q, s.set(grow, trunkH, grow));
        trunks.setMatrixAt(ti++, m);
        const crown = (conifer ? 2.4 + r * 1.2 : 3 + r * 1.8) * grow;
        if (conifer)
          m.compose(
            v.set(x, ground + trunkH, z),
            q,
            s.set(crown, height - trunkH, crown),
          );
        else
          m.compose(
            v.set(x, ground + trunkH + crown * 0.7, z),
            q,
            s.set(crown, crown * 1.1, crown),
          );
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, color.set(pick(palette.canopy, hash(z, r))));
      });
      mesh.count = items.length;
    };
    place(leafy, crowns, false);
    place(pines, cones, true);
    trunks.count = ti;
    for (const mesh of [trunks, crowns, cones]) {
      group.add(mesh);
    }
    return group;
  }

  /**
   * The route keeps a steady width on screen: zoomed in, each tube vertex is
   * pulled in along its normal toward the centre line, so the line stays a
   * line instead of a fat pipe across the streets.
   */
  private routeMaterial(edge = false) {
    // Matte clay; the dark rim is a
    // slightly fatter inside-out copy, so it shows as an outline around it.
    const m = edge
      ? new THREE.MeshBasicMaterial({
          color: palette.routeEdge,
          side: THREE.BackSide,
        })
      : new THREE.MeshStandardMaterial({
          color: palette.route,
          emissive: palette.route,
          emissiveIntensity: 0.35,
          roughness: 0.62,
        });
    // Drawn over everything, so buildings never hide the run (David, Dec 1).
    m.depthTest = false;
    m.depthWrite = false;
    // In the see-through pass (still fully opaque), so it draws after the
    // water and other see-through layers too, not under them.
    m.transparent = true;
    // Thinner also sits lower, keeping the same small gap above the street.
    const shrink = (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.routeShrink = this.routeShrink;
      shader.uniforms.routeEdge = edge ? this.routeEdge : { value: 0 };
      shader.uniforms.routeLift = this.routeLift;
      shader.vertexShader = shader.vertexShader
        .replace(
          "void main() {",
          "uniform float routeShrink, routeEdge, routeLift;\nvoid main() {",
        )
        .replace(
          "#include <begin_vertex>",
          "vec3 transformed = position - normal * (routeShrink - routeEdge);\ntransformed.y += routeLift - routeShrink * 1.4;",
        );
    };
    m.onBeforeCompile = shrink;
    m.customProgramCacheKey = () => (edge ? "route-edge" : "route");
    return m;
  }

  /**
   * The route's shadow: a soft dark ribbon on the ground under the tube,
   * nudged away from the sun. Faked, so the scene still needs no shadow map.
   */
  private routeShadowMesh(
    curve: THREE.Curve<THREE.Vector3>,
    segments: number,
    radius: number,
  ) {
    const sun = this.sun.position.clone().normalize();
    // How far the shadow of the tube's centre falls from the point below it.
    const lift = radius * 1.4;
    // Pushed out a little further than true, so it reads at the overview zoom.
    const k = (lift * 3.5) / Math.max(0.25, sun.y);
    const shift = new THREE.Vector3(-sun.x * k, 0, -sun.z * k);
    const n = segments + 1;
    const pos = new Float32Array(n * 2 * 3),
      across = new Float32Array(n * 2 * 3),
      side = new Float32Array(n * 2);
    const p = new THREE.Vector3(),
      t = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      curve.getPointAt(i / segments, p);
      curve.getTangentAt(i / segments, t);
      const len = Math.hypot(t.x, t.z) || 1;
      const ax = -t.z / len,
        az = t.x / len;
      for (let s = 0; s < 2; s++) {
        const j = i * 2 + s,
          sgn = s ? 1 : -1;
        pos[j * 3] = p.x + shift.x;
        // Level with the tube's underside, which rests on the street.
        pos[j * 3 + 1] = p.y - radius * 0.95;
        pos[j * 3 + 2] = p.z + shift.z;
        across[j * 3] = ax * sgn;
        across[j * 3 + 2] = az * sgn;
        side[j] = sgn;
      }
    }
    const index: number[] = [];
    // Six indices per segment, matching the tube's pace while it draws.
    for (let i = 0; i < segments; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("across", new THREE.BufferAttribute(across, 3));
    g.setAttribute("side", new THREE.BufferAttribute(side, 1));
    g.setIndex(index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    const m = new THREE.MeshBasicMaterial({
      color: 0x1a1020,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const half = radius * 2.3;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.routeShrink = this.routeShrink;
      shader.uniforms.shadowHalf = { value: half };
      shader.uniforms.shadowRadius = { value: radius };
      shader.vertexShader = shader.vertexShader
        .replace(
          "void main() {",
          `uniform float routeShrink, shadowHalf, shadowRadius;
attribute vec3 across;
attribute float side;
varying float vSide;
void main() {
  vSide = side;`,
        )
        .replace(
          "#include <begin_vertex>",
          "vec3 transformed = position + across * shadowHalf * (1.0 - routeShrink / shadowRadius);\ntransformed.y -= routeShrink * 0.4;",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "varying float vSide;\nvoid main() {")
        .replace(
          "#include <opaque_fragment>",
          "diffuseColor.a *= 1.0 - smoothstep(0.35, 1.0, abs(vSide));\n#include <opaque_fragment>",
        );
    };
    m.customProgramCacheKey = () => "route-shadow";
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    // After the ground's see-through layers, or they paint over it.
    mesh.renderOrder = 9;
    return mesh;
  }

  private routeMeshes(
    route: Point[],
    size: number,
    y: (x: number, z: number) => number,
  ) {
    if (route.length < 2) return;
    const radius = size * 0.0036;
    // Resample evenly so the tube bends smoothly and draws at a steady pace.
    const step = size / 700;
    const pts: THREE.Vector3[] = [];
    let walked = 0,
      next = 0;
    for (let i = 1; i < route.length; i++) {
      const [ax, az] = route[i - 1],
        [bx, bz] = route[i];
      const len = Math.hypot(bx - ax, bz - az);
      while (len > 0 && next <= walked + len) {
        const k = (next - walked) / len;
        const x = ax + (bx - ax) * k,
          z = az + (bz - az) * k;
        pts.push(new THREE.Vector3(x, y(x, z) + radius * 1.4, z));
        next += step;
      }
      walked += len;
    }
    const [lx, lz] = route[route.length - 1];
    const end = new THREE.Vector3(lx, y(lx, lz) + radius * 1.4, lz);
    // A zero-length final step would break the curve's arc-length table.
    if (!pts.length || pts[pts.length - 1].distanceTo(end) > step * 0.3)
      pts.push(end);
    if (pts.length < 2) return;
    // The line and ball trace the run on the ground; once it's drawn, the
    // line rises to run along the top of the light wall (David, Dec 1).
    const wallHeight = size * 0.1875;
    this.wallHeight = wallHeight;
    this.drawnAt = undefined;
    const ground = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    this.curve = ground;
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(
        this.curve,
        Math.min(6000, pts.length * 2),
        radius,
        8,
        false,
      ),
      this.routeMaterial(),
    );
    tube.renderOrder = 11;
    // A dark rim on the same tube, drawn just before it.
    const rim = new THREE.Mesh(tube.geometry, this.routeMaterial(true));
    rim.renderOrder = 10;
    tube.add(rim);
    // Its shadow marks where the run went on the ground, along the wall's foot.
    this.routeShadow = this.routeShadowMesh(
      ground,
      tube.geometry.parameters.tubularSegments,
      radius,
    );
    tube.add(this.routeShadow);
    this.routeRadius = radius;
    this.tube = tube;
    this.runner = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 2.4, 20, 14),
      new THREE.MeshStandardMaterial({
        color: palette.runner,
        emissive: palette.route,
        emissiveIntensity: 0.25,
        depthTest: false,
        transparent: true,
      }),
    );
    this.runner.renderOrder = 12;
    const pin = (p: THREE.Vector3, color: string) => {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.35, radius * 0.35, radius * 9, 6),
        new THREE.MeshStandardMaterial({ color: palette.finish }),
      );
      pole.position.y = radius * 4.5;
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(radius * 4, radius * 2.6, radius * 0.4),
        new THREE.MeshStandardMaterial({ color }),
      );
      flag.position.set(radius * 2, radius * 7.6, 0);
      g.add(pole, flag);
      g.position.copy(p);
      return g;
    };
    const first = pts[0],
      last = pts[pts.length - 1];
    // A wall of light rising from the route.
    this.wall = new LightWall(
      ground,
      Math.min(4000, pts.length),
      // Tall (2.5× the Nov 30 height, David Dec 1), so the route stands out over the city.
      wallHeight,
      palette.route,
      radius,
    );
    this.pins = [pin(first, palette.start)];
    if (first.distanceTo(last) > size * 0.03)
      this.pins.push(pin(last, palette.finish));
    this.root.add(tube, this.wall.mesh, this.runner, ...this.pins);
  }

  /** Arrow keys held down, for sliding the view across the city on desktop. */
  private keys = new Set<string>();
  private keyAt = 0;

  private onKey = (e: KeyboardEvent) => {
    if (!ARROWS.has(e.key)) return;
    if (e.type === "keyup") return void this.keys.delete(e.key);
    const el = e.target as HTMLElement | null;
    if (
      !this.shown ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      el?.closest?.("input, textarea, select, [contenteditable='true']")
    )
      return;
    e.preventDefault();
    // A key skips the opening shot, like a tap does.
    if (this.intro) this.endIntro();
    if (!this.keys.size) this.keyAt = performance.now();
    this.keys.add(e.key);
    this.dirty = true;
  };

  private dropKeys = () => this.keys.clear();

  /** Ground height (world units) under a world x, z; set by build. */
  private groundAt?: (x: number, z: number) => number;

  /** Raises the usual view and the current one so they aim at height h. */
  private setPivotHeight(h: number) {
    const c = this.controls;
    const dy = h - c.target0.y;
    if (!dy) return;
    c.target0.y += dy;
    c.position0.y += dy;
    c.target.y += dy;
    this.camera.position.y += dy;
    this.dirty = true;
  }

  /**
   * Keeps the spin point on the ground at the middle of the view, so after
   * zooming into one corner a drag turns around that corner. The point
   * slides along the line of sight, which an orthographic view can't see,
   * so nothing on screen moves.
   */
  private recenter() {
    if (!this.groundAt) return;
    const c = this.controls;
    const dir = c.target.clone().sub(this.camera.position).normalize();
    if (dir.y > -0.05) return;
    const p = c.target.clone();
    for (let k = 0; k < 3; k++)
      p.addScaledVector(dir, (this.groundAt(p.x, p.z) - p.y) / dir.y);
    const move = p.sub(c.target);
    if (move.lengthSq() < 1e-8) return;
    c.target.add(move);
    this.camera.position.add(move);
  }

  /**
   * Slides the camera and its target together across the ground: left and
   * right along the screen, up and down into and out of the scene. Speed
   * follows the zoom, so a press crosses about half the view per second.
   */
  private keyPan(now: number) {
    const dt = Math.min(0.1, (now - this.keyAt) / 1000);
    this.keyAt = now;
    if (!this.keys.size || dt <= 0) return;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(
      this.camera.quaternion,
    );
    right.y = 0;
    right.normalize();
    const ahead = new THREE.Vector3(-right.z, 0, right.x);
    const move = new THREE.Vector3();
    if (this.keys.has("ArrowLeft")) move.sub(right);
    if (this.keys.has("ArrowRight")) move.add(right);
    if (this.keys.has("ArrowUp")) move.sub(ahead);
    if (this.keys.has("ArrowDown")) move.add(ahead);
    if (!move.lengthSq()) return;
    const view = (this.camera.right - this.camera.left) / this.camera.zoom;
    move.normalize().multiplyScalar(view * 0.5 * dt);
    // Keep the centre of the view over the diorama.
    const t = this.controls.target;
    const lim = WORLD * 0.55;
    const nx = THREE.MathUtils.clamp(t.x + move.x, -lim, lim),
      nz = THREE.MathUtils.clamp(t.z + move.z, -lim, lim);
    move.set(nx - t.x, 0, nz - t.z);
    t.add(move);
    this.camera.position.add(move);
    this.dirty = true;
  }

  /** Off screen the diorama stops drawing, leaving the GPU to the globe. */
  private shown = true;
  set active(v: boolean) {
    this.shown = v;
    this.dirty = true;
  }

  private loop = () => {
    this.frame = requestAnimationFrame(this.loop);
    // One clock for everything (the opening shot starts from performance.now).
    const now = performance.now();
    if (!this.shown && !this.film) return;
    if (this.intro) this.introShot(now);
    if (this.film) this.onBeforeFrame?.(now);
    else {
      this.keyPan(now);
      this.controls.update();
      this.recenter();
    }
    this.google?.update();
    if (this.water && !this.reduced) {
      this.water.update(now);
      this.dirty = true;
    }
    if (this.traffic && !this.reduced) {
      this.traffic.update(now);
      this.dirty = true;
    }
    if (this.life && !this.reduced) {
      this.life.update(now);
      this.dirty = true;
    }
    this.sway.time.value = now / 1000;
    if (this.treesGroup?.visible && !this.reduced) this.dirty = true;
    if (this.weather?.active && !this.reduced) {
      this.weather.update(now);
      this.dirty = true;
    }
    const animating =
      !!this.film || (this.opts.animate && !this.reduced && !!this.tube);
    if (this.tube && this.curve && this.runner) {
      const total = this.tube.geometry.index!.count;
      let t = 1;
      // rAF timestamps can trail performance.now(), so clamp below zero too.
      if (this.film) t = this.film.progress;
      else if (animating)
        t = (Math.max(0, now - this.start) % (DRAW_MS + HOLD_MS)) / DRAW_MS;
      const eased = Math.min(1, Math.max(0, t));
      const per = this.tube.geometry.parameters.radialSegments * 6;
      const drawn = Math.ceil((total / per) * eased);
      this.tube.geometry.setDrawRange(0, drawn * per);
      this.routeShadow?.geometry.setDrawRange(0, drawn * 6);
      // While the opening shot follows the ball, line and ball trace the run
      // on the ground. Once that's drawn they ease up to the top of the wall
      // over a second, and every later redraw happens up there (David, Dec 1).
      // The opening shot keeps it down until the shot is over, pull-back
      // included, so the line is seen at the foot of the wall first.
      if (this.intro || (this.film && eased < 1)) this.drawnAt = undefined;
      else this.drawnAt ??= now;
      const rise =
        this.drawnAt === undefined
          ? 0
          : Math.min(1, (now - this.drawnAt) / RISE_MS);
      this.routeLift.value =
        this.wallHeight *
        (rise < 0.5 ? 4 * rise ** 3 : 1 - (-2 * rise + 2) ** 3 / 2);
      if (rise < 1) this.dirty = true;
      this.runner.position.copy(this.curve.getPointAt(Math.min(1, eased)));
      this.runner.position.y += this.routeLift.value;
      if (this.wall) {
        this.wall.update(now, eased);
        if (!this.reduced) this.dirty = true;
      }
      this.runner.visible = animating;
      // Full width at the overview zoom, thinning as you zoom in.
      const f = Math.min(
        1,
        Math.max(0.25, Math.pow(1.2 / this.camera.zoom, 0.75)),
      );
      this.routeShrink.value = this.routeRadius * (1 - f);
      this.routeEdge.value = this.routeRadius * 0.45 * f;
      // In the reel the ball stays easy to follow.
      this.runner.scale.setScalar(
        this.intro && (this.intro.pull ?? 0) < 0.5
          ? 0.3 // seen up close from the drone
          : this.film
            ? Math.max(f, 0.55)
            : f,
      );
      if (this.film) this.runner.visible = this.film.progress < 1;
      // Close up, the wall of light and the flags would curtain the streets.
      // They come back as the opening shot pulls out.
      const back =
        !this.film || !!this.film.wall || (this.intro?.pull ?? 0) > 0.55;
      if (this.wall) this.wall.mesh.visible = back;
      for (const p of this.pins) p.visible = back;
    }
    if (
      !animating &&
      !this.controls.autoRotate &&
      !this.dirty &&
      !this.controls.enableDamping
    )
      return;
    this.dirty = false;
    // The mirror camera is orthographic: during the drone shot the water
    // keeps its last reflection.
    if (this.renderPass.camera === this.camera)
      this.water?.reflect(this.renderer, this.scene, this.camera);
    this.composer.render();
    this.onFrame?.();
  };

  /** The canvas the diorama is drawn on. */
  get domElement() {
    return this.renderer.domElement;
  }

  /**
   * Opens a freshly shown run: the camera rides just behind the ball as the
   * route draws, then eases back to the usual overview. Any touch, click or
   * scroll on the diorama skips straight to the overview.
   */
  playIntro() {
    if (this.reduced || !this.curve) return;
    this.startFilm();
    this.intro = { t0: performance.now() };
    const skip = () => this.endIntro();
    const el = this.renderer.domElement;
    for (const e of ["pointerdown", "wheel"] as const)
      el.addEventListener(e, skip, { once: true, passive: true });
  }

  private endIntro() {
    if (!this.intro) return;
    this.intro = undefined;
    this.renderPass.camera = this.camera;
    this.stopFilm();
    // The route is already drawn: hold it, then carry on the usual loop.
    this.start = performance.now() - DRAW_MS;
    this.onIntroEnd?.();
  }

  private introShot(now: number) {
    const intro = this.intro!;
    const curve = this.curve;
    if (!curve) return this.endIntro();
    const ease = (x: number) =>
      x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    const { chase: CHASE, pull: PULL } = this.introTiming;
    const k = Math.max(0, now - intro.t0) / CHASE;
    // Gentle start and finish, steady through the middle.
    const progress = Math.min(1, (k < 0.08 ? (k * k) / 0.16 : k - 0.04) / 0.96);
    const pull = ease(
      Math.min(1, Math.max(0, (now - intro.t0 - CHASE) / PULL)),
    );
    if (pull >= 1) return this.endIntro();
    intro.pull = pull;
    const p = Math.min(progress, 0.999);
    const u = this.root.scale.x; // world units per meter
    // Fly over the rooftops: higher where the city is tall.
    if (intro.fly === undefined) {
      const hs = (this.toy?.features?.buildings ?? [])
        .map((b) => b.wallTop)
        .sort((x, y) => x - y);
      const tall = hs.length ? hs[Math.floor(hs.length * 0.9)] : 0;
      intro.fly = Math.min(220, Math.max(55, tall * 1.15 + 20));
    }
    const fly = intro.fly;
    // A cinematic follow (David, Dec 1): the ball keeps to the exact route,
    // but the camera glides along a rounded-off copy of it, trails a
    // little, aims ahead and turns slowly, so sharp corners don't whip it.
    if (!intro.path) intro.path = this.smoothPath(curve, fly * 1.2 * u);
    const path = intro.path;
    const along = (t: number) => {
      const f = Math.min(1, Math.max(0, t)) * (path.length - 1);
      const i = Math.min(path.length - 2, Math.floor(f));
      return path[i].clone().lerp(path[i + 1], f - i);
    };
    const dt = Math.min(0.1, Math.max(0, (now - (intro.last ?? now)) / 1000));
    intro.last = now;
    const goal = along(p);
    if (!intro.at) intro.at = goal.clone();
    else intro.at.lerp(goal, 1 - Math.exp(-dt / 0.2));
    // Head toward a point well down the rounded path, so the turn starts
    // before the corner arrives.
    const span = path[0].distanceTo(path[path.length - 1]) || 1;
    let len = 0;
    for (let i = 1; i < path.length; i++)
      len += path[i].distanceTo(path[i - 1]);
    const lead = along(p + (fly * 2.5 * u) / Math.max(len, span));
    const dx = lead.x - intro.at.x,
      dz = lead.z - intro.at.z;
    if (dx * dx + dz * dz > 1e-6) {
      // The camera sits opposite the way the ball is heading.
      const want = Math.atan2(-dx, -dz);
      if (intro.az === undefined) intro.az = want;
      else {
        const d = Math.atan2(
          Math.sin(want - intro.az),
          Math.cos(want - intro.az),
        );
        // Ease toward the new heading, never faster than ~70° a second.
        const max = THREE.MathUtils.degToRad(70) * dt;
        intro.az += THREE.MathUtils.clamp(
          d * (1 - Math.exp(-dt / 0.35)),
          -max,
          max,
        );
      }
    }
    const c = this.controls;
    const home = Math.atan2(
      c.position0.x - c.target0.x,
      c.position0.z - c.target0.z,
    );
    const chase = intro.az ?? home;
    const turn = Math.atan2(Math.sin(home - chase), Math.cos(home - chase));
    // The usual orthographic camera eases to the overview underneath ...
    this.filmShot(
      progress,
      pull,
      THREE.MathUtils.radToDeg(chase + turn * pull),
    );
    // ... while what we see is the drone: right behind and above the ball,
    // looking a little ahead along the route, so it feels like flying
    // through the city. As it pulls back it climbs out to the overview
    // corner and narrows its lens until it matches the flat view, then
    // hands over.
    // The ball runs the exact route; the camera keys off its smoothed,
    // trailing stand-in instead.
    const anchor = intro.at!;
    const az = chase + turn * pull;
    const behind = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
    const near = anchor
      .clone()
      // Close behind and above, so it feels like travelling with the ball
      // (David, Dec 2).
      .addScaledVector(behind, fly * 1.1 * u)
      .add(new THREE.Vector3(0, fly * 0.85 * u, 0));
    // Aim a little ahead of the real ball, so it always stays in shot,
    // eased so its small wiggles don't shake the view.
    const ball = curve
      .getPointAt(Math.min(1, Math.max(0, this.film?.progress ?? p)))
      .applyMatrix4(this.root.matrixWorld);
    const aim = ball.clone().addScaledVector(behind, -8 * u);
    if (!intro.look) intro.look = aim.clone();
    else intro.look.lerp(aim, 1 - Math.exp(-dt / 0.08));
    const ahead = intro.look.clone();
    // The overview, seen through a long lens from far away.
    const fovFar = 8;
    const ortho = this.camera;
    const halfH = (ortho.top - ortho.bottom) / 2 / c.zoom0;
    const dist = halfH / Math.tan(THREE.MathUtils.degToRad(fovFar / 2));
    const dir = c.position0.clone().sub(c.target0).normalize();
    const far = c.target0.clone().addScaledVector(dir, dist);
    // Ease the climb in log space of the distance so it feels even.
    const d0 = near.distanceTo(ahead),
      d1 = dist;
    const look = ahead.clone().lerp(c.target0, pull);
    const from = near.clone().lerp(far, pull);
    const want = Math.exp(
      THREE.MathUtils.lerp(Math.log(d0), Math.log(d1), pull),
    );
    from.sub(look).setLength(want).add(look);
    const cam = this.chaseCam;
    cam.position.copy(from);
    cam.up.set(0, 1, 0);
    cam.fov = THREE.MathUtils.lerp(55, fovFar, Math.pow(pull, 0.6));
    cam.near = Math.max(0.05, want * 0.02);
    cam.far = want + 400;
    cam.updateProjectionMatrix();
    // Then, if the ball drifts toward the edge of the frame, turn toward it
    // just enough to keep it inside the middle part of the picture.
    const inShot = (target: THREE.Vector3) => {
      cam.lookAt(target);
      cam.updateMatrixWorld();
      const q = ball.clone().project(cam);
      return q.z < 1 && Math.abs(q.x) < 0.2 && Math.abs(q.y) < 0.2;
    };
    if (!inShot(look)) {
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        if (inShot(look.clone().lerp(ball, mid))) hi = mid;
        else lo = mid;
      }
      cam.lookAt(look.clone().lerp(ball, hi));
    }
    this.renderPass.camera = cam;
  }

  /**
   * The route in world space, resampled evenly and blurred over about
   * `reach` world units, so its tight corners become wide sweeps.
   */
  private smoothPath(curve: THREE.Curve<THREE.Vector3>, reach: number) {
    const m = this.root.matrixWorld;
    const N = 240;
    const raw = Array.from({ length: N }, (_, i) =>
      curve.getPointAt(i / (N - 1)).applyMatrix4(m),
    );
    let len = 0;
    for (let i = 1; i < N; i++) len += raw[i].distanceTo(raw[i - 1]);
    const step = len / (N - 1) || 1;
    const sigma = Math.max(1, Math.min(N / 6, reach / 2 / step));
    const R = Math.ceil(sigma * 2.5);
    return raw.map((_, i) => {
      const sum = new THREE.Vector3();
      let w = 0;
      for (let j = i - R; j <= i + R; j++) {
        // Mirror past the ends, so the path still starts at the start.
        const k = j < 0 ? -j : j >= N ? 2 * (N - 1) - j : j;
        const g = Math.exp(-((j - i) ** 2) / (2 * sigma * sigma));
        sum.addScaledVector(raw[Math.min(N - 1, Math.max(0, k))], g);
        w += g;
      }
      return sum.divideScalar(w);
    });
  }

  /** Hands the camera and the route to the reel. */
  startFilm() {
    this.film = { progress: 0 };
    this.controls.enabled = false;
    this.controls.autoRotate = false;
    if (this.weather) this.weather.group.visible = false;
    this.dirty = true;
  }

  /** Gives the camera back to the viewer, at the usual view. */
  stopFilm() {
    this.film = undefined;
    this.controls.enabled = true;
    this.controls.reset();
    if (this.weather) this.weather.group.visible = true;
    this.setOptions(this.opts);
  }

  /**
   * One frame of the reel. `progress` moves the ball along the route (0–1);
   * `pull` goes from following the ball close up (0) to the whole diorama
   * (1); the camera sits at `azimuth` degrees around it (45 is the usual
   * corner view).
   */
  filmShot(progress: number, pull: number, azimuth: number) {
    if (!this.film) return;
    if (this.weather) this.weather.group.visible = false;
    this.film.progress = Math.min(1, Math.max(0, progress));
    const c = this.controls;
    const home = c.target0.clone();
    const target = home.clone();
    if (this.curve) {
      const p = this.curve
        .getPointAt(this.film.progress)
        .applyMatrix4(this.root.matrixWorld);
      target.copy(p).lerp(home, pull);
    }
    // Close up the camera dips lower for drama, then rises to the usual
    // corner height as it pulls back.
    const reach = c.position0.distanceTo(home);
    const usual = Math.acos((c.position0.y - home.y) / reach);
    const polar = THREE.MathUtils.lerp(usual + 0.3, usual, pull);
    const az = THREE.MathUtils.degToRad(azimuth);
    this.camera.position.set(
      target.x + reach * Math.sin(polar) * Math.sin(az),
      target.y + reach * Math.cos(polar),
      target.z + reach * Math.sin(polar) * Math.cos(az),
    );
    this.camera.lookAt(target);
    c.target.copy(target);
    // Zoom eases in log space so the pull-back feels even.
    const close = 5.5,
      far = c.zoom0;
    this.camera.zoom = Math.exp(
      THREE.MathUtils.lerp(Math.log(close), Math.log(far), pull),
    );
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  /**
   * A slow push in from the overview towards the busiest part of the
   * diorama (its tallest buildings, else the middle of the route), for the
   * demo video. `k` runs 0–1; `turn` adds degrees around the usual corner.
   */
  detailShot(k: number, depth: number, turn: number) {
    if (!this.film) this.startFilm();
    const film = this.film!;
    film.progress = 1;
    film.wall = true;
    const c = this.controls;
    const home = c.target0.clone();
    this.focus ??= this.busiest();
    const target = home.clone().lerp(this.focus, 0.75 * k);
    const reach = c.position0.distanceTo(home);
    const usual = Math.acos((c.position0.y - home.y) / reach);
    const homeAz = Math.atan2(c.position0.x - home.x, c.position0.z - home.z);
    const az = homeAz + THREE.MathUtils.degToRad(turn);
    // Dips a little lower as it closes in, for a more grounded view.
    const polar = usual + 0.12 * k;
    this.camera.position.set(
      target.x + reach * Math.sin(polar) * Math.sin(az),
      target.y + reach * Math.cos(polar),
      target.z + reach * Math.sin(polar) * Math.cos(az),
    );
    this.camera.lookAt(target);
    c.target.copy(target);
    this.camera.zoom = c.zoom0 * Math.exp(Math.log(depth) * k);
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  private focus?: THREE.Vector3;

  /** Where the most is going on, in world space. */
  private busiest() {
    const m = this.root.matrixWorld;
    let x = 0,
      z = 0,
      w = 0;
    for (const b of this.toy?.features?.buildings ?? []) {
      if (b.wallTop < 15) continue;
      let bx = 0,
        bz = 0;
      for (const [px, pz] of b.ring) {
        bx += px;
        bz += pz;
      }
      const bw = b.wallTop ** 2 * Math.abs(ringArea(b.ring));
      x += (bx / b.ring.length) * bw;
      z += (bz / b.ring.length) * bw;
      w += bw;
    }
    // Level with the usual target, so pushing in never tips the view.
    const level = (v: THREE.Vector3) => v.setY(this.controls.target0.y);
    if (w > 0) return level(new THREE.Vector3(x / w, 0, z / w).applyMatrix4(m));
    if (this.curve) return level(this.curve.getPointAt(0.5).applyMatrix4(m));
    return this.controls.target0.clone();
  }

  /**
   * The most striking corner to show the whole diorama from, in degrees:
   * tall buildings at the back so they rise as a skyline instead of hiding
   * the streets, water in the foreground, and the sun lighting the faces
   * we see from the side (three-quarter light).
   */
  bestAzimuth() {
    const features = this.toy?.features;
    if (!features) return 45;
    let hSum = 0;
    const tall: { x: number; z: number; w: number }[] = [];
    for (const b of features.buildings) {
      const h = b.wallTop;
      if (h < 12) continue;
      let x = 0,
        z = 0;
      for (const [px, pz] of b.ring) {
        x += px;
        z += pz;
      }
      const w = h * h * Math.abs(ringArea(b.ring));
      tall.push({ x: x / b.ring.length, z: z / b.ring.length, w });
      hSum += w;
    }
    let wSum = 0;
    const wet: { x: number; z: number; w: number }[] = [];
    for (const a of features.areas) {
      if (a.kind !== "water") continue;
      let x = 0,
        z = 0;
      for (const [px, pz] of a.ring) {
        x += px;
        z += pz;
      }
      const w = Math.abs(ringArea(a.ring));
      wet.push({ x: x / a.ring.length, z: z / a.ring.length, w });
      wSum += w;
    }
    const half = (this.frameSize || 1) / 2;
    const sun = new THREE.Vector2(this.sun.position.x, this.sun.position.z);
    if (sun.lengthSq() > 0) sun.normalize();
    let best = 45,
      top = -Infinity;
    for (let deg = 0; deg < 360; deg += 22.5) {
      const az = THREE.MathUtils.degToRad(deg);
      const dx = Math.sin(az),
        dz = Math.cos(az);
      // Distance from the camera side, -1 (front) to 1 (back).
      const depth = (x: number, z: number) => -(x * dx + z * dz) / half;
      let skyline = 0,
        water = 0;
      for (const t of tall) skyline += t.w * depth(t.x, t.z);
      for (const w of wet) water -= w.w * depth(w.x, w.z);
      const light = -Math.pow(sun.x * dx + sun.y * dz - 0.5, 2);
      const score =
        (hSum ? skyline / hSum : 0) +
        0.6 * (wSum ? water / wSum : 0) +
        0.5 * light;
      if (score > top) {
        top = score;
        best = deg;
      }
    }
    return best;
  }

  /** Bumped on every rebuild, so a model that loads late is dropped. */
  private landmarkGen = 0;

  private edges = edgePlanes(WORLD / 2);

  private addLandmarks(list: Placement[], y: (x: number, z: number) => number) {
    const gen = this.landmarkGen;
    for (const p of list) {
      // Stand it on the lowest ground under its footprint (the water, for a bridge).
      const probes = [...p.ring, [p.x, p.z] as const];
      const ground = Math.min(...probes.map(([x, z]) => y(x, z)));
      loadLandmark(p.landmark.id)
        .then((model) => {
          if (gen !== this.landmarkGen) return;
          const m = model.clone();
          // Cut off at the square's edges like the rest of the city.
          m.traverse((o) => {
            const mat = (o as THREE.Mesh).material as
              THREE.Material | undefined;
            if (mat) mat.clippingPlanes = this.edges;
          });
          m.position.set(p.x, ground, p.z);
          m.rotation.y = p.turn;
          m.userData.landmark = p.landmark.id;
          this.root.add(m);
          this.dirty = true;
        })
        .catch((e) =>
          console.warn(`Run Diorama: landmark ${p.landmark.id} failed`, e),
        );
    }
  }

  private clear() {
    this.landmarkGen++;
    this.google?.dispose();
    this.google = undefined;
    if (this.water) this.root.remove(this.water.mesh);
    this.lifeGen++;
    if (this.traffic) this.root.remove(this.traffic.mesh);
    this.trafficMaterial?.dispose();
    this.trafficMaterial = undefined;
    if (this.life) this.root.remove(this.life.group);
    this.life?.dispose();
    this.life = undefined;
    if (this.bridges) this.root.remove(this.bridges.group);
    this.bridges?.dispose();
    this.bridges = undefined;
    this.traffic?.dispose();
    this.traffic = undefined;
    this.water?.dispose();
    this.water = undefined;
    for (const child of [...this.root.children]) {
      this.root.remove(child);
      child.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material)
          ? mesh.material
          : mesh.material
            ? [mesh.material]
            : [];
        for (const mat of mats) {
          (mat as THREE.MeshStandardMaterial).map?.dispose();
          mat.dispose();
        }
      });
    }
    this.toy = undefined;
    this.buildingsMesh =
      this.rooftopGroup =
      this.treesGroup =
      this.tube =
      this.routeShadow =
      this.curve =
      this.runner =
      this.wall =
        undefined;
    this.dirty = true;
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.clear();
    this.weather?.dispose();
    this.controls.dispose();
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKey);
    window.removeEventListener("blur", this.dropKeys);
    this.composer.dispose();
    this.renderer.dispose();
    // Hand the GPU back now. Browsers keep a closed diorama's graphics
    // context alive until they get round to it, so opening several in a row
    // piled them up until the tab crashed (David, Dec 2).
    this.renderer.forceContextLoss();
    const w = window as unknown as { __diorama?: unknown };
    if (w.__diorama === this) w.__diorama = undefined;
  }
}

/**
 * A leafy crown as a cluster of lumps rather than one ball, so canopies read
 * as foliage. About a unit sphere overall; each instance is scaled and turned.
 */
function leafyCrown() {
  const lumps: [number, number, number, number][] = [
    [0, 0, 0, 0.78],
    [0.42, 0.12, 0.22, 0.58],
    [-0.4, 0.08, -0.26, 0.6],
    [0.06, 0.42, -0.12, 0.55],
    [-0.14, -0.16, 0.42, 0.52],
    [0.3, -0.12, -0.38, 0.48],
  ];
  const parts = lumps.map(([x, y, z, r], i) => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    // Nudge each vertex a little so no two lumps are perfect spheres.
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) {
      // Keyed by position, so the copies of a shared corner move together.
      const j =
        1 +
        (hash(
          Math.round(pos.getX(k) * 1000) + i * 7,
          Math.round(pos.getY(k) * 1000) * 3 + Math.round(pos.getZ(k) * 1000),
        ) -
          0.5) *
          0.22;
      pos.setXYZ(k, pos.getX(k) * j, pos.getY(k) * j, pos.getZ(k) * j);
    }
    return g.translate(x, y, z);
  });
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  g.computeVertexNormals();
  return g;
}

/** Full sharpness on computers; phones stop at 1.5×, where their pixels are too small to tell. */
function pixelRatio() {
  return Math.min(lowMemory ? 1.5 : 2, window.devicePixelRatio);
}
