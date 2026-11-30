import { decodePolyline, project, squareAround } from "./geo";
import { flatTerrain, flattenWater, loadTerrain } from "./elevation";
import { loadFeatures } from "./osm";
import { loadBridgeParts } from "./bridge-parts";
import { loadOverture } from "./overture";
import { loadLandcover } from "./landcover";
import { dropScene, readScene, writeScene } from "./scene-cache";
import type { Run, SceneData } from "./types";
import { lowMemory } from "./device";

const GRID = 160;

/**
 * A scene arrives in two steps: `base` (ground and route, a second or two)
 * and `full` (with streets, buildings and trees, which can take much longer).
 */
export type SceneJob = {
  base: Promise<SceneData>;
  full: Promise<SceneData>;
  /**
   * The full scene again with the extras that missed the time budget
   * (mapped bridge towers from the slow Overpass servers), or null when
   * `full` already had everything.
   */
  later: Promise<SceneData | null>;
};

/** How long the map waits for bridge towers before showing without them. */
const BRIDGE_BUDGET_MS = 1500;

const cache = new Map<string, SceneJob>();
/** Recent runs kept in memory; older ones reload from the browser's saved copy. */
const KEEP = lowMemory ? 3 : 10;

/** Cached per run and cutout size. */
export function sceneFor(run: Run, padding: number): SceneJob {
  const key = `${run.id}:${padding}`;
  let job = cache.get(key);
  if (job) cache.delete(key);
  else {
    job = cached(run, padding, key);
    job.full.catch(() => cache.delete(key));
  }
  // Newest last, so the oldest is dropped first.
  cache.set(key, job);
  while (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  return job;
}

/** The browser's saved copy when there is one; otherwise a fresh load, saved when done. */
function cached(run: Run, padding: number, key: string): SceneJob {
  // The route is part of the key, so an edited run never reuses old data.
  const id = `${key}:${run.polyline.length}:${run.polyline.slice(-24)}`;
  const saved = readScene(id);
  let fresh: SceneJob | null = null;
  const load = () => (fresh ??= build(run, padding));
  const base = saved.then((d) => d ?? load().base);
  const full = saved.then((d) => {
    if (d) return d;
    const job = load();
    // Saved once complete, extras included, so the next visit has it all.
    Promise.all([job.full, job.later])
      .then(([f, l]) => writeScene(id, l ?? f))
      .catch(() => {});
    return job.full;
  });
  const later = saved.then((d) => (d ? null : load().later));
  base.catch(() => {});
  full.catch(() => dropScene(id));
  later.catch(() => {});
  return { base, full, later };
}

function build(run: Run, padding: number): SceneJob {
  const latlng = decodePolyline(run.polyline);
  if (latlng.length < 2) {
    const error = Promise.reject(new Error("This run has no GPS route."));
    error.catch(() => {});
    return { base: error, full: error, later: Promise.resolve(null) };
  }
  const frame = squareAround(latlng, padding);
  const route = latlng.map((p) => project(frame, p));
  // Without elevation the ground is flat; the route and map still work.
  const base = loadTerrain(frame, GRID)
    .catch(() => flatTerrain(GRID))
    .then((terrain): SceneData => ({ frame, route, terrain, features: null }));
  // Land cover is a bonus: without it the map still draws.
  const cover = loadLandcover(frame).catch(() => null);
  // Mapped bridge towers and anchorages: also a bonus.
  const bridges = loadBridgeParts(frame).catch((e) => {
    console.warn("Bridge details didn't load:", e);
    return null;
  });
  // Overture's tiles first; the Overpass servers if they fail.
  const mapped = loadOverture(frame).catch((e) => {
    console.warn("Overture failed, asking Overpass:", e);
    return loadFeatures(frame);
  });
  // Bridge towers come from Overpass, which can take many seconds: the map
  // waits a moment for them, then shows without and adds them when they come.
  const late = Symbol();
  const bridgesSoon = Promise.race([
    bridges,
    new Promise<typeof late>((r) =>
      setTimeout(() => r(late), BRIDGE_BUDGET_MS),
    ),
  ]);
  const assemble = (
    b: SceneData,
    f: Awaited<typeof mapped>,
    c: Awaited<typeof cover>,
    parts: Awaited<typeof bridges>,
  ): SceneData => ({
    ...b,
    features: { ...f, cover: c, bridgeParts: parts },
    terrain: flattenWater(
      b.terrain,
      frame,
      f.areas.filter((a) => a.kind === "water").map((a) => a.ring),
    ),
  });
  // Chained after `base` so the full result never settles before the base one.
  const ready = base.then((b) =>
    Promise.all([mapped, cover]).then(([f, c]) => ({ b, f, c })),
  );
  const full = ready.then(({ b, f, c }) =>
    bridgesSoon.then((p) => assemble(b, f, c, p === late ? null : p)),
  );
  const later = ready.then(({ b, f, c }) =>
    bridgesSoon.then((p) =>
      p !== late
        ? null
        : bridges.then((parts) => (parts ? assemble(b, f, c, parts) : null)),
    ),
  );
  full.catch(() => {});
  later.catch(() => {});
  return { base, full, later };
}

/** Clears a failed result so Retry fetches again. */
export function forget(run: Run, padding: number) {
  cache.delete(`${run.id}:${padding}`);
}
