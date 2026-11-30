import { NextRequest, NextResponse } from "next/server";
import { COOKIE_PATH, TOKEN_COOKIE, pageFor } from "../strava";

/** Forgets this browser's Strava sign-in. */
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const back = pageFor(String(form?.get("back") ?? ""));
  const res = NextResponse.redirect(new URL(back, req.nextUrl.origin), 303);
  res.cookies.set(TOKEN_COOKIE, "", { path: COOKIE_PATH, maxAge: 0 });
  return res;
}
