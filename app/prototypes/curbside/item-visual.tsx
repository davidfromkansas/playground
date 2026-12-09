"use client";
import { useEffect, useState } from "react";
import posthog from "posthog-js";
import { Box, Image as ImageIcon } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ModelViewer } from "./model-viewer";
import { renderStill } from "./studio";
import type { SaleItem } from "./types";

type View = "photo" | "3d";
type Props = { item: SaleItem; thumbnail?: boolean };

/** The large studio still, with a toggle to a spinnable 3D model. */
export function ItemVisual({ item, thumbnail }: Props) {
  const [view, setView] = useState<View>("photo");
  const [still, setStill] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    renderStill(item.id).then(
      (url) => live && setStill(url),
      (error) => {
        if (!live) return;
        setFailed(true);
        posthog.captureException(error);
      },
    );
    return () => {
      live = false;
    };
  }, [item.id]);

  function choose(next: string) {
    if (next !== "photo" && next !== "3d") return;
    setView(next);
    if (next === "3d") posthog.capture("curbside_3d_opened", { item: item.id });
  }

  function viewerFailed(error: unknown) {
    posthog.captureException(error);
    setView("photo");
  }

  return (
    <div
      className="relative aspect-[4/3] overflow-hidden bg-muted"
      data-thumbnail={thumbnail ? "" : undefined}
      aria-busy={!loaded && !failed}
    >
      {view === "3d" ? (
        <ModelViewer id={item.id} label={item.name} onError={viewerFailed} />
      ) : still ? (
        // eslint-disable-next-line @next/next/no-img-element -- a local blob URL
        <img
          src={still}
          alt={`Studio render of the ${item.name}`}
          onLoad={() => setLoaded(true)}
          className="absolute inset-0 size-full object-contain"
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
          {failed ? "Preview unavailable" : "Rendering…"}
        </div>
      )}
      <ToggleGroup
        type="single"
        variant="outline"
        value={view}
        onValueChange={choose}
        aria-label="Visual"
        className="absolute top-3 right-3 bg-background"
      >
        <ToggleGroupItem value="photo" aria-label="Photo" className="h-11 min-w-11 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground sm:h-9 sm:min-w-9">
          <ImageIcon />
          <span className="hidden sm:inline">Photo</span>
        </ToggleGroupItem>
        <ToggleGroupItem
          value="3d"
          aria-label="3D"
          disabled={failed}
          className="h-11 min-w-11 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground sm:h-9 sm:min-w-9"
        >
          <Box />
          <span className="hidden sm:inline">3D</span>
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}
