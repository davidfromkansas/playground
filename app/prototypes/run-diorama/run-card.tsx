import type { Place } from "./reel";
import { placeTitle, runStats, when } from "./run-stats";
import type { Run } from "./types";

/** A small badge for the corner of the diorama: the place, then the run's figures. */
export function RunCard({ run, place }: { run: Run; place: Place }) {
  const stats = runStats(run).filter((s) =>
    ["Distance", "Time", "Pace", "Climb"].includes(s.label),
  );
  return (
    <div className="w-max max-w-[min(20rem,62vw)] shrink-0 rounded-xl bg-card/90 px-3 py-2 shadow-md backdrop-blur">
      <h2 className="truncate text-sm font-semibold text-foreground sm:text-base">
        {placeTitle(place)}
      </h2>
      <p className="truncate text-[11px] text-muted-foreground sm:text-xs">
        {when(run)}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-2.5 text-xs font-semibold tabular-nums text-foreground sm:text-sm">
        {stats.map((s) => (
          <span key={s.label} title={s.label}>
            <span className="sr-only">{s.label} </span>
            {s.value}
          </span>
        ))}
      </p>
      {/^\d+$/.test(run.id) && (
        <a
          href={`https://www.strava.com/activities/${run.id}`}
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-block text-[11px] font-semibold text-[#FC5200] underline underline-offset-2 sm:text-xs"
        >
          View on Strava
        </a>
      )}
    </div>
  );
}
