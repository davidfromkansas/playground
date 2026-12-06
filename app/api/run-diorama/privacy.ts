import { createHash } from "node:crypto";
import {
  decodePolyline,
  encodePolyline,
} from "@/app/prototypes/run-diorama/geo";
import type { LatLng, Run } from "@/app/prototypes/run-diorama/types";

/**
 * Hides the places David runs from most (home, work, a regular hotel) before
 * his runs are shown to the public, like Strava's privacy zones but found
 * automatically. Used only when RUN_DIORAMA_HIDDEN_PLACES is not set.
 *
 * 1. Every run's start and end point is a candidate. One with at least
 *    MIN_VISITS starts/ends within CLUSTER_M of it is a frequent spot.
 * 2. Each frequent spot becomes a circle of ZONE_M, its centre shifted by up
 *    to SHIFT_M in a direction only the server knows, so the circle's middle
 *    is not the spot itself.
 * 3. Each route keeps its longest stretch outside every circle; a stretch
 *    shorter than MIN_KEEP_M drops the run.
 */
const CLUSTER_M = 400;
const MIN_VISITS = 4;
const ZONE_M = 900;
const SHIFT_M = 350;
const MIN_KEEP_M = 1000;

export type Zone = { lat: number; lng: number; r: number };

export function meters(a: LatLng, b: LatLng) {
  const k = Math.PI / 180;
  const x = (b[1] - a[1]) * k * Math.cos(((a[0] + b[0]) / 2) * k);
  const y = (b[0] - a[0]) * k;
  return Math.hypot(x, y) * 6_371_000;
}

/** Frequent start/end spots, each widened and shifted into a hidden circle. */
export function findZones(tracks: LatLng[][], salt: string): Zone[] {
  const ends = tracks.flatMap((t) =>
    t.length ? [t[0], t[t.length - 1]] : [],
  );
  const spots: LatLng[] = [];
  for (const p of ends) {
    if (spots.some((s) => meters(s, p) < ZONE_M - SHIFT_M - CLUSTER_M))
      continue;
    const near = ends.filter((q) => meters(p, q) < CLUSTER_M);
    if (near.length < MIN_VISITS) continue;
    spots.push([
      near.reduce((s, q) => s + q[0], 0) / near.length,
      near.reduce((s, q) => s + q[1], 0) / near.length,
    ]);
  }
  return spots.map(([lat, lng]) => {
    const h = createHash("sha256")
      .update(`${salt}:${lat.toFixed(4)},${lng.toFixed(4)}`)
      .digest();
    const angle = (h[0] / 256) * 2 * Math.PI;
    const dist = (h[1] / 256) * SHIFT_M;
    const dLat = (dist * Math.cos(angle)) / 111_320;
    const dLng =
      (dist * Math.sin(angle)) / (111_320 * Math.cos((lat * Math.PI) / 180));
    return { lat: lat + dLat, lng: lng + dLng, r: ZONE_M };
  });
}

function hidden(p: LatLng, zones: Zone[]) {
  return zones.some((z) => meters(p, [z.lat, z.lng]) < z.r);
}

/** The longest stretch of the track outside every zone, or null if too short. */
export function trim(track: LatLng[], zones: Zone[]): LatLng[] | null {
  let best: LatLng[] = [];
  let bestLen = 0;
  let cur: LatLng[] = [];
  let curLen = 0;
  for (const p of [...track, null]) {
    if (p && !hidden(p, zones)) {
      if (cur.length) curLen += meters(cur[cur.length - 1], p);
      cur.push(p);
      continue;
    }
    if (curLen > bestLen) {
      best = cur;
      bestLen = curLen;
    }
    cur = [];
    curLen = 0;
  }
  return bestLen >= MIN_KEEP_M ? best : null;
}

/** How close a run may come to a hidden place before it is left out. */
const PLACE_M = 500;

/**
 * Places David chose to keep private, from RUN_DIORAMA_HIDDEN_PLACES
 * ("lat,lng;lat,lng"), so no address is stored in this public repository.
 */
export function hiddenPlaces(raw = process.env.RUN_DIORAMA_HIDDEN_PLACES) {
  return (raw ?? "")
    .split(";")
    .map((pair) => pair.split(",").map(Number))
    .filter(
      (p): p is [number, number] =>
        p.length === 2 && p.every((n) => Number.isFinite(n)),
    );
}

/**
 * The owner's runs as the public may see them, heart rate left off. With
 * hidden places set, every whole run that comes within PLACE_M of one is
 * left out and the rest are shown in full; without them, frequent spots are
 * found and cut out automatically (below).
 */
export function publicRuns(
  runs: Run[],
  salt: string,
  places: LatLng[] = hiddenPlaces(),
): Run[] {
  const tracks = runs.map((r) => decodePolyline(r.polyline));
  if (places.length)
    return runs
      .filter(
        (_, i) =>
          tracks[i].length > 0 &&
          !tracks[i].some((p) => places.some((h) => meters(p, h) < PLACE_M)),
      )
      .map((r) => ({ ...r, heartRate: undefined }));
  const zones = findZones(tracks, salt);
  const out: Run[] = [];
  runs.forEach((r, i) => {
    const kept = trim(tracks[i], zones);
    if (!kept) return;
    out.push({ ...r, heartRate: undefined, polyline: encodePolyline(kept) });
  });
  return out;
}
