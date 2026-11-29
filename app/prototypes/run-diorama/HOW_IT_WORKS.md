# Run Diorama

## What It Does

Turns a run into a 3D isometric diorama: a square cutout of the real world around the route, with terrain, streets, paths, water, parks, buildings and trees, and the route drawn through it as a glowing line.

## Architecture

```text
data.ts runs (Strava summary polylines, baked in)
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
- There are no server routes. The browser calls two public services:
  - `GET https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` — RGB-encoded elevation, decoded as `r*256 + g + b/256 − 32768` meters.
  - `POST https://overpass-api.de/api/interpreter` (with two mirror fallbacks), form field `data` = Overpass QL for the square's bounding box, `out geom`.
- Runs come from Strava. Summary polylines were fetched once with the Strava connector and baked into `data.ts`, so no Strava token is needed at runtime. To add runs, append entries to `runs`.

## AI Usage

None at runtime.

## Key Dependencies

three (WebGL, OrbitControls, BufferGeometryUtils), shadcn Button, NativeSelect, Switch, Sheet, Spinner, date-fns, Lucide icons.

## Component Tree

RunDiorama → DioramaView (canvas + status overlays), RunCaption, DioramaControls (panel + mobile sheet).

## Error Handling

- Elevation failure: the ground is flat and a notice with Retry appears.
- Overpass failure on all mirrors: the terrain and route still render, with a notice and Retry. Failed results are not cached.
- A run without GPS points shows an error with Try again.
- No WebGL: a text message replaces the canvas.
- Malformed or unknown saved settings fall back to defaults; storage failures keep settings in memory.

## File Structure

- `page.tsx` — state and persistence.
- `types.ts` — runs, settings, geometry and scene data types.
- `data.ts` — baked runs, defaults, control schema, model palette.
- `geo.ts` — polyline codec, square framing, projection, ring clipping, hashing.
- `elevation.ts` — Terrarium tile loading and height sampling.
- `osm.ts` — Overpass query and parsing into clipped local features.
- `scene-data.ts` — loads and caches SceneData per run and size.
- `map-texture.ts` — paints the top-down map texture and the tree mask.
- `diorama-scene.ts` — three.js scene: terrain, sides, buildings, trees, route.
- `diorama-view.tsx`, `diorama-controls.tsx`, `run-caption.tsx` — UI.
- `metadata.json` — gallery entry.
