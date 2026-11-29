import { createOnRequestError } from "@posthog/next";
import { POSTHOG_HOST, POSTHOG_TOKEN } from "@/lib/posthog-config";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getPostHogServer } = await import("@/lib/posthog-server");
    getPostHogServer();
  }
}

const handler = POSTHOG_TOKEN
  ? createOnRequestError({ apiKey: POSTHOG_TOKEN, host: POSTHOG_HOST })
  : null;

export async function onRequestError(
  ...args: Parameters<ReturnType<typeof createOnRequestError>>
) {
  try {
    await handler?.(...args);
  } catch {}
}
