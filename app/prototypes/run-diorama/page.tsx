"use client";
import { useEffect, useRef, useState } from "react";
import { defaults, isSettings, sampleRuns, storageKey } from "./data";
import { DioramaView } from "./diorama-view";
import { DioramaControls } from "./diorama-controls";
import { RunCarousel } from "./run-carousel";
import { ReelPlayer } from "./reel-player";
import { RunGlobe } from "./run-globe";
import { sceneFor } from "./scene-data";
import type { DioramaScene } from "./diorama-scene";
import { StravaBar } from "./strava-bar";
import {
  loadConfig,
  saveConfig,
  savedConfig,
  type StravaState,
} from "./load-runs";
import type { Run, Settings } from "./types";
import { lowMemory } from "./device";

/**
 * The new list, reusing the objects of runs that haven't changed, so a
 * refreshed list doesn't restart the diorama that's already loading.
 */
function keepSame(prev: Run[], next: Run[]) {
  const old = new Map(prev.map((r) => [r.id, r]));
  return next.map((r) => {
    const o = old.get(r.id);
    return o && o.polyline === r.polyline && o.name === r.name ? o : r;
  });
}

export default function RunDiorama() {
  const [settings, setSettings] = useState(defaults);
  const [runs, setRuns] = useState<Run[]>(sampleRuns);
  const [tilesKey, setTilesKey] = useState<string | null | undefined>(
    undefined,
  );
  const [tilesFailed, setTilesFailed] = useState(false);
  const [strava, setStrava] = useState<StravaState>("off");
  const [notice, setNotice] = useState("");
  const [guest, setGuest] = useState(false);
  // The city reel takes over the diorama while it plays.
  const [reelRun, setReelRun] = useState<Run | null>(null);
  const [scene, setScene] = useState<DioramaScene | null>(null);
  const waiting = useRef(new Map<string, (ok: boolean) => void>());
  function waitFor(r: Run) {
    return new Promise<boolean>((resolve) => {
      const t = setTimeout(() => {
        waiting.current.delete(r.id);
        resolve(false);
      }, 150_000);
      waiting.current.set(r.id, (ok) => {
        clearTimeout(t);
        waiting.current.delete(r.id);
        resolve(ok);
      });
    });
  }
  useEffect(() => {
    // Back from Strava's sign-in: say how it went, then tidy the address.
    const back = new URLSearchParams(location.search).get("strava");
    if (back) {
      if (back !== "connected")
        setNotice(
          back === "denied" || back === "scope"
            ? "Strava wasn't connected: reading activities needs to be allowed."
            : "Strava couldn't be connected. Try again.",
        );
      history.replaceState(null, "", location.pathname);
    }
    // New runs show up on their own: check again whenever the page comes
    // back into view, at most every two minutes.
    let last = 0;
    const refresh = () => {
      if (document.hidden || Date.now() - last < 120_000) return;
      last = Date.now();
      loadConfig().then((c) => {
        if (c.runs.length) setRuns((prev) => keepSame(prev, c.runs));
        setStrava(c.strava);
        setGuest(c.guest);
      });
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
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "null");
      // 30% was the old default margin; move it to the new, tighter one.
      if (isSettings(stored))
        setSettings(
          stored.padding === 30
            ? { ...stored, padding: defaults.padding }
            : stored,
        );
    } catch {
      /* Defaults also work with restricted storage. */
    }
    // Start from the list saved last visit, so the diorama begins loading
    // at once; the fresh list from Strava replaces it when it arrives.
    let fresh = false;
    savedConfig().then((c) => {
      if (!c || fresh) return;
      setRuns(c.runs);
      setTilesKey(c.tilesKey);
      setStrava(c.strava);
      setGuest(c.guest);
    });
    loadConfig().then((c) => {
      fresh = true;
      if (c.runs.length) setRuns((prev) => keepSame(prev, c.runs));
      setTilesKey(c.tilesKey);
      setStrava(c.strava);
      setGuest(c.guest);
      if (c.strava !== "error") saveConfig(c);
    });
  }, []);
  function change(next: Settings) {
    setSettings(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Settings remain in memory. */
    }
  }
  const run = reelRun ?? runs.find((r) => r.id === settings.run) ?? runs[0];
  return (
    <main className="shell library">
      <div className="eyebrow">MAPS / 3D</div>
      <h1>
        Run Diorama<span>.</span>
      </h1>
      <p className="intro">
        A square slice of the real world around a run, with the route drawn
        through it.
      </p>
      <RunGlobe
        runs={runs}
        pick={(r) => {
          change({ ...settings, run: r.id });
          document
            .querySelector("figure[data-thumbnail]")
            ?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}
      />
      <DioramaView
        run={run}
        settings={settings}
        tilesKey={tilesKey}
        onTilesFailed={() => {
          setTilesFailed(true);
          setTilesKey(null);
        }}
        onScene={setScene}
        onRevealed={(r) => {
          waiting.current.get(r.id)?.(true);
          // The runs either side load their maps in the background, so
          // stepping through the carousel opens them straight away.
          const i = runs.findIndex((x) => x.id === r.id);
          // Phones fetch only the next one, to keep memory free.
          const near = lowMemory
            ? [runs[i + 1]]
            : [runs[i + 1], runs[i - 1], runs[i + 2]];
          for (const n of near)
            if (n && i >= 0)
              void sceneFor(n, settings.padding).full.catch(() => {});
        }}
      />
      <ReelPlayer
        runs={runs}
        scene={scene}
        show={setReelRun}
        waitFor={waitFor}
        prefetch={(r) =>
          void sceneFor(r, settings.padding).full.catch(() => {})
        }
      />
      {tilesFailed && (
        <p className="mt-3 text-sm text-muted-foreground">
          Google 3D couldn&apos;t load, so this shows map models. Check that the
          key has the Map Tiles API turned on.
        </p>
      )}
      <div className="workbench">
        <div className="min-w-0">
          <RunCarousel
            runs={runs}
            run={run}
            pick={(id) => change({ ...settings, run: id })}
          />
          <StravaBar strava={strava} guest={guest} run={run} notice={notice} />
        </div>
        <DioramaControls
          settings={settings}
          change={change}
          runs={runs}
          run={run}
          photoreal={!!tilesKey}
        />
      </div>
    </main>
  );
}
