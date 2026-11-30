"use client";
import { useMemo } from "react";
import { routePath } from "./run-carousel";
import type { Run } from "./types";

const STEPS = [
  "Shaping the ground",
  "Adding streets and buildings",
  "Sculpting the buildings",
];

/**
 * Covers the diorama while it is being built, so the half-made model never
 * shows. The run's own route traces itself over and over above its name,
 * with the current step and three dots for how far along it is. The whole
 * layer fades away once the model is finished.
 */
export function DioramaLoader({
  run,
  step,
  visible,
}: {
  run: Run;
  /** 0 ground, 1 map data, 2 Google's scan shaping the buildings. */
  step: number;
  visible: boolean;
}) {
  const d = useMemo(() => routePath(run.polyline), [run.polyline]);
  return (
    <div
      aria-hidden={!visible}
      className={`absolute inset-0 grid place-items-center bg-muted transition-opacity duration-700 ease-out ${
        visible ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
    >
      <style>{`
        @keyframes diorama-trace {
          0% { stroke-dashoffset: 1; }
          55%, 70% { stroke-dashoffset: 0; }
          100% { stroke-dashoffset: -1; }
        }
      `}</style>
      <div className="flex flex-col items-center gap-4 px-6 text-center">
        <svg
          viewBox="0 0 100 64"
          className="h-auto w-48 sm:w-60"
          fill="none"
          role="presentation"
        >
          <path
            d={d}
            stroke="currentColor"
            strokeOpacity="0.12"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={d}
            pathLength={1}
            stroke="#fc5200"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="1 1"
            className="motion-safe:[animation:diorama-trace_2.8s_cubic-bezier(.65,0,.35,1)_infinite] motion-reduce:[stroke-dasharray:none]"
          />
        </svg>
        <div className="space-y-1.5">
          <p className="font-medium text-foreground">{run.name}</p>
          <p
            className="text-sm text-muted-foreground"
            aria-live="polite"
            role="status"
          >
            {STEPS[step]}
          </p>
        </div>
        <div className="flex gap-1.5" aria-hidden>
          {STEPS.map((s, i) => (
            <span
              key={s}
              className={`h-1.5 rounded-full transition-all duration-500 ${
                i === step
                  ? "w-5 bg-foreground/60"
                  : i < step
                    ? "w-1.5 bg-foreground/40"
                    : "w-1.5 bg-foreground/15"
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
