"use client";
import { RunGlobe } from "./run-globe";
import { useRuns } from "./use-runs";

/** Run Diorama: a full-screen clay globe of every place run, each opening its dioramas. */
export default function RunDiorama() {
  const { runs, tilesKey, dropTiles, strava } = useRuns();
  return (
    <main>
      <RunGlobe
        runs={runs}
        tilesKey={tilesKey}
        dropTiles={dropTiles}
        strava={strava}
      />
    </main>
  );
}
