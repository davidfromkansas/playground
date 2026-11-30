import { MapPin } from "lucide-react";
import { site } from "./data";
import type { Conditions } from "./types";

/** Where and when the room is: SPC NYC, local time, temperature, sky. */
export function LocationChip({ c, failed }: { c: Conditions; failed: boolean }) {
  const parts = [
    c.localTime,
    c.temperatureF !== null ? `${Math.round(c.temperatureF)}°F` : null,
    failed ? null : c.label,
  ].filter(Boolean);
  return (
    <div className="pointer-events-none absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-md border border-border bg-background/80 px-2 py-1 text-xs text-foreground backdrop-blur-sm">
      <MapPin className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">
        <span className="hidden sm:inline">{site.name}, </span>
        {site.address.split(",")[0]} · {parts.join(" · ")}
        {!c.live && !failed && " · preview"}
      </span>
    </div>
  );
}
