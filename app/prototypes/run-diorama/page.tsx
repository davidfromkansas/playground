"use client";
import { useEffect, useState } from "react";
import { defaults, isSettings, runs, storageKey } from "./data";
import { DioramaView } from "./diorama-view";
import { DioramaControls } from "./diorama-controls";
import { RunCaption } from "./run-caption";
import type { Settings } from "./types";

export default function RunDiorama() {
  const [settings, setSettings] = useState(defaults);
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (isSettings(stored) && runs.some((r) => r.id === stored.run))
        setSettings(stored);
    } catch {
      /* Defaults also work with restricted storage. */
    }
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
        <div>
          <DioramaView run={run} settings={settings} />
          <RunCaption run={run} />
        </div>
        <DioramaControls settings={settings} change={change} />
      </div>
    </main>
  );
}
