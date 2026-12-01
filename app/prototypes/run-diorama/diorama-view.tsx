"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DioramaScene } from "./diorama-scene";
import { DioramaLoader } from "./diorama-loader";
import { SoundToggle } from "./sound-toggle";
import { useAmbience } from "./use-ambience";
import { forget, sceneFor } from "./scene-data";
import { decodePolyline } from "./geo";
import { skyFor, type Sky } from "./sky";
import type { Run, Settings } from "./types";

type Status =
  | { state: "loading" }
  | { state: "details" }
  | { state: "ready" }
  | { state: "partial"; message: string }
  | { state: "error"; message: string };

export function DioramaView({
  run,
  settings,
  tilesKey,
  onTilesFailed,
  onScene,
  onRevealed,
  caption,
}: {
  run: Run;
  settings: Settings;
  /** undefined until known; null means use the map models. */
  tilesKey: string | null | undefined;
  onTilesFailed: () => void;
  /** The 3D scene once it exists (the city reel steers it). */
  onScene?: (scene: DioramaScene | null) => void;
  /** The model for this run is shown and finished. */
  onRevealed?: (run: Run) => void;
  /** Shown in the footer under the model, which it never covers. */
  caption?: ReactNode;
}) {
  const sceneCb = useRef(onScene);
  sceneCb.current = onScene;
  const revealedCb = useRef(onRevealed);
  revealedCb.current = onRevealed;
  const failed = useRef(onTilesFailed);
  failed.current = onTilesFailed;
  const [credits, setCredits] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<DioramaScene | null>(null);
  const [webgl, setWebgl] = useState(true);
  const sound = useAmbience();
  const soundCb = useRef(sound);
  soundCb.current = sound;
  const [status, setStatus] = useState<Status>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [sky, setSky] = useState<Sky | null>(null);
  /** When this run started loading, for the timings in the console. */
  const started = useRef(0);
  /** The run whose map data has finished loading (guards a stale reveal). */
  const [readyFor, setReadyFor] = useState<string | null>(null);
  /** The model looks finished (Google's scan has shaped it, if used). */
  const [settled, setSettled] = useState(false);
  /** Gave up waiting for the finishing touches; show what there is. */
  const [patience, setPatience] = useState(false);
  const { padding, relief, buildings, trees, spin, animate } = settings;

  useEffect(() => {
    const el = canvas.current!;
    let s: DioramaScene;
    try {
      s = new DioramaScene(el);
    } catch {
      setWebgl(false);
      return;
    }
    scene.current = s;
    s.onCredits = setCredits;
    s.onTilesFailed = () => failed.current();
    s.onSettled = () => setSettled(true);
    s.onSoundscape = (m) => soundCb.current.setMix(m);
    const fit = () => s.resize(el.clientWidth, el.clientHeight);
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    // Scrolled away (up to the globe, say), it stops drawing.
    const seen = new IntersectionObserver(([e]) => {
      s.active = e.isIntersecting;
      soundCb.current.setInView(e.isIntersecting);
    });
    seen.observe(el);
    sceneCb.current?.(s);
    return () => {
      sceneCb.current?.(null);
      observer.disconnect();
      seen.disconnect();
      s.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    let live = true;
    setStatus({ state: "loading" });
    setReadyFor(null);
    setSettled(false);
    setPatience(false);
    setCredits("");
    if (tilesKey === undefined) return;
    // Wait briefly so dragging the size slider doesn't fire a request per step.
    started.current = performance.now();
    const timer = setTimeout(() => {
      const job = sceneFor(run, padding);
      const at = () =>
        `${((performance.now() - started.current) / 1000).toFixed(1)} s`;
      job.base
        .then(() => console.info(`Run Diorama: ground ready at ${at()}`))
        .catch(() => {});
      job.full
        .then(() => console.info(`Run Diorama: map data ready at ${at()}`))
        .catch(() => {});
      // Bridge towers that arrive after the model is shown are added then.
      job.later
        .then((data) => {
          if (live && data)
            scene.current?.build(
              data,
              tilesKey ? 1 : relief,
              tilesKey ?? undefined,
            );
        })
        .catch(() => {});
      if (tilesKey) {
        // Google mode: true-scale hills. The bare ground goes up first and
        // Google's scan starts loading; the map data then builds the toy city
        // the scan measures.
        job.base
          .then((data) => {
            if (!live) return;
            // A saved scene arrives whole: the full step builds it once.
            if (!data.features) scene.current?.build(data, 1, tilesKey);
            setStatus((s) => (s.state === "ready" ? s : { state: "details" }));
          })
          .catch(
            (e: Error) =>
              live && setStatus({ state: "error", message: e.message }),
          );
        job.full
          .then((data) => {
            if (!live) return;
            // The toy city waits for Google's scan to shape it.
            setSettled(false);
            scene.current?.build(data, 1, tilesKey);
            setStatus({ state: "ready" });
            setReadyFor(run.id);
          })
          // Without map data the clay scan stays, which is a fine result.
          .catch(() => {
            if (!live) return;
            setStatus({ state: "ready" });
            setReadyFor(run.id);
          });
        return;
      }
      job.base
        .then((data) => {
          if (!live) return;
          if (!data.features) scene.current?.build(data, relief);
          setStatus((s) => (s.state === "ready" ? s : { state: "details" }));
        })
        .catch(
          (e: Error) =>
            live && setStatus({ state: "error", message: e.message }),
        );
      job.full
        .then((data) => {
          if (!live) return;
          scene.current?.build(data, relief);
          setStatus({ state: "ready" });
          setReadyFor(run.id);
        })
        .catch(() => {
          if (!live) return;
          setReadyFor(run.id);
          setStatus((s) =>
            s.state === "error"
              ? s
              : {
                  state: "partial",
                  message:
                    "Streets and buildings couldn't load: the free map servers are busy.",
                },
          );
        });
    }, 150);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [run, padding, relief, attempt, tilesKey]);

  // The light and weather of the hour the run started.
  useEffect(() => {
    let live = true;
    setSky(null);
    scene.current?.setSky(null);
    const first = decodePolyline(run.polyline)[0];
    if (!first) return;
    skyFor(run, first).then((s) => {
      if (!live) return;
      setSky(s);
      scene.current?.setSky(s);
    });
    return () => {
      live = false;
    };
  }, [run]);

  const done = status.state === "ready" || status.state === "partial";
  const revealed = status.state === "error" || (done && (settled || patience));
  // Don't hold the model back forever if a finishing step stalls.
  useEffect(() => {
    if (revealed) return;
    const t = setTimeout(() => setPatience(true), done ? 12_000 : 60_000);
    return () => clearTimeout(t);
  }, [revealed, done]);
  useEffect(() => {
    if (revealed && readyFor === run.id) {
      console.info(
        `Run Diorama: shown after ${((performance.now() - started.current) / 1000).toFixed(1)} s`,
      );
      revealedCb.current?.(run);
      // Open on the ball: ride behind it as the route draws, then pull back.
      scene.current?.playIntro();
    }
  }, [revealed, run, readyFor]);
  const step = status.state === "loading" ? 0 : done ? 2 : 1;
  // Options apply to each new build; the route starts drawing on reveal.
  useEffect(
    () => scene.current?.setOptions({ buildings, trees, spin, animate }),
    [buildings, trees, spin, animate, status, revealed],
  );

  function retry() {
    forget(run, padding);
    setAttempt((a) => a + 1);
  }

  // Weather at the start and Google's required credit, under the caption.
  const meta = [
    sky?.label &&
      [
        sky.time && `Started ${sky.time}`,
        sky.label,
        sky.temperature !== null && `${Math.round(sky.temperature)}°C`,
      ]
        .filter(Boolean)
        .join(" · "),
    tilesKey && credits && `Google · ${credits}`,
  ]
    .filter(Boolean)
    .join("  ·  ");
  return (
    <div className="relative h-full">
      <figure
        data-thumbnail
        aria-busy={!revealed}
        className="absolute inset-0 m-0 overflow-hidden bg-muted"
      >
        {!webgl && (
          <p className="absolute inset-0 grid place-items-center p-6 text-center text-muted-foreground">
            This diorama needs WebGL, which this browser has turned off.
          </p>
        )}
        <canvas
          ref={canvas}
          role="img"
          aria-label={`3D model of the area around ${run.name}. Drag to turn it, pinch or scroll to zoom.`}
          className={`absolute inset-0 size-full touch-none cursor-grab transition-[opacity,transform] duration-1000 ease-out active:cursor-grabbing ${
            revealed ? "scale-100 opacity-100" : "scale-95 opacity-0"
          }`}
        />
        {webgl && status.state !== "error" && (
          <DioramaLoader run={run} step={step} visible={!revealed} />
        )}
        {revealed && webgl && (
          <div className="absolute right-4 top-[4.75rem]">
            <SoundToggle on={sound.on} onToggle={sound.toggle} />
          </div>
        )}
        {revealed && !done && status.state !== "error" && (
          <div className="absolute inset-x-0 top-3 flex justify-center">
            <span className="rounded-full bg-card px-3 py-1.5 text-sm text-muted-foreground shadow-sm">
              Still adding streets and buildings…
            </span>
          </div>
        )}
        {status.state === "error" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <div className="space-y-3">
              <p className="text-muted-foreground">{status.message}</p>
              <Button variant="outline" onClick={retry}>
                <RefreshCw /> Try again
              </Button>
            </div>
          </div>
        )}
      </figure>
      {/* Over the model, kept to the corners so it fills the screen. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3 sm:p-4 [&_a]:pointer-events-auto [&_button]:pointer-events-auto">
        <div className="min-w-0 space-y-2">
          {status.state === "partial" && (
            <div className="flex max-w-xs items-center gap-2 rounded-lg bg-card/90 py-1 pl-3 pr-1 text-xs text-muted-foreground shadow-sm backdrop-blur">
              <span>{status.message}</span>
              <Button
                size="sm"
                variant="ghost"
                className="min-h-11 min-w-11 shrink-0"
                onClick={retry}
                aria-label="Retry"
              >
                <RefreshCw />
              </Button>
            </div>
          )}
          {meta && (
            <p className="max-w-[50vw] text-[10px] leading-tight text-muted-foreground sm:text-xs">
              {meta}
            </p>
          )}
        </div>
        {caption}
      </div>
    </div>
  );
}
