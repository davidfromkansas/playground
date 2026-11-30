"use client";
import { useEffect, useRef, useState } from "react";
import { WallScene } from "./wall-scene";
import { LocationChip } from "./location-chip";
import type { Conditions, Settings } from "./types";

type Props = {
  settings: Settings;
  conditions: Conditions;
  weatherFailed: boolean;
  onReady: (scene: WallScene | null) => void;
  /** Every pointer move over the wall is also noise for the mix. */
  onPointer: (x: number, y: number) => void;
};

export function WallView({ settings, conditions, weatherFailed, onReady, onPointer }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<WallScene | null>(null);
  const [warm, setWarm] = useState(false);
  const [still, setStill] = useState(false);
  const latest = useRef(conditions);
  latest.current = conditions;

  useEffect(() => {
    const el = canvas.current!;
    let wall: WallScene;
    try {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      wall = new WallScene(el, settings, seed);
    } catch {
      return; // WebGL unavailable: the fallback message stays visible.
    }
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    scene.current = wall;
    wall.setConditions(latest.current);
    // Photos start once the wax has warmed up and been drawn.
    wall.onFirstFrame = () => {
      setWarm(true);
      onReady(wall);
    };
    const fit = () => wall.resize(el.clientWidth, el.clientHeight);
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    return () => {
      observer.disconnect();
      wall.dispose();
      scene.current = null;
      onReady(null);
    };
    // Created once; later changes flow through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => scene.current?.setSettings(settings), [settings]);
  useEffect(() => scene.current?.setConditions(conditions), [conditions]);

  return (
    <figure
      data-thumbnail
      className="relative m-0 aspect-[4/3] overflow-hidden rounded-lg border border-border bg-card"
      // Without animation there is nothing to watch warm up, so the still
      // scene appears once the wax is in place.
      style={{ visibility: still && !warm ? "hidden" : undefined }}
    >
      <p className="absolute inset-0 grid place-items-center p-6 text-center text-muted-foreground">
        The lava lamp wall needs WebGL, which this browser has turned off.
      </p>
      <canvas
        ref={canvas}
        role="img"
        aria-label="A room at South Park Commons in Manhattan with windows on all four sides and a wall of about 100 lava lamps. Drag to look around; move across the lamps to stir them."
        className="absolute inset-0 size-full touch-none"
        onPointerMove={(e) => {
          scene.current?.stir(e.clientX, e.clientY);
          onPointer(e.clientX, e.clientY);
        }}
      />
      {!warm && (
        <p className="pointer-events-none absolute top-2 left-2 rounded-md bg-background/80 px-2 py-1 text-xs text-muted-foreground">
          Warming up the lamps…
        </p>
      )}
      <LocationChip c={conditions} failed={weatherFailed} />
    </figure>
  );
}
