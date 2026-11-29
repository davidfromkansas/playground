import { decodePolyline, project, squareAround } from "./geo";
import { flatTerrain, flattenWater, loadTerrain } from "./elevation";
import { loadFeatures } from "./osm";
import type { Run, SceneData } from "./types";

const GRID = 160;
const cache = new Map<string, Promise<SceneData & { warnings: string[] }>>();

/** Fetches elevation and OpenStreetMap data for the square around a run. Cached per run and size. */
export function sceneFor(run: Run, padding: number) {
  const key = `${run.id}:${padding}`;
  let job = cache.get(key);
  if (!job) {
    job = build(run, padding);
    cache.set(key, job);
    job.catch(() => cache.delete(key));
  }
  return job;
}

async function build(run: Run, padding: number) {
  const latlng = decodePolyline(run.polyline);
  if (latlng.length < 2) throw new Error("This run has no GPS route.");
  const frame = squareAround(latlng, padding);
  const warnings: string[] = [];
  const [terrain, features] = await Promise.all([
    loadTerrain(frame, GRID).catch(() => {
      warnings.push("Elevation is unavailable, so the ground is flat.");
      return flatTerrain(GRID);
    }),
    loadFeatures(frame).catch(() => {
      warnings.push("Map details could not load. Try again in a minute.");
      return null;
    }),
  ]);
  if (features)
    flattenWater(
      terrain,
      frame,
      features.areas.filter((a) => a.kind === "water").map((a) => a.ring),
    );
  return {
    frame,
    terrain,
    features,
    route: latlng.map((p) => project(frame, p)),
    warnings,
  };
}

/** Clears a failed or partial result so Retry fetches again. */
export function forget(run: Run, padding: number) {
  cache.delete(`${run.id}:${padding}`);
}
