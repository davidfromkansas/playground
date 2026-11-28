import { Flower2 } from "lucide-react";

/** Minimal live count of flowers, pinned to the top-right corner. */
export function FlowerCounter({ count }: { count: number }) {
  return (
    <div
      role="status"
      aria-label={count + " flowers"}
      className="pointer-events-none absolute top-4 right-4 flex items-center gap-1.5 rounded-full border border-border bg-card/70 px-3 py-1.5 font-mono text-sm text-foreground tabular-nums backdrop-blur"
    >
      <Flower2 className="size-4 text-muted-foreground" aria-hidden />
      {count}
    </div>
  );
}
