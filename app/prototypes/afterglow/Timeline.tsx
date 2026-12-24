import { Play, Pause, SkipBack } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { regions } from "./data";
import type { Turn, Cue } from "./types";
const clock = (t: number) => (t / 1000).toFixed(2) + "s";
export function Timeline({
  turn,
  time,
  playing,
  play,
  jump,
  manual,
  busy,
  cue,
}: {
  turn: Turn;
  time: number;
  playing: boolean;
  play: (b: boolean) => void;
  jump: (t: number) => void;
  manual: number;
  busy: boolean;
  cue?: Cue;
}) {
  const max = Math.max(1, turn.duration);
  return (
    <div className="border-t p-4">
      <div className="flex items-center gap-2">
        <Button
          disabled={busy}
          className="size-11 rounded-full"
          aria-label={playing ? "Pause" : "Play"}
          onClick={() => {
            jump(time >= max ? 0 : time);
            play(!playing);
          }}
        >
          {playing ? <Pause /> : <Play fill="currentColor" />}
        </Button>
        <Button
          disabled={busy}
          variant="ghost"
          className="size-11"
          aria-label="Rewind"
          onClick={() => jump(0)}
        >
          <SkipBack />
        </Button>
        <span className="text-sm font-medium">
          {manual >= 0 ? "Inspecting region" : (cue?.label ?? "Request sent")}
        </span>
        <span className="ml-auto text-xs font-mono text-muted-foreground">
          {clock(time)} / {clock(max)}
        </span>
      </div>
      <div className="relative mt-3">
        <div className="flex gap-px h-9 items-center pointer-events-none">
          {Array.from({ length: 100 }, (_, i) => {
            const count = turn.chunks.filter(
              (c) => Math.min(99, Math.floor((c.at / max) * 100)) === i,
            ).length;
            return (
              <span
                key={i}
                className={
                  "rounded flex-1 " +
                  (i < (time / max) * 100 ? "bg-ring" : "bg-border")
                }
                style={{ height: Math.min(36, 3 + count * 7) }}
              />
            );
          })}
        </div>
        <Slider
          className="absolute! inset-0 h-11 [&_[data-slot=slider-track]]:opacity-0 [&_[data-slot=slider-thumb]]:h-11 [&_[data-slot=slider-thumb]]:w-1"
          aria-label="Answer time"
          disabled={busy}
          max={max}
          step={1}
          value={[time]}
          onValueChange={(v) => jump(v[0])}
        />
      </div>
      <div className="flex overflow-x-auto gap-1 mt-3">
        {turn.cues.map((c, i) => (
          <Button
            key={i}
            variant={cue === c && manual < 0 ? "secondary" : "ghost"}
            className="h-11 text-xs px-2"
            disabled={busy}
            onClick={() => jump(c.at)}
            title={clock(c.at)}
          >
            <span className={cue === c ? "text-ring" : "text-muted-foreground"}>
              ●
            </span>
            {regions[c.region][0].replace(" lobe", "")}
          </Button>
        ))}
      </div>
    </div>
  );
}
