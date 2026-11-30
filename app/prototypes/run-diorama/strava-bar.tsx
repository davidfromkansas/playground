"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { StravaState } from "./load-runs";
import type { Run } from "./types";

/**
 * The Strava strip under the run carousel: a way to connect (or reconnect),
 * a "View on Strava" link for the run on show, and sign-out for visitors.
 * Follows Strava's API brand guidelines: link text "View on Strava", the
 * Strava name never more prominent than the app's.
 */
export function StravaBar({
  strava,
  guest,
  run,
  notice,
}: {
  strava: StravaState;
  guest: boolean;
  run: Run;
  notice: string;
}) {
  const [page, setPage] = useState("/prototypes/run-diorama");
  useEffect(() => setPage(location.pathname), []);
  const connect = `/api/run-diorama/strava/connect?back=${encodeURIComponent(page)}`;
  const fromStrava = /^\d+$/.test(run.id) && strava !== "off";
  const ask = strava === "available" || strava === "error" || !!notice;
  if (!ask && !fromStrava) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground">
      <span className="min-w-0 flex-1">
        {notice ||
          (strava === "error"
            ? "Strava didn't answer just now."
            : strava === "available"
              ? guest
                ? "Connect your Strava account to turn your own runs into dioramas. Only you will see them."
                : "Connect Strava to see every run, with new ones added automatically."
              : null)}
        {!ask && fromStrava && (
          <a
            href={`https://www.strava.com/activities/${run.id}`}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[#FC5200] underline underline-offset-2"
          >
            View on Strava
          </a>
        )}
      </span>
      <div className="flex items-center gap-2">
        {ask && (
          <a href={connect} className="inline-flex shrink-0">
            {/* Strava's official button, unmodified. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/run-diorama/connect-with-strava.svg"
              width={237}
              height={48}
              alt="Connect with Strava"
            />
          </a>
        )}
        {guest && strava === "connected" && (
          <form action="/api/run-diorama/strava/logout" method="post">
            <input type="hidden" name="back" value={page} />
            <Button
              type="submit"
              size="sm"
              variant="outline"
              className="min-h-11"
            >
              Sign out
            </Button>
          </form>
        )}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/run-diorama/powered-by-strava-black.svg"
        width={122}
        height={12}
        alt="Powered by Strava"
        className="basis-full opacity-70 dark:hidden"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/run-diorama/powered-by-strava-white.svg"
        width={122}
        height={12}
        alt="Powered by Strava"
        className="hidden basis-full opacity-70 dark:block"
      />
    </div>
  );
}
