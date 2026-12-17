import { Pause, Play, RotateCcw, Gauge } from "lucide-react";
import posthog from "posthog-js";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { duration, eras, speeds } from "./data";
import { sample } from "./orbit";

type Playback = { day: number; playing: boolean; speed: number };
export function Timeline({
  day,
  playing,
  speed,
  disabled,
  update,
}: Playback & {
  disabled: boolean;
  update: (patch: Partial<Playback>) => void;
}) {
  const active = sample(day).era;
  return (
    <fieldset
      disabled={disabled}
      className="border-t bg-card px-4 pt-3 pb-[max(.5rem,env(safe-area-inset-bottom))] sm:px-8"
    >
      <div className="flex items-center gap-2">
        <Button
          className="size-11 rounded-full"
          aria-label={playing ? "Pause" : "Play"}
          onClick={() => update({ playing: !playing })}
        >
          {playing ? <Pause /> : <Play />}
        </Button>
        <Button
          variant="ghost"
          className="size-11"
          aria-label="Restart cycle"
          onClick={() => update({ day: 0 })}
        >
          <RotateCcw />
        </Button>
        <div className="font-mono text-sm tabular-nums">
          Day {String(Math.floor(day)).padStart(3, "0")}
          <span className="hidden text-muted-foreground sm:inline">
            {" "}
            / {duration}
          </span>
        </div>
        <Button
          variant="outline"
          className="ml-auto h-11 rounded-full font-mono text-xs"
          aria-label={`Playback speed: ${speed} days per second. Change speed`}
          onClick={() =>
            update({
              speed: speeds[(speeds.indexOf(speed) + 1) % speeds.length],
            })
          }
        >
          <Gauge />
          {speed} days/s
        </Button>
      </div>
      <Slider
        disabled={disabled}
        aria-label="Simulation day"
        min={0}
        max={duration}
        step={0.1}
        value={[Math.round(day * 10) / 10]}
        onValueChange={([day]) => update({ day, playing: false })}
        onValueCommit={([day]) =>
          posthog.capture("borrowed-noon_time_scrubbed", { day })
        }
        className="h-11 [&_[data-slot=slider-track]]:bg-border"
      />
      <div className="flex">
        {eras.map(({ start, short, name }, i) => (
          <Button
            key={start}
            aria-current={i === active ? "step" : undefined}
            className="h-11 min-w-0 shrink justify-start rounded-none border-l px-1.5 text-xs text-muted-foreground aria-current:font-semibold aria-current:text-foreground sm:px-3"
            style={{
              width: `${(100 * ((eras[i + 1]?.start ?? duration) - start)) / duration}%`,
            }}
            variant="ghost"
            onClick={() => update({ day: start })}
          >
            <span className="md:hidden">{short}</span>
            <span className="hidden md:inline">{name}</span>
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
