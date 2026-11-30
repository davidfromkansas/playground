"use client";
import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { WallScene } from "./wall-scene";
import type { Settings } from "./types";

type Props = {
  settings: Settings;
  onReady: (scene: WallScene | null) => void;
  /** Every pointer move over the wall is also noise for the mix. */
  onPointer: (x: number, y: number) => void;
};

export function WallView({ settings, onReady, onPointer }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<WallScene | null>(null);
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme !== "light";

  useEffect(() => {
    const el = canvas.current!;
    let wall: WallScene;
    try {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      wall = new WallScene(el, settings, seed, dark);
    } catch {
      return; // WebGL unavailable: the fallback message stays visible.
    }
    scene.current = wall;
    onReady(wall);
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
  useEffect(() => scene.current?.setTheme(dark), [dark]);

  return (
    <figure
      data-thumbnail
      className="relative m-0 aspect-[4/3] overflow-hidden rounded-lg border border-border bg-card"
    >
      <p className="absolute inset-0 grid place-items-center p-6 text-center text-muted-foreground">
        The lava lamp wall needs WebGL, which this browser has turned off.
      </p>
      <canvas
        ref={canvas}
        role="img"
        aria-label="A 3D wall of about 100 glowing lava lamps on shelves. Drag to look around; move across the lamps to stir them."
        className="absolute inset-0 size-full touch-none"
        onPointerMove={(e) => {
          scene.current?.stir(e.clientX, e.clientY);
          onPointer(e.clientX, e.clientY);
        }}
      />
    </figure>
  );
}
