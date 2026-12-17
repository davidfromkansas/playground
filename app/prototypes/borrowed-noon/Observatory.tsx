"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, Orbit, Telescope, Volume2, VolumeX } from "lucide-react";
import posthog from "posthog-js";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { duration, eras, events, shots, speeds } from "./data";
import { sample } from "./orbit";
import { createScene } from "./scene";
import { createScore } from "./score";
import { Timeline } from "./Timeline";
import type { Playback } from "./types";

export function Observatory() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const clock = useRef<Playback>({
    time: 0,
    playing: false,
    shot: "Tour",
    speed: speeds[1],
    reverse: false,
  });
  const score = useRef<ReturnType<typeof createScore> | null>(null);
  const [snapshot, setSnapshot] = useState(clock.current);
  const [sound, setSound] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  function update(patch: Partial<Playback>) {
    clock.current = { ...clock.current, ...patch };
    setSnapshot(clock.current);
  }
  async function toggleSound() {
    try {
      setAudioError(false);
      if (score.current) {
        await score.current.stop();
        score.current = null;
        setSound(false);
      } else {
        score.current = createScore();
        await score.current.start();
        setSound(true);
      }
    } catch (error) {
      posthog.captureException(error);
      void score.current?.stop();
      score.current = null;
      setSound(false);
      setAudioError(true);
    }
  }
  useEffect(() => {
    const element = canvas.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let scene: ReturnType<typeof createScene> | undefined;
    let frame = 0,
      previous = 0;
    let lastTime = -1,
      lastSample = sample(0);
    function fail(error: unknown) {
      cancelAnimationFrame(frame);
      void score.current?.stop();
      score.current = null;
      posthog.captureException(error);
      setStatus("failed");
    }
    function pause() {
      previous = 0;
      if (motion.matches) update({ playing: false });
      if (document.hidden)
        score.current?.play(sample(clock.current.time), [0, 0, 0], false);
    }
    function render(now: number) {
      const state = clock.current;
      if (state.playing && previous && !document.hidden) {
        const time =
          (state.time +
            ((((now - previous) * state.speed * (state.reverse ? -1 : 1)) /
              1000) %
              duration) +
            duration) %
          duration;
        clock.current = { ...state, time };
        if (Math.floor(time * 10) !== Math.floor(state.time * 10))
          setSnapshot(clock.current);
      }
      previous = now;
      if (lastTime !== clock.current.time) {
        lastTime = clock.current.time;
        lastSample = sample(lastTime);
      }
      const s = lastSample;
      const stereo = scene?.draw(
        s,
        state.shot,
        now,
        motion.matches,
        state.reverse,
      );
      if (stereo)
        score.current?.play(s, stereo, state.playing && !document.hidden);
      frame = requestAnimationFrame(render);
    }
    try {
      scene = createScene(
        element,
        labels.current!,
        () => {
          if (clock.current.shot !== "Free") {
            posthog.capture("borrowed-noon_exploration_started");
            update({ shot: "Free" });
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
      void score.current?.stop();
      score.current = null;
    };
  }, []);
  const { era } = sample(snapshot.time);
  const current = eras[era];
  const event = events.find((e) => Math.abs(e.at - snapshot.time) < 10);
  return (
    <main
      data-thumbnail
      aria-busy={status === "loading"}
      className="flex h-[calc(100dvh-73px)] min-h-[560px] flex-col max-[720px]:h-[calc(100dvh-63px)]"
    >
      <div className="relative min-h-0 flex-1 overflow-hidden bg-background">
        <canvas
          ref={canvas}
          className="absolute inset-0 size-full cursor-grab active:cursor-grabbing"
          aria-label="Three suns above a changing planet. Drag to look around, pinch or scroll to fly."
        />
        <div
          ref={labels}
          hidden={snapshot.shot !== "Celestial"}
          className="pointer-events-none absolute inset-0"
        >
          {["Planet", "Sun A", "Sun B", "Sun C"].map((name) => (
            <span
              key={name}
              className="absolute top-0 left-0 w-14 rounded-full bg-card/85 text-center font-mono text-xs leading-5 text-foreground"
            >
              {name}
            </span>
          ))}
        </div>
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
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-1 p-3 sm:gap-2 sm:p-6">
              <div className="mr-auto flex items-center gap-2 rounded-full bg-card/95 px-3 py-2 text-sm font-medium">
                <Orbit className="size-4" />
                Borrowed Noon
              </div>
              <Button
                className="pointer-events-auto size-11 rounded-full"
                variant="secondary"
                aria-label={sound ? "Mute score" : "Enable score"}
                onClick={toggleSound}
              >
                {sound ? <Volume2 /> : <VolumeX />}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="secondary"
                    aria-label="Camera views"
                    className="pointer-events-auto h-11 min-w-11 rounded-full"
                  >
                    <Camera />
                    <span className="hidden sm:inline">{snapshot.shot}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {shots.map((shot) => (
                    <DropdownMenuItem
                      key={shot}
                      className="min-h-11"
                      onSelect={() => update({ shot })}
                    >
                      {shot}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              {snapshot.shot !== "Tour" && (
                <Button
                  variant="secondary"
                  className="pointer-events-auto h-11 min-w-11 rounded-full"
                  aria-label="Return to tour"
                  onClick={() => update({ shot: "Tour" })}
                >
                  <Telescope />
                  <span className="hidden sm:inline">Return to tour</span>
                </Button>
              )}
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-primary-foreground via-primary-foreground/60 to-transparent p-4 pt-10 text-(--color-white) sm:p-7 sm:pt-16">
              <div className="font-mono text-xs tracking-widest uppercase">
                {era === 1 || era === 2 ? "Chaotic" : "Stable"} era ·{" "}
                {event ? current.name : snapshot.shot}
              </div>
              <h2 className="mt-1 text-2xl font-medium tracking-tight sm:text-4xl">
                {(event ?? current).name}
              </h2>
              <p className="mt-1 text-sm opacity-90">
                {audioError
                  ? "Audio unavailable. Try enabling sound again."
                  : snapshot.shot === "Free"
                    ? "Drag to look around · Pinch or scroll to fly"
                    : (event ?? current).detail}
              </p>
            </div>
          </>
        )}
      </div>
      <Timeline {...snapshot} disabled={status !== "ready"} update={update} />
    </main>
  );
}
