"use client";
import { useEffect, useState } from "react";
import { sceneUrl } from "./data";
import type { Scene } from "./types";

/** One generated splat, shown in the same self-contained page `/splat` writes to disk. */
export function SceneViewer({ scene }: { scene: Scene }) {
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.origin === window.location.origin && e.data?.snowglobe === "ready")
        setReady(e.data.name ?? scene.id);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [scene.id]);
  return (
    <figure
      data-thumbnail
      aria-busy={ready !== scene.id}
      className="relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-muted"
    >
      <iframe
        key={scene.id}
        src={sceneUrl(scene.id)}
        title={`3D splat of the ${scene.label.toLowerCase()}`}
        className="absolute inset-0 h-full w-full"
        allow="fullscreen"
      />
    </figure>
  );
}
