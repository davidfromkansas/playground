"use client";
import { useEffect, useState } from "react";
import { defaults, isSettings, sampleRuns, storageKey } from "./data";
import { DioramaView } from "./diorama-view";
import { DioramaControls } from "./diorama-controls";
import { RunCarousel } from "./run-carousel";
import { loadConfig } from "./load-runs";
import type { Run, Settings } from "./types";

export default function RunDiorama() {
  const [settings, setSettings] = useState(defaults);
  const [runs, setRuns] = useState<Run[]>(sampleRuns);
  const [tilesKey, setTilesKey] = useState<string | null | undefined>(
    undefined,
  );
  const [tilesFailed, setTilesFailed] = useState(false);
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
