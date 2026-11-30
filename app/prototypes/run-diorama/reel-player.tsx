"use client";
import { useEffect, useRef, useState } from "react";
import { Clapperboard, Download, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DioramaScene } from "./diorama-scene";
import {
  cityScenes,
  drawTitle,
  FOLLOW_S,
  loadFonts,
  PULL_S,
  SCENE_S,
  type Scene,
} from "./reel";
import type { Run } from "./types";

const W = 1920,
  H = 1080;

const smooth = (t: number) =>
  t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10);

/** The first recording format this browser supports, MP4 preferred. */
function pickFormat() {
  if (typeof MediaRecorder === "undefined") return null;
  return (
    [
      "video/mp4;codecs=avc1.640028",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm",
    ].find((t) => MediaRecorder.isTypeSupported(t)) ?? null
  );
}

/**
 * Plays the city reel full screen: for each city, the diorama of one run
 * there, following the ball and pulling back to the most striking corner,
 * with the city's name in its own typeface. Records it as a video too.
 */
export function ReelPlayer({
  runs,
  scene,
  show,
  waitFor,
}: {
  runs: Run[];
  scene: DioramaScene | null;
  /** Puts a run on the diorama (null hands it back to the picker). */
  show: (run: Run | null) => void;
  /** Resolves once that run's diorama is finished, or false after a while. */
  waitFor: (run: Run) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [video, setVideo] = useState<{ url: string; name: string } | null>(
    null,
  );
  const screen = useRef<HTMLCanvasElement>(null);
  const stop = useRef(false);

  useEffect(
    () => () => {
      if (video) URL.revokeObjectURL(video.url);
    },
    [video],
  );

  async function play() {
    if (!scene) return;
    stop.current = false;
    setVideo(null);
    setOpen(true);
    setNote("Finding the cities you've run in…");
    // ?reel=Kyoto,Amsterdam plays just those cities.
    const only = new URLSearchParams(location.search)
      .get("reel")
      ?.split(",")
      .filter(Boolean);
    const scenes = await cityScenes(
      runs,
      (d, n) => setNote(`Finding the cities you've run in… ${d} of ${n}`),
      only,
    );
    const canvas = screen.current;
    if (!canvas || stop.current || !scenes.length) {
      if (!scenes.length) setNote("Couldn't name any cities right now.");
      finish(null, [], "");
      return;
    }
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    const gl = scene.domElement;
    const format = pickFormat();
    const chunks: Blob[] = [];
    let recorder: MediaRecorder | null = null;
    if (format) {
      recorder = new MediaRecorder(canvas.captureStream(30), {
        mimeType: format,
        videoBitsPerSecond: 16_000_000,
      });
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    }
    scene.startFilm();
    for (const [i, sc] of scenes.entries()) {
      if (stop.current) break;
      setNote(`Building ${sc.place.city} (${i + 1} of ${scenes.length})…`);
      await loadFonts(sc.style);
      show(sc.run);
      if (!(await waitFor(sc.run)) || stop.current) continue;
      await shoot(sc, ctx, gl, recorder);
    }
    finish(recorder, chunks, format ?? "");
  }

  /** Films one city: follow, pull back, hold. */
  function shoot(
    sc: Scene,
    ctx: CanvasRenderingContext2D,
    gl: HTMLCanvasElement,
    recorder: MediaRecorder | null,
  ) {
    const s = scene!;
    const best = s.bestAzimuth();
    const meta = [
      new Date(sc.run.date).toLocaleDateString(undefined, {
        month: "long",
        year: "numeric",
      }),
      `${sc.run.distanceKm.toFixed(1)} km`,
    ].join("  ·  ");
    setNote("");
    return new Promise<void>((done) => {
      let start = -1;
      const at = (now: number) => (start < 0 ? 0 : (now - start) / 1000);
      s.onBeforeFrame = (now) => {
        if (start < 0) start = now;
        const t = at(now);
        const progress = smooth(t / FOLLOW_S);
        const pull = smooth((t - FOLLOW_S) / PULL_S);
        // A slow swing round to the best corner while the ball runs, then
        // a gentle drift over the wide view.
        const swing =
          best -
          50 * (1 - smooth(t / (FOLLOW_S + PULL_S))) +
          1.5 * Math.max(0, t - FOLLOW_S - PULL_S);
        s.filmShot(progress, pull, swing);
      };
      s.onFrame = () => {
        const t = at(performance.now());
        // Cover-fit the diorama into the 16:9 frame.
        const k = Math.max(W / gl.width, H / gl.height);
        const sw = W / k,
          sh = H / k;
        ctx.drawImage(
          gl,
          (gl.width - sw) / 2,
          (gl.height - sh) / 2,
          sw,
          sh,
          0,
          0,
          W,
          H,
        );
        drawTitle(ctx, W, H, sc, t, meta);
        // Fade in from black at the start of each city, out at the end.
        const black = Math.max(1 - t / 0.6, (t - (SCENE_S - 0.6)) / 0.6);
        if (black > 0) {
          ctx.fillStyle = `rgba(0,0,0,${Math.min(1, black)})`;
          ctx.fillRect(0, 0, W, H);
        }
        if (recorder) {
          if (recorder.state === "inactive") recorder.start(1000);
          else if (recorder.state === "paused") recorder.resume();
        }
        if (t >= SCENE_S || stop.current) {
          s.onBeforeFrame = s.onFrame = undefined;
          if (recorder?.state === "recording") recorder.pause();
          done();
        }
      };
    });
  }

  function finish(
    recorder: MediaRecorder | null,
    chunks: Blob[],
    format: string,
  ) {
    if (scene) {
      scene.onBeforeFrame = scene.onFrame = undefined;
      scene.stopFilm();
    }
    show(null);
    if (!recorder || recorder.state === "inactive") {
      setOpen(false);
      return;
    }
    recorder.onstop = () => {
      const type = format.split(";")[0];
      const blob = new Blob(chunks, { type });
      const ext = type.includes("mp4") ? "mp4" : "webm";
      if (blob.size)
        setVideo({
          url: URL.createObjectURL(blob),
          name: `run-diorama-cities.${ext}`,
        });
      setOpen(false);
    };
    recorder.stop();
  }

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          className="min-h-11"
          disabled={!scene || open || runs.length < 2}
          onClick={play}
        >
          <Clapperboard /> Play city reel
        </Button>
        {video && (
          <Button asChild className="min-h-11">
            <a href={video.url} download={video.name}>
              <Download /> Download video
            </a>
          </Button>
        )}
      </div>
      {open && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-black">
          <canvas
            ref={screen}
            width={W}
            height={H}
            aria-label="City reel"
            className="aspect-video max-h-full w-full max-w-full object-contain"
          />
          {note && (
            <p className="absolute inset-x-0 bottom-16 text-center text-sm text-white/80">
              {note}
            </p>
          )}
          <Button
            variant="secondary"
            className="absolute right-4 top-4 min-h-11"
            onClick={() => {
              stop.current = true;
              setNote("Stopping…");
            }}
          >
            <Square /> Stop
          </Button>
        </div>
      )}
    </>
  );
}
