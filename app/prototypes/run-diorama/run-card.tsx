import type { Place } from "./reel";
import { placeTitle, runStats, when } from "./run-stats";
import type { Run } from "./types";

/** The diorama's caption: the place as the header, then the run and its figures. */
export function RunCard({ run, place }: { run: Run; place: Place }) {
  const stats = runStats(run);
  return (
    <div className="w-full max-w-sm rounded-xl border border-border bg-card/95 p-3 shadow-sm sm:p-4">
      <h2 className="text-lg font-semibold tracking-tight sm:text-xl text-foreground">
        {placeTitle(place)}
      </h2>
      <p className="mt-0.5 truncate text-xs text-muted-foreground sm:text-sm">
        {run.name} · {when(run)}
      </p>
      <dl className="mt-2 grid grid-cols-3 gap-x-3 gap-y-1 sm:mt-3 sm:gap-x-4 sm:gap-y-2">
        {stats.map((s) => (
          <div key={s.label} className="min-w-0">
            <dt className="text-[11px] text-muted-foreground sm:text-xs">
              {s.label}
            </dt>
            <dd className="truncate text-sm font-semibold sm:text-base tabular-nums text-foreground">
              {s.value}
            </dd>
          </div>
        ))}
      </dl>
      {/^\d+$/.test(run.id) && (
        <a
          href={`https://www.strava.com/activities/${run.id}`}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-block text-xs font-semibold sm:mt-3 sm:text-sm text-[#FC5200] underline underline-offset-2"
        >
          View on Strava
        </a>
      )}
    </div>
  );
}
