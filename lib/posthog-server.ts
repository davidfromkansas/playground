import "server-only";
import { PostHog } from "posthog-node";
import { POSTHOG_HOST, POSTHOG_TOKEN } from "@/lib/posthog-config";

let client: PostHog | null = null;

// Returns null outside the live site, so callers can use `getPostHogServer()?.capture(...)`.
export function getPostHogServer() {
  if (!POSTHOG_TOKEN) return null;
  client ??= new PostHog(POSTHOG_TOKEN, {
    host: POSTHOG_HOST,
    flushAt: 1,
    flushInterval: 0,
    enableExceptionAutocapture: process.env.NEXT_RUNTIME === "nodejs",
  });
  return client;
}
