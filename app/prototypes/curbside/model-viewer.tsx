"use client";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildModel, disposeModel } from "./models";
import { configureRenderer, createStudio } from "./studio";
import type { ModelId } from "./types";

type Props = { id: ModelId; label: string; onError: (error: unknown) => void };

/** A spinnable 3D model. Renders only while on screen; still under reduced motion. */
export function ModelViewer({ id, label, onError }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const report = useRef(onError);
  useEffect(() => {
    report.current = onError;
  }, [onError]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (error) {
      report.current(error);
      return;
    }
    configureRenderer(renderer);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = renderer.domElement;
    canvas.className = "absolute inset-0 size-full cursor-grab active:cursor-grabbing";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `3D model of the ${label}. Drag to turn it.`);
    el.appendChild(canvas);

    const studio = createStudio(renderer);
    const model = buildModel(id);
    const size = () => [Math.max(el.clientWidth, 1), Math.max(el.clientHeight, 1)];
    const [w, h] = size();
    renderer.setSize(w, h, false);
    const { target, distance } = studio.place(model, w / h);

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const controls = new OrbitControls(studio.camera, canvas);
    controls.target.copy(target);
    controls.enableZoom = false; // keep the wheel and pinch for page scrolling
    controls.enablePan = false;
    controls.enableDamping = !still;
    controls.autoRotate = !still;
    controls.autoRotateSpeed = 1.2;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI / 2 - 0.04; // never look from under the floor
    controls.minDistance = controls.maxDistance = distance;
    controls.update();

    const frame = () => renderer.render(studio.scene, studio.camera);
    const tick = () => {
      controls.update();
      frame();
    };
    let visible = false;
    const sync = () => renderer.setAnimationLoop(visible && !still ? tick : null);
    controls.addEventListener("change", () => still && frame());

    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
      if (visible) frame();
    });
    seen.observe(el);
    const resized = new ResizeObserver(() => {
      const [nw, nh] = size();
      renderer.setSize(nw, nh, false);
      studio.refit(nw / nh);
      controls.minDistance = controls.maxDistance =
        studio.camera.position.distanceTo(target);
      frame();
    });
    resized.observe(el);
    frame();

    return () => {
      seen.disconnect();
      resized.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      studio.remove(model);
      disposeModel(model);
      studio.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [id, label]);

  return <div ref={host} className="absolute inset-0" />;
}
