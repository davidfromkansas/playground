"use client";
import { useEffect, useRef } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { Capture, Frame } from "./types";

type Props = {
  capture: Capture | null;
  frame: Frame | null;
  live: boolean;
  setLive: (on: boolean) => void;
  snap: () => void;
};

const short = (h: string) => `${h.slice(0, 16)}…${h.slice(-8)}`;

/** What the lobby camera saw, and how it changed the seed. */
export function EntropyPanel({ capture, frame, live, setLive, snap }: Props) {
  const preview = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = preview.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx || !frame) return;
    el.width = frame.width;
    el.height = frame.height;
    // WebGL rows come bottom-up; flip so the photo is the right way round.
    const img = ctx.createImageData(frame.width, frame.height);
    const row = frame.width * 4;
    for (let y = 0; y < frame.height; y++) {
      img.data.set(
        frame.pixels.subarray((frame.height - 1 - y) * row, (frame.height - y) * row),
        y * row,
      );
    }
    ctx.putImageData(img, 0, 0);
  }, [frame]);

  return (
    <section className="rounded-lg border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Lobby camera</h2>
        <div className="flex items-center gap-3">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            Live
            <Switch checked={live} onCheckedChange={setLive} aria-label="Take photos automatically" />
          </label>
          <Button variant="outline" onClick={snap} aria-label="Take photo now" className="min-h-11">
            <Camera />
            <span className="hidden sm:inline">Take photo</span>
          </Button>
        </div>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-[160px_1fr]">
        <canvas
          ref={preview}
          aria-label="The latest photo of the wall that was hashed"
          role="img"
          className="aspect-[4/3] w-full max-w-60 rounded-md bg-muted [image-rendering:pixelated] sm:w-[160px]"
        />
        <dl className="grid min-w-0 gap-2 font-mono text-xs">
          <Row label="Photos mixed in" value={capture ? String(capture.count) : "—"} />
          <Row label="Photo hash (SHA-256)" value={capture ? short(capture.frameHash) : "—"} />
          <Row label="New seed (HKDF)" value={capture ? short(capture.seed) : "—"} />
          <Row label="Bytes mixed" value={capture ? capture.bytesMixed.toLocaleString() : "—"} />
        </dl>
      </div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="m-0 break-all text-foreground">{value}</dd>
    </div>
  );
}
