"use client";
import { useEffect, useRef, useState } from "react";
import posthog from "posthog-js";
import { WALKTHROUGH_URL } from "./data";
import type { PickEvent, WalkthroughWindow } from "./types";

export function Walkthrough() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    let detach = () => {};
    // Runs again whenever the walkthrough reloads itself after losing its
    // graphics memory on a phone.
    const attach = () => {
      detach();
      const view = element.contentWindow as WalkthroughWindow | null;
      if (!view) return;
      const ready = () => setBusy(false);
      const picked = (event: Event) => {
        const item = (event as PickEvent).detail?.item;
        if (item) posthog.capture("latchkey_item_tapped", { item });
      };
      setBusy(!view.apartment);
      view.addEventListener("apartment:ready", ready);
      view.addEventListener("apartment:pick", picked);
      // Arrow keys and WASD work without clicking the room first.
      view.focus();
      detach = () => {
        view.removeEventListener("apartment:ready", ready);
        view.removeEventListener("apartment:pick", picked);
      };
    };
    element.addEventListener("load", attach);
    // The frame can finish loading before React starts.
    if (
      element.contentWindow?.location.pathname === WALKTHROUGH_URL &&
      element.contentDocument?.readyState === "complete"
    )
      attach();
    return () => {
      element.removeEventListener("load", attach);
      detach();
    };
  }, []);

  return (
    <main
      data-thumbnail
      aria-busy={busy}
      className="fixed inset-0 z-40 overflow-hidden bg-background"
    >
      <iframe
        ref={frame}
        src={WALKTHROUGH_URL}
        title="Apartment walkthrough"
        allow="autoplay"
        className="block size-full border-0"
      />
    </main>
  );
}
