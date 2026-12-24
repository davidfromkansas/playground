import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { atlas } from "./atlas";
import { deep, regions } from "./data";
import { useTheme } from "next-themes";
import posthog from "posthog-js";
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { RotateCcw, Shuffle } from "lucide-react";
export function Brain({
  region,
  time,
  manual,
  onPick,
}: {
  region: number;
  time: number;
  manual: boolean;
  onPick: (id: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null),
    reset = useRef(() => {}),
    state = useRef({ region, time, manual });
  const [status, set] = useState("Loading MRI surface…");
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    state.current = { region, time, manual };
  }, [region, time, manual]);
  useEffect(() => {
    const el = ref.current!;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      set("Enable WebGL to see the atlas.");
      return;
    }
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(32, 1, 1, 1200);
    const canvas = renderer.domElement;
    el.append(canvas);
    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.minDistance = 165;
    controls.maxDistance = 730;
    let dirty = true,
      frame = 0,
      meshes: ReturnType<typeof atlas> = [];
    controls.addEventListener("change", () => {
      dirty = true;
    });
    reset.current = () => {
      camera.position
        .set(-1, 0.22, 0.32)
        .normalize()
        .multiplyScalar(Math.max(316, 356 / camera.aspect));
      controls.update();
      dirty = true;
    };
    const resize = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(2, devicePixelRatio));
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      reset.current();
    });
    resize.observe(el);
    const abort = new AbortController(),
      motion = matchMedia("(prefers-reduced-motion: reduce)");
    let last = "",
      start = 0;
    function draw(now: number) {
      frame = requestAnimationFrame(draw);
      const { region: id, time, manual } = state.current;
      const key = id + "-" + manual + "-" + time;
      if (key !== last) {
        if (!last.startsWith(id + "-" + manual + "-")) start = now;
        last = key;
        dirty = true;
      }
      if (!dirty && (!manual || motion.matches || now - start > 3500)) return;
      dirty = false;
      const cut = deep.includes(id) || id === 5;
      meshes.forEach((m, j) => {
        const mat = m.material,
          u = mat.uniforms;
        const ghost = cut && !deep.includes(j) && j !== id;
        mat.transparent = ghost;
        mat.depthWrite = !ghost;
        u.opacityFactor.value = ghost ? 0.105 : 1;
        u.activity.value = id === j ? 1 : 0;
        u.time.value = motion.matches
          ? 0
          : manual
            ? (now - start) / 1000
            : time / 1000;
      });
      renderer.render(scene, camera);
    }
    fetch("/api/afterglow", { signal: abort.signal })
      .then(async (r) => {
        if (!r.ok) throw Error("Atlas unavailable");
        const bytes = await r.arrayBuffer();
        if (abort.signal.aborted) return;
        meshes = atlas(bytes);
        const css = getComputedStyle(el);
        for (const m of meshes) {
          const u = m.material.uniforms;
          for (const prop of ["accent", "tissue", "shadowTint"])
            u[prop].value.set(css.getPropertyValue("--ag-" + prop).trim());
          scene.add(m);
        }
        draw(performance.now());
        set("");
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          posthog.captureException(e);
          set("Atlas unavailable. Reload to retry.");
        }
      });
    let x = 0,
      y = 0;
    canvas.onpointerdown = (e) => {
      x = e.clientX;
      y = e.clientY;
    };
    canvas.onclick = (e) => {
      if (Math.hypot(e.clientX - x, e.clientY - y) > 5) return;
      const ray = new T.Raycaster();
      ray.setFromCamera(
        new T.Vector2(
          (e.offsetX / el.clientWidth) * 2 - 1,
          1 - (e.offsetY / el.clientHeight) * 2,
        ),
        camera,
      );
      const hit = ray.intersectObjects(
        meshes.filter(
          (_, i) =>
            (!deep.includes(state.current.region) &&
              state.current.region !== 5) ||
            i === state.current.region ||
            deep.includes(i),
        ),
      )[0];
      if (hit) onPick(meshes.findIndex((m) => m === hit.object));
    };
    return () => {
      abort.abort();
      cancelAnimationFrame(frame);
      resize.disconnect();
      controls.dispose();
      meshes.forEach((m) => {
        m.material.dispose();
        m.geometry.dispose();
      });
      renderer.dispose();
      canvas.remove();
    };
  }, [resolvedTheme, onPick]);
  return (
    <section
      className="ag-stage"
      data-thumbnail
      aria-busy={status.startsWith("Loading")}
    >
      <div
        ref={ref}
        className="absolute inset-0 cursor-grab active:cursor-grabbing"
      />
      {status && (
        <span className="absolute inset-0 grid place-items-center pointer-events-none">
          {status}
        </span>
      )}
      <div className="absolute left-3 top-3 flex items-center gap-2">
        <NativeSelect
          className="h-11 bg-card"
          aria-label="Explore region"
          value={region}
          onChange={(e) => onPick(+e.target.value)}
        >
          {regions.map(([name], i) => (
            <NativeSelectOption key={name} value={i}>
              {name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="absolute top-3 right-3 flex bg-card rounded-lg border">
        <Button
          variant="ghost"
          className="size-11"
          title="Random region"
          aria-label="Random region"
          onClick={() =>
            onPick((region + 1 + Math.floor(Math.random() * 9)) % 10)
          }
        >
          <Shuffle />
        </Button>
        <Button
          variant="ghost"
          className="size-11"
          title="Reset view"
          aria-label="Reset view"
          onClick={() => {
            reset.current();
            onPick(-1);
          }}
        >
          <RotateCcw />
        </Button>
      </div>
      <div className="absolute bottom-3 left-4 text-xs bg-card/90 px-3 py-2 rounded-md">
        <b className="text-ring">
          {deep.includes(region) ? "Cutaway · " : ""}
          {regions[region][1]}
        </b>
      </div>
    </section>
  );
}
