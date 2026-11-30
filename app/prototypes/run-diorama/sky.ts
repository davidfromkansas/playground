import type { Run } from "./types";

/** Where the sun was and what the weather did when a run started. */
export type Sky = {
  /** Sun direction: compass bearing (0 north, clockwise) and height, in degrees. */
  azimuth: number;
  elevation: number;
  /** 0 clear to 1 overcast. */
  cloud: number;
  /** Rain and snow rates (mm/h and cm/h); 0 when dry. */
  rain: number;
  snow: number;
  fog: boolean;
  /** Wind toward (x east, z south), meters per second. */
  wind: [number, number];
  /** Air temperature in °C, when known. */
  temperature: number | null;
  /** Short words for the caption, e.g. "Light rain". */
  label: string;
  /** Local start time, e.g. "11:30 AM". */
  time: string | null;
};

/**
 * Sun position for a moment and place (a low-precision solar ephemeris,
 * good to well under a degree, which is plenty for shadows).
 */
export function sunPosition(utc: Date, lat: number, lng: number) {
  const rad = Math.PI / 180;
  // Days since J2000.0 (2000-01-01 12:00 UTC).
  const d = utc.getTime() / 86_400_000 - 10_957.5;
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = 18.697374558 + 24.06570982441908 * d;
  const H = ((gmst * 15 + lng) * rad - ra) % (2 * Math.PI);
  const phi = lat * rad;
  const el = Math.asin(
    Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H),
  );
  const az = Math.atan2(
    -Math.sin(H) * Math.cos(dec),
    Math.sin(dec) * Math.cos(phi) - Math.cos(dec) * Math.sin(phi) * Math.cos(H),
  );
  return {
    azimuth: (((az / rad) % 360) + 360) % 360,
    elevation: el / rad,
  };
}

/** WMO weather codes, as Open-Meteo reports them, in a few plain words. */
function describe(code: number, cloud: number) {
  if (code >= 95) return "Thunderstorm";
  if (code >= 85) return "Snow showers";
  if (code >= 80) return "Rain showers";
  if (code >= 71) return code >= 75 ? "Heavy snow" : "Snow";
  if (code >= 61)
    return code >= 65 ? "Heavy rain" : code >= 63 ? "Rain" : "Light rain";
  if (code >= 51) return "Drizzle";
  if (code >= 45) return "Fog";
  if (cloud > 0.85) return "Overcast";
  if (cloud > 0.45) return "Cloudy";
  if (cloud > 0.15) return "Partly cloudy";
  return "Clear";
}

type Hourly = {
  time: string[];
  temperature_2m: (number | null)[];
  cloud_cover: (number | null)[];
  rain: (number | null)[];
  snowfall: (number | null)[];
  weather_code: (number | null)[];
  wind_speed_10m: (number | null)[];
  wind_direction_10m: (number | null)[];
};
type Answer = { utc_offset_seconds: number; hourly: Hourly };

const HOURLY =
  "temperature_2m,cloud_cover,rain,snowfall,weather_code,wind_speed_10m,wind_direction_10m";

/**
 * Asks Open-Meteo for the hour of the run. The forecast API keeps the last few
 * months; older days come from its historical archive. The position is rounded
 * to about 10 km so the request doesn't pinpoint where the run started.
 */
async function hourOf(lat: number, lng: number, day: string) {
  const q = new URLSearchParams({
    latitude: lat.toFixed(1),
    longitude: lng.toFixed(1),
    start_date: day,
    end_date: day,
    hourly: HOURLY,
    timezone: "auto",
    wind_speed_unit: "ms",
  });
  for (const host of [
    "https://api.open-meteo.com/v1/forecast",
    "https://archive-api.open-meteo.com/v1/archive",
  ]) {
    try {
      const res = await fetch(`${host}?${q}`);
      if (!res.ok) continue;
      const json = (await res.json()) as Answer;
      if (json.hourly?.weather_code?.some((v) => v !== null)) return json;
    } catch {
      // Try the next host.
    }
  }
  return null;
}

const skies = new Map<string, Promise<Sky>>();

/** The sky for a run, cached per run. Never rejects: falls back to a clear day. */
export function skyFor(run: Run, start: [number, number]): Promise<Sky> {
  let p = skies.get(run.id);
  if (!p) {
    p = load(run, start);
    skies.set(run.id, p);
  }
  return p;
}

async function load(run: Run, [lat, lng]: [number, number]): Promise<Sky> {
  const local = run.start ?? `${run.date}T12:00:00`;
  const day = local.slice(0, 10);
  const hour = Number(local.slice(11, 13));
  const minute = Number(local.slice(14, 16));
  const weather = await hourOf(lat, lng, day);
  // Local wall time to UTC: the place's offset, or a guess from longitude.
  const offset = weather?.utc_offset_seconds ?? Math.round(lng / 15) * 3600;
  const utc = new Date(Date.parse(`${local}Z`) - offset * 1000);
  const sun = sunPosition(utc, lat, lng);
  const time = run.start
    ? new Date(2000, 0, 1, hour, minute).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
      })
    : null;
  const h = weather?.hourly;
  const at = <T>(list: (T | null)[] | undefined, fallback: T): T =>
    list?.[Math.min(23, hour)] ?? fallback;
  const cloud = at(h?.cloud_cover, 10) / 100;
  const code = at(h?.weather_code, 0);
  const speed = at(h?.wind_speed_10m, 2);
  // Wind direction is where it blows from, so it moves the other way.
  const from = (at(h?.wind_direction_10m, 270) * Math.PI) / 180;
  const snow = at(h?.snowfall, 0);
  const rain = at(h?.rain, 0);
  return {
    ...sun,
    cloud,
    rain:
      rain > 0.05 || (code >= 51 && code < 70) || (code >= 80 && code < 85)
        ? Math.max(rain, 0.5)
        : 0,
    snow:
      snow > 0.01 || (code >= 71 && code < 78) || code === 85 || code === 86
        ? Math.max(snow, 0.2)
        : 0,
    fog: code === 45 || code === 48,
    wind: [-Math.sin(from) * speed, Math.cos(from) * speed],
    temperature: h ? at(h.temperature_2m, null as number | null) : null,
    label: weather ? describe(code, cloud) : "",
    time,
  };
}
