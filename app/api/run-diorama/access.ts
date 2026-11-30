import type { NextRequest } from "next/server";
import { COOKIE, valid } from "@/lib/session";
import publicSlugs from "@/lib/public-slugs.generated.json";

/**
 * Who is asking. "owner": signed in to the playground (or local dev); sees
 * saved runs, the shared Strava token and the Google key. "guest": anyone
 * else, allowed only once Run Diorama is published (metadata `public`); a
 * guest sees nothing but the runs of the Strava account they signed in with.
 */
export async function access(req: NextRequest) {
  if (
    process.env.NODE_ENV !== "production" ||
    (await valid(
      req.cookies.get(COOKIE)?.value || "",
      process.env.PLAYGROUND_PASSWORD || "",
    ))
  )
    return "owner" as const;
  if ((publicSlugs as string[]).includes("run-diorama"))
    return "guest" as const;
  return null;
}
