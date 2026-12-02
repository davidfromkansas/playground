"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Ambience, type Soundscape } from "./ambience";

const KEY = "run-diorama:sound";

/**
 * One sound engine for the whole visit. Phones allow only a few at once, so
 * a new one for every diorama opened eventually failed.
 */
let shared: Ambience | null = null;

/**
 * Owns the ambient sound: on by default (remembered per browser), starting
 * with the first tap or key press since browsers won't play sound before
 * one, and quiet whenever the diorama is scrolled away or the tab is hidden.
 */
export function useAmbience() {
  const audio = useRef<Ambience | null>(null);
  const mix = useRef<Soundscape | null>(null);
  const [wanted, setWanted] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [inView, setInView] = useState(true);
  const [pageShown, setPageShown] = useState(true);

  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "off") setWanted(false);
    } catch {}
  }, []);

  const ensure = useCallback(() => {
    if (!audio.current) {
      try {
        audio.current = shared ??= new Ambience();
        if (mix.current) audio.current.set(mix.current);
      } catch {
        return null;
      }
    }
    return audio.current;
  }, []);

  // The first gesture anywhere unlocks audio; it must start inside it.
  useEffect(() => {
    if (unlocked) return;
    const go = () => {
      setUnlocked(true);
      ensure()?.start();
    };
    window.addEventListener("pointerdown", go, { once: true });
    window.addEventListener("keydown", go, { once: true });
    return () => {
      window.removeEventListener("pointerdown", go);
      window.removeEventListener("keydown", go);
    };
  }, [unlocked, ensure]);

  useEffect(() => {
    const vis = () => setPageShown(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, []);

  const playing = wanted && unlocked && inView && pageShown;
  useEffect(() => {
    if (!unlocked) return;
    if (playing) ensure()?.start();
    else audio.current?.stop();
  }, [playing, unlocked, ensure]);

  // Closing a diorama only quiets the shared engine.
  useEffect(() => () => audio.current?.stop(), []);

  const toggle = useCallback(() => {
    const next = !wanted;
    setWanted(next);
    try {
      localStorage.setItem(KEY, next ? "on" : "off");
    } catch {}
    // The click is a gesture, so start right here (iOS needs that).
    setUnlocked(true);
    if (next) ensure()?.start();
    else audio.current?.stop();
  }, [wanted, ensure]);

  const setMix = useCallback((m: Soundscape) => {
    mix.current = m;
    audio.current?.set(m);
  }, []);

  return { on: wanted, toggle, setMix, setInView };
}
