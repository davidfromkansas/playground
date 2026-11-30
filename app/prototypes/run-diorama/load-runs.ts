import { runsSchema } from "./run-schema";
import { readSaved, writeSaved } from "./scene-cache";
import type { Run } from "./types";

export type StravaState = "off" | "available" | "connected" | "error";
export type Config = {
  runs: Run[];
  tilesKey: string | null;
  strava: StravaState;
  /** A visitor signed in with Strava rather than the site's owner. */
  guest: boolean;
};

const STATES: StravaState[] = ["off", "available", "connected", "error"];

/** Fetches the signed-in runs and map key. Any failure keeps the sample run and map models. */
export async function loadConfig(): Promise<Config> {
  try {
    const res = await fetch("/api/run-diorama/runs", { cache: "no-store" });
    if (!res.ok)
      return { runs: [], tilesKey: null, strava: "off", guest: false };
    const json = await res.json();
    const parsed = runsSchema.safeParse(json.runs);
    return {
      runs: parsed.success ? parsed.data : [],
      tilesKey:
        typeof json.tilesKey === "string" && json.tilesKey
          ? json.tilesKey
          : null,
      strava: STATES.includes(json.strava) ? json.strava : "off",
      guest: json.guest === true,
    };
  } catch {
    return { runs: [], tilesKey: null, strava: "off", guest: false };
  }
}

/** The config this browser saw last time, checked like a fresh one. */
export async function savedConfig(): Promise<Config | null> {
  const c = await readSaved<Config>();
  if (!c || !Array.isArray(c.runs)) return null;
  const parsed = runsSchema.safeParse(c.runs);
  if (!parsed.success || !parsed.data.length) return null;
  return {
    runs: parsed.data,
    tilesKey: typeof c.tilesKey === "string" ? c.tilesKey : null,
    strava: STATES.includes(c.strava) ? c.strava : "off",
    guest: c.guest === true,
  };
}

/** Remembers a successful config for the next visit. */
export function saveConfig(c: Config) {
  if (c.runs.length) void writeSaved(c);
}
