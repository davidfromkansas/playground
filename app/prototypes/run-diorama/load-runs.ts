import { runsSchema } from "./run-schema";
import type { Run } from "./types";

export type StravaState = "off" | "available" | "connected" | "error";
export type Config = {
  runs: Run[];
  tilesKey: string | null;
  strava: StravaState;
};

const STATES: StravaState[] = ["off", "available", "connected", "error"];

/** Fetches the signed-in runs and map key. Any failure keeps the sample run and map models. */
export async function loadConfig(): Promise<Config> {
  try {
    const res = await fetch("/api/run-diorama/runs", { cache: "no-store" });
    if (!res.ok) return { runs: [], tilesKey: null, strava: "off" };
    const json = await res.json();
    const parsed = runsSchema.safeParse(json.runs);
    return {
      runs: parsed.success ? parsed.data : [],
      tilesKey:
        typeof json.tilesKey === "string" && json.tilesKey
          ? json.tilesKey
          : null,
      strava: STATES.includes(json.strava) ? json.strava : "off",
    };
  } catch {
    return { runs: [], tilesKey: null, strava: "off" };
  }
}
