import { NextRequest, NextResponse } from "next/server";
import { COOKIE, valid } from "@/lib/session";
import {
  COOKIE_PATH,
  STATE_COOKIE,
  credentials,
  exchange,
  seal,
  setTokens,
} from "../strava";

/** Strava sends the owner back here; keep the token and return to the page. */
export async function GET(req: NextRequest) {
  const back = new URL("/prototypes/run-diorama", req.nextUrl.origin);
  const fail = (why: string) => {
    back.searchParams.set("strava", why);
    return NextResponse.redirect(back);
  };
  if (
    process.env.NODE_ENV === "production" &&
    !(await valid(
      req.cookies.get(COOKIE)?.value || "",
      process.env.PLAYGROUND_PASSWORD || "",
    ))
  )
    return fail("signin");
  const q = req.nextUrl.searchParams;
  const c = credentials();
  const state = req.cookies.get(STATE_COOKIE)?.value;
  if (!c || !state || q.get("state") !== state) return fail("expired");
  if (q.get("error") || !q.get("code")) return fail("denied");
  if (!(q.get("scope") || "").includes("activity:read")) return fail("scope");
  const tokens = await exchange({
    grant_type: "authorization_code",
    code: q.get("code")!,
  });
  if (!tokens) return fail("failed");
  back.searchParams.set("strava", "connected");
  const res = NextResponse.redirect(back);
  setTokens(res, await seal(tokens, c.secret));
  res.cookies.set(STATE_COOKIE, "", { path: COOKIE_PATH, maxAge: 0 });
  return res;
}
