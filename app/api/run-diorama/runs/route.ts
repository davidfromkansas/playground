import { NextRequest, NextResponse } from "next/server";
import { COOKIE, valid } from "@/lib/session";
import { runsSchema } from "@/app/prototypes/run-diorama/run-schema";

/**
 * Serves David's Strava runs from the RUN_DIORAMA_RUNS environment variable,
 * so GPS tracks never enter the public repository. Signed-in only.
 */
export async function GET(req: NextRequest) {
  try {
    if (
      process.env.NODE_ENV === "production" &&
      !(await valid(
        req.cookies.get(COOKIE)?.value || "",
        process.env.PLAYGROUND_PASSWORD || "",
      ))
    )
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    const raw = process.env.RUN_DIORAMA_RUNS;
    if (!raw) return NextResponse.json({ runs: [] }, { headers: noStore });
    const parsed = runsSchema.safeParse(JSON.parse(raw));
    if (!parsed.success)
      return NextResponse.json(
        { error: "Saved runs are malformed." },
        { status: 500 },
      );
    return NextResponse.json({ runs: parsed.data }, { headers: noStore });
  } catch {
    return NextResponse.json(
      { error: "Saved runs could not be read." },
      { status: 500 },
    );
  }
}

const noStore = { "Cache-Control": "private, no-store" };
