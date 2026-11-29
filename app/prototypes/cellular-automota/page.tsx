"use client";
import { useEffect, useRef, useState } from "react";
import { defaults, isSettings, storageKey } from "./data";
import { GardenView } from "./garden-view";
import { GardenControls } from "./garden-controls";
import { FlowerCounter } from "./flower-counter";
import type { GardenScene } from "./garden-scene";
import type { Settings, Stats } from "./types";
export default function CellularAutomota() {
  const [settings, setSettings] = useState(defaults);
  const [running, setRunning] = useState(true);
  const [stats, setStats] = useState<Stats>({ generation: 0, population: 0 });
  const garden = useRef<GardenScene | null>(null);
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "null");
      // Older saves have no flower list; they get every flower.
      const full = stored && { flowers: defaults.flowers, ...stored };
      // Saves with every flower on (16 or 25 of them, from before the
      // default list existed) switch to the default list.
      if (
        full &&
        Array.isArray(full.flowers) &&
        (full.flowers.length === 16 || full.flowers.length === 25)
      )
        full.flowers = defaults.flowers;
      if (isSettings(full)) setSettings(full);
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
  return (
    <main
      data-thumbnail
      // Light mode only: the light theme colours apply here even when the
      // rest of the site is dark.
      className="light fixed inset-0 z-40 overflow-hidden bg-background text-foreground"
      style={{ colorScheme: "light" }}
    >
      <GardenView
        settings={settings}
        running={running}
        onStats={setStats}
        onReady={(g) => (garden.current = g)}
      />
      <GardenControls
        settings={settings}
        change={change}
        running={running}
        setRunning={setRunning}
        stats={stats}
        step={() => garden.current?.step()}
        randomize={() => garden.current?.randomize()}
        clear={() => garden.current?.clear()}
      />
      <FlowerCounter count={stats.population} />
    </main>
  );
}
