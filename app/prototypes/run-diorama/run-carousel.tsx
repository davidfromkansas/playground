"use client";
import { useEffect, useMemo, useRef } from "react";
import { format, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { decodePolyline } from "./geo";
import type { Run } from "./types";

/** The route as an SVG path that fits a 100 × 64 box, keeping its shape. */
export function routePath(polyline: string) {
  const pts = decodePolyline(polyline);
  if (pts.length < 2) return "";
  const lat0 = pts[0][0];
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xy = pts.map(([lat, lng]) => [lng * k, -lat]);
  const xs = xy.map((p) => p[0]),
    ys = xy.map((p) => p[1]);
  const [x0, x1, y0, y1] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const s = Math.min(88 / (x1 - x0 || 1), 52 / (y1 - y0 || 1));
  const ox = (100 - (x1 - x0) * s) / 2,
    oy = (64 - (y1 - y0) * s) / 2;
  return xy
    .map(
      ([x, y], i) =>
        `${i ? "L" : "M"}${(ox + (x - x0) * s).toFixed(1)} ${(oy + (y - y0) * s).toFixed(1)}`,
    )
    .join("");
}

/**
 * A strip of run cards to flip between dioramas: each shows the route's
 * shape, name, distance and date. Arrows and the keyboard step through them.
 */
export function RunCarousel({
  runs,
  run,
  pick,
}: {
  runs: Run[];
  run: Run;
  pick: (id: string) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const index = Math.max(
    0,
    runs.findIndex((r) => r.id === run.id),
  );
  const paths = useMemo(
    () => new Map(runs.map((r) => [r.id, routePath(r.polyline)])),
    [runs],
  );
  const step = (d: number) =>
    pick(runs[(index + d + runs.length) % runs.length].id);

  // Keep the chosen card in view, scrolling only the strip (not the page).
  useEffect(() => {
    const box = list.current;
    const el = box?.querySelector<HTMLElement>(`[data-run="${run.id}"]`);
    if (!box || !el) return;
    box.scrollTo({
      left:
        el.offsetLeft - box.offsetLeft - (box.clientWidth - el.clientWidth) / 2,
      behavior: "smooth",
    });
  }, [run.id]);

  if (runs.length < 2) return null;
  return (
    <section aria-label="Runs" className="mt-4 min-w-0">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium">
          Your runs{" "}
          <span className="font-normal text-muted-foreground">
            {index + 1} of {runs.length}
          </span>
        </h2>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="icon"
            className="size-11 rounded-full"
            aria-label="Previous run"
            onClick={() => step(-1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-11 rounded-full"
            aria-label="Next run"
            onClick={() => step(1)}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
      <div
        ref={list}
        role="listbox"
        aria-label="Choose a run"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") step(1);
          else if (e.key === "ArrowLeft") step(-1);
          else return;
          e.preventDefault();
        }}
        className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 pt-1 [scrollbar-width:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
      >
        {runs.map((r) => {
          const on = r.id === run.id;
          return (
            <button
              key={r.id}
              type="button"
              role="option"
              aria-selected={on}
              data-run={r.id}
              tabIndex={-1}
              onClick={() => pick(r.id)}
              className={`group w-40 shrink-0 snap-start overflow-hidden rounded-xl border bg-card text-left transition ${
                on
                  ? "border-primary ring-2 ring-primary/40"
                  : "border-border hover:border-foreground/30"
              }`}
            >
              <svg
                viewBox="0 0 100 64"
                aria-hidden
                className="block aspect-[100/64] w-full bg-muted"
              >
                <defs>
                  <pattern
                    id={`grid-${r.id}`}
                    width="8"
                    height="8"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M8 0H0V8"
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity="0.07"
                      strokeWidth="0.6"
                    />
                  </pattern>
                </defs>
                <rect width="100" height="64" fill={`url(#grid-${r.id})`} />
                <path
                  d={paths.get(r.id)}
                  fill="none"
                  stroke="#fc5200"
                  strokeWidth={on ? 2.4 : 1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="transition-all"
                />
              </svg>
              <div className="px-3 py-2">
                <p className="truncate text-sm font-medium">{r.name}</p>
                <p className="text-xs text-muted-foreground">
                  {r.distanceKm.toFixed(1)} km ·{" "}
                  {format(parseISO(r.date), "MMM d")}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
