"use client";
import { useEffect, useState } from "react";
import type { StravaState } from "./load-runs";

/**
 * Strava's official "Connect with Strava" button, unmodified but small, in
 * the lower-right corner. Shown only while this browser isn't connected
 * (or Strava refused the saved sign-in); once connected it disappears.
 */
export function StravaCorner({ strava }: { strava: StravaState }) {
  const [page, setPage] = useState("/prototypes/run-diorama");
  useEffect(() => setPage(location.pathname), []);
  if (strava !== "available" && strava !== "error") return null;
  return (
    <a
      href={`/api/run-diorama/strava/connect?back=${encodeURIComponent(page)}`}
      className="absolute bottom-4 right-4 inline-flex"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/run-diorama/connect-with-strava.svg"
        width={148}
        height={30}
        alt="Connect with Strava"
      />
    </a>
  );
}
