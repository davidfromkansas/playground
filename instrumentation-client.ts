import posthog from "posthog-js";
import {
  POSTHOG_HOST,
  POSTHOG_TOKEN,
  POSTHOG_UI_HOST,
  posthogEnabledInBrowser,
  prototypeFromPath,
} from "@/lib/posthog-config";

if (posthogEnabledInBrowser()) {
  posthog.init(POSTHOG_TOKEN, {
    api_host: "/ingest",
    ui_host: POSTHOG_UI_HOST,
    defaults: "2026-08-30",
    capture_exceptions: true,
    capture_dead_clicks: true,
    enable_heatmaps: true,
    session_recording: {
      // The owner chose to record typing. Password fields stay masked by the SDK.
      maskAllInputs: false,
      captureCanvas: { recordCanvas: true, canvasFps: 4 },
      canvasCapture: { resolutionScale: 0.6 },
    },
    before_send: (event) => {
      if (event)
        Object.assign(
          event.properties,
          prototypeFromPath(window.location.pathname),
        );
      return event;
    },
  });
} else if (process.env.NODE_ENV === "development") {
  console.info(
    `PostHog is off here: it only sends from the live site (${POSTHOG_HOST}).`,
  );
}
