import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import world from "./world.png";
import { sample } from "./orbit";
import { planet, sky, sun, vertexShader } from "./shaders";

function corona() {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - 127.5,
        dy = y - 127.5;
      const r = Math.hypot(dx, dy) / 128;
      const rays = Math.sin(49 * Math.atan2(dy, dx)) ** 8;
      const alpha =
        Math.exp(-r * 5) * (1 - r) * (1 + rays * 0.23) +
        Math.exp(-Math.abs(r - 0.2) * 42) * 0.53;
      pixels.set(
        [255, 255, 255, 255 * T.MathUtils.clamp(alpha, 0, 1)],
        (y * size + x) * 4,
      );
    }
  }
  const texture = new T.DataTexture(pixels, size, size);
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createScene(
  canvas: HTMLCanvasElement,
  explore: () => void,
  ready: () => void,
  fail: (error: unknown) => void,
) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(53, 1, 0.025, 400);
  camera.position.z = 5;
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = 1.6;
  controls.maxDistance = 65;
  controls.addEventListener("start", explore);
  let disposed = false;
  let dirty = true;
  controls.addEventListener("change", () => {
    dirty = true;
  });
  const atlas = new T.TextureLoader().load(
    world.src,
    () => {
      if (!disposed) {
        dirty = true;
        ready();
      }
    },
    undefined,
    (error) => {
      if (!disposed) fail(error);
    },
  );
  atlas.wrapS = atlas.wrapT = T.RepeatWrapping;
  const sphere = new T.SphereGeometry(1, 96, 64);
  const positions = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  const uniforms = {
    atlas: { value: atlas },
    stars: { value: positions },
    phase: { value: 0 },
    temperature: { value: 18 },
  };
  const globe = new T.Mesh(
    sphere,
    new T.ShaderMaterial({ vertexShader, fragmentShader: planet, uniforms }),
  );
  globe.rotation.z = -0.34;
  scene.add(globe);
  const background = new T.Mesh(
    sphere,
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader: sky,
      side: T.BackSide,
      uniforms,
    }),
  );
  background.scale.setScalar(220);
  scene.add(background);
  const points = new T.BufferGeometry();
  const dust = [];
  const intensities = [];
  for (let i = 0; i < 18000; i++) {
    const angle = Math.sin(i * 78.233) * 43758.5453;
    const brightness = 0.08 + 0.92 * Math.pow(Math.abs(Math.cos(i * 1.37)), 10);
    intensities.push(brightness, brightness, brightness);
    const y = (i + 0.5) / 9000 - 1;
    const radius = 175 * Math.sqrt(1 - y * y);
    dust.push(radius * Math.cos(angle), y * 175, radius * Math.sin(angle));
  }
  points.setAttribute("position", new T.Float32BufferAttribute(dust, 3));
  points.setAttribute("color", new T.Float32BufferAttribute(intensities, 3));
  const starlight = new T.PointsMaterial({
    size: 0.42,
    vertexColors: true,
    transparent: true,
    opacity: 0.65,
  });
  scene.add(new T.Points(points, starlight));
  const glow = corona();
  const bodies = [
    new T.Color(1.7, 0.59, 0.14),
    new T.Color(0.53, 0.82, 1.55),
    new T.Color(1.6, 0.28, 0.07),
  ].map((tint, i) => {
    const star = new T.Mesh(
      sphere,
      new T.ShaderMaterial({
        vertexShader,
        fragmentShader: sun,
        uniforms: { atlas: uniforms.atlas, tint: { value: tint } },
      }),
    );
    const halo = new T.Sprite(
      new T.SpriteMaterial({
        map: glow,
        color: tint,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    halo.scale.setScalar(10);
    star.scale.setScalar([0.82, 0.57, 0.49][i]);
    star.add(halo);
    scene.add(star);
    return star;
  });
  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.fov = T.MathUtils.radToDeg(
      2 * Math.atan(Math.max(0.49, (0.72 * h) / w)),
    );
    camera.setViewOffset(w, h, 0, -h * 0.055, w, h);
    dirty = true;
  });
  resize.observe(canvas);
  const axis = new T.Vector3(0, 1, 0);
  let previous = -1,
    guided = true;
  return {
    draw(day: number, tour: boolean) {
      if (!dirty && previous === day && guided === tour) return;
      previous = day;
      guided = tour;
      const { phase, temperature, distance, suns } = sample(day);
      const orbit = phase + 0.22 * Math.sin(phase * 2);
      globe.position.set(
        3 * Math.cos(phase),
        0.45 * Math.sin(phase * 2),
        2 * Math.sin(phase),
      );
      globe.rotation.y = phase * 9;
      uniforms.phase.value = phase;
      uniforms.temperature.value = temperature;
      bodies.forEach((star, i) => {
        positions[i]
          .fromArray(suns[i])
          .applyAxisAngle(axis, orbit)
          .add(globe.position);
        star.position.copy(positions[i]);
        star.rotation.y = phase * (i + 1);
      });
      if (tour) {
        camera.position
          .set(0.32 * Math.sin(phase), 0.18 * Math.cos(phase), distance)
          .applyAxisAngle(axis, orbit)
          .add(globe.position);
      } else {
        camera.position.sub(controls.target).add(globe.position);
      }
      controls.target.copy(globe.position);
      controls.update();
      renderer.render(scene, camera);
      dirty = false;
    },
    dispose() {
      disposed = true;
      resize.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (
          object instanceof T.Mesh ||
          object instanceof T.Sprite ||
          object instanceof T.Points
        )
          object.material.dispose();
      });
      for (const resource of [sphere, points, atlas, glow, renderer])
        resource.dispose();
    },
  };
}
