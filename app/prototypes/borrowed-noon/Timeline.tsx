import { Pause, Play, RotateCcw, Rewind, FastForward } from "lucide-react";
import posthog from "posthog-js";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { duration, eras, events, speeds } from "./data";
import { sample } from "./orbit";
import type { Playback } from "./types";

const history = Array.from({ length: duration + 1 }, (_, time) => sample(time));
const temperature = history
  .map((s) => `${s.time},${(36 - (s.temperature + 100) * 0.13).toFixed(2)}`)
  .join(" ");
const radiation = history
  .map(
    (s) => `${s.time},${(36 - 34 * Math.min(1, s.radiation / 6)).toFixed(2)}`,
  )
  .join(" ");

export function Timeline({
  shot,
  time,
  playing,
  speed,
  reverse,
  disabled,
  update,
}: Playback & {
  disabled: boolean;
  update: (patch: Partial<Playback>) => void;
}) {
  const state = sample(time);
  return (
    <fieldset
      disabled={disabled}
      className="border-t bg-card px-3 pt-1 pb-[max(.25rem,env(safe-area-inset-bottom))] sm:px-8"
    >
      <div className="flex items-center sm:gap-2">
        <Button
          className="size-11 rounded-full"
          aria-label={playing ? "Pause" : "Play"}
          onClick={() => update({ playing: !playing })}
        >
          {playing ? <Pause /> : <Play />}
        </Button>
        <Button
          className="size-11"
          variant="ghost"
          aria-label={reverse ? "Play forward" : "Play backward"}
          onClick={() => update({ reverse: !reverse, playing: true })}
        >
          {reverse ? <FastForward /> : <Rewind />}
        </Button>
        <Button
          className="size-11"
          variant="ghost"
          aria-label="Restart cycle"
          onClick={() => update({ time: 0, reverse: false })}
        >
          <RotateCcw />
        </Button>
        <div className="font-mono text-sm tabular-nums">
          Year {String(Math.floor(time * 10)).padStart(4, "0")}
          <span className="hidden sm:inline"> / 4500</span>
        </div>
        <Button
          className="ml-auto h-11 rounded-full font-mono text-xs"
          variant="outline"
          aria-label="Change playback speed"
          onClick={() =>
            update({
              speed: speeds[(speeds.indexOf(speed) + 1) % speeds.length],
            })
          }
        >
          {reverse ? "−" : ""}
          {speed * 10} yr/s
        </Button>
      </div>
      <div className="flex justify-between font-mono text-xs tabular-nums">
        <span className="text-(--mesh)">
          ━ Surface {Math.round(state.temperature)}°C
        </span>
        <span>┄ Radiation {state.radiation.toFixed(2)}×</span>
      </div>
      <div className="relative mt-1">
        <svg
          aria-hidden="true"
          viewBox="0 0 450 40"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-12 w-full"
        >
          {eras.map(({ start }, i) => (
            <rect
              key={start}
              x={start}
              width={(eras[i + 1]?.start ?? duration) - start}
              height="40"
              className={
                i === 1 || i === 2 ? "fill-destructive/15" : "fill-primary/15"
              }
            />
          ))}
          {events.map(({ at }) => (
            <path
              key={at}
              d={`M${at} 0v40`}
              className="stroke-foreground/30"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <polyline
            points={temperature}
            fill="none"
            className="stroke-(--mesh)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={radiation}
            fill="none"
            className="stroke-foreground"
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={`M${time} 0v40`}
            className="stroke-foreground"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <Slider
          aria-label="Simulation year"
          disabled={disabled}
          min={0}
          max={duration * 10}
          step={1}
          value={[Math.round(time * 10)]}
          onValueChange={([year]) =>
            update({ time: year / 10, playing: false })
          }
          onValueCommit={([year]) =>
            posthog.capture("borrowed-noon_time_scrubbed", { year })
          }
          className="h-14 pt-10 [&_[data-slot=slider-track]]:bg-border"
        />
      </div>
      <div className="flex h-11">
        {eras.map(({ start, short, name }, i) => (
          <Button
            variant="ghost"
            key={start}
            aria-label={`Jump to ${name}`}
            aria-current={state.era === i ? "step" : undefined}
            className="h-11 min-w-0 shrink rounded-none border-l px-0 text-xs text-muted-foreground aria-current:text-foreground"
            style={{
              width: `${(100 * ((eras[i + 1]?.start ?? duration) - start)) / duration}%`,
            }}
            onClick={() => update({ time: start })}
          >
            <span className="md:hidden">{short}</span>
            <span className="hidden md:inline">{name}</span>
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-7 pt-1">
        {events.map((e, i) => (
          <Button
            key={e.at}
            variant="ghost"
            className="h-11 rounded-none border-t px-0 text-[10px] aria-current:border-primary aria-current:bg-muted sm:text-xs"
            aria-current={Math.abs(e.at - time) < 10 ? "step" : undefined}
            aria-label={e.name}
            title={e.name}
            onClick={() =>
              update({ time: e.at, shot: shot === "Celestial" ? shot : "Tour" })
            }
          >
            <span className="xl:hidden">
              {["Eclipse", "Night", "Thaw", "Sling", "Dawn", "Heat", "Tide"][i]}
            </span>
            <span className="hidden xl:inline">{e.name}</span>
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
