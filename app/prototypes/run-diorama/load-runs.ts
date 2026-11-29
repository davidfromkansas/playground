import { runsSchema } from "./run-schema";
import type { Run } from "./types";

/** Fetches the signed-in runs. Any failure falls back to an empty list (the sample stays). */
export async function loadRuns(): Promise<Run[]> {
  try {
    const res = await fetch("/api/run-diorama/runs", { cache: "no-store" });
    if (!res.ok) return [];
    const parsed = runsSchema.safeParse((await res.json()).runs);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}
