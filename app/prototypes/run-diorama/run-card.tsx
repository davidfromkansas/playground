import type { Place } from "./reel";
import { placeTitle, runStats, when } from "./run-stats";
import type { Run } from "./types";

/** The diorama's caption: the place as the header, then the run and its figures. */
export function RunCard({ run, place }: { run: Run; place: Place }) {
  const stats = runStats(run);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="min-w-0 truncate text-lg font-semibold tracking-tight text-foreground sm:text-xl">
          {placeTitle(place)}
        </h2>
        {/^\d+$/.test(run.id) && (
          <a
            href={`https://www.strava.com/activities/${run.id}`}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 text-xs font-semibold text-[#FC5200] underline underline-offset-2 sm:text-sm"
          >
            View on Strava
          </a>
        )}
      </div>
      <p className="mt-0.5 truncate text-xs text-muted-foreground sm:text-sm">
        {run.name} · {when(run)}
      </p>
      <dl className="mt-2 grid grid-cols-3 gap-x-3 gap-y-1 sm:mt-3 sm:grid-cols-6 sm:gap-x-4">
        {stats.map((s) => (
          <div key={s.label} className="min-w-0">
            <dt className="text-[11px] text-muted-foreground sm:text-xs">
              {s.label}
            </dt>
            <dd className="truncate text-sm font-semibold tabular-nums text-foreground sm:text-base">
              {s.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
