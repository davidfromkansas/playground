"use client";
import { useEffect, useRef, useState } from "react";
import { Clapperboard, Download, Square } from "lucide-react";
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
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

const FPS = 30;

/**
 * Encodes the reel frame by frame with WebCodecs into an MP4, so the video
 * holds only the city scenes (no loading pauses) at an even 30 frames a
 * second, whatever the screen's refresh rate.
 */
class Recorder {
  private frames = 0;
  private target = new ArrayBufferTarget();
  private muxer = new Muxer({
    target: this.target,
    video: { codec: "avc", width: W, height: H, frameRate: FPS },
    fastStart: "in-memory",
  });
  private encoder = new VideoEncoder({
    output: (chunk, meta) => this.muxer.addVideoChunk(chunk, meta),
    error: (e) => console.warn("Run Diorama: reel encoding failed:", e),
  });

  static async create(): Promise<Recorder | null> {
    if (typeof VideoEncoder === "undefined") return null;
    const { supported } = await VideoEncoder.isConfigSupported(CONFIG);
    if (!supported) return null;
    const r = new Recorder();
    r.encoder.configure(CONFIG);
    return r;
  }

  /** Seconds of video so far. */
  get time() {
    return this.frames / FPS;
  }

  add(canvas: HTMLCanvasElement) {
    if (this.encoder.state !== "configured") return;
    const frame = new VideoFrame(canvas, {
      timestamp: Math.round((this.frames * 1e6) / FPS),
      duration: Math.round(1e6 / FPS),
    });
    this.encoder.encode(frame, { keyFrame: this.frames % (FPS * 2) === 0 });
    frame.close();
    this.frames++;
  }

  async finish() {
    if (this.encoder.state === "configured") await this.encoder.flush();
    this.encoder.close();
    if (!this.frames) return null;
    this.muxer.finalize();
    return new Blob([this.target.buffer], { type: "video/mp4" });
  }
}

const CONFIG: VideoEncoderConfig = {
  codec: "avc1.640028",
  width: W,
  height: H,
  bitrate: 5_000_000,
  framerate: FPS,
};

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
  prefetch,
}: {
  runs: Run[];
  scene: DioramaScene | null;
  /** Puts a run on the diorama (null hands it back to the picker). */
  show: (run: Run | null) => void;
  /** Resolves once that run's diorama is finished, or false after a while. */
  waitFor: (run: Run) => Promise<boolean>;
  /** Starts loading a run's map data ahead of time. */
  prefetch?: (run: Run) => void;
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
      finish(null);
      return;
    }
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    const gl = scene.domElement;
    const recorder = await Recorder.create();
    scene.startFilm();
    for (const [i, sc] of scenes.entries()) {
      if (stop.current) break;
      setNote(`Building ${sc.place.city} (${i + 1} of ${scenes.length})…`);
      await loadFonts(sc.style);
      show(sc.run);
      // The next city's maps load while this one plays.
      if (scenes[i + 1]) prefetch?.(scenes[i + 1].run);
      if (!(await waitFor(sc.run)) || stop.current) continue;
      await shoot(sc, ctx, gl, recorder);
    }
    finish(recorder);
  }

  /** Films one city: follow, pull back, hold. */
  function shoot(
    sc: Scene,
    ctx: CanvasRenderingContext2D,
    gl: HTMLCanvasElement,
    recorder: Recorder | null,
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
      let start = -1,
        written = 0;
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
        // Write video frames to keep pace with the scene's clock: a slow
        // render repeats a frame rather than shortening the scene.
        if (recorder)
          for (let n = 0; n < 3 && written / FPS <= t; n++, written++)
            recorder.add(ctx.canvas);
        if (t >= SCENE_S || stop.current) {
          s.onBeforeFrame = s.onFrame = undefined;
          done();
        }
      };
    });
  }

  async function finish(recorder: Recorder | null) {
    if (scene) {
      scene.onBeforeFrame = scene.onFrame = undefined;
      scene.stopFilm();
    }
    show(null);
    if (recorder) {
      setNote("Saving the video…");
      const blob = await recorder.finish();
      if (blob)
        setVideo({
          url: URL.createObjectURL(blob),
          name: "run-diorama-cities.mp4",
        });
    }
    setOpen(false);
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
