import { NextRequest, NextResponse } from "next/server";
import { access } from "../access";
import { archiveRuns } from "../archive";
import { publicRuns } from "../privacy";
import { runsSchema } from "@/app/prototypes/run-diorama/run-schema";
import type { Run } from "@/app/prototypes/run-diorama/types";
import {
  TOKEN_COOKIE,
  allRuns,
  credentials,
  fresh,
  seal,
  setTokens,
  unseal,
} from "../strava/strava";

/**
 * Serves the visitor's runs, so GPS tracks never enter the public repository:
 * live from Strava when connected (see ../strava/strava.ts), plus any saved
 * in the RUN_DIORAMA_RUNS environment variable, plus the owner's full Strava
 * archive (../archive.ts), whose sharper routes replace Strava's live
 * summary lines for the same run. Also hands over the Google
 * Map Tiles key (GOOGLE_MAP_TILES_KEY). Signed-in only, until Run Diorama
 * is published: then guests see the owner's archive with the places he runs
 * from most left out (../privacy.ts), and the Google key.
 *
 * `strava` is "off" (not set up), "available" (set up, not connected in this
 * browser), "connected", or "error" (connected but Strava failed this time).
 */
export async function GET(req: NextRequest) {
  try {
    const who = await access(req);
    if (!who)
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    const owner = who === "owner";
    // Guests get the Google key only if the owner allows it.
    const tilesKey =
      owner || process.env.RUN_DIORAMA_GUEST_TILES === "1"
        ? process.env.GOOGLE_MAP_TILES_KEY || null
        : null;
    // Visitors' own Strava sign-in stays off until Strava allows more
    // athletes; until then they see the owner's runs, home spots hidden.
    if (!owner && process.env.RUN_DIORAMA_GUEST_STRAVA !== "1")
      return NextResponse.json(
        { runs: await showcase(), tilesKey, strava: "off", guest: true },
        { headers: noStore },
      );
    let saved: Run[] = [];
    const raw = process.env.RUN_DIORAMA_RUNS;
    // Saved runs are the owner's: never shown to guests.
    if (raw && owner) {
      const parsed = runsSchema.safeParse(JSON.parse(raw));
      if (parsed.success) saved = parsed.data;
    }

    // The archive loads while Strava is asked, so it adds no wait.
    const archive = owner ? archiveRuns() : Promise.resolve([] as Run[]);

    let strava: "off" | "available" | "connected" | "error" = "off";
    let live: Run[] = [];
    let sealed: string | null = null;
    const c = credentials();
    if (c) {
      strava = "available";
      const stored =
        (await unseal(req.cookies.get(TOKEN_COOKIE)?.value, c.secret)) ??
        // The owner's own token, likewise never used for guests.
        (owner && process.env.STRAVA_REFRESH_TOKEN
          ? {
              refresh: process.env.STRAVA_REFRESH_TOKEN,
              access: "",
              expires: 0,
            }
          : null);
      if (stored) {
        try {
          const ok = await fresh(stored);
          if (!ok) throw new Error("token");
          // Strava can hand out a new refresh token; keep the latest.
          if (ok.changed) sealed = await seal(ok.tokens, c.secret);
          live = await allRuns(ok.tokens.access, ok.tokens.refresh);
          strava = "connected";
        } catch {
          strava = "error";
        }
      }
    }

    const old = await archive;
    const sharp = new Map(old.map((r) => [r.id, r.polyline]));
    live = live.map((r) =>
      sharp.has(r.id) ? { ...r, polyline: sharp.get(r.id)! } : r,
    );
    const seen = new Set(live.map((r) => r.id));
    const extra = [...saved, ...old].filter((r) => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    });
    const runs = [...live, ...extra].sort(
      (a, b) => (b.start ?? b.date).localeCompare(a.start ?? a.date),
    );
    const res = NextResponse.json(
      { runs, tilesKey, strava, guest: !owner },
      { headers: noStore },
    );
    if (sealed) setTokens(res, sealed);
    return res;
  } catch {
    return NextResponse.json(
      { error: "Saved runs could not be read." },
      { status: 500 },
    );
  }
}

const noStore = { "Cache-Control": "private, no-store" };

let shown: { from: Run[]; runs: Run[] } | null = null;
/** The owner's saved and archived runs with his private places left out. */
async function showcase(): Promise<Run[]> {
  const archive = await archiveRuns();
  // Recomputed only when the archive (cached 10 minutes) is reloaded.
  if (shown?.from === archive) return shown.runs;
  let saved: Run[] = [];
  const raw = process.env.RUN_DIORAMA_RUNS;
  if (raw) {
    const parsed = runsSchema.safeParse(JSON.parse(raw));
    if (parsed.success) saved = parsed.data;
  }
  const seen = new Set<string>();
  const all = [...archive, ...saved]
    .filter((r) => !seen.has(r.id) && !!seen.add(r.id))
    .sort((a, b) => (b.start ?? b.date).localeCompare(a.start ?? a.date));
  const runs = publicRuns(all, process.env.STRAVA_CLIENT_SECRET ?? "");
  shown = { from: archive, runs };
  return runs;
}
