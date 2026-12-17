"use client";

import { useEffect, useRef, useState } from "react";
import { Orbit, ScanEye, Telescope } from "lucide-react";
import posthog from "posthog-js";
import { Button } from "@/components/ui/button";
import { duration, eras, speeds } from "./data";
import { sample } from "./orbit";
import { createScene } from "./scene";
import { Timeline } from "./Timeline";

export function Observatory() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const clock = useRef({
    day: 0,
    playing: false,
    tour: true,
    speed: speeds[1],
  });
  const [snapshot, setSnapshot] = useState(clock.current);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  function update(patch: Partial<typeof clock.current>) {
    clock.current = { ...clock.current, ...patch };
    setSnapshot(clock.current);
  }
  useEffect(() => {
    const element = canvas.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let scene: ReturnType<typeof createScene> | undefined;
    let frame = 0,
      previous = 0;
    function fail(error: unknown) {
      cancelAnimationFrame(frame);
      posthog.captureException(error);
      setStatus("failed");
    }
    function pause() {
      previous = 0;
      if (motion.matches) update({ playing: false });
    }
    function render(time: number) {
      const state = clock.current;
      if (state.playing && previous && !document.hidden) {
        const day =
          (state.day + ((time - previous) * state.speed) / 1000) % duration;
        clock.current = { ...state, day };
        if (Math.floor(day * 10) !== Math.floor(state.day * 10))
          setSnapshot(clock.current);
      }
      previous = time;
      scene?.draw(clock.current.day, state.tour);
      frame = requestAnimationFrame(render);
    }
    try {
      scene = createScene(
        element,
        () => {
          if (clock.current.tour) {
            posthog.capture("borrowed-noon_exploration_started");
            update({ tour: false });
          }
        },
        () => {
          update({ playing: !motion.matches });
          render(performance.now());
          setStatus("ready");
        },
        fail,
      );
    } catch (error) {
      fail(error);
    }
    element.addEventListener("webglcontextlost", fail);
    motion.addEventListener("change", pause);
    document.addEventListener("visibilitychange", pause);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("webglcontextlost", fail);
      motion.removeEventListener("change", pause);
      document.removeEventListener("visibilitychange", pause);
      scene?.dispose();
    };
  }, []);
  const { era, temperature } = sample(snapshot.day);
  const current = eras[era];
  return (
    <main
      data-thumbnail
      aria-busy={status === "loading"}
      className="flex h-[calc(100dvh-73px)] min-h-[535px] flex-col max-[720px]:h-[calc(100dvh-63px)]"
    >
      <div className="relative min-h-0 flex-1 overflow-hidden bg-background">
        <canvas
          ref={canvas}
          className="absolute inset-0 size-full cursor-grab active:cursor-grabbing"
          aria-label="Three suns around a rotating planet. Drag to orbit, pinch or scroll to zoom."
        />
        {status !== "ready" ? (
          <div
            role="status"
            className="absolute inset-0 grid place-items-center bg-background p-6 text-center"
          >
            {status === "failed"
              ? "Could not draw the sky. Check WebGL 2 and reload the page."
              : "Charting the suns…"}
          </div>
        ) : (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-4 sm:p-7">
              <div className="flex items-center gap-2 rounded-full bg-card/95 px-4 py-2 text-sm font-medium">
                <Orbit className="size-4" />
                Borrowed Noon
              </div>
              <Button
                variant="secondary"
                className="pointer-events-auto h-11 rounded-full"
                aria-label={snapshot.tour ? "Explore freely" : "Return to tour"}
                onClick={() => update({ tour: !snapshot.tour })}
              >
                {snapshot.tour ? <ScanEye /> : <Telescope />}
                {snapshot.tour ? "Explore" : "Return to tour"}
              </Button>
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-primary-foreground/85 to-transparent p-4 pt-10 text-(--color-white) sm:p-8">
              <div className="drop-shadow-lg">
                <div className="font-mono text-xs tracking-[.16em] uppercase">
                  {era === 1 || era === 2 ? "Chaotic" : "Stable"} era · 0
                  {era + 1} / 04
                </div>
                <h2 className="mt-1 text-2xl font-medium tracking-tight sm:text-4xl">
                  {current.name}
                </h2>
                <p className="mt-1 max-w-sm text-sm opacity-85">
                  {snapshot.tour
                    ? current.detail
                    : "Drag to orbit · Pinch or scroll to zoom"}
                </p>
              </div>
              <div className="shrink-0 text-right font-mono text-2xl tabular-nums sm:text-4xl">
                {Math.round(temperature)}°C
                <div className="text-xs tracking-widest uppercase opacity-80">
                  Surface
                </div>
              </div>
            </div>
          </>
        )}
      </div>
      <Timeline {...snapshot} disabled={status !== "ready"} update={update} />
    </main>
  );
}
