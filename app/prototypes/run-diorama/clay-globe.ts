import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { CityGroup } from "./reel";
import { freeAfterUpload, lowMemory } from "./device";

/**
 * The claymation Earth: a lumpy plasticine ball with puffy continents pressed
 * on top, fingerprints and smudges in the surface, soft matte light with a
 * faint glow through the clay, turned "on twos" like stop motion. One clay
 * map pin per city David has run in.
 *
 * The look follows how claymation is made and rendered: no perfect shapes
 * (big squeezed lumps, wavy fingerprint dents), a matte surface with a wide,
 * dim highlight (a sharp one reads as plastic), light that wraps softly as
 * it does through real clay, and movement in held steps.
 */

const MAP_W = 2048,
  MAP_H = 1024;

/** Plasticine colours, a little chalky, as real modelling clay is. */
const CLAY = {
  ocean: "#79bfe9",
  shallows: "#a9dcf3",
  land: ["#86bf5e", "#79b456", "#97c96a", "#a7c46a"],
  dry: "#e2c27c",
  ice: "#f3efe6",
  pins: ["#ff6b4a", "#ffb02e", "#ff5c8a", "#9b6bff", "#2ec4b6", "#ffd23f"],
};

type Hit = { city: CityGroup; head: THREE.Mesh };

export class ClayGlobe {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  private controls: OrbitControls;
  private earth = new THREE.Group();
  private ball?: THREE.Mesh;
  private pins = new THREE.Group();
  private hits: Hit[] = [];
  private clouds = new THREE.Group();
  private raf = 0;
  private lastStep = 0;
  private spinning = true;
  private reduced = false;
  private hovered: Hit | null = null;
  private fingerprint?: THREE.CanvasTexture;
  /** Called with the city under the pointer (null when none) and where to put its label. */
  onHover: (city: CityGroup | null, x: number, y: number) => void = () => {};
  onPick: (city: CityGroup) => void = () => {};

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer.setPixelRatio(
      Math.min(lowMemory ? 1.5 : 2, window.devicePixelRatio),
    );
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

    this.camera.position.set(0, 0.6, 4.6);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 7;
    this.controls.rotateSpeed = 0.6;
    this.controls.addEventListener("start", () => (this.spinning = false));

    // A soft studio: big warm key, cool fill from the other side, a rim
    // light to lift the silhouette, like a model on an animator's table.
    this.scene.add(new THREE.HemisphereLight(0xfff4e6, 0x8a7a9a, 1.3));
    const key = new THREE.DirectionalLight(0xfff0dc, 2.4);
    key.position.set(3, 4, 4);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xc8dcff, 0.7);
    fill.position.set(-4, 1, 2);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffffff, 1.1);
    rim.position.set(-2, 3, -4);
    this.scene.add(rim);

    this.earth.rotation.x = 0.35;
    this.earth.add(this.pins, this.clouds);
    this.scene.add(this.earth);
    this.buildClouds();

    canvas.addEventListener("pointermove", this.move);
    canvas.addEventListener("pointerleave", this.leave);
    canvas.addEventListener("click", this.click);
    this.loop(0);
  }

  /** Builds the ball once the world map has loaded. */
  async load() {
    const topo = (await import("world-atlas/land-110m.json"))
      .default as unknown as Topology<{ land: GeometryCollection }>;
    const land = feature(topo, topo.objects.land);
    const mask = landMask(land);
    const { color, height } = paint(mask);
    this.fingerprint = new THREE.CanvasTexture(fingerprints());
    this.fingerprint.wrapS = this.fingerprint.wrapT = THREE.RepeatWrapping;
    this.fingerprint.repeat.set(3, 2);
    const map = new THREE.CanvasTexture(color);
    freeAfterUpload(map);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const geo = clayBall(height);
    const mat = new THREE.MeshPhysicalMaterial({
      map,
      roughness: 0.72,
      // A wide, dim sheen instead of a sharp highlight: matte clay.
      sheen: 0.5,
      sheenRoughness: 0.9,
      sheenColor: new THREE.Color(0xffffff),
      bumpMap: this.fingerprint,
      bumpScale: 2.4,
      // Light glowing a little through the clay softens the shadows.
      emissive: new THREE.Color(0xffffff),
      emissiveMap: map,
      emissiveIntensity: 0.2,
    });
    this.ball = new THREE.Mesh(geo, mat);
    this.earth.add(this.ball);
  }

  setCities(cities: CityGroup[]) {
    for (const h of this.hits) {
      h.head.geometry.dispose();
    }
    this.pins.clear();
    this.hits = [];
    const stem = new THREE.CylinderGeometry(0.006, 0.004, 0.09, 8).translate(
      0,
      0.045,
      0,
    );
    const stemMat = new THREE.MeshPhysicalMaterial({
      color: 0xf6f1e7,
      roughness: 0.6,
      sheen: 0.4,
    });
    cities.forEach((city, i) => {
      const pin = new THREE.Group();
      const r = 0.024 + Math.min(0.022, Math.sqrt(city.runs.length) * 0.004);
      // Hand-rolled: a ball squashed a touch, never a perfect sphere.
      const head = new THREE.Mesh(
        lumpy(new THREE.SphereGeometry(r, 24, 16), r * 0.06, i),
        new THREE.MeshPhysicalMaterial({
          color: CLAY.pins[i % CLAY.pins.length],
          roughness: 0.65,
          sheen: 0.6,
          sheenRoughness: 0.8,
          emissive: CLAY.pins[i % CLAY.pins.length],
          emissiveIntensity: 0.12,
        }),
      );
      head.position.y = 0.09 + r * 0.8;
      head.scale.set(1, 0.92, 1);
      const shaft = new THREE.Mesh(stem, stemMat);
      pin.add(shaft, head);
      const p = toVector(city.lat, city.lng, 1.03);
      pin.position.copy(p);
      pin.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        p.clone().normalize(),
      );
      // A little wonky, as if pushed in by hand.
      pin.rotateX(((i * 37) % 11) / 100 - 0.05);
      pin.rotateZ(((i * 53) % 13) / 100 - 0.06);
      this.pins.add(pin);
      this.hits.push({ city, head });
    });
  }

  /** Turns the globe to face a city. */
  face(city: CityGroup) {
    this.spinning = false;
    this.earth.rotation.y = -THREE.MathUtils.degToRad(city.lng) - Math.PI / 2;
  }

  /** Turns the globe smoothly to face a city over `ms` (for the demo video). */
  spinTo(city: CityGroup, ms: number) {
    this.spinning = false;
    const from = this.earth.rotation.y;
    const want = -THREE.MathUtils.degToRad(city.lng) - Math.PI / 2;
    const d = Math.atan2(Math.sin(want - from), Math.cos(want - from));
    const t0 = performance.now();
    return new Promise<void>((done) => {
      const step = () => {
        const now = performance.now();
        const k = Math.min(1, (now - t0) / ms);
        const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
        this.earth.rotation.y = from + d * e;
        if (k < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
  }

  /** Where a city's pin is on screen, relative to the canvas, or null. */
  screenOf(city: CityGroup) {
    const h = this.hits.find((x) => x.city === city);
    if (!h) return null;
    this.earth.updateMatrixWorld(true);
    const p = h.head.getWorldPosition(new THREE.Vector3()).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return {
      x: r.left + ((p.x + 1) / 2) * r.width,
      y: r.top + ((1 - p.y) / 2) * r.height,
    };
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private pointer = new THREE.Vector2();
  private ray = new THREE.Raycaster();
  private pick(e: PointerEvent | MouseEvent): Hit | null {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    this.ray.setFromCamera(this.pointer, this.camera);
    const targets: THREE.Object3D[] = this.hits.map((h) => h.head);
    if (this.ball) targets.push(this.ball);
    const hit = this.ray.intersectObjects(targets, false)[0];
    return (hit && this.hits.find((h) => h.head === hit.object)) || null;
  }
  private move = (e: PointerEvent) => {
    const h = this.pick(e);
    if (h !== this.hovered) {
      if (this.hovered) this.hovered.head.scale.set(1, 0.92, 1);
      this.hovered = h;
      if (h) h.head.scale.set(1.3, 1.2, 1.3);
    }
    this.canvas.style.cursor = h ? "pointer" : "grab";
    const r = this.canvas.getBoundingClientRect();
    this.onHover(h?.city ?? null, e.clientX - r.left, e.clientY - r.top);
  };
  private leave = () => {
    if (this.hovered) this.hovered.head.scale.set(1, 0.92, 1);
    this.hovered = null;
    this.onHover(null, 0, 0);
  };
  private click = (e: MouseEvent) => {
    const h = this.pick(e);
    if (h) this.onPick(h.city);
  };

  private buildClouds() {
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.8,
      sheen: 0.6,
      emissive: 0xffffff,
      emissiveIntensity: 0.18,
    });
    const spots = [
      [38, -40],
      [-12, 70],
      [55, 120],
      [8, -150],
      [-40, 10],
      [20, 30],
    ];
    spots.forEach(([lat, lng], i) => {
      const puff = new THREE.Group();
      const n = 3 + (i % 3);
      for (let k = 0; k < n; k++) {
        const r = 0.045 + ((i * 7 + k * 3) % 5) * 0.01;
        const m = new THREE.Mesh(
          lumpy(new THREE.SphereGeometry(r, 16, 12), r * 0.08, i * 10 + k),
          mat,
        );
        m.position.set((k - (n - 1) / 2) * 0.055, ((k * 13) % 3) * 0.01, 0);
        m.scale.y = 0.75;
        puff.add(m);
      }
      const p = toVector(lat, lng, 1.2);
      puff.position.copy(p);
      puff.lookAt(p.clone().multiplyScalar(2));
      this.clouds.add(puff);
    });
  }

  /** Off screen the globe stops drawing, leaving the GPU to the diorama. */
  active = true;

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    if (!this.active) return;
    this.controls.update();
    // Stop motion: the world moves in held steps, twelve a second, and the
    // fingerprints "boil" a little between them as if re-shot by hand.
    if (now - this.lastStep > 1000 / 12) {
      this.lastStep = now;
      if (this.spinning && !this.reduced) this.earth.rotation.y += 0.012;
      if (!this.reduced) this.clouds.rotation.y += 0.004;
      if (this.fingerprint && !this.reduced) {
        this.fingerprint.offset.set(
          Math.sin(now * 0.013) * 0.002,
          Math.cos(now * 0.011) * 0.002,
        );
      }
    }
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener("pointermove", this.move);
    this.canvas.removeEventListener("pointerleave", this.leave);
    this.canvas.removeEventListener("click", this.click);
    this.controls.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material)
        ? m.material
        : m.material
          ? [m.material]
          : [];
      for (const mat of mats) {
        const std = mat as THREE.MeshPhysicalMaterial;
        std.map?.dispose();
        std.bumpMap?.dispose();
        mat.dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** Latitude/longitude to a point on the ball (y up, lng 0 facing +z). */
/** A point on the ball, matching how three.js wraps the map round a sphere. */
function toVector(lat: number, lng: number, r: number) {
  const phi = THREE.MathUtils.degToRad(90 - lat),
    lam = THREE.MathUtils.degToRad(lng);
  return new THREE.Vector3(
    r * Math.sin(phi) * Math.cos(lam),
    r * Math.cos(phi),
    -r * Math.sin(phi) * Math.sin(lam),
  );
}

type Geo = ReturnType<typeof feature>;

/** Land drawn white on black in an equirectangular map. */
function landMask(land: Geo) {
  const c = document.createElement("canvas");
  c.width = MAP_W;
  c.height = MAP_H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, MAP_W, MAP_H);
  g.fillStyle = "#fff";
  const polys: number[][][][] = [];
  const feats = "features" in land ? land.features : [land];
  for (const f of feats) {
    const geom = f.geometry;
    if (geom?.type === "Polygon") polys.push(geom.coordinates as number[][][]);
    if (geom?.type === "MultiPolygon")
      polys.push(...(geom.coordinates as number[][][][]));
  }
  const x = (lng: number) => ((lng + 180) / 360) * MAP_W;
  const y = (lat: number) => ((90 - lat) / 180) * MAP_H;
  for (const poly of polys) {
    for (const shift of [-360, 0, 360]) {
      g.beginPath();
      for (const ring of poly) {
        // Unwrap across the date line so shapes don't streak across the map.
        let prev = ring[0][0];
        let off = 0;
        const pts = ring.map(([lng, lat]) => {
          if (lng - prev > 180) off -= 360;
          else if (prev - lng > 180) off += 360;
          prev = lng;
          return [lng + off, lat];
        });
        const span =
          Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]));
        pts.forEach(([lng, lat], i) =>
          i
            ? g.lineTo(x(lng + shift), y(lat))
            : g.moveTo(x(lng + shift), y(lat)),
        );
        // A ring all the way round the world (Antarctica) closes via the pole.
        if (span > 350) {
          const last = pts[pts.length - 1],
            first = pts[0];
          const pole = first[1] < 0 ? -90 : 90;
          g.lineTo(x(last[0] + shift), y(pole));
          g.lineTo(x(first[0] + shift), y(pole));
        }
        g.closePath();
      }
      g.fill("evenodd");
    }
  }
  return c;
}

/** A cheap repeatable noise, for lumps and colour patches. */
function noise(x: number, y: number, seed = 0) {
  const s = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
  return s - Math.floor(s);
}
function smoothNoise(x: number, y: number, seed = 0) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  const a = noise(xi, yi, seed),
    b = noise(xi + 1, yi, seed),
    c = noise(xi, yi + 1, seed),
    d = noise(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, seed = 0) {
  let v = 0,
    a = 0.5,
    f = 1;
  for (let i = 0; i < 4; i++) {
    v += a * smoothNoise(x * f, y * f, seed + i);
    a *= 0.5;
    f *= 2;
  }
  return v;
}

/**
 * The colour map and height map from the land mask. Coasts are softened
 * (blurred) so continents swell up like pressed-on clay rather than being
 * cut out; colour comes in patches, as hand-mixed plasticine does.
 */
function paint(mask: HTMLCanvasElement) {
  const soft = document.createElement("canvas");
  soft.width = MAP_W;
  soft.height = MAP_H;
  const sg = soft.getContext("2d", { willReadFrequently: true })!;
  sg.filter = "blur(6px)";
  sg.drawImage(mask, 0, 0);
  const softPx = sg.getImageData(0, 0, MAP_W, MAP_H).data;
  const wide = document.createElement("canvas");
  wide.width = MAP_W;
  wide.height = MAP_H;
  const wg = wide.getContext("2d", { willReadFrequently: true })!;
  wg.filter = "blur(18px)";
  wg.drawImage(mask, 0, 0);
  const widePx = wg.getImageData(0, 0, MAP_W, MAP_H).data;

  const color = document.createElement("canvas");
  color.width = MAP_W;
  color.height = MAP_H;
  const cg = color.getContext("2d")!;
  const img = cg.createImageData(MAP_W, MAP_H);
  const height = new Float32Array(MAP_W * MAP_H);
  const ocean = new THREE.Color(CLAY.ocean),
    shallow = new THREE.Color(CLAY.shallows),
    dry = new THREE.Color(CLAY.dry),
    ice = new THREE.Color(CLAY.ice),
    greens = CLAY.land.map((c) => new THREE.Color(c));
  const tmp = new THREE.Color();
  for (let j = 0; j < MAP_H; j++) {
    const lat = 90 - (j / MAP_H) * 180;
    for (let i = 0; i < MAP_W; i++) {
      const k = j * MAP_W + i;
      const l = softPx[k * 4] / 255;
      const near = widePx[k * 4] / 255;
      const u = i / MAP_W,
        v = j / MAP_H;
      const patch = fbm(u * 18, v * 9, 3);
      if (l > 0.5) {
        // Land: greens in patches, dry bands in the subtropics, ice near the poles.
        tmp.copy(greens[Math.floor(patch * 3.999)]);
        const desert =
          THREE.MathUtils.smoothstep(Math.abs(Math.abs(lat) - 24), 14, 4) *
          THREE.MathUtils.smoothstep(fbm(u * 6, v * 3, 9), 0.35, 0.6);
        tmp.lerp(dry, desert * 0.85);
        const polar = THREE.MathUtils.smoothstep(Math.abs(lat), 60, 68);
        tmp.lerp(ice, polar);
      } else {
        // Sea: lighter where it nears land, with soft smudges.
        tmp.copy(ocean).lerp(shallow, Math.min(1, near * 1.6) * 0.8);
        tmp.offsetHSL(0, 0, (patch - 0.5) * 0.06);
        const polar = THREE.MathUtils.smoothstep(Math.abs(lat), 72, 80);
        tmp.lerp(ice, polar);
      }
      // Clay is never quite flat in colour.
      tmp.offsetHSL(0, 0, (noise(i, j) - 0.5) * 0.025);
      img.data[k * 4] = tmp.r * 255;
      img.data[k * 4 + 1] = tmp.g * 255;
      img.data[k * 4 + 2] = tmp.b * 255;
      img.data[k * 4 + 3] = 255;
      // Puffy continents; the big, squeezed lumps of a ball shaped by hand.
      height[k] =
        0.032 * THREE.MathUtils.smoothstep(l, 0.15, 0.85) +
        0.018 * (fbm(u * 5, v * 2.5, 21) - 0.5);
    }
  }
  cg.putImageData(img, 0, 0);
  return { color, height };
}

/** A sphere pushed in and out by the height map. */
function clayBall(height: Float32Array) {
  // Phones: a quarter of the vertices, still smooth at phone size.
  const geo = lowMemory
    ? new THREE.SphereGeometry(1, 192, 96)
    : new THREE.SphereGeometry(1, 384, 192);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let k = 0; k < pos.count; k++) {
    const i = Math.min(MAP_W - 1, Math.floor(uv.getX(k) * MAP_W));
    const j = Math.min(MAP_H - 1, Math.floor((1 - uv.getY(k)) * MAP_H));
    v.fromBufferAttribute(pos, k);
    v.multiplyScalar(1 + height[j * MAP_W + i]);
    pos.setXYZ(k, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Gives a shape a slightly uneven, hand-rolled surface. */
function lumpy(geo: THREE.BufferGeometry, amount: number, seed: number) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k);
    const n = smoothNoise(v.x * 40 + seed, v.y * 40 + v.z * 23, seed) - 0.5;
    v.addScaledVector(v.clone().normalize(), n * amount * 2);
    pos.setXYZ(k, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Fingerprints and tool smudges for the bump map: patches of fine wavy
 * ridges (the whorls a fingertip leaves) over soft dents.
 */
function fingerprints() {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d")!;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, 1024, 1024);
  // Soft dents.
  for (let i = 0; i < 160; i++) {
    const x = noise(i, 1) * 1024,
      y = noise(i, 2) * 1024,
      r = 20 + noise(i, 3) * 70;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = noise(i, 4) > 0.5;
    grad.addColorStop(0, dark ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.1)");
    grad.addColorStop(1, "rgba(128,128,128,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // Fingerprint whorls: concentric, slightly wobbly ellipses.
  g.lineWidth = 1.4;
  for (let i = 0; i < 26; i++) {
    const cx = noise(i, 11) * 1024,
      cy = noise(i, 12) * 1024,
      rot = noise(i, 13) * Math.PI,
      rings = 8 + Math.floor(noise(i, 14) * 8);
    g.save();
    g.translate(cx, cy);
    g.rotate(rot);
    for (let k = 1; k <= rings; k++) {
      g.strokeStyle = `rgba(40,40,40,${0.25 * (1 - k / (rings + 2))})`;
      g.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.1) {
        const wob = 1 + 0.06 * Math.sin(a * 3 + k + i);
        const x = Math.cos(a) * k * 5.5 * 1.3 * wob,
          y = Math.sin(a) * k * 5.5 * wob;
        if (a === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.restore();
  }
  return c;
}
