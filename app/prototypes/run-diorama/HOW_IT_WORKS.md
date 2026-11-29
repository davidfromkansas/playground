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
             soil-strata sides, extruded buildings, instanced trees,
             route tube + runner, start/finish flags
```

## Frontend / API

- `page.tsx` owns `Settings` (run, surroundings %, hill height, layer toggles) and saves them to localStorage under `playground:run-diorama:v1`.
- `DioramaView` creates the scene once, then rebuilds the model when the run, surroundings or hill height change (debounced 350 ms). Layer toggles, turntable and route drawing change visibility only.
- Drag to orbit, scroll or pinch to zoom. Panning is off so the model stays centred.
- Desktop shows the control panel beside the diorama; at 720px and below it becomes a bottom sheet. Randomize picks a run and slider values; Reset restores defaults.
- Under `prefers-reduced-motion` the route is shown whole, the turntable is off and frames render only when the view changes.
- `GET /api/run-diorama/runs` returns `{ runs: Run[] }` from the `RUN_DIORAMA_RUNS` Vercel environment variable (JSON array of `{ id, name, date, distanceKm, polyline }`), validated with zod. It requires the playground session cookie in production and sends `Cache-Control: private, no-store`. An unset variable returns `{ runs: [] }`; malformed JSON returns 500. GPS tracks never go in the repository, which is public.
- The browser also calls two public services:
  - `GET https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` — RGB-encoded elevation, decoded as `r*256 + g + b/256 − 32768` meters.
  - `POST` to public Overpass servers (overpass-api.de, maps.mail.ru, overpass.kumi.systems, overpass.private.coffee), form field `data` = Overpass QL for the square's bounding box, `out geom`. Free servers are often overloaded (instant 502s or requests that hang), so they are raced: the next server starts when one fails or every 6 s, each request is abandoned after 45 s, and the first good answer cancels the rest.
- The scene shows in two steps: ground and route as soon as elevation loads ("Loading the ground"), then streets, buildings and trees when the map data arrives ("Adding streets and buildings"), which can take 10–30 s for a dense city.
- Runs come from Strava. Reduced polylines were fetched once with the Strava connector (2026-11-29) and stored in `RUN_DIORAMA_RUNS` for Production and Preview, so no Strava token is needed at runtime. To add runs, update that variable and redeploy. Runs whose GPS track included a drive were left out.

## AI Usage

None at runtime.

## Key Dependencies

three (WebGL, OrbitControls, BufferGeometryUtils), shadcn Button, NativeSelect, Switch, Sheet, Spinner, date-fns, Lucide icons.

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
- `diorama-scene.ts` — three.js scene: terrain, sides, buildings, trees, route.
- `diorama-view.tsx`, `diorama-controls.tsx`, `run-caption.tsx` — UI.
- `metadata.json` — gallery entry.
