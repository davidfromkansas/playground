"use client";
import posthog from "posthog-js";
import { PostHogProvider as Provider } from "@posthog/react";

// Lets prototypes use PostHog hooks such as useFeatureFlagEnabled.
export function PostHogProvider({ children }: { children: React.ReactNode }) {
  return <Provider client={posthog}>{children}</Provider>;
}
