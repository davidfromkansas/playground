import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { CAPTURE_H, CAPTURE_W, M, room, site } from "./data";
import { ATLAS } from "./fluid-sim";
import { buildLamps, WALL_H, WALL_W } from "./lamps";
import { buildRoom } from "./room";
import { buildSkyline } from "./skyline";
import { buildSkyDome } from "./sky-dome";
import { buildPrecipitation } from "./precipitation";
import { sceneDirection } from "./sun";
import type { Conditions, Frame, Settings } from "./types";

const FOV = 35;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The whole lobby: SPC's room at 650 Broadway with the lamp wall in the
 * middle, Manhattan outside, and the sky and weather of right now.
 */
export class WallScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 200000);
  /** Fixed camera that takes the photos, like the one in the lobby. */
  private lobbyCam = new THREE.PerspectiveCamera(FOV, CAPTURE_W / CAPTURE_H, 0.1, 200000);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private captureHdr = new THREE.WebGLRenderTarget(CAPTURE_W, CAPTURE_H, { type: THREE.HalfFloatType });
  private captureLdr = new THREE.WebGLRenderTarget(CAPTURE_W, CAPTURE_H);
  private captureOut = new OutputPass();
  private controls: OrbitControls;
  private worker: Worker;
  private volume: THREE.Data3DTexture;
  private lamps: ReturnType<typeof buildLamps>;
  private room = buildRoom();
  private skyline = buildSkyline();
  private skyDome = buildSkyDome();
  private precip = buildPrecipitation();
  private sun = new THREE.DirectionalLight(0xffffff, 1);
  private hemi = new THREE.HemisphereLight(0xbfd4ff, 0x5a5650, 1);
  private officeLight = new THREE.AmbientLight(0xfff1e0, 0.35);
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envKey = "";
  private disposables: { dispose(): void }[] = [];
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private conditions: Conditions | null = null;
  private frameId = 0;
  private time = 0;
  private last = 0;
  private flash = 0;
  private reduced: boolean;
  private lastStir = new THREE.Vector2(NaN, NaN);
  private hasVolume = false;
  onFirstFrame?: () => void;

  constructor(
    private canvas: HTMLCanvasElement,
    settings: Settings,
    seed: number,
  ) {
    this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    this.volume = new THREE.Data3DTexture(
      new Uint8Array(ATLAS.size),
      ATLAS.width,
      ATLAS.height,
      ATLAS.depth,
    );
    this.volume.format = THREE.RedFormat;
    this.volume.type = THREE.UnsignedByteType;
    this.volume.minFilter = this.volume.magFilter = THREE.LinearFilter;
    this.volume.unpackAlignment = 1;
    this.volume.needsUpdate = true;
    this.lamps = buildLamps(this.volume, seed);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -32;
    sc.right = sc.top = 32;
    sc.near = 1;
    sc.far = 200;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.06;

    this.scene.add(
      this.skyDome.group,
      this.skyline.group,
      this.room.group,
      this.lamps.group,
      this.precip.group,
      this.sun,
      this.sun.target,
      this.hemi,
      this.officeLight,
    );
    this.disposables.push(
      ...this.lamps.disposables,
      ...this.room.disposables,
      ...this.skyline.disposables,
      ...this.skyDome.disposables,
      ...this.precip.disposables,
      this.volume,
      this.captureHdr,
      this.captureLdr,
      this.pmrem,
    );

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 384), 0.5, 0.55, 1.1);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    const fit = this.fitDistance(4 / 3);
    this.lobbyCam.position.set(0, 0.2, fit);
    this.lobbyCam.lookAt(0, 0, 0);
    this.camera.position.set(5.5, 1.2, room.half - 3);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = !this.reduced;
    this.controls.minPolarAngle = 0.95;
    this.controls.maxPolarAngle = 1.92;
    this.controls.minDistance = 3.5;
    this.controls.maxDistance = room.half - 2.5;
    this.controls.addEventListener("change", () => this.requestRender());

    this.worker = new Worker(new URL("./fluid.worker.ts", import.meta.url), {
      type: "module",
    });
    this.worker.onmessage = (e: MessageEvent<{ type: string; data: Uint8Array }>) => {
      if (e.data.type !== "volume") return;
      this.volume.image.data = e.data.data;
      this.volume.needsUpdate = true;
      if (!this.hasVolume) {
        this.hasVolume = true;
        this.onFirstFrame?.();
      }
      this.requestRender();
    };
    this.worker.postMessage({
      type: "init",
      seed,
      heat: settings.heat,
      wax: settings.wax,
      speed: settings.speed,
      reduced: this.reduced,
    });

    this.start();
  }

  get ready() {
    return this.hasVolume;
  }

  private fitDistance(aspect: number) {
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 2;
    return Math.max((WALL_H + 0.6) / t, (WALL_W + 0.6) / (t * aspect));
  }

  setSettings(settings: Settings) {
    this.worker.postMessage({
      type: "params",
      heat: settings.heat,
      wax: settings.wax,
      speed: settings.speed,
    });
    this.requestRender();
  }

  /** Sun, sky, clouds, haze, rain or snow for the given moment. */
  setConditions(c: Conditions) {
    this.conditions = c;
    const dir = sceneDirection(c.sunAzimuth, c.sunElevation, site.gridBearing);
    const sunDir = new THREE.Vector3(dir.x, dir.y, dir.z).normalize();
    const day = smooth(-6, 6, c.sunElevation);
    const night = 1 - day;
    const sunUp = smooth(-1, 6, c.sunElevation);
    const wet = c.sky === "rain" || c.sky === "storm";
    const overcast = Math.max(c.cloud, wet ? 0.95 : 0, c.sky === "fog" ? 1 : 0);
    const direct = sunUp * (1 - 0.92 * Math.pow(overcast, 1.5));
    const sunColor = new THREE.Color(0xff9550).lerp(
      new THREE.Color(0xfff3e6),
      smooth(2, 30, c.sunElevation),
    );

    const clearBlue = new THREE.Color(0.42, 0.58, 0.86);
    const grey = new THREE.Color(0.58, 0.6, 0.63).multiplyScalar(wet ? 0.65 : 1);
    const sky = clearBlue.lerp(grey, overcast).multiplyScalar(0.12 + 0.88 * day);
    sky.lerp(new THREE.Color(0.035, 0.03, 0.035), night * 0.9);
    const haze = sky
      .clone()
      .lerp(new THREE.Color(0.7, 0.7, 0.72).multiplyScalar(0.15 + 0.85 * day), 0.5);
    const visibility = Math.max(150, Math.min(30000, c.visibility));
    const hazeDensity = 3 / (visibility * M);

    this.sun.position.copy(sunDir).multiplyScalar(90);
    this.sun.color.copy(sunColor);
    this.sun.intensity = 3.6 * direct;
    this.sun.castShadow = direct > 0.02;
    this.hemi.color.copy(sky).multiplyScalar(1.6);
    this.hemi.intensity = 0.15 + 1.1 * day * (1 - 0.25 * overcast);
    this.officeLight.intensity = 0.3 + 0.25 * night;
    this.renderer.toneMappingExposure = 0.8 + 0.35 * night;

    const su = this.skyDome.sky.material.uniforms;
    su.sunPosition.value.copy(sunDir);
    su.turbidity.value = 2 + 8 * overcast;
    su.rayleigh.value = 1.2 + 1.5 * (1 - overcast);
    su.mieCoefficient.value = 0.004 + 0.02 * overcast;

    const windTo = sceneDirection((c.windFrom + 180) % 360, 0, site.gridBearing);
    const wind = new THREE.Vector2(windTo.x, windTo.z).multiplyScalar(c.windMph);
    const cu = this.skyDome.cloudMat.uniforms;
    cu.uSun.value.copy(sunDir);
    cu.uCover.value = c.cloud;
    cu.uDark.value = wet ? 0.85 : c.sky === "snow" ? 0.45 : c.sky === "fog" ? 0.3 : 0;
    cu.uNight.value = night;
    cu.uWind.value.copy(wind);
    cu.uHaze.value.copy(haze);
    cu.uFog.value = c.sky === "fog" ? 1 : c.precip * 0.6;

    for (const mat of this.skyline.materials) {
      const u = mat.uniforms;
      u.uSunDir.value.copy(sunDir);
      u.uSunColor.value.copy(sunColor);
      u.uSunI.value = direct;
      u.uSky.value.copy(sky);
      u.uHaze.value.copy(haze);
      u.uHazeDensity.value = hazeDensity;
      u.uNight.value = night;
      u.uWet.value = wet ? 1 : 0;
    }

    const lu = this.lamps.glassMat.uniforms;
    lu.uSky.value.copy(sky);
    lu.uSun.value.copy(sunDir);
    lu.uSunColor.value.copy(sunColor).multiplyScalar(direct);
    lu.uDay.value = day;

    const pu = this.precip.uniforms;
    this.precip.rain.visible = wet;
    this.precip.snow.visible = c.sky === "snow";
    pu.uAmount.value = c.precip;
    pu.uWind.value.copy(wind);
    pu.uLight.value = 0.25 + 0.75 * day;

    const gu = this.room.glassMat.uniforms;
    gu.uRain.value = wet ? 0.4 + 0.6 * c.precip : c.sky === "snow" ? 0.15 : 0;
    gu.uTint.value.copy(sky);
    gu.uDay.value = day;
    this.room.panelMat.emissiveIntensity = 1 + night;

    // Reflections (metal, floor) come from the sky; rebuild when it changes enough.
    const key = [
      Math.round(c.sunElevation),
      Math.round(c.sunAzimuth / 5),
      Math.round(overcast * 10),
      c.sky,
    ].join();
    if (key !== this.envKey) {
      this.envKey = key;
      const envScene = new THREE.Scene();
      envScene.add(this.skyDome.group);
      const next = this.pmrem.fromScene(envScene, 0.02, 1, 200000);
      this.scene.add(this.skyDome.group);
      this.envRT?.dispose();
      this.envRT = next;
      this.scene.environment = next.texture;
      this.scene.environmentIntensity = 0.15 + 0.3 * day;
    }
    this.requestRender();
  }

  resize(width: number, height: number) {
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.requestRender();
  }

  /** A pointer passing over the wall stirs the lamps it touches. */
  stir(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
    if (!hit) return;
    const moved = Number.isNaN(this.lastStir.x)
      ? 0
      : this.lastStir.distanceTo(new THREE.Vector2(hit.x, hit.y));
    this.lastStir.set(hit.x, hit.y);
    const strength = Math.min(1.5, moved * 2);
    if (strength <= 0) return;
    this.lamps.centers.forEach((p, i) => {
      const d = Math.hypot(p.x - hit.x, p.y - hit.y);
      if (d < 0.9)
        this.worker.postMessage({ type: "stir", lamp: i, strength: strength * (1 - d / 0.9) });
    });
    if (this.reduced) this.worker.postMessage({ type: "advance", seconds: 0.2 });
  }

  /** Take a photo with the lobby camera. Returns raw RGBA pixels. */
  capture(): Frame {
    if (this.reduced) this.worker.postMessage({ type: "advance", seconds: 0.6 });
    this.renderer.setRenderTarget(this.captureHdr);
    this.renderer.render(this.scene, this.lobbyCam);
    this.captureOut.render(this.renderer, this.captureLdr, this.captureHdr, 0, false);
    const pixels = new Uint8Array(CAPTURE_W * CAPTURE_H * 4);
    this.renderer.readRenderTargetPixels(this.captureLdr, 0, 0, CAPTURE_W, CAPTURE_H, pixels);
    this.renderer.setRenderTarget(null);
    return { pixels, width: CAPTURE_W, height: CAPTURE_H };
  }

  private requestRender() {
    if (this.reduced && !this.frameId) {
      this.frameId = requestAnimationFrame(() => {
        this.frameId = 0;
        this.draw();
      });
    }
  }

  private draw() {
    this.controls.update();
    this.composer.render();
  }

  private tick(dt: number) {
    this.time += dt;
    this.precip.uniforms.uTime.value = this.time;
    this.room.glassMat.uniforms.uTime.value = this.time;
    this.skyDome.cloudMat.uniforms.uTime.value = this.time;
    // Lightning in a thunderstorm: brief flashes lighting sky and room.
    if (this.conditions?.sky === "storm") {
      if (this.flash <= 0 && Math.random() < dt * 0.08) this.flash = 0.35;
      if (this.flash > 0) {
        this.flash -= dt;
        this.hemi.intensity = 0.3 + (this.flash > 0 && Math.random() < 0.6 ? 6 : 0);
        if (this.flash <= 0) this.setConditions(this.conditions);
      }
    }
  }

  private start() {
    if (this.reduced) return this.requestRender();
    const loop = (now: number) => {
      this.frameId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
      this.last = now;
      this.tick(dt);
      this.draw();
    };
    this.frameId = requestAnimationFrame(loop);
  }

  dispose() {
    cancelAnimationFrame(this.frameId);
    this.worker.terminate();
    this.controls.dispose();
    this.composer.dispose();
    this.envRT?.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
  }
}
