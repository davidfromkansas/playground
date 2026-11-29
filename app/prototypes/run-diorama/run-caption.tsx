import { format, parseISO } from "date-fns";
import type { Run } from "./types";

export function RunCaption({ run }: { run: Run }) {
  return (
    <p className="mt-3 text-sm text-muted-foreground">
      <span className="text-foreground">{run.name}</span> ·{" "}
      {run.distanceKm.toFixed(1)} km ·{" "}
      {format(parseISO(run.date), "MMM d, yyyy")}
    </p>
  );
}
