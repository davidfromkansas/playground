"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClayGlobe } from "./clay-globe";
import { cityGroups, type CityGroup } from "./reel";
import { decodePolyline } from "./geo";
import type { Run } from "./types";

const name = (c: CityGroup) =>
  c.place.city || c.place.state || c.place.country || "Somewhere";

/**
 * A claymation Earth with a pin in every city David has run in. A city with
 * one run opens its diorama; a city with several opens a 3D gallery of them.
 */
export function RunGlobe({
  runs,
  pick,
}: {
  runs: Run[];
  /** Opens a run's diorama. */
  pick: (run: Run) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const globe = useRef<ClayGlobe | null>(null);
  const [cities, setCities] = useState<CityGroup[]>([]);
  const [naming, setNaming] = useState("");
  const [hover, setHover] = useState<{
    city: CityGroup;
    x: number;
    y: number;
  } | null>(null);
  const [gallery, setGallery] = useState<CityGroup | null>(null);
  const pickRef = useRef(pick);
  pickRef.current = pick;

  useEffect(() => {
    const el = canvas.current!;
    let g: ClayGlobe;
    try {
      g = new ClayGlobe(el);
    } catch {
      return;
    }
    globe.current = g;
    const seen = new IntersectionObserver(
      ([e]) => (g.active = e.isIntersecting),
    );
    seen.observe(el);
    const fit = () => g.resize(el.clientWidth, el.clientHeight);
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    g.load().catch((e) => console.warn("Run Diorama: globe map failed:", e));
    g.onHover = (city, x, y) => setHover(city ? { city, x, y } : null);
    g.onPick = (city) => {
      if (city.runs.length === 1) pickRef.current(city.runs[0]);
      else setGallery(city);
    };
    return () => {
      observer.disconnect();
      seen.disconnect();
      g.dispose();
      globe.current = null;
    };
  }, []);

  // Real runs only (the sample run has no place worth a pin).
  useEffect(() => {
    if (runs.length < 2) return;
    let live = true;
    cityGroups(runs, (list, done, total) => {
      if (!live) return;
      setCities(list);
      setNaming(done < total ? `Finding places… ${done} of ${total}` : "");
    }).then((list) => {
      if (!live) return;
      setCities(list);
      setNaming("");
    });
    return () => {
      live = false;
    };
  }, [runs]);

  useEffect(() => globe.current?.setCities(cities), [cities]);

  const total = cities.filter((c) => c.place.city).length;

  return (
    <section className="mb-8">
      <div className="relative m-0 ml-[calc(50%-50vw)] w-screen max-w-none overflow-hidden border-y border-border bg-[radial-gradient(ellipse_at_50%_40%,#fbf3e6_0%,#efdcc4_70%,#e6cfb3_100%)] dark:bg-[radial-gradient(ellipse_at_50%_40%,#2b2f45_0%,#1b1e2e_75%)]">
        <canvas
          ref={canvas}
          role="img"
          aria-label={`Clay globe with a pin in each of the ${total} places you've run. Drag to turn it; select a pin to open that place.`}
          className="block h-[min(78vh,72vw)] min-h-[340px] w-full touch-none cursor-grab active:cursor-grabbing"
        />
        <div className="pointer-events-none absolute left-4 top-4 sm:left-8 sm:top-6">
          <p className="text-2xl font-semibold tracking-tight text-[#5a3b2a] dark:text-[#f3e6d3] sm:text-3xl">
            {total
              ? `${total} places, ${runs.length} runs`
              : "Your running world"}
          </p>
          <p className="text-sm text-[#7a5a44] dark:text-[#cbb9a5]">
            {naming || "Pick a pin to open that place."}
          </p>
        </div>
        {hover && (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[130%] rounded-full bg-white/95 px-3 py-1.5 text-sm font-medium text-[#3b2a20] shadow-md dark:bg-[#2b2f45] dark:text-[#f3e6d3]"
            style={{ left: hover.x, top: hover.y }}
          >
            {name(hover.city)} ·{" "}
            {hover.city.runs.length === 1
              ? "1 run"
              : `${hover.city.runs.length} runs`}
          </div>
        )}
        {/* Keyboard and screen-reader route to the same places. */}
        <ul className="sr-only">
          {cities.map((c) => (
            <li key={`${c.lat},${c.lng}`}>
              <button
                onClick={() =>
                  c.runs.length === 1 ? pick(c.runs[0]) : setGallery(c)
                }
              >
                {name(c)},{" "}
                {c.runs.length === 1 ? "1 run" : `${c.runs.length} runs`}
              </button>
            </li>
          ))}
        </ul>
        {gallery && (
          <Gallery
            city={gallery}
            close={() => setGallery(null)}
            pick={(r) => {
              setGallery(null);
              pick(r);
            }}
          />
        )}
      </div>
    </section>
  );
}

/**
 * The runs in one city as clay cards on a turning ring: drag, scroll or use
 * the arrow keys to turn it; pick a card to open that run's diorama.
 */
function Gallery({
  city,
  close,
  pick,
}: {
  city: CityGroup;
  close: () => void;
  pick: (run: Run) => void;
}) {
  // A ring holds up to 36 cards; older runs come a ring at a time.
  const [page, setPage] = useState(0);
  const pages = Math.ceil(city.runs.length / 36);
  const runs = city.runs.slice(page * 36, page * 36 + 36);
  const [turn, setTurn] = useState(0);
  const drag = useRef<{ x: number; turn: number } | null>(null);
  const n = runs.length;
  const step = 360 / Math.max(n, 6);
  const radius = Math.max(260, (n * 190) / (2 * Math.PI));
  const front = ((Math.round(-turn / step) % n) + n) % n;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") setTurn((t) => t - step);
      if (e.key === "ArrowLeft") setTurn((t) => t + step);
      if (e.key === "Enter") pick(runs[front]);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [close, pick, runs, front, step]);

  return (
    <div
      role="dialog"
      aria-label={`${name(city)}: ${city.runs.length} runs`}
      className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#f6ead9]/85 backdrop-blur-sm dark:bg-[#1b1e2e]/85"
      onWheel={(e) =>
        setTurn((t) => t - Math.sign(e.deltaY || e.deltaX) * step)
      }
    >
      <Button
        variant="secondary"
        className="absolute right-4 top-4 min-h-11"
        onClick={close}
        aria-label="Close"
      >
        <X />
      </Button>
      <p className="mb-2 text-2xl font-semibold text-[#5a3b2a] dark:text-[#f3e6d3]">
        {name(city)}
      </p>
      <p className="mb-6 text-sm text-[#7a5a44] dark:text-[#cbb9a5]">
        {city.runs.length} runs
        {pages > 1 && ` · showing ${page * 36 + 1}–${page * 36 + n}`} · drag to
        turn, pick one to open it
      </p>
      {pages > 1 && (
        <div className="mb-2 flex gap-2">
          <Button
            variant="outline"
            className="min-h-11"
            disabled={page === 0}
            onClick={() => {
              setPage((p) => p - 1);
              setTurn(0);
            }}
          >
            Newer
          </Button>
          <Button
            variant="outline"
            className="min-h-11"
            disabled={page >= pages - 1}
            onClick={() => {
              setPage((p) => p + 1);
              setTurn(0);
            }}
          >
            Older
          </Button>
        </div>
      )}
      <div
        className="relative h-[300px] w-full touch-none select-none"
        style={{ perspective: 1100 }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, turn };
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current)
            setTurn(drag.current.turn + (e.clientX - drag.current.x) * 0.25);
        }}
        onPointerUp={() => {
          drag.current = null;
          setTurn((t) => Math.round(t / step) * step);
        }}
      >
        <div
          className="absolute left-1/2 top-1/2 transition-transform duration-500 ease-out"
          style={{
            transformStyle: "preserve-3d",
            transform: `translateZ(${-radius}px) rotateY(${turn}deg)`,
          }}
        >
          {runs.map((r, i) => (
            <button
              key={r.id}
              onClick={() => pick(r)}
              className={`absolute -left-[85px] -top-[120px] h-[240px] w-[170px] rounded-[28px] border-4 bg-[#fffaf2] p-3 text-left shadow-[0_10px_0_#d9c2a3,0_18px_30px_rgba(90,59,42,0.25)] transition-[opacity] dark:bg-[#2b2f45] dark:shadow-[0_10px_0_#14162a,0_18px_30px_rgba(0,0,0,0.5)] ${
                i === front ? "border-[#ff8a4a]" : "border-transparent"
              }`}
              style={{
                transform: `rotateY(${i * step}deg) translateZ(${radius}px) rotate(${((i * 7) % 5) - 2}deg)`,
                backfaceVisibility: "hidden",
              }}
            >
              <Route run={r} hue={(i * 47) % 360} />
              <span className="mt-2 block truncate text-sm font-semibold text-[#3b2a20] dark:text-[#f3e6d3]">
                {r.name}
              </span>
              <span className="block text-xs text-[#7a5a44] dark:text-[#cbb9a5]">
                {new Date(r.date).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}{" "}
                · {r.distanceKm.toFixed(1)} km
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The route as a thick clay "snake" on a little clay tile. */
function Route({ run, hue }: { run: Run; hue: number }) {
  const pts = decodePolyline(run.polyline);
  if (pts.length < 2) return <div className="h-[150px]" />;
  let s = Infinity,
    n = -Infinity,
    w = Infinity,
    e = -Infinity;
  for (const [a, b] of pts) {
    s = Math.min(s, a);
    n = Math.max(n, a);
    w = Math.min(w, b);
    e = Math.max(e, b);
  }
  const cos = Math.cos(((s + n) / 2) * (Math.PI / 180));
  const span = Math.max(n - s, (e - w) * cos) || 1e-6;
  const step = Math.max(1, Math.floor(pts.length / 300));
  const d = pts
    .filter((_, i) => i % step === 0)
    .map(([a, b], i) => {
      const x =
        10 +
        (((b - w) * cos) / span) * 126 +
        (126 - ((e - w) * cos * 126) / span) / 2;
      const y =
        10 + ((n - a) / span) * 126 + (126 - ((n - s) * 126) / span) / 2;
      return `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join("");
  return (
    <svg
      viewBox="0 0 146 146"
      className="h-[150px] w-full rounded-2xl"
      style={{ background: `hsl(${hue} 55% 88%)` }}
      aria-hidden
    >
      <path
        d={d}
        fill="none"
        stroke="rgba(90,59,42,0.25)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(1.5,2.5)"
      />
      <path
        d={d}
        fill="none"
        stroke={`hsl(${(hue + 180) % 360} 70% 55%)`}
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={d}
        fill="none"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(-1,-1.2)"
      />
    </svg>
  );
}
