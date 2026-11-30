"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import posthog from "posthog-js";
import { cryptoAvailable, LavaRand } from "./entropy";
import type { WallScene } from "./wall-scene";
import type { Capture, Frame } from "./types";

/**
 * Owns the generator: takes a photo of the wall every `interval` seconds
 * while live, and mixes it (plus recent pointer timings) into the seed.
 */
export function useLavaRand(interval: number) {
  const rand = useRef(new LavaRand());
  const scene = useRef<WallScene | null>(null);
  const pointer = useRef<number[]>([]);
  const [capture, setCapture] = useState<Capture | null>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [live, setLive] = useState(true);
  const [error, setError] = useState<string | null>(
    null,
  );

  const snap = useCallback(async () => {
    const wall = scene.current;
    if (!wall) return;
    if (!cryptoAvailable()) {
      setError("This browser has no Web Crypto here, so keys can't be made.");
      return;
    }
    try {
      const shot = wall.capture();
      const extra = new Float64Array(pointer.current.splice(0));
      const r = await rand.current.reseed(
        shot.pixels,
        new Uint8Array(extra.buffer),
      );
      setFrame(shot);
      setCapture({ ...r, count: rand.current.reseeds, at: Date.now() });
    } catch (e) {
      posthog.captureException(e);
      setError("Taking a photo of the wall failed. Try again.");
    }
  }, []);

  const onReady = useCallback(
    (wall: WallScene | null) => {
      scene.current = wall;
      if (wall) void snap();
    },
    [snap],
  );

  const onPointer = useCallback((x: number, y: number) => {
    const p = pointer.current;
    if (p.length < 3000) p.push(performance.now(), x, y);
  }, []);

  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => void snap(), interval * 1000);
    return () => clearInterval(id);
  }, [live, interval, snap]);

  return {
    rand: rand.current,
    capture,
    frame,
    live,
    setLive,
    error,
    snap,
    onReady,
    onPointer,
  };
}
