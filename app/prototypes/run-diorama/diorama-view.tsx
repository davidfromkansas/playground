"use client";
import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { DioramaScene } from "./diorama-scene";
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
}: {
  run: Run;
  settings: Settings;
  /** undefined until known; null means use the map models. */
  tilesKey: string | null | undefined;
  onTilesFailed: () => void;
}) {
  const failed = useRef(onTilesFailed);
  failed.current = onTilesFailed;
  const [credits, setCredits] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<DioramaScene | null>(null);
  const [webgl, setWebgl] = useState(true);
  const [status, setStatus] = useState<Status>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [sky, setSky] = useState<Sky | null>(null);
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
    const fit = () => s.resize(el.clientWidth, el.clientHeight);
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    return () => {
      observer.disconnect();
      s.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    let live = true;
    setStatus({ state: "loading" });
    setCredits("");
    if (tilesKey === undefined) return;
    // Wait briefly so dragging the size slider doesn't fire a request per step.
    const timer = setTimeout(() => {
      const job = sceneFor(run, padding);
      if (tilesKey) {
        // Google mode: true-scale hills. The scan shows as clay right away;
        // once streets and outlines load, it becomes the toy city's measure.
        job.base
          .then((data) => {
            if (!live) return;
            scene.current?.build(data, 1, tilesKey);
            setStatus((s) => (s.state === "ready" ? s : { state: "details" }));
          })
          .catch(
            (e: Error) =>
              live && setStatus({ state: "error", message: e.message }),
          );
        job.full
          .then((data) => {
            if (!live) return;
            scene.current?.build(data, 1, tilesKey);
            setStatus({ state: "ready" });
          })
          // Without map data the clay scan stays, which is a fine result.
          .catch(() => live && setStatus({ state: "ready" }));
        return;
      }
      job.base
        .then((data) => {
          if (!live) return;
          scene.current?.build(data, relief);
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
        })
        .catch(
          () =>
            live &&
            setStatus((s) =>
              s.state === "error"
                ? s
                : {
                    state: "partial",
                    message:
                      "Streets and buildings couldn't load: the free map servers are busy.",
                  },
            ),
        );
    }, 350);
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

  useEffect(
    () => scene.current?.setOptions({ buildings, trees, spin, animate }),
    [buildings, trees, spin, animate, status],
  );

  function retry() {
    forget(run, padding);
    setAttempt((a) => a + 1);
  }

  return (
    <>
      <figure
        data-thumbnail
        aria-busy={status.state === "loading" || status.state === "details"}
        className="relative m-0 aspect-square overflow-hidden rounded-xl border border-border bg-muted sm:aspect-[5/4]"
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
          className="absolute inset-0 size-full touch-none cursor-grab active:cursor-grabbing"
        />
        {(status.state === "loading" || status.state === "details") && (
          <div className="absolute inset-x-0 top-3 flex justify-center">
            <span className="flex items-center gap-2 rounded-full bg-card px-3 py-1.5 text-sm text-muted-foreground shadow-sm">
              <Spinner />{" "}
              {status.state === "loading"
                ? "Loading the ground"
                : "Adding streets and buildings"}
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
      {sky?.label && (
        <p className="mt-2 text-sm text-muted-foreground">
          {[
            sky.time && `Started ${sky.time}`,
            sky.label,
            sky.temperature !== null && `${Math.round(sky.temperature)}°C`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {tilesKey && credits && (
        <p className="mt-2 text-xs text-muted-foreground">Google · {credits}</p>
      )}
      {status.state === "partial" && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-card px-3 py-2 text-sm text-muted-foreground border border-border">
          <span>{status.message}</span>
          <Button
            size="sm"
            variant="outline"
            className="min-h-11"
            onClick={retry}
          >
            <RefreshCw /> <span className="hidden sm:inline">Retry</span>
          </Button>
        </div>
      )}
    </>
  );
}
