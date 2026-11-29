import { NextRequest, NextResponse } from "next/server";
import { COOKIE, valid } from "@/lib/session";
import { COOKIE_PATH, STATE_COOKIE, credentials, redirectUri } from "../strava";

/** Sends the signed-in owner to Strava to allow reading their runs. */
export async function GET(req: NextRequest) {
  if (
    process.env.NODE_ENV === "production" &&
    !(await valid(
      req.cookies.get(COOKIE)?.value || "",
      process.env.PLAYGROUND_PASSWORD || "",
    ))
  )
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const c = credentials();
  if (!c)
    return NextResponse.json(
      { error: "Strava isn't set up on this site yet." },
      { status: 503 },
    );
  const state = crypto.randomUUID();
  const url = new URL("https://www.strava.com/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: c.id,
    redirect_uri: redirectUri(req),
    response_type: "code",
    approval_prompt: "auto",
    scope: "activity:read_all",
    state,
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: COOKIE_PATH,
    maxAge: 600,
  });
  return res;
}
