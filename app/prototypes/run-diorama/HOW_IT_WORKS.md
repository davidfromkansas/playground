# Run Diorama

## What It Does

Turns a run into a 3D isometric diorama: a square cutout of the real world around the route, with terrain, streets, paths, water, parks, buildings and trees, and the route drawn through it as a glowing line.

## Architecture

```text
/api/run-diorama/runs  (RUN_DIORAMA_RUNS env var, signed-in only)
        |   falls back to the sample run in data.ts
        v
  Run (Strava reduced polyline)
        |
        v
  decodePolyline -> squareAround(padding) -> Frame (square in local meters)
        |                         |
        |          +--------------+---------------+
        |          v                              v
        |   Terrarium elevation tiles      Overpass (OpenStreetMap)
        |   (AWS open data, CORS)          buildings, roads, land cover, trees
        |          |                              |
        |          v                              v
        |   160×160 height grid            parseFeatures -> clipped to square
        |          \                              /
        +-----------> SceneData (cached per run + size) <-+
                               |
                               v
             DioramaScene (three.js, orthographic iso camera)
             height-field top draped with a painted 2048px map,
             soil-strata sides, buildings (walls + windows + roofs),
             instanced trees,
             route tube + runner, start/finish flags
```

## Frontend / API

- `page.tsx` owns `Settings` (run, surroundings %, hill height, layer toggles) and saves them to localStorage under `playground:run-diorama:v1`.
- `DioramaView` creates the scene once, then rebuilds the model when the run, surroundings or hill height change (debounced 350 ms). Layer toggles, turntable and route drawing change visibility only.
- Drag to orbit, scroll or pinch to zoom toward the cursor. Panning is off so the model stays centred.
- Desktop shows the control panel beside the diorama; at 720px and below it becomes a bottom sheet. Randomize picks a run and slider values; Reset restores defaults.
- Under `prefers-reduced-motion` the route is shown whole, the turntable is off and frames render only when the view changes.
- `GET /api/run-diorama/runs` returns `{ runs: Run[] }` from the `RUN_DIORAMA_RUNS` Vercel environment variable (JSON array of `{ id, name, date, distanceKm, polyline }`), validated with zod. It requires the playground session cookie in production and sends `Cache-Control: private, no-store`. An unset variable returns `{ runs: [] }`; malformed JSON returns 500. GPS tracks never go in the repository, which is public.
- The browser also calls two public services:
  - `GET https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` — RGB-encoded elevation, decoded as `r*256 + g + b/256 − 32768` meters.
  - `POST` to public Overpass servers (overpass-api.de, maps.mail.ru, overpass.kumi.systems, overpass.private.coffee), form field `data` = Overpass QL for the square's bounding box, `out geom`. Free servers are often overloaded (instant 502s or requests that hang), so they are raced: the next server starts when one fails or every 6 s, each request is abandoned after 45 s, and the first good answer cancels the rest.
- The scene shows in two steps: ground and route as soon as elevation loads ("Loading the ground"), then streets, buildings and trees when the map data arrives ("Adding streets and buildings"), which can take 10–30 s for a dense city.
- Runs come from Strava. Reduced polylines were fetched once with the Strava connector (2026-11-29) and stored in `RUN_DIORAMA_RUNS` for Production and Preview, so no Strava token is needed at runtime. To add runs, update that variable and redeploy. Runs whose GPS track included a drive were left out.

## Toy city from Google 3D Tiles

With `GOOGLE_MAP_TILES_KEY` set, Google's scan is the source of truth for
shapes, and code draws the toy look (fast to render, no photo textures shown).
The pipeline has separate steps so it can become a batch generator:

1. **Clay preview** (`clay-material.ts`): while map data loads, the scan is
   shown repainted as matte clay (ground sorted into grass, water, road;
   buildings keep a brightened version of their own colour).
2. **Probe** (`google-tiles.ts`, probe mode): once map outlines arrive, the
   scan moves to a hidden layer and loads for a top-down 1024² view.
3. **Capture** (`google-samples.ts` `capture`): the scan is rendered from above
   and the four sides into float targets (height or depth) and colour targets,
   then read back.
4. **Measure** (`readBuilding`): per map outline, 10 features: outline, height,
   stepped tiers (convex hull of the taller samples), roof shape and colour,
   wall colour (side-view pixels whose depth lands on this footprint), facade
   type (glass, windows, plain), window spacing, shopfront band, top trim,
   plus rooftop bumps (housings, water towers).
5. **Build** (`applyReadings` + `building-geometry.ts`): clean blocks with
   parapets, bands, tiers and rooftop props. Every building gets its own
   facade design (`facade.ts` `makeLook`): window width, height and placement
   from how much of its scanned wall is dark glass, glass tint from the colour
   of that glass, arches on brownstones, plus mullions, sills, floor bands,
   pilasters and floor height varied per building. The numbers ride on each
   vertex and a shader draws the pattern, so no two buildings share one.
6. **Dress**: toy streets (dark asphalt, lane lines, sidewalks), round trees
   and street trees, cars (`traffic.ts`), bridges (`bridges.ts`: decks, towers and cables at the scan's heights), and ocean water (`live-water.ts`: a Phillips spectrum sampled into 28 Gerstner waves, per-pixel normals, Jacobian fold foam, Schlick Fresnel sky reflection and subsurface glow, after Tessendorf via antoniospg and Alex Tardif's water walkthrough). Lighting is neutral tone-mapped with GTAO contact shadows.

Without map data the clay scan stays. Without a key, buildings come from OSM
tags alone (below).

## Buildings (map-model mode)

Buildings follow OpenStreetMap's Simple 3D Buildings tags so landmarks keep their real silhouettes:

- `height`, `min_height`, `building:levels`, `building:min_level` set wall height; towers mapped as `building:part`s stack at their real heights, and an outline with parts is hidden in favour of its parts.
- `roof:shape` (flat, gabled, hipped, pyramidal/cone, dome, onion, round, skillion, gambrel, mansard), `roof:height`, `roof:levels` and `roof:orientation` shape the roof. Untagged houses get a hipped roof, other buildings a flat one.
- `building:colour` / `roof:colour` (hex or CSS names) win; otherwise `building:material` / `roof:material` pick a realistic colour, then a brick/brownstone/render palette.
- Courtyards (multipolygon inner rings) stay open.
- Walls carry a repeating window-and-floor texture: one cell per 3.4 m bay and 3.2 m floor, measured from the ground so floors line up across parts.
- Pitched roofs are lofted from the footprint toward a ridge, point or ring in a frame aligned with the longest wall (`building-geometry.ts`). All buildings merge into one mesh.

## AI Usage

None at runtime.

## Key Dependencies

three (WebGL, OrbitControls, DRACOLoader), 3d-tiles-renderer 0.5.4, shadcn Button, NativeSelect, Switch, Sheet, Spinner, date-fns, Lucide icons.

## Component Tree

RunDiorama → DioramaView (canvas + status overlays), RunCaption, DioramaControls (panel + mobile sheet).

## Error Handling

- Elevation failure: the ground is flat.
- Overpass failure on every server: the terrain and route stay, with a notice and Retry. Failed results are not cached.
- A run without GPS points shows an error with Try again.
- No WebGL: a text message replaces the canvas.
- If the run list can't load, the sample run stays.
- Malformed or unknown saved settings fall back to defaults; storage failures keep settings in memory.

## File Structure

- `page.tsx` — state, persistence and loading the run list.
- `load-runs.ts`, `run-schema.ts` — fetch and validate runs from the API route.
- `app/api/run-diorama/runs/route.ts` — serves runs from the environment variable.
- `types.ts` — runs, settings, geometry and scene data types.
- `data.ts` — sample run, defaults, control schema, model palette.
- `geo.ts` — polyline codec, square framing, projection, ring clipping, hashing.
- `elevation.ts` — Terrarium tile loading and height sampling.
- `osm.ts` — Overpass query and parsing into clipped local features.
- `scene-data.ts` — loads and caches SceneData per run and size.
- `map-texture.ts` — paints the top-down map texture and the tree mask.
- `building-tags.ts` — turns building tags into heights, roof shape and colours.
- `building-geometry.ts` — walls, roofs and window UVs for all buildings.
- `facade.ts` — `makeLook`, one building's facade design from its scan.
- `google-tiles.ts` — Google photoreal tiles: loading, clipping, alignment, credits.
- `diorama-scene.ts` — three.js scene: terrain, sides, buildings, trees, route.
- `diorama-view.tsx`, `diorama-controls.tsx`, `run-caption.tsx` — UI.
- `metadata.json` — gallery entry.
