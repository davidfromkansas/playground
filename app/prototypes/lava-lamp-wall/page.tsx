"use client";
import { useEffect, useState } from "react";
import { defaults, isSettings, storageKey } from "./data";
import { WallView } from "./wall-view";
import { WallControls } from "./wall-controls";
import { EntropyPanel } from "./entropy-panel";
import { KeyTools } from "./key-tools";
import { useLavaRand } from "./use-lavarand";
import { useManhattan } from "./use-manhattan";
import type { Settings } from "./types";

export default function LavaLampWall() {
  const [settings, setSettings] = useState(defaults);
  const lava = useLavaRand(settings.interval);
  const manhattan = useManhattan();
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (isSettings(stored)) setSettings(stored);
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
    <main className="shell library pb-16">
      <div className="eyebrow">CRYPTOGRAPHY / 3D</div>
      <h1>
        Wall of Entropy<span>.</span>
      </h1>
      <p className="intro">
        A wall of lava lamps at South Park Commons in Manhattan, under today’s real sun and weather, photographed every few seconds and turned into keys.
      </p>
      <div className="workbench">
        <WallView
          settings={settings}
          conditions={manhattan.conditions}
          weatherFailed={manhattan.weatherFailed}
          onReady={lava.onReady}
          onPointer={lava.onPointer}
        />
        <WallControls settings={settings} change={change} />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <EntropyPanel {...lava} />
        <KeyTools rand={lava.rand} seeded={!!lava.capture} />
      </div>
      {lava.error && <p className="mt-4 text-sm text-destructive">{lava.error}</p>}
    </main>
  );
}
