import { get } from "@vercel/blob";
import { runsSchema } from "@/app/prototypes/run-diorama/run-schema";
import type { Run } from "@/app/prototypes/run-diorama/types";

/**
 * David's full Strava archive (every run since 2020, from his data export),
 * kept in a private Vercel Blob store so GPS tracks never enter the public
 * repository. Routes here are sharper than Strava's live summary lines.
 *
 * Reads `run-diorama/archive-runs.json` with BLOB_READ_WRITE_TOKEN (added
 * when the store is connected to the project). Missing store or file: none.
 */
const PATH = "run-diorama/archive-runs.json";
const FRESH_MS = 10 * 60_000;
let cache: { at: number; runs: Run[] } | null = null;

export async function archiveRuns(): Promise<Run[]> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return [];
  if (cache && Date.now() - cache.at < FRESH_MS) return cache.runs;
  try {
    const hit = await get(PATH, {
      access: "private",
      abortSignal: AbortSignal.timeout(8_000),
    });
    if (!hit?.stream) return cache?.runs ?? [];
    const parsed = runsSchema.safeParse(
      JSON.parse(await new Response(hit.stream).text()),
    );
    const runs = parsed.success ? parsed.data : [];
    cache = { at: Date.now(), runs };
    return runs;
  } catch {
    return cache?.runs ?? [];
  }
}
