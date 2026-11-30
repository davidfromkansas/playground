import { site } from "./data";
import { sunPosition } from "./sun";
import type { Conditions, Sky, Weather } from "./types";

/** WMO weather codes (as used by Open-Meteo) to a sky type and label. */
export function describe(code: number): { sky: Sky; label: string } {
  if (code === 0) return { sky: "clear", label: "Clear" };
  if (code === 1) return { sky: "clear", label: "Mostly clear" };
  if (code === 2) return { sky: "cloudy", label: "Partly cloudy" };
  if (code === 3) return { sky: "cloudy", label: "Overcast" };
  if (code === 45 || code === 48) return { sky: "fog", label: "Fog" };
  if (code >= 51 && code <= 57) return { sky: "rain", label: "Drizzle" };
  if (code >= 61 && code <= 67) return { sky: "rain", label: "Rain" };
  if (code >= 71 && code <= 77) return { sky: "snow", label: "Snow" };
  if (code >= 80 && code <= 82) return { sky: "rain", label: "Showers" };
  if (code === 85 || code === 86) return { sky: "snow", label: "Snow showers" };
  if (code >= 95) return { sky: "storm", label: "Thunderstorm" };
  return { sky: "cloudy", label: "Cloudy" };
}

export function localTime(date: Date) {
  return date.toLocaleTimeString("en-US", {
    timeZone: site.timeZone,
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Optional preview overrides from the URL, e.g. ?weather=snow&hour=17.5 */
export type Preview = { sky?: Sky; hour?: number };

const SKIES: Sky[] = ["clear", "cloudy", "fog", "rain", "snow", "storm"];
export function readPreview(search: string): Preview {
  const q = new URLSearchParams(search);
  const sky = q.get("weather") as Sky | null;
  const hour = Number(q.get("hour"));
  return {
    sky: sky && SKIES.includes(sky) ? sky : undefined,
    hour: q.has("hour") && hour >= 0 && hour < 24 ? hour : undefined,
  };
}

/** A Date for today at `hour` o'clock New York time. */
function atNewYorkHour(now: Date, hour: number) {
  const ny = new Date(now.toLocaleString("en-US", { timeZone: site.timeZone }));
  const offset = now.getTime() - ny.getTime();
  ny.setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0, 0);
  return new Date(ny.getTime() + offset);
}

const fallback: Record<Sky, Partial<Weather>> = {
  clear: { cloudCover: 5, code: 0 },
  cloudy: { cloudCover: 95, code: 3 },
  fog: { cloudCover: 100, code: 45, visibilityM: 400 },
  rain: { cloudCover: 100, code: 63, precipitationMm: 2.5 },
  snow: { cloudCover: 100, code: 73, snowfallCm: 1 },
  storm: { cloudCover: 100, code: 95, precipitationMm: 6 },
};

/** Merge live weather, the real sun and any preview into scene conditions. */
export function conditions(now: Date, weather: Weather | null, preview: Preview): Conditions {
  const when = preview.hour !== undefined ? atNewYorkHour(now, preview.hour) : now;
  const sun = sunPosition(when, site.lat, site.lon);
  const base: Weather = {
    temperatureF: NaN,
    cloudCover: 30,
    code: 1,
    precipitationMm: 0,
    snowfallCm: 0,
    windMph: 6,
    windFrom: 270,
    visibilityM: 20000,
    fetchedAt: "",
    ...(weather ?? {}),
    ...(preview.sky ? fallback[preview.sky] : {}),
  };
  const { sky, label } = describe(base.code);
  const precip =
    sky === "snow"
      ? Math.min(1, 0.3 + base.snowfallCm * 0.6)
      : sky === "rain" || sky === "storm"
        ? Math.min(1, 0.25 + base.precipitationMm * 0.2)
        : 0;
  return {
    sunAzimuth: sun.azimuth,
    sunElevation: sun.elevation,
    cloud: Math.min(1, Math.max(0, base.cloudCover / 100)),
    sky,
    precip,
    visibility: base.visibilityM,
    windMph: base.windMph,
    windFrom: base.windFrom,
    temperatureF: Number.isFinite(base.temperatureF) ? base.temperatureF : null,
    label,
    localTime: localTime(when),
    live: !!weather && !preview.sky && preview.hour === undefined,
  };
}

/** Shape check for the weather route's JSON. */
export function isWeather(v: unknown): v is Weather {
  if (!v || typeof v !== "object") return false;
  const w = v as Record<string, unknown>;
  return ["temperatureF", "cloudCover", "code", "precipitationMm", "snowfallCm", "windMph", "windFrom", "visibilityM"].every(
    (k) => typeof w[k] === "number" && Number.isFinite(w[k]),
  );
}
