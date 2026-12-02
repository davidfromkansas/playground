import { get, list } from "@vercel/blob";
import { runsSchema } from "@/app/prototypes/run-diorama/run-schema";
import type { Run } from "@/app/prototypes/run-diorama/types";

/**
 * David's full Strava archive (every run since 2020, from his data export),
 * kept in a private Vercel Blob store so GPS tracks never enter the public
 * repository. Routes here are sharper than Strava's live summary lines.
 *
 * Reads the newest file named `archive-runs…json` (at the store's top level
 * or under run-diorama/, as uploaded from the dashboard or a script) with
 * BLOB_READ_WRITE_TOKEN, added when the store is connected to the project.
 * Missing store or file: none.
 */
async function newest() {
  const found = (
    await Promise.all(
      ["archive-runs", "run-diorama/archive-runs"].map((prefix) =>
        list({ prefix, limit: 20 }).then((r) => r.blobs),
      ),
    )
  )
    .flat()
    .filter((b) => b.pathname.endsWith(".json"))
    .sort((a, b) => +new Date(b.uploadedAt) - +new Date(a.uploadedAt));
  return found[0]?.url ?? null;
}
const FRESH_MS = 10 * 60_000;
let cache: { at: number; runs: Run[] } | null = null;

export async function archiveRuns(): Promise<Run[]> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return [];
  if (cache && Date.now() - cache.at < FRESH_MS) return cache.runs;
  try {
    const url = await newest();
    if (!url) return cache?.runs ?? [];
    const hit = await get(url, {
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
