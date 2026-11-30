"use client";
import { useEffect, useState } from "react";
import { sampleRuns } from "./data";
import {
  loadConfig,
  saveConfig,
  savedConfig,
  type StravaState,
} from "./load-runs";
import type { Run } from "./types";

/**
 * The new list, reusing the objects of runs that haven't changed, so a
 * refreshed list doesn't restart the diorama that's already loading.
 */
function keepSame(prev: Run[], next: Run[]) {
  const old = new Map(prev.map((r) => [r.id, r]));
  return next.map((r) => {
    const o = old.get(r.id);
    return o &&
      o.polyline === r.polyline &&
      o.name === r.name &&
      o.movingSec === r.movingSec
      ? o
      : r;
  });
}

/**
 * Every run, the Google key and the Strava state. Starts from the list saved
 * last visit so the globe fills at once, then takes Strava's fresh list, and
 * checks again whenever the page comes back into view (at most every two
 * minutes) so new runs show up on their own.
 */
export function useRuns() {
  const [runs, setRuns] = useState<Run[]>(sampleRuns);
  const [tilesKey, setTilesKey] = useState<string | null | undefined>(
    undefined,
  );
  const [strava, setStrava] = useState<StravaState>("off");

  useEffect(() => {
    // Back from Strava's sign-in: tidy the address.
    if (new URLSearchParams(location.search).has("strava"))
      history.replaceState(null, "", location.pathname);
    let fresh = false;
    savedConfig().then((c) => {
      if (!c || fresh) return;
      setRuns(c.runs);
      setTilesKey(c.tilesKey);
      setStrava(c.strava);
    });
    const apply = (c: Awaited<ReturnType<typeof loadConfig>>) => {
      fresh = true;
      if (c.runs.length) setRuns((prev) => keepSame(prev, c.runs));
      setTilesKey(c.tilesKey);
      setStrava(c.strava);
      if (c.strava !== "error") saveConfig(c);
    };
    loadConfig().then(apply);
    let last = Date.now();
    const refresh = () => {
      if (document.hidden || Date.now() - last < 120_000) return;
      last = Date.now();
      loadConfig().then(apply);
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 10 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, []);

  return {
    runs,
    tilesKey,
    strava,
    /** Google's tiles failed: fall back to map models for this visit. */
    dropTiles: () => setTilesKey(null),
  };
}
