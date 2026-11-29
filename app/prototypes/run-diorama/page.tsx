"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { defaults, isSettings, sampleRuns, storageKey } from "./data";
import { DioramaView } from "./diorama-view";
import { DioramaControls } from "./diorama-controls";
import { RunCarousel } from "./run-carousel";
import { loadConfig, type StravaState } from "./load-runs";
import type { Run, Settings } from "./types";

export default function RunDiorama() {
  const [settings, setSettings] = useState(defaults);
  const [runs, setRuns] = useState<Run[]>(sampleRuns);
  const [tilesKey, setTilesKey] = useState<string | null | undefined>(
    undefined,
  );
  const [tilesFailed, setTilesFailed] = useState(false);
  const [strava, setStrava] = useState<StravaState>("off");
  const [notice, setNotice] = useState("");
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
        if (c.runs.length) setRuns(c.runs);
        setStrava(c.strava);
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
      if (isSettings(stored)) setSettings(stored);
    } catch {
      /* Defaults also work with restricted storage. */
    }
    loadConfig().then((c) => {
      if (c.runs.length) setRuns(c.runs);
      setTilesKey(c.tilesKey);
      setStrava(c.strava);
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
  const run = runs.find((r) => r.id === settings.run) ?? runs[0];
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
      <div className="workbench">
        <div className="min-w-0">
          <DioramaView
            run={run}
            settings={settings}
            tilesKey={tilesKey}
            onTilesFailed={() => {
              setTilesFailed(true);
              setTilesKey(null);
            }}
          />
          {tilesFailed && (
            <p className="mt-3 text-sm text-muted-foreground">
              Google 3D couldn&apos;t load, so this shows map models. Check that
              the key has the Map Tiles API turned on.
            </p>
          )}
          <RunCarousel
            runs={runs}
            run={run}
            pick={(id) => change({ ...settings, run: id })}
          />
          {(strava === "available" || strava === "error" || notice) && (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground">
              <span>
                {notice ||
                  (strava === "error"
                    ? "Strava didn't answer just now, so this shows saved runs."
                    : "Connect Strava to see every run, with new ones added automatically.")}
              </span>
              <Button asChild size="sm" variant="outline" className="min-h-11">
                <a href="/api/run-diorama/strava/connect">
                  {strava === "error" ? "Reconnect" : "Connect Strava"}
                </a>
              </Button>
            </div>
          )}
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
