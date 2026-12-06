"use client";
import { useEffect, useRef } from "react";

/**
 * Muted looping card video with player controls, so visitors can pause, scrub
 * back or unmute. It starts by itself the first time it scrolls into view
 * (not under reduced motion), pauses while off screen, and never restarts a
 * video the visitor paused.
 */
export function HeroVideo({
  src,
  poster,
  label,
}: {
  src: string;
  poster: string;
  label: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let started = false;
    let resume = false;
    const seen = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        if ((!started && !still.matches) || resume)
          video.play().catch(() => {});
        started = true;
        resume = false;
      } else if (!video.paused) {
        resume = true;
        video.pause();
      }
    });
    seen.observe(video);
    return () => seen.disconnect();
  }, []);
  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      aria-label={label}
      controls
      muted
      loop
      playsInline
      preload="metadata"
    />
  );
}
