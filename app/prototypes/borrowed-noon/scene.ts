import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import world from "./world.png";
import relief from "./valley.png";
import { sample, smooth } from "./orbit";
import { duration } from "./data";
import { frameCelestial } from "./celestial";
import type { Shot } from "./types";
import { groundVertex, groundFragment, atmosphere } from "./landscape";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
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
        Math.exp(-Math.abs(r - 0.2) * 42) * 0.53 +
        Math.exp(-Math.abs(dy) * 1.6) * Math.max(0, 1 - r) * 0.23;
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
  labels: HTMLDivElement,
  explore: () => void,
  ready: () => void,
  fail: (error: unknown) => void,
) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(53, 1, 0.00025, 400);
  const rig = camera.clone();
  rig.position.z = 5;
  const controls = new OrbitControls(rig, canvas);
  controls.enablePan = false;
  controls.minDistance = 1.009;
  controls.maxDistance = 65;
  controls.addEventListener("start", explore);
  let disposed = false;
  let dirty = true;
  controls.addEventListener("change", () => {
    dirty = true;
  });
  let pending = 2;
  const load = (src: string) =>
    new T.TextureLoader().load(
      src,
      () => {
        if (!disposed) {
          dirty = true;
          if (--pending === 0) ready();
        }
      },
      undefined,
      (error) => {
        if (!disposed) fail(error);
      },
    );
  const atlas = load(world.src);
  const valley = load(relief.src);
  const composer = renderer.extensions.has("EXT_color_buffer_float")
    ? new EffectComposer(renderer)
    : null;
  const bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.44, 0.54, 0.92);
  const output = new OutputPass();
  if (composer) {
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloom);
    composer.addPass(output);
  }
  atlas.wrapS = atlas.wrapT = T.RepeatWrapping;
  const sphere = new T.SphereGeometry(1, 96, 64);
  const positions = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  const localStars = positions.map(() => new T.Vector3());
  const center = new T.Vector3();
  const uniforms = {
    atlas: { value: atlas },
    stars: { value: positions },
    phase: { value: 0 },
    temperature: { value: 18 },
    center: { value: center },
    valley: { value: valley },
    localStars: { value: localStars },
    terrainFade: { value: 1 },
    life: { value: 1 },
    ice: { value: 0 },
    frozen: { value: 0 },
    night: { value: 0 },
    heat: { value: 0 },
    tide: { value: 0 },
    eclipse: { value: 0 },
  };
  const globe = new T.Mesh(
    sphere,
    new T.ShaderMaterial({ vertexShader, fragmentShader: planet, uniforms }),
  );
  scene.add(globe);
  const terrain = new T.PlaneGeometry(1, 1, 288, 288);
  const basin = new T.Mesh(
    terrain,
    new T.ShaderMaterial({
      vertexShader: groundVertex,
      fragmentShader: groundFragment,
      uniforms,
      side: T.DoubleSide,
    }),
  );
  // The vertex shader lifts the plane to the pole, outside its CPU bounds.
  basin.frustumCulled = false;
  basin.material.transparent = true;
  basin.renderOrder = 4;
  const air = new T.Mesh(
    sphere,
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader: atmosphere,
      uniforms,
      side: T.BackSide,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    }),
  );
  air.scale.setScalar(1.1);
  air.renderOrder = 3;
  const moon = new T.Mesh(
    sphere,
    new T.MeshBasicMaterial({ color: new T.Color(0.002, 0.001, 0.003) }),
  );
  moon.scale.setScalar(0.36);
  scene.add(basin, air, moon);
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
        uniforms: {
          atlas: uniforms.atlas,
          tint: { value: tint },
          phase: uniforms.phase,
        },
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
    const arch = new T.TorusGeometry(0.19, 0.012, 5, 30, Math.PI);
    for (let j = 0; j < 8; j++) {
      const loop = new T.Mesh(
        arch,
        new T.MeshBasicMaterial({ color: tint.clone().multiplyScalar(2.4) }),
      );
      const angle = (j * Math.PI) / 4;
      loop.position.set(0.96 * Math.cos(angle), 0.96 * Math.sin(angle), 0);
      loop.rotation.z = angle - Math.PI / 2;
      star.add(loop);
    }
    scene.add(star);
    return star;
  });
  const axis = new T.Vector3(0, 1, 0);
  const subjects = [globe, ...bodies];
  const fade = new T.BufferAttribute(new Float32Array(80 * 4), 4);
  for (let j = 0; j < fade.count; j++)
    fade.setXYZW(j, 1, 1, 1, (1 - j / (fade.count - 1)) ** 1.5);
  const paths = subjects.map((_, i) => {
    const track = new T.BufferGeometry();
    const coordinates = new T.BufferAttribute(new Float32Array(80 * 3), 3);
    track.setAttribute("position", coordinates);
    track.setAttribute("color", fade);
    const line = new T.Line(
      track,
      new T.LineBasicMaterial({
        color: i
          ? bodies[i - 1].material.uniforms.tint.value
          : new T.Color(0.16, 0.75, 1),
        transparent: true,
        depthWrite: false,
      }),
    );
    line.frustumCulled = false;
    scene.add(line);
    return { line, coordinates, point: new T.Vector3() };
  });
  let baseFov = 53;
  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    baseFov = T.MathUtils.radToDeg(
      2 * Math.atan(Math.max(0.49, (0.72 * h) / w)),
    );
    camera.setViewOffset(w, h, 0, -h * 0.055, w, h);
    dirty = true;
  });
  resize.observe(canvas);
  const stereo = [0, 0, 0];
  const right = new T.Vector3();
  let previous = -1,
    lastReverse = false,
    lastShot: Shot = "Tour",
    started = -1;
  const origin = rig.position.clone();
  const target = new T.Vector3();
  return {
    draw(
      s: ReturnType<typeof sample>,
      shot: Shot,
      now: number,
      reduced: boolean,
      reverse: boolean,
    ) {
      const { time, phase, temperature, distance, suns, orbit } = s;
      const celestial = shot === "Celestial";
      if (
        !dirty &&
        previous === time &&
        lastShot === shot &&
        lastReverse === reverse &&
        started < 0
      )
        return stereo;
      if (shot !== lastShot) {
        origin.copy(rig.position);
        started =
          reduced || shot === "Free" || celestial || lastShot === "Celestial"
            ? -1
            : now;
        if (celestial || lastShot === "Celestial") {
          for (const { line } of paths) {
            line.material.vertexColors = celestial;
            line.material.needsUpdate = true;
          }
          if (!celestial) {
            const { clientWidth: w, clientHeight: h } = canvas;
            camera.setViewOffset(w, h, 0, -h * 0.055, w, h);
          }
        }
      }
      lastReverse = reverse;
      lastShot = shot;
      previous = time;
      center.fromArray(s.center);
      for (const object of [globe, basin, air]) object.position.copy(center);
      basin.rotation.y = orbit;
      globe.rotation.z = -0.34 * (1 - s.tide);
      globe.scale.set(
        1 + s.tide * 0.075,
        1 - s.tide * 0.001,
        1 - s.tide * 0.065,
      );
      globe.rotation.y = phase * 9;
      uniforms.phase.value = phase;
      uniforms.temperature.value = temperature;
      for (const key of [
        "ice",
        "life",
        "heat",
        "night",
        "tide",
        "eclipse",
      ] as const)
        uniforms[key].value = s[key];
      uniforms.frozen.value = s.ice;
      moon.scale.setScalar(0.36 * smooth((12 - Math.abs(time - 55)) / 4));
      moon.visible = moon.scale.x > 0;
      moon.position
        .set((time - 55) * 0.29, 1.449, -2)
        .applyAxisAngle(axis, orbit)
        .add(center);
      bodies.forEach((star, i) => {
        localStars[i].fromArray(suns[i]);
        positions[i]
          .fromArray(suns[i])
          .applyAxisAngle(axis, orbit)
          .add(globe.position);
        star.position.copy(positions[i]);
        star.rotation.y = orbit + phase * (i + 1);
        star.children
          .slice(1)
          .forEach((loop, j) =>
            loop.scale.setScalar(0.65 + 0.48 * Math.sin(phase * 27 + j) ** 4),
          );
      });
      if (shot !== "Free" && !celestial) {
        const radius =
          shot === "Tour"
            ? distance
            : { System: 43, Orbit: 5, Clouds: 1.085, Surface: 1.009 }[shot];
        target
          .set(
            0.06 * Math.sin(phase),
            0.04 * Math.cos(phase) + 0.55 * smooth((radius - 6) / 12),
            1,
          )
          .setLength(radius);
        if (started < 0) rig.position.copy(target);
        else {
          const t = smooth((now - started) / 1800);
          const altitude = Math.exp(
            T.MathUtils.lerp(
              Math.log(origin.length() - 1),
              Math.log(radius - 1),
              t,
            ),
          );
          rig.position
            .copy(origin)
            .normalize()
            .lerp(target.normalize(), t)
            .setLength(1 + altitude);
          if (t >= 1) started = -1;
        }
      }
      if (celestial) {
        camera.near = 0.02;
        camera.fov = baseFov;
        basin.visible = false;
        uniforms.terrainFade.value = 0;
        frameCelestial(
          camera,
          subjects,
          labels.children,
          canvas.clientWidth,
          canvas.clientHeight,
        );
        // Seed Free's planet-relative rig from this world-space viewpoint.
        rig.position.copy(camera.position).sub(center);
        const correction =
          smooth((rig.position.length() - 6) / 10) * Math.sin(phase * 3) * 0.64;
        rig.position.applyAxisAngle(axis, correction - orbit);
      } else {
        controls.update();
        const radius = rig.position.length();
        const dive = 1 - smooth((radius - 1.08) / 1.8);
        const horizon = 1 - smooth((radius - 1.009) / 0.29);
        const yaw =
          orbit +
          controls.getAzimuthalAngle() -
          smooth((radius - 6) / 10) * Math.sin(phase * 3) * 0.64;
        const angle = T.MathUtils.lerp(controls.getPolarAngle(), 0, dive);
        camera.position.setFromSphericalCoords(radius, angle, yaw).add(center);
        camera.rotation.set(
          angle -
            Math.PI / 2 +
            horizon * (1.56 + (Math.PI / 2 - controls.getPolarAngle()) * 0.86),
          yaw,
          0,
          "YXZ",
        );
        camera.near = radius > 2 ? 0.02 : 0.00025;
        basin.visible = radius < 3;
        uniforms.terrainFade.value = 1 - smooth((radius - 1.2) / 1.8);
        camera.fov = baseFov + 10 * horizon;
        camera.updateProjectionMatrix();
      }
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      positions.forEach((p, i) => {
        stereo[i] = target
          .subVectors(p, camera.position)
          .normalize()
          .dot(right);
      });
      const visibility = celestial
        ? 1
        : smooth((rig.position.length() - 5) / 9);
      for (const { line } of paths) {
        line.visible = visibility > 0;
        line.material.opacity = celestial ? 0.95 : 0.6 * visibility;
      }
      if (visibility > 0) {
        const step = celestial ? (reverse ? -0.6 : 0.6) : 0.32;
        for (let j = 0; j < 80; j++) {
          const past = sample((time + duration - j * step) % duration);
          paths.forEach(({ point, coordinates }, i) => {
            if (i)
              point
                .fromArray(past.suns[i - 1])
                .applyAxisAngle(axis, past.orbit);
            else point.setScalar(0);
            coordinates.setXYZ(
              j,
              point.x + past.center[0],
              point.y + past.center[1],
              point.z + past.center[2],
            );
          });
        }
        paths.forEach(({ coordinates }) => {
          coordinates.needsUpdate = true;
        });
      }
      if (composer) composer.render();
      else renderer.render(scene, camera);
      dirty = false;
      return stereo;
    },
    dispose() {
      disposed = true;
      resize.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (
          object instanceof T.Mesh ||
          object instanceof T.Sprite ||
          object instanceof T.Points ||
          object instanceof T.Line
        )
          object.material.dispose();
        if (object instanceof T.Mesh || object instanceof T.Line)
          object.geometry.dispose();
      });
      composer?.dispose();
      for (const resource of [
        bloom,
        output,
        points,
        atlas,
        valley,
        glow,
        renderer,
      ])
        resource.dispose();
    },
  };
}
