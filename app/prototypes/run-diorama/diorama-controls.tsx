import { Dices, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { defaults, ranges, toggles } from "./data";
import type { Run, Settings } from "./types";

type Props = {
  settings: Settings;
  change: (s: Settings) => void;
  runs: Run[];
  run: Run;
  /** Photoreal scans have real hills, buildings and trees, so those controls hide. */
  photoreal: boolean;
};

function randomize(s: Settings, runs: Run[]): Settings {
  const next = { ...s, run: runs[Math.floor(Math.random() * runs.length)].id };
  for (const r of ranges) {
    const steps = Math.round((r.max - r.min) / r.step);
    next[r.key] = r.min + Math.round(Math.random() * steps) * r.step;
  }
  return next;
}

export function DioramaControls({
  settings,
  change,
  runs,
  run,
  photoreal,
}: Props) {
  const scanned = new Set<string>(
    photoreal ? ["relief", "buildings", "trees"] : [],
  );
  const fields = (
    <div className="control-fields">
      <label>
        Run
        <NativeSelect
          className="mt-2 h-11 w-full"
          value={run.id}
          onChange={(e) => change({ ...settings, run: e.target.value })}
        >
          {runs.map((r) => (
            <NativeSelectOption key={r.id} value={r.id}>
              {r.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      {ranges
        .filter((r) => !scanned.has(r.key))
        .map((r) => (
          <label key={r.key}>
            {r.label}
            <output>
              {settings[r.key]}
              {r.unit}
            </output>
            <input
              type="range"
              min={r.min}
              max={r.max}
              step={r.step}
              value={settings[r.key]}
              onChange={(e) =>
                change({ ...settings, [r.key]: Number(e.target.value) })
              }
            />
          </label>
        ))}
      {toggles
        .filter((t) => !scanned.has(t.key))
        .map((t) => (
          <div
            key={t.key}
            className="mt-2 flex min-h-11 items-center justify-between text-sm"
          >
            <label htmlFor={`toggle-${t.key}`}>{t.label}</label>
            <Switch
              id={`toggle-${t.key}`}
              checked={settings[t.key]}
              onCheckedChange={(on) => change({ ...settings, [t.key]: on })}
            />
          </div>
        ))}
      <div className="actions mt-4 flex">
        <Button
          aria-label="Randomize"
          onClick={() => change(randomize(settings, runs))}
        >
          <Dices />
          <span className="hidden sm:inline">Randomize</span>
        </Button>
        <Button
          variant="outline"
          aria-label="Reset"
          onClick={() => change(defaults)}
        >
          <RotateCcw />
          <span className="hidden sm:inline">Reset</span>
        </Button>
      </div>
    </div>
  );
  return (
    <>
      <aside className="control-panel">
        <h2>Controls</h2>
        {fields}
      </aside>
      <div className="mobile-controls">
        <Sheet>
          <SheetTrigger asChild>
            <Button aria-label="Open controls">
              <SlidersHorizontal />
              Controls
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" aria-describedby={undefined}>
            <SheetTitle>Controls</SheetTitle>
            {fields}
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
