"use client";
import { useEffect, useMemo, useState } from "react";
import posthog from "posthog-js";
import { conditions, isWeather, readPreview, type Preview } from "./weather";
import type { Conditions, Weather } from "./types";

const WEATHER_EVERY = 10 * 60 * 1000;
const CLOCK_EVERY = 30 * 1000;

/**
 * Live conditions at 650 Broadway: the real sun position, updated every
 * 30 s, and real weather from /api/lava-lamp-wall/weather every 10 min.
 * `?weather=rain|snow|fog|storm|cloudy|clear` and `?hour=0-23.99` preview
 * other conditions.
 */
export function useManhattan() {
  const [weather, setWeather] = useState<Weather | null>(null);
  const [preview, setPreview] = useState<Preview>({});
  const [now, setNow] = useState(() => new Date());
  const [failed, setFailed] = useState(false);

  useEffect(() => setPreview(readPreview(window.location.search)), []);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await fetch("/api/lava-lamp-wall/weather");
        const json: unknown = await res.json();
        if (!res.ok || !isWeather(json)) throw new Error(`Weather ${res.status}`);
        if (alive) {
          setWeather(json);
          setFailed(false);
        }
      } catch (e) {
        posthog.captureException(e);
        if (alive) setFailed(true);
      }
    }
    void load();
    const id = setInterval(load, WEATHER_EVERY);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), CLOCK_EVERY);
    return () => clearInterval(id);
  }, []);

  const current: Conditions = useMemo(
    () => conditions(now, weather, preview),
    [now, weather, preview],
  );
  return { conditions: current, weatherFailed: failed && !preview.sky };
}
