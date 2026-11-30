import type { Run } from "./types";
import type { Place } from "./reel";

/** "Brooklyn, United States"; falls back to the state or country alone. */
export function placeTitle(p: Place) {
  const where = p.city || p.state;
  if (where && p.country) return `${where}, ${p.country}`;
  return where || p.country || "Somewhere";
}

/** 1:02:03 or 42:05. */
export function duration(sec: number) {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    r = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(r).padStart(2, "0")}`;
}

/** The figures shown for a run, only those it has. */
export function runStats(run: Run) {
  const stats: { label: string; value: string }[] = [
    { label: "Distance", value: `${run.distanceKm.toFixed(2)} km` },
  ];
  if (run.movingSec) {
    stats.push({ label: "Time", value: duration(run.movingSec) });
    if (run.distanceKm > 0)
      stats.push({
        label: "Pace",
        value: `${duration(run.movingSec / run.distanceKm)} /km`,
      });
  }
  if (run.elapsedSec && run.movingSec && run.elapsedSec - run.movingSec > 60)
    stats.push({ label: "Elapsed", value: duration(run.elapsedSec) });
  if (run.climbM !== undefined)
    stats.push({ label: "Climb", value: `${run.climbM} m` });
  if (run.heartRate)
    stats.push({ label: "Heart rate", value: `${run.heartRate} bpm` });
  return stats;
}

/** "Sat, Nov 7, 2026 · 11:30 AM" from Strava's local start time. */
export function when(run: Run) {
  const d = new Date(run.start ?? `${run.date}T12:00:00`);
  const day = d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  if (!run.start) return day;
  return `${day} · ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}
