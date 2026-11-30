import { NextResponse } from "next/server";
import { getPostHogServer } from "@/lib/posthog-server";

// South Park Commons NYC, 650 Broadway.
const LAT = 40.7262;
const LON = -73.996;
const URL_ =
  "https://api.open-meteo.com/v1/forecast" +
  `?latitude=${LAT}&longitude=${LON}` +
  "&current=temperature_2m,weather_code,cloud_cover,precipitation,snowfall,wind_speed_10m,wind_direction_10m,visibility" +
  "&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FNew_York";

/** GET → current weather at the office, normalised. Cached for 10 minutes. */
export async function GET() {
  try {
    const res = await fetch(URL_, { next: { revalidate: 600 } });
    if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
    const json = await res.json();
    const c = json?.current;
    if (!c || typeof c !== "object") throw new Error("Open-Meteo: no current block");
    const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
    return NextResponse.json(
      {
        temperatureF: num(c.temperature_2m, NaN),
        cloudCover: num(c.cloud_cover, 0),
        code: num(c.weather_code, 0),
        precipitationMm: num(c.precipitation, 0),
        snowfallCm: num(c.snowfall, 0),
        windMph: num(c.wind_speed_10m, 0),
        windFrom: num(c.wind_direction_10m, 270),
        visibilityM: num(c.visibility, 20000),
        fetchedAt: typeof c.time === "string" ? c.time : new Date().toISOString(),
      },
      { headers: { "Cache-Control": "private, max-age=300" } },
    );
  } catch (error) {
    getPostHogServer()?.captureException(error);
    return NextResponse.json({ error: "Weather is unavailable right now." }, { status: 502 });
  }
}
