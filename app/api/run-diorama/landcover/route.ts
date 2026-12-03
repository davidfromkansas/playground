import { NextRequest, NextResponse } from "next/server";
import { fromUrl } from "geotiff";
import { access } from "../access";
import { TOKEN_COOKIE } from "../strava/strava";

/**
 * ESA WorldCover 2021 (10 m land cover for the whole world, CC BY 4.0) for
 * one diorama square. The source is a set of cloud-optimised GeoTIFFs on
 * public S3 that browsers can't read directly (no CORS), so this reads only
 * the window it needs and returns a small grid of class codes:
 * 10 trees, 20 shrubs, 30 grass, 40 crops, 50 built-up, 60 bare,
 * 70 snow and ice, 80 water, 90 wetland, 95 mangroves, 100 moss.
 *
 * GET ?s=&w=&n=&e= (degrees) → { n, data } with `data` base64 of n×n bytes,
 * rows from north to south.
 */
const BASE =
  "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_";
/** Source pixels per degree (each file is a 3° square of 36,000 pixels). */
const PER_DEG = 12_000;
const MAX_N = 384;

const tileName = (lat: number, lng: number) => {
  const la = Math.floor(lat / 3) * 3,
    lo = Math.floor(lng / 3) * 3;
  const ns =
    la >= 0
      ? `N${String(la).padStart(2, "0")}`
      : `S${String(-la).padStart(2, "0")}`;
  const ew =
    lo >= 0
      ? `E${String(lo).padStart(3, "0")}`
      : `W${String(-lo).padStart(3, "0")}`;
  return { url: `${BASE}${ns}${ew}_Map.tif`, la, lo };
};

export async function GET(req: NextRequest) {
  try {
    const who = await access(req);
    // Guests viewing the owner's public runs may use it; guests with their
    // own Strava sign-in (RUN_DIORAMA_GUEST_STRAVA) must have signed in.
    const ownStrava = process.env.RUN_DIORAMA_GUEST_STRAVA === "1";
    if (
      !who ||
      (who === "guest" && ownStrava && !req.cookies.get(TOKEN_COOKIE))
    )
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    const q = req.nextUrl.searchParams;
    const [s, w, n, e] = ["s", "w", "n", "e"].map((k) => Number(q.get(k)));
    if (
      ![s, w, n, e].every(Number.isFinite) ||
      n <= s ||
      e <= w ||
      n - s > 0.3 ||
      e - w > 0.4 ||
      Math.abs(s) > 84 ||
      Math.abs(n) > 84
    )
      return NextResponse.json({ error: "Bad area" }, { status: 400 });
    // About one cell per 10 m source pixel, capped.
    const size = Math.min(MAX_N, Math.ceil((n - s) * PER_DEG));
    const out = new Uint8Array(size * size);
    // A square can straddle up to four source files.
    const tiles = new Map<string, ReturnType<typeof tileName>>();
    for (const lat of [s, n - 1e-9])
      for (const lng of [w, e - 1e-9]) {
        const t = tileName(lat, lng);
        tiles.set(t.url, t);
      }
    for (const t of tiles.values()) {
      // This file's slice of the square, in source pixels.
      const top = t.la + 3,
        left = t.lo;
      const s0 = Math.max(s, t.la),
        n0 = Math.min(n, t.la + 3),
        w0 = Math.max(w, t.lo),
        e0 = Math.min(e, t.lo + 3);
      if (n0 <= s0 || e0 <= w0) continue;
      const x0 = Math.floor((w0 - left) * PER_DEG),
        x1 = Math.ceil((e0 - left) * PER_DEG),
        y0 = Math.floor((top - n0) * PER_DEG),
        y1 = Math.ceil((top - s0) * PER_DEG);
      let raster: ArrayLike<number>;
      try {
        const tiff = await fromUrl(t.url);
        const image = await tiff.getImage();
        const r = await image.readRasters({
          window: [x0, y0, x1, y1],
          samples: [0],
        });
        raster = (r as unknown as ArrayLike<number>[])[0];
      } catch {
        // Open sea has no file; leave those cells as 0 (unknown).
        continue;
      }
      const ww = x1 - x0;
      for (let j = 0; j < size; j++) {
        const lat = n - ((j + 0.5) / size) * (n - s);
        if (lat < s0 || lat >= n0) continue;
        const py = Math.floor((top - lat) * PER_DEG) - y0;
        for (let i = 0; i < size; i++) {
          const lng = w + ((i + 0.5) / size) * (e - w);
          if (lng < w0 || lng >= e0) continue;
          const px = Math.floor((lng - left) * PER_DEG) - x0;
          out[j * size + i] = raster[py * ww + px] ?? 0;
        }
      }
    }
    return NextResponse.json(
      { n: size, data: Buffer.from(out).toString("base64") },
      { headers: { "Cache-Control": "private, max-age=86400" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Land cover could not be read." },
      { status: 502 },
    );
  }
}
