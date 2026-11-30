import { decodePolyline } from "./geo";
import type { Run } from "./types";

/**
 * The city reel: one run per city, each shown by following the ball along
 * the route and then pulling back to the whole diorama, titled with the city
 * and neighbourhood in a typeface that belongs to that city.
 */

export type Place = {
  city: string;
  area: string;
  state: string;
  country: string;
  code: string;
};

export type Scene = { run: Run; place: Place; style: TitleStyle };

/** Seconds of each part of a city's scene. */
export const FOLLOW_S = 9;
export const PULL_S = 3.5;
export const HOLD_S = 3;
export const SCENE_S = FOLLOW_S + PULL_S + HOLD_S;

const CACHE = "playground:run-diorama:places:v1";

function readCache(): Record<string, Place> {
  try {
    return JSON.parse(localStorage.getItem(CACHE) || "{}");
  } catch {
    return {};
  }
}

function writeCache(c: Record<string, Place>) {
  try {
    localStorage.setItem(CACHE, JSON.stringify(c));
  } catch {
    /* The names are looked up again next time. */
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * City and neighbourhood for a point, from OpenStreetMap's Nominatim (the
 * same open map the diorama is built from). At most one request a second,
 * as its usage policy asks; answers are kept in the browser.
 */
async function placeAt(
  lat: number,
  lng: number,
  cache: Record<string, Place>,
): Promise<Place | null> {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  if (cache[key]) return cache[key];
  await sleep(1100);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=15&accept-language=en&lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}`,
      { referrerPolicy: "no-referrer" },
    );
    if (!res.ok) return null;
    const a = (await res.json()).address ?? {};
    const city =
      a.city ||
      a.town ||
      a.village ||
      a.municipality ||
      a.county ||
      a.state ||
      "";
    const place: Place = {
      city,
      area:
        a.neighbourhood ||
        a.quarter ||
        a.suburb ||
        a.city_district ||
        a.hamlet ||
        (a.borough !== city ? a.borough : "") ||
        "",
      state: a.state || "",
      country: a.country || "",
      code: (a.country_code || "").toLowerCase(),
    };
    if (place.area === place.city) place.area = "";
    cache[key] = place;
    writeCache(cache);
    return place;
  } catch {
    return null;
  }
}

/** Names people would use: the town rather than its county, and so on. */
function tidy(p: Place): Place {
  const q = { ...p };
  if (/Curry Village|Yosemite/.test(`${q.city}|${q.area}`)) {
    q.area = q.city === "Yosemite" ? q.area : q.city;
    q.city = "Yosemite";
  } else if (
    q.code === "cn" &&
    /Shanghai/.test(q.state) &&
    q.city !== "Shanghai"
  ) {
    q.area = q.area || q.city;
    q.city = "Shanghai";
  } else if (/County$/.test(q.city) && q.area) {
    q.city = q.area;
    q.area = "";
  }
  if (q.area === q.city) q.area = "";
  return q;
}

/** Centre of a run's track, as [lat, lng]. */
function middle(run: Run) {
  const pts = decodePolyline(run.polyline);
  if (!pts.length) return null;
  let lat = 0,
    lng = 0;
  for (const [a, b] of pts) {
    lat += a;
    lng += b;
  }
  return [lat / pts.length, lng / pts.length] as const;
}

export type CityGroup = {
  place: Place;
  /** Average position of the city's runs. */
  lat: number;
  lng: number;
  /** Newest first. */
  runs: Run[];
};

/**
 * Every city with at least one run, and all its runs, for the globe. Runs
 * are grouped on a ~10 km grid and each group named (places are cached, so
 * only new areas are looked up); groups that turn out to be the same city
 * merge.
 */
export async function cityGroups(
  runs: Run[],
  /** Called as places are named, with the cities so far. */
  onProgress?: (cities: CityGroup[], done: number, total: number) => void,
): Promise<CityGroup[]> {
  const cells = new Map<
    string,
    { run: Run; at: readonly [number, number] }[]
  >();
  for (const run of runs) {
    const at = middle(run);
    if (!at) continue;
    const k = `${Math.round(at[0] * 10)},${Math.round(at[1] * 10)}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k)!.push({ run, at });
  }
  const cache = readCache();
  const byCity = new Map<
    string,
    { place: Place; members: { run: Run; at: readonly [number, number] }[] }
  >();
  const groups = [...cells.values()];
  let done = 0;
  // Every area gets a pin straight away; names arrive one by one.
  const pending = new Set(groups);
  const unnamed: Place = {
    city: "",
    area: "",
    state: "",
    country: "",
    code: "",
  };
  const list = () =>
    [
      ...byCity.values(),
      ...[...pending].map((members) => ({ place: unnamed, members })),
    ].map(({ place, members }) => ({
      place,
      lat: members.reduce((a, g) => a + g.at[0], 0) / members.length,
      lng: members.reduce((a, g) => a + g.at[1], 0) / members.length,
      runs: members
        .map((m) => m.run)
        .sort((a, b) => (b.start ?? b.date).localeCompare(a.start ?? a.date)),
    }));
  // Already-named areas first, so most pins appear at once.
  const named = (g: { run: Run; at: readonly [number, number] }[]) =>
    cache[pickOf(g).key] ? 0 : 1;
  groups.sort((a, b) => named(a) - named(b));
  onProgress?.(list(), 0, groups.length);
  for (const group of groups) {
    // Looked up where the reel looks, so its saved names are reused.
    const { at } = pickOf(group);
    const found = await placeAt(at[0], at[1], cache);
    const place = found?.city
      ? tidy(found)
      : { city: "", area: "", state: "", country: "", code: "" };
    const k = place.city ? `${place.city}|${place.code}` : `${at[0]},${at[1]}`;
    const have = byCity.get(k);
    if (have) have.members.push(...group);
    else byCity.set(k, { place, members: [...group] });
    pending.delete(group);
    onProgress?.(list(), ++done, groups.length);
  }
  return list();
}

/** The run a group is named by: the one nearest 8 km, as in the reel. */
function pickOf(group: { run: Run; at: readonly [number, number] }[]) {
  const pick = group.reduce((a, b) =>
    Math.abs(b.run.distanceKm - 8) < Math.abs(a.run.distanceKm - 8) ? b : a,
  );
  return {
    at: pick.at,
    key: `${pick.at[0].toFixed(3)},${pick.at[1].toFixed(3)}`,
  };
}

/**
 * One run for each city David has run in, oldest city first. Runs are
 * grouped on a ~10 km grid, each group is named, and groups that turn out to
 * be the same city merge. Within a city the run closest to 8 km wins: long
 * enough to see the place, short enough for a close diorama.
 */
export async function cityScenes(
  runs: Run[],
  onProgress?: (done: number, total: number) => void,
  only?: string[],
): Promise<Scene[]> {
  const cells = new Map<
    string,
    { run: Run; at: readonly [number, number] }[]
  >();
  for (const run of runs) {
    const at = middle(run);
    if (!at) continue;
    const k = `${Math.round(at[0] * 10)},${Math.round(at[1] * 10)}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k)!.push({ run, at });
  }
  const cache = readCache();
  const byCity = new Map<string, { run: Run; place: Place; first: string }>();
  const groups = [...cells.values()];
  let done = 0;
  for (const group of groups) {
    const pick = group.reduce((a, b) =>
      Math.abs(b.run.distanceKm - 8) < Math.abs(a.run.distanceKm - 8) ? b : a,
    );
    const first = group.reduce(
      (d, g) => (g.run.date < d ? g.run.date : d),
      group[0].run.date,
    );
    const found = await placeAt(pick.at[0], pick.at[1], cache);
    onProgress?.(++done, groups.length);
    if (!found || !found.city) continue;
    const place = tidy(found);
    const k = `${place.city}|${place.code}`;
    const have = byCity.get(k);
    if (
      !have ||
      Math.abs(pick.run.distanceKm - 8) < Math.abs(have.run.distanceKm - 8)
    )
      byCity.set(k, {
        run: pick.run,
        place,
        first: have && have.first < first ? have.first : first,
      });
  }
  return [...byCity.values()]
    .filter(
      (c) =>
        !only?.length ||
        only.some((o) => c.place.city.toLowerCase().includes(o.toLowerCase())),
    )
    .sort((a, b) => a.first.localeCompare(b.first))
    .map(({ run, place }) => ({ run, place, style: styleFor(place) }));
}

/** How a city's title is set. */
export type TitleStyle = {
  /** CSS font family (loaded from Google Fonts). */
  font: string;
  weight: number;
  italic?: boolean;
  upper?: boolean;
  /** Extra letter spacing, in ems. */
  track?: number;
  color: string;
  accent: string;
  /** Soft glow behind the letters (neon cities). */
  glow?: string;
  /** The city's own name in its own script, shown above. */
  native?: string;
  nativeFont?: string;
  /** A small mark drawn beside the title. */
  mark?: "crosses" | "bullet" | "rule" | "badge";
};

type Rule = { test: (p: Place) => boolean; style: TitleStyle };

const is =
  (re: RegExp) =>
  (p: Place): boolean =>
    re.test(`${p.city}|${p.state}|${p.country}`);

const RULES: Rule[] = [
  {
    test: is(/New York|Brooklyn|Manhattan|Queens/),
    style: {
      font: "Archivo Black",
      weight: 400,
      color: "#ffffff",
      accent: "#ee352e",
      mark: "bullet",
    },
  },
  {
    test: is(/San Francisco|Oakland|Berkeley/),
    style: {
      font: "Abril Fatface",
      weight: 400,
      color: "#fff6ea",
      accent: "#c0362c",
      mark: "rule",
    },
  },
  {
    test: (p) => p.code === "jp",
    style: {
      font: "Shippori Mincho",
      weight: 700,
      color: "#fffaf2",
      accent: "#d23a2a",
      nativeFont: "Shippori Mincho",
      mark: "rule",
    },
  },
  {
    test: is(/Hong Kong/),
    style: {
      font: "Noto Serif TC",
      weight: 700,
      color: "#fff0f6",
      accent: "#ff3b7f",
      glow: "#ff3b7f",
      native: "香港",
      nativeFont: "Noto Serif TC",
    },
  },
  {
    test: (p) => p.code === "cn",
    style: {
      font: "Noto Serif SC",
      weight: 700,
      color: "#fff7e0",
      accent: "#d9a400",
      nativeFont: "Noto Serif SC",
    },
  },
  {
    test: (p) => p.code === "sg",
    style: {
      font: "Josefin Sans",
      weight: 700,
      upper: true,
      track: 0.12,
      color: "#ffffff",
      accent: "#ef3340",
      mark: "rule",
    },
  },
  {
    test: (p) => p.code === "nl",
    style: {
      font: "DM Serif Display",
      weight: 400,
      color: "#ffffff",
      accent: "#e4002b",
      mark: "crosses",
    },
  },
  {
    test: (p) => p.code === "es",
    style: {
      font: "Yeseva One",
      weight: 400,
      color: "#fff8ee",
      accent: "#f08a24",
      mark: "rule",
    },
  },
  {
    test: is(/Miami|Miami Beach/),
    style: {
      font: "Monoton",
      weight: 400,
      upper: true,
      color: "#ffe9f5",
      accent: "#2de2e6",
      glow: "#ff4fa3",
    },
  },
  {
    test: is(/Seattle|Washington\|/),
    style: {
      font: "Space Grotesk",
      weight: 700,
      color: "#f2fbf6",
      accent: "#3f8f6b",
      mark: "rule",
    },
  },
  {
    test: is(/Portland/),
    style: {
      font: "Righteous",
      weight: 400,
      color: "#fffbe8",
      accent: "#7cb342",
    },
  },
  {
    test: is(/Houston|Austin|Dallas|Texas/),
    style: {
      font: "Rye",
      weight: 400,
      color: "#fff6e6",
      accent: "#bf5700",
      mark: "rule",
    },
  },
  {
    test: is(/Yosemite|Mariposa|Tuolumne/),
    style: {
      font: "Cabin",
      weight: 700,
      upper: true,
      track: 0.08,
      color: "#fdf6e3",
      accent: "#6b4423",
      mark: "badge",
    },
  },
  {
    test: is(/Santa Barbara|Montecito|Goleta/),
    style: {
      font: "Cinzel",
      weight: 700,
      upper: true,
      track: 0.06,
      color: "#fff8f0",
      accent: "#c4622d",
      mark: "rule",
    },
  },
  {
    test: is(/Kansas/),
    style: {
      font: "Alfa Slab One",
      weight: 400,
      color: "#fffaf0",
      accent: "#e1ad01",
      mark: "rule",
    },
  },
  {
    test: is(/Florida/),
    style: {
      font: "Pacifico",
      weight: 400,
      color: "#fffdf8",
      accent: "#ff7f6a",
    },
  },
];

// Native names for Japanese and Chinese cities Nominatim names in English.
const NATIVE: Record<string, string> = {
  Kyoto: "京都",
  Tokyo: "東京",
  Osaka: "大阪",
  Nara: "奈良",
  Shanghai: "上海",
  Beijing: "北京",
  Shenzhen: "深圳",
  Singapore: "新加坡",
};

const FALLBACK: TitleStyle = {
  font: "Fraunces",
  weight: 600,
  italic: true,
  color: "#ffffff",
  accent: "#fc5200",
  mark: "rule",
};

export function styleFor(place: Place): TitleStyle {
  const base = RULES.find((r) => r.test(place))?.style ?? FALLBACK;
  const native = NATIVE[place.city.replace(/ City$/, "")];
  return {
    ...base,
    native: base.native || native || undefined,
  };
}

/** Google Fonts stylesheet for every reel typeface. */
export const FONTS_URL =
  "https://fonts.googleapis.com/css2?" +
  [
    "Archivo+Black",
    "Abril+Fatface",
    "Shippori+Mincho:wght@700",
    "Noto+Serif+TC:wght@700",
    "Noto+Serif+SC:wght@700",
    "Josefin+Sans:wght@400;700",
    "DM+Serif+Display",
    "Yeseva+One",
    "Monoton",
    "Space+Grotesk:wght@400;700",
    "Righteous",
    "Rye",
    "Cabin:wght@400;700",
    "Cinzel:wght@400;700",
    "Alfa+Slab+One",
    "Pacifico",
    "Fraunces:ital,wght@0,400;1,600",
    "Inter:wght@400;600",
  ]
    .map((f) => `family=${f}`)
    .join("&") +
  "&display=block";

/** Loads the typefaces a scene needs before its title is drawn. */
export async function loadFonts(style: TitleStyle) {
  if (!document.querySelector(`link[href="${FONTS_URL}"]`)) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = FONTS_URL;
    document.head.appendChild(link);
    await new Promise((r) => {
      link.onload = r;
      link.onerror = r;
    });
  }
  const want = [
    `${style.italic ? "italic " : ""}${style.weight} 64px "${style.font}"`,
    `400 24px "Inter"`,
    `600 24px "Inter"`,
  ];
  if (style.native) want.push(`700 48px "${style.nativeFont ?? style.font}"`);
  await Promise.all(
    want.map((f) =>
      document.fonts.load(f, style.native ?? "Aa").catch(() => undefined),
    ),
  );
}

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * Draws the title for second `t` of a scene: a large centred card as the
 * scene opens, then a quiet lockup in the lower left, and the large card
 * again over the final wide view.
 */
export function drawTitle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: Scene,
  t: number,
  meta: string,
) {
  const { style, place } = scene;
  const intro = ease(t / 0.9) * (1 - ease((t - 3.4) / 0.8));
  const outro = ease((t - (FOLLOW_S + PULL_S - 0.2)) / 1);
  const corner = ease((t - 4) / 0.8) * (1 - outro);
  const big = Math.max(intro, outro);
  const u = h / 1080;
  // A soft vignette behind the text keeps it readable on any city.
  if (big > 0.01) {
    const g = ctx.createRadialGradient(
      w / 2,
      h * 0.5,
      0,
      w / 2,
      h * 0.5,
      w * 0.6,
    );
    g.addColorStop(0, `rgba(0,0,0,${0.42 * big})`);
    g.addColorStop(1, `rgba(0,0,0,${0.12 * big})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    titleBlock(ctx, w / 2, h * 0.5, 1 * u, style, place, meta, big, "center");
  }
  if (corner > 0.01) {
    const g = ctx.createLinearGradient(0, h, 0, h * 0.62);
    g.addColorStop(0, `rgba(0,0,0,${0.5 * corner})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, h * 0.62, w, h * 0.38);
    titleBlock(
      ctx,
      90 * u,
      h - 150 * u,
      0.5 * u,
      style,
      place,
      meta,
      corner,
      "left",
    );
  }
}

function titleBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  k: number,
  s: TitleStyle,
  place: Place,
  meta: string,
  alpha: number,
  align: "center" | "left",
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  const rise = (1 - alpha) * 24 * k;
  const city = s.upper ? place.city.toUpperCase() : place.city;
  const size = 150 * k * (city.length > 12 ? 12 / city.length : 1);
  ctx.font = `${s.italic ? "italic " : ""}${s.weight} ${size}px "${s.font}"`;
  if ("letterSpacing" in ctx)
    (ctx as unknown as { letterSpacing: string }).letterSpacing =
      `${(s.track ?? 0) * size}px`;
  const width = ctx.measureText(city).width;
  // The city's own script, above the name.
  if (s.native) {
    ctx.save();
    ctx.font = `700 ${size * 0.55}px "${s.nativeFont ?? s.font}"`;
    ctx.fillStyle = s.accent;
    if ("letterSpacing" in ctx)
      (ctx as unknown as { letterSpacing: string }).letterSpacing =
        `${size * 0.12}px`;
    ctx.fillText(s.native, x, y - size * 0.95 + rise);
    ctx.restore();
  }
  if (s.glow) {
    ctx.shadowColor = s.glow;
    ctx.shadowBlur = 40 * k;
  } else {
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 18 * k;
    ctx.shadowOffsetY = 4 * k;
  }
  ctx.fillStyle = s.color;
  ctx.fillText(city, x, y + rise);
  ctx.shadowColor = "transparent";
  // The mark that goes with the city.
  const left = align === "center" ? x - width / 2 : x;
  const base = y + size * 0.28 + rise;
  ctx.fillStyle = s.accent;
  ctx.strokeStyle = s.accent;
  if (s.mark === "rule" || s.mark === "badge") {
    const rw = Math.min(width, 260 * k * 2);
    ctx.fillRect(
      align === "center" ? x - rw / 2 : left,
      base - 3 * k,
      rw,
      6 * k,
    );
  } else if (s.mark === "crosses") {
    const r = 16 * k,
      gap = 46 * k;
    const cx0 = align === "center" ? x - gap : left + r;
    ctx.lineWidth = 9 * k;
    ctx.lineCap = "butt";
    for (let i = 0; i < 3; i++) {
      const cx = cx0 + i * gap;
      ctx.beginPath();
      ctx.moveTo(cx - r, base - r);
      ctx.lineTo(cx + r, base + r);
      ctx.moveTo(cx + r, base - r);
      ctx.lineTo(cx - r, base + r);
      ctx.stroke();
    }
  } else if (s.mark === "bullet") {
    const r = 30 * k;
    const cx = align === "center" ? x - width / 2 - r * 1.8 : left - r * 2.6;
    ctx.beginPath();
    ctx.arc(cx, y - size * 0.34 + rise, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Neighbourhood and the run, in a quiet sans.
  const sub = place.area || place.state || place.country;
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  if ("letterSpacing" in ctx)
    (ctx as unknown as { letterSpacing: string }).letterSpacing = `${6 * k}px`;
  ctx.font = `600 ${44 * k}px "Inter"`;
  const subY = base + 78 * k;
  if (sub) ctx.fillText(sub.toUpperCase(), x, subY);
  ctx.font = `400 ${32 * k}px "Inter"`;
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  if ("letterSpacing" in ctx)
    (ctx as unknown as { letterSpacing: string }).letterSpacing = `${2 * k}px`;
  ctx.fillText(meta, x, subY + (sub ? 56 : 0) * k);
  ctx.restore();
}
