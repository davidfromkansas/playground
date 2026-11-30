import { generateRegistry } from "./scripts/registry.mjs";
generateRegistry();
const posthogHost =
  process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
const config = {
  devIndicators: false,
  experimental: { cpus: 2 },
  images: { unoptimized: true },
  // PostHog reverse proxy, so ad blockers don't drop analytics.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      {
        source: "/ingest/static/:path*",
        destination:
          posthogHost.replace(".i.", "-assets.i.") + "/static/:path*",
      },
      { source: "/ingest/:path*", destination: posthogHost + "/:path*" },
    ];
  },
};

export default config;
