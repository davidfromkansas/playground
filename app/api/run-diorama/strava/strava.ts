import type { NextRequest, NextResponse } from "next/server";
import type { Run } from "@/app/prototypes/run-diorama/types";

/**
 * Live Strava connection for Run Diorama. David signs in to Strava once per
 * browser; the token is kept in an encrypted, http-only cookie (keyed by the
 * Strava client secret), so nothing needs a database and no GPS track is
 * stored anywhere but Strava. Needs STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET
 * from a Strava API application. STRAVA_REFRESH_TOKEN, if set, works on
 * browsers that haven't connected.
 */
export const TOKEN_COOKIE = "run-diorama-strava";
export const STATE_COOKIE = "run-diorama-strava-state";
export const COOKIE_PATH = "/api/run-diorama";
export const BACK_COOKIE = "run-diorama-strava-back";
/** Where Run Diorama lives: the private gallery page, or its public page. */
const PAGES = ["/prototypes/run-diorama", "/p/run-diorama"];
export const pageFor = (back: string | null | undefined) =>
  PAGES.includes(back ?? "") ? back! : PAGES[0];

export type Tokens = { refresh: string; access: string; expires: number };

export const credentials = () => {
  const id = process.env.STRAVA_CLIENT_ID,
    secret = process.env.STRAVA_CLIENT_SECRET;
  return id && secret ? { id, secret } : null;
};

const enc = new TextEncoder();
async function key(secret: string) {
  const raw = await crypto.subtle.digest(
    "SHA-256",
    enc.encode("run-diorama-strava-v1/" + secret),
  );
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64url");

export async function seal(t: Tokens, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await key(secret),
    enc.encode(JSON.stringify(t)),
  );
  return `${b64(iv)}.${b64(new Uint8Array(data))}`;
}

export async function unseal(
  value: string | undefined,
  secret: string,
): Promise<Tokens | null> {
  try {
    if (!value) return null;
    const [iv, data] = value.split(".").map((s) => Buffer.from(s, "base64url"));
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      await key(secret),
      data,
    );
    const t = JSON.parse(new TextDecoder().decode(plain));
    return typeof t.refresh === "string" ? t : null;
  } catch {
    return null;
  }
}

export function setTokens(res: NextResponse, value: string) {
  res.cookies.set(TOKEN_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: COOKIE_PATH,
    maxAge: 60 * 60 * 24 * 365,
  });
}

export const redirectUri = (req: NextRequest) =>
  `${req.nextUrl.origin}/api/run-diorama/strava/callback`;

/** Exchanges an auth code or refresh token for fresh tokens. */
export async function exchange(
  body: Record<string, string>,
): Promise<Tokens | null> {
  const c = credentials();
  if (!c) return null;
  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: c.id,
      client_secret: c.secret,
      ...body,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  const j = await res.json();
  return {
    refresh: j.refresh_token,
    access: j.access_token,
    expires: j.expires_at,
  };
}

/** A token that is good for at least another minute, refreshing if needed. */
export async function fresh(t: Tokens) {
  if (t.access && t.expires > Date.now() / 1000 + 60)
    return { tokens: t, changed: false };
  const next = await exchange({
    grant_type: "refresh_token",
    refresh_token: t.refresh,
  });
  return next ? { tokens: next, changed: true } : null;
}

type Activity = {
  id: number;
  name: string;
  sport_type?: string;
  type?: string;
  start_date_local: string;
  distance: number;
  moving_time?: number;
  elapsed_time?: number;
  total_elevation_gain?: number;
  average_heartrate?: number;
  max_speed?: number;
  map?: { summary_polyline?: string | null };
};

const RUNS = new Set(["Run", "TrailRun"]);
/** Above this top speed (m/s, ~43 km/h) a "run" includes a drive or ride. */
const DRIVE = 12;
const MAX_PAGES = 15;

const cache = new Map<string, { at: number; runs: Run[] }>();
const FRESH_MS = 2 * 60 * 1000;

/** Every outdoor run with a GPS track, newest first. */
export async function allRuns(access: string, refresh: string) {
  const hit = cache.get(refresh);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.runs;
  const runs: Run[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await fetch(
      `https://www.strava.com/api/v3/athlete/activities?per_page=200&page=${page}`,
      {
        headers: { Authorization: `Bearer ${access}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!res.ok) throw new Error(`Strava ${res.status}`);
    const list = (await res.json()) as Activity[];
    for (const a of list) {
      const poly = a.map?.summary_polyline;
      if (!RUNS.has(a.sport_type ?? a.type ?? "") || !poly || poly.length < 4)
        continue;
      if ((a.max_speed ?? 0) > DRIVE) continue;
      runs.push({
        id: String(a.id),
        name: (a.name || "Run").slice(0, 120),
        date: a.start_date_local.slice(0, 10),
        start: a.start_date_local.slice(0, 19),
        distanceKm: Math.round(a.distance / 10) / 100,
        movingSec: a.moving_time,
        elapsedSec: a.elapsed_time,
        climbM:
          a.total_elevation_gain === undefined
            ? undefined
            : Math.round(a.total_elevation_gain),
        heartRate:
          a.average_heartrate === undefined
            ? undefined
            : Math.round(a.average_heartrate),
        polyline: poly,
      });
    }
    if (list.length < 200) break;
  }
  cache.set(refresh, { at: Date.now(), runs });
  // Keep memory bounded when many people sign in.
  if (cache.size > 200) cache.delete(cache.keys().next().value!);
  return runs;
}
