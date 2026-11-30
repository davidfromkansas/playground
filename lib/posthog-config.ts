export const POSTHOG_TOKEN =
  process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN || "";
export const POSTHOG_HOST =
  process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
export const POSTHOG_UI_HOST = POSTHOG_HOST.replace(
  ".i.posthog.com",
  ".posthog.com",
);

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

// Only the live site sends data: the token is set for Vercel Production only,
// and local production servers (such as the thumbnail script) are skipped too.
export function posthogEnabledInBrowser() {
  if (!POSTHOG_TOKEN) return false;
  const host = window.location.hostname;
  return !LOOPBACK.has(host) && !host.endsWith(".localhost");
}

export function prototypeFromPath(pathname: string) {
  const match = /^\/(prototypes|p)\/([^/]+)/.exec(pathname);
  if (match)
    return {
      prototype: match[2],
      surface: match[1] === "p" ? "public" : "private",
    };
  if (pathname === "/") return { prototype: "gallery", surface: "private" };
  return {
    prototype: null,
    surface: pathname === "/login" ? "login" : "other",
  };
}
