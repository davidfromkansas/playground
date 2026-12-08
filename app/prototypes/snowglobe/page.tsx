"use client";
import { useEffect, useState } from "react";
import posthog from "posthog-js";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isSceneId, scenes, storageKey } from "./data";
import { InstallGuide } from "./install-guide";
import { SceneViewer } from "./scene-viewer";

/** Snowglobe: sample rooms rebuilt in 3D from a single photo each. */
export default function Snowglobe() {
  const [sceneId, setSceneId] = useState(scenes[0].id);
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (isSceneId(stored)) setSceneId(stored);
    } catch {
      /* The first scene also works with restricted storage. */
    }
  }, []);
  function choose(next: string) {
    if (!isSceneId(next)) return;
    setSceneId(next);
    posthog.capture("snowglobe_scene_opened", { scene: next });
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* The choice stays in memory. */
    }
  }
  const scene = scenes.find((s) => s.id === sceneId) ?? scenes[0];
  return (
    <main className="mx-auto max-w-2xl space-y-8 px-4 py-12">
      <header className="space-y-3">
        <div className="eyebrow">3D / GAUSSIAN SPLATTING</div>
        <h1>
          Snowglobe<span>.</span>
        </h1>
        <p className="intro">One photo in, a room you can look around in out.</p>
      </header>
      <Tabs value={scene.id} onValueChange={choose}>
        <TabsList className="h-auto flex-wrap">
          {scenes.map((s) => (
            <TabsTrigger key={s.id} value={s.id} className="min-h-11 px-3">
              {s.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <SceneViewer scene={scene} />
      <InstallGuide />
    </main>
  );
}
