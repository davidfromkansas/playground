import { readdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function validMetadata(m) {
  return (
    m.title &&
    m.description &&
    Array.isArray(m.tags) &&
    m.tags.every((t) => typeof t === "string") &&
    /^\d{4}-\d{2}-\d{2}$/.test(m.createdAt) &&
    Number.isFinite(Date.parse(m.updatedAt))
  );
}
// Native iOS apps live in ios/<slug>/; the gallery shows their simulator media.
function discoverIos() {
  if (!existsSync("ios")) return [];
  return readdirSync("ios", { withFileTypes: true })
    .filter((d) => d.isDirectory() && SLUG.test(d.name))
    .map(({ name: slug }) => {
      const dir = "ios/" + slug;
      const m = JSON.parse(readFileSync(dir + "/metadata.json", "utf8"));
      if (
        !validMetadata(m) ||
        !existsSync(dir + "/HOW_IT_WORKS.md") ||
        !existsSync(dir + "/project.yml")
      )
        throw Error("Incomplete iOS app: " + slug);
      const media = "public/ios-media/" + slug + "/";
      let screens = 0;
      while (
        existsSync(media + "screen-" + (screens + 1) + "-light.png") &&
        existsSync(media + "screen-" + (screens + 1) + "-dark.png")
      )
        screens++;
      return {
        ...m,
        platform: "ios",
        public: false,
        hidden: m.hidden === true,
        slug,
        preview: screens > 0,
        screens,
        video: existsSync(media + "demo.mp4"),
        testflight: typeof m.testflight === "string" ? m.testflight : "",
      };
    });
}
export function discover() {
  const web = readdirSync("app/prototypes", { withFileTypes: true })
    .filter(
      (d) =>
        d.isDirectory() && !d.name.startsWith("[") && !d.name.startsWith("_"),
    )
    .map(({ name: slug }) => {
      if (!SLUG.test(slug)) throw Error("Invalid slug " + slug);
      const dir = "app/prototypes/" + slug;
      const m = JSON.parse(readFileSync(dir + "/metadata.json", "utf8"));
      if (
        !validMetadata(m) ||
        !existsSync(dir + "/HOW_IT_WORKS.md") ||
        !existsSync(dir + "/page.tsx")
      )
        throw Error("Incomplete prototype: " + slug);
      const hasImage = (theme) =>
        existsSync("public/thumbnails/" + slug + "-" + theme + ".webp");
      return {
        ...m,
        platform: "web",
        public: m.public === true,
        hidden: m.hidden === true,
        slug,
        preview: hasImage("light") && hasImage("dark"),
        // Optional looping demo shown on the gallery card instead of the stills.
        hero:
          existsSync("public/thumbnails/" + slug + ".mp4") &&
          existsSync("public/thumbnails/" + slug + "-poster.webp"),
      };
    });
  const all = [...web, ...discoverIos()];
  const seen = new Set();
  for (const p of all) {
    if (seen.has(p.slug)) throw Error("Duplicate prototype name " + p.slug);
    seen.add(p.slug);
  }
  return all.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}
export function generateRegistry() {
  const rows = discover();
  for (const p of rows.filter((p) => p.public))
    for (const ext of ["jpg", "mp4"])
      if (!existsSync("public/share/" + p.slug + "." + ext))
        throw Error("Missing public share media for " + p.slug);
  writeFileSync(
    "lib/public-slugs.generated.json",
    JSON.stringify(rows.filter((p) => p.public).map((p) => p.slug)),
  );
  const imports = rows
    .filter((p) => p.public)
    .map(
      (p) =>
        JSON.stringify(p.slug) +
        ":()=>import(" +
        JSON.stringify("@/app/prototypes/" + p.slug + "/page") +
        ")",
    )
    .join(",\n");
  writeFileSync(
    "lib/registry.generated.ts",
    "// Generated from prototype folders.\nimport type {ComponentType} from 'react';\nimport type {Prototype} from './prototypes';\nexport const prototypes:Prototype[] = " +
      JSON.stringify(rows, null, 2) +
      ";\nexport const published:Record<string,()=>Promise<{default:ComponentType}>>={" +
      imports +
      "};\n",
  );
}
