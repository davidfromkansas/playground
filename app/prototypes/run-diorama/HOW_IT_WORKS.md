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
        |          +--------------+----------------+-----------------------+
        |          v                               v                       v
        |   Terrarium elevation tiles   Overture Maps PMTiles      /api/run-diorama/landcover
        |   (AWS open data, CORS)       (buildings, roads, land     (ESA WorldCover 10 m,
        |          |                     use, water, trees)          read from S3 COGs)
        |          |                    fallback: Overpass (OSM)          |
        |          v                               v                       v
        |   160×160 height grid        parseFeatures -> clipped    class grid under the map
        |          \                               |                      /
        +-----------> SceneData (cached per run + size) <-----------------+
        |
        +--> skyFor(run): sunPosition(start time) + Open-Meteo hour
                 -> DioramaScene.setSky: sun angle/colour, cloud dimming,
                    WeatherFx (toy clouds, rain streaks, snow)
                               |
                               v
             DioramaScene (three.js, orthographic iso camera)
             height-field top draped with a painted 4096px map (2048px on GPUs under 8192),
             soil-strata sides, buildings (walls + windows + roofs),
             instanced trees,
             route tube + runner, start/finish flags (the tube thins as you zoom in, so it stays a line on screen)
```

## Frontend / API

- `page.tsx` owns `Settings` (run, surroundings %, hill height, layer toggles) and saves them to localStorage under `playground:run-diorama:v1`.
- `DioramaView` creates the scene once, then rebuilds the model when the run, surroundings or hill height change (debounced 350 ms). Layer toggles, turntable and route drawing change visibility only.
- Drag to orbit, scroll or pinch to zoom toward the cursor. Panning is off so the model stays centred.
- Desktop shows the control panel beside the diorama; at 720px and below it becomes a bottom sheet. Randomize picks a run and slider values; Reset restores defaults.
- Under `prefers-reduced-motion` the route is shown whole, the turntable is off and frames render only when the view changes.
- `GET /api/run-diorama/runs` returns `{ runs: Run[] }` from the `RUN_DIORAMA_RUNS` Vercel environment variable (JSON array of `{ id, name, date, distanceKm, polyline }`), validated with zod. It requires the playground session cookie in production and sends `Cache-Control: private, no-store`. An unset variable returns `{ runs: [] }`; malformed JSON returns 500. GPS tracks never go in the repository, which is public.
- `GET /api/run-diorama/landcover?s=&w=&n=&e=` (signed-in only) returns `{ n, data }`: an n×n grid (n ≤ 384, rows north to south, base64 bytes) of ESA WorldCover 2021 classes for the square. The route reads only the needed window of the 3°×3° cloud-optimised GeoTIFFs on public S3 with geotiff.js (they have no CORS, so the browser can't). Area limited to 0.3°×0.4°; 400 on bad input, 502 on read failure. `Cache-Control: private, max-age=86400`.
- Runs may carry `start` (Strava's local start time). It sets the sun and the weather hour.
- The browser also calls these public services:
  - Overture Maps PMTiles at `tiles.overturemaps.org/{release}/{buildings,transportation,base}.pmtiles` (release from `stac.overturemaps.org/catalog.json`), z14 vector tiles over the square via range requests. Sent with `referrerPolicy: no-referrer` because the tile host rejects requests whose referrer is this site. Features are clipped to their tile, mapped to OSM-style tags (height, num_floors, roof_shape, facade_color… → `height`, `building:levels`, `roof:shape`, `building:colour`; segment class → `highway`; is_bridge → `bridge`) and fed through the same `parseFeatures` as Overpass. Each tile has its own 40 s limit and one retry (a tile that still fails is skipped); the whole load gives up after 90 s and asks Overpass. Piers, breakwaters and groynes come from the base theme's `infrastructure` layer.
  - `GET api.open-meteo.com/v1/forecast` (or `archive-api.open-meteo.com/v1/archive` for older days) with the run's start position rounded to 0.1° (about 10 km, so it doesn't pinpoint home), the start date, `timezone=auto` and hourly temperature, cloud cover, rain, snowfall, WMO weather code and wind. The hour the run started drives the sky; `utc_offset_seconds` turns the local start time into UTC for the sun.
  - `GET https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` — RGB-encoded elevation, decoded as `r*256 + g + b/256 − 32768` meters.
  - Fallback: `POST` to public Overpass servers (overpass-api.de, maps.mail.ru, overpass.kumi.systems, overpass.private.coffee), form field `data` = Overpass QL for the square's bounding box, `out geom`. Free servers are often overloaded (instant 502s or requests that hang), so they are raced: the next server starts when one fails or every 6 s, each request is abandoned after 45 s, and the first good answer cancels the rest.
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
   parapets, bands, tiers and rooftop props. Colours stay true to the scan: the real hue with a gentle saturation and
   lightness lift; grey walls get a neutral concrete or stone tone (no toy
   pastels) and dark roofs stay dark. Every building gets its own
   facade design (`facade.ts` `makeLook`): window width, height and placement
   from how much of its scanned wall is dark glass, glass tint from the colour
   of that glass, arches on brownstones, plus mullions, sills, floor bands,
   pilasters and floor height varied per building. The numbers ride on each
   vertex and a shader draws the pattern, so no two buildings share one.
6. **Dress**: toy streets (dark asphalt, sidewalks, a double yellow centre line on roads 10 m or wider and a dashed yellow one on 8–9 m roads, junction boxes kept clear of markings, zebra crossings on every street arm of a junction of three or more; soft light-and-dark blotches about 3 m across over the ground so lawns and lots aren't flat paint), trees with lumpy crowns (six jittered lumps per crown, in natural leaf greens)
   and street trees, tunnels (`tunnels.ts`: OSM `tunnel=*` roads and rails, and Overture's `is_tunnel` segments, are hidden and carry no cars; where one meets a surface street a concrete headwall with a dark mouth marks the portal; `building_passage` stays on the street), cars (`traffic.ts`), bridges (`bridges.ts` and `bridge-parts.ts`: map pieces that share an end are joined into one network, so every piece agrees on the deck height at the joins; decks climb at a 4.5% grade from each landing to a clearance that grows with the bridge's length, then Google's scan nudges the profile where its deck is within 12 m; each deck is drawn like a ground street: asphalt, raised sidewalks, a dashed yellow centre line on roads 8 m or wider, low concrete railings (left out where they face a twin deck or stand on another deck at the same level); towers, anchorages and piers come from OpenStreetMap's `bridge:support` ways (pylon, abutment, pier) with their mapped height and colour, fetched by Overpass over the square plus 0.012° so towers just outside still anchor the cables (20 s limit); tall towers 150–1300 m apart and in line carry parabolic main cables, side spans (ending where they come down to the deck) and hangers every 8 m, with any cable or hanger piece that would pass through another deck left out, the deck between them is set from the towers' height, and piers are left out where cables carry it, over water, or where another deck passes beneath; map buildings standing inside a support's outline are dropped; when the map has no support pieces, towers are found in the scan instead, by clustering whatever stands 12 m or more above the deck), piers (`piers.ts`: a light 0.9 m deck standing 1.8 m above the water on a dark body ringed with pilings every 5 m, only where it stands inside the square, cut out of the water mask so the foam wraps them), and rolling water (`live-water.ts`: a dozen long, soft Gerstner swells with little horizontal pull, moved on a 288² grid; per pixel the swells' exact slopes plus three octaves of wind-aligned flowing gradient noise for fine ripples, faded below pixel size; deep teal body lifting to turquoise on crests with wrapped sun diffuse; a planar reflection renders the scene from a camera mirrored under the water each frame at half resolution, wobbled by the waves, with the sky gradient where nothing is reflected; long sun streaks; a lapping foam line at the shore; dry grid points are held at or below the water level so steep shores don't make spikes; streams that run in culverts or underground are not drawn). Wind from the run's weather sets the ripple direction and roughness; cloud cover greys the reflected sky. Lighting is neutral tone-mapped with GTAO contact shadows, plus soft studio reflections (a RoomEnvironment map at low strength) so glass and metal catch highlights. From sunset on, a random share of windows light up warm or cool, and a soft bloom makes them, the route and headlights glow.

Without map data the clay scan stays. Without a key, buildings come from OSM
tags alone (below).

## Buildings (map-model mode)

Dense cities can return more than 20000 buildings; then the smallest are dropped first, so whole neighbourhoods never go missing.

Buildings follow OpenStreetMap's Simple 3D Buildings tags so landmarks keep their real silhouettes:

- `height`, `min_height`, `building:levels`, `building:min_level` set wall height; towers mapped as `building:part`s stack at their real heights, and an outline with parts is hidden in favour of its parts.
- `roof:shape` (flat, gabled, hipped, pyramidal/cone, dome, onion, round, skillion, gambrel, mansard), `roof:height`, `roof:levels` and `roof:orientation` shape the roof. Untagged houses get a hipped roof, other buildings a flat one.
- `building:colour` / `roof:colour` (hex or CSS names) win; otherwise `building:material` / `roof:material` pick a realistic colour, then a brick/brownstone/render palette.
- Courtyards (multipolygon inner rings) stay open.
- Walls carry a repeating window-and-floor texture: one cell per 3.4 m bay and 3.2 m floor, measured from the ground so floors line up across parts.
- Pitched roofs are lofted from the footprint toward a ridge, point or ring in a frame aligned with the longest wall (`building-geometry.ts`). All buildings merge into one mesh.

## Sun and weather

- `sky.ts` computes the sun's compass bearing and height for the run's start (a low-precision solar ephemeris) and reads that hour's weather from Open-Meteo. Without `start`, noon is assumed; without weather, a clear day.
- `DioramaScene.setSky` points the sun from its true bearing (height clamped to at least 22° so shadows stay short; the block's cut sides cast too, so its shadow on the table is one solid shape), warms it near sunrise and sunset, dims it and greys the sky light with cloud cover, switches to blue moonlight after dark, and adds fog for WMO fog codes. The water's glint follows the same sun.
- `weather-fx.ts` adds toy weather in world units: up to ten puffy clouds (cloud cover × 9) that drift with the wind and cast moving shadows, rain as slanted streaks or snow as wobbling flakes, at a density set by the rain or snow rate. Paused under reduced motion.
- The caption under the diorama reads like "Started 11:30 AM · Partly cloudy · 12°C".

## Land cover

ESA WorldCover is painted as the base layer of the map texture (blurred to soften its 10 m cells): trees, grass and shrubs, crops, built-up ground in a paved tone, bare ground, snow and wetland. Mapped areas draw on top; residential areas are painted a lawn green, since yards show between houses. Tree-cover cells also plant trees every 13 m (75% kept) where nothing blocks them, which fills in back gardens and street canopy the map doesn't list.

## AI Usage

None at runtime.

## Key Dependencies

three (WebGL, OrbitControls, DRACOLoader), mp4-muxer (reel video), world-atlas + topojson-client (globe land), 3d-tiles-renderer 0.5.4, pmtiles + @mapbox/vector-tile + pbf (Overture tiles), geotiff (WorldCover, server only), shadcn Button, NativeSelect, Switch, Sheet, Spinner, date-fns, Lucide icons.

## Component Tree

RunDiorama → RunGlobe (claymation Earth with a pin per city; Gallery ring of run cards), DioramaView (canvas + status overlays), ReelPlayer (the city reel), RunCarousel (a strip of run cards with the route's shape, name, distance and date; arrows and arrow keys step through runs), DioramaControls (panel + mobile sheet).

## Clay globe

`run-globe.tsx` and `clay-globe.ts`: a claymation Earth above the diorama with a pin in every city David has run in (cities from `cityGroups` in `reel.ts`, the reel's grouping and cached Nominatim names, filled in progressively). The look follows how claymation is built and lit: Natural Earth land (world-atlas `land-110m`, drawn to an equirectangular mask, unwrapped across the date line and closed over the pole for Antarctica) is blurred so continents swell up like pressed-on clay; big fbm lumps squeeze the ball out of round; a bump map of fingerprint whorls and soft dents; colours in hand-mixed patches (greens, dry subtropics, ice caps, lighter shallows); a matte physical material with a wide, dim sheen and a little emissive "glow through the clay"; warm key, cool fill and rim light; clay cloud puffs. It turns in held steps 12 times a second (stop motion, "on twos") with a slight fingerprint boil; reduced motion stops both. Pins are hand-rolled clay balls on short stems, a little wonky. Hover shows the city and run count; a city with one run opens its diorama, several open the Gallery: a CSS 3D ring of up to 36 clay cards (route as a clay snake, name, date, distance; drag, scroll, arrow keys, Enter, Escape; Newer/Older for more). The globe stops drawing when scrolled off screen. Screen readers get a list of the places as buttons.

## Loading speed

Target: a diorama in under 5 seconds. The square fits the run's longest side plus 8% each way (the old 30% built about 2.5 times the area). The page starts from the run list saved in IndexedDB on the last visit (`savedConfig`) rather than waiting about 5 s for Strava; the fresh list replaces it, reusing unchanged run objects so the diorama doesn't restart. Google's scan starts with the bare-ground build and the same `GoogleCity` is kept for the full build of that square, so it loads alongside the map data. The tile library advances its queues once per animation frame, which crawled on busy or throttled pages, so the probe drives `update()` and the queues on a 30 ms timer until its capture is done; queues are widened (64 downloads per origin, 12 parses) and the tile cache raised to 0.9 GB so a dense square isn't refused. A capture is taken only once loading has fully settled (checked again just before capturing), and the city is shown once a capture measures most buildings. Mapped bridge towers (slow Overpass) get 1.5 s; if later, the model shows without them and is rebuilt when they arrive (`SceneJob.later`). After a reveal, the next, previous and second-next runs' map data load in the background. A saved scene is built once (not as base and full). Timings are logged to the console ("ground ready", "map data ready", "shown after").

## Phones

Mobile browsers (iOS Safari most of all) close a tab that holds too much image or GPU memory. `device.ts` flags phones and small-memory devices (`lowMemory`), and those get: a 2048 map instead of 4096, a 2048 shadow map, a 0.15–0.25 GB scan cache instead of 0.6–0.9 GB, 1.5× pixel ratio, lighter ambient occlusion, a lower-poly globe, and only the next run prefetched. Painted map canvases are shrunk to 1×1 once uploaded to the GPU (`freeAfterUpload`), the in-memory scene cache keeps only recent runs (3 on phones, 10 elsewhere), and the diorama stops drawing while scrolled off screen, as the globe already did.

## City reel

"Play city reel" (`reel-player.tsx`, `reel.ts`) opens a full-screen 16:9 player and records it as a 1080p, 30 fps MP4 ("Download video" when it ends). Frames are encoded with WebCodecs (`VideoEncoder`, H.264 at 5 Mbps) and muxed with mp4-muxer, each with its own timestamp, so loading pauses between cities never reach the video; frames are written to keep pace with the scene's clock. The next city's map data loads while the current one plays.

- **Cities**: runs are grouped by the centre of their track on a 0.1° grid; each group's run nearest 8 km is named with OpenStreetMap's Nominatim reverse geocoder (one request a second, per its usage policy; answers kept in localStorage), and groups with the same city merge (a town is used rather than its county; `?reel=Kyoto,Amsterdam` plays just those cities). The wall of light and the start and finish flags are hidden while filming. Cities play in the order they were first run.
- **Each city** (15.5 s): the diorama loads behind the player (recording pauses), then the camera follows the white ball along the route close up and a little lower than usual (9 s), pulls back to the whole diorama (3.5 s) and drifts (3 s). The scene's `filmShot(progress, pull, azimuth)` places the camera; controls and weather are off while filming.
- **Most striking corner** (`bestAzimuth`): of 16 headings, the one that puts tall buildings (weighted by height² × footprint) at the back so they read as a skyline, water in the foreground, and the sun at three-quarters to the side of the camera.
- **Titles**: the city's name large and centred as the scene opens and again over the wide view, a lower-left lockup in between, with the neighbourhood, month and distance in Inter. Each city has its own typeface and mark from Google Fonts (New York subway bullet, Amsterdam's three crosses, Kyoto in Shippori Mincho with 京都, Hong Kong neon with 香港, Miami in Monoton, Texas in Rye, Yosemite park-sign caps, and so on; Fraunces italic elsewhere).
- Frames are copied from the WebGL canvas right after each render (`onFrame`), so no preserved drawing buffer is needed.

## Live Strava runs

`/api/run-diorama/runs` returns every outdoor run (Run or TrailRun with a GPS track, skipping any with a top speed over 12 m/s, which means a drive) straight from the Strava API, merged with any saved in `RUN_DIORAMA_RUNS`, newest first. Setup: a Strava API application whose client ID and secret are in `STRAVA_CLIENT_ID` / `STRAVA_CLIENT_SECRET` (Vercel env), with its callback domain set to the site's host. The page then shows a "Connect Strava" button: `/api/run-diorama/strava/connect` sends the owner to Strava (scope `activity:read_all`, CSRF state cookie), and `/strava/callback` keeps the tokens in an AES-GCM encrypted, http-only cookie (keyed by the client secret, path `/api/run-diorama`, one year). No database; GPS tracks are never stored. Optional `STRAVA_REFRESH_TOKEN` serves browsers that haven't connected. Each server instance caches the list for 2 minutes; the page re-checks when it comes back into view (at most every 2 minutes) and every 10 minutes, so new runs appear on their own. All routes require the playground sign-in.

### Other people (Login with Strava)

Built in but off while the prototype is private. `app/api/run-diorama/access.ts` decides who is asking: the playground owner (password session, or local dev) or, only once `run-diorama` is published (metadata `public`, which puts it in `lib/public-slugs.generated.json`), a guest. The middleware then lets `/api/run-diorama/*` through and each route checks for itself. Guests see only the runs of the Strava account they connected in their own browser: never `RUN_DIORAMA_RUNS`, never `STRAVA_REFRESH_TOKEN`, and the Google key only if `RUN_DIORAMA_GUEST_TILES=1`. Land cover needs a Strava sign-in for guests. `strava-bar.tsx` shows Strava's official, unmodified "Connect with Strava" button and a small "Powered by Strava" logo (black in light mode, white in dark; files in `public/run-diorama/`), a "View on Strava" link for the run on show (Strava brand guidelines), and Sign out for guests (`POST /api/run-diorama/strava/logout`). Connect and callback remember which page to return to (`/prototypes/run-diorama` or `/p/run-diorama`). New Strava API apps allow one athlete until Strava approves a capacity increase.

## Loading state

The half-built model never shows. `diorama-loader.tsx` covers the canvas with the run's own route tracing itself (an SVG of the polyline with an animated dash), the run name, the current step ("Shaping the ground", "Adding streets and buildings", "Sculpting the buildings") and three step dots. `DioramaScene.onSettled` fires once per build when the model looks finished: straight away for map models, or after Google's scan first shapes the toy buildings (or the tiles fail). The view reveals the canvas (fade and slight scale-up, 1 s) when the full data is in and the scene has settled; the route then starts drawing. If a finishing step stalls it reveals anyway after 12 s (or 60 s with no map data, with a small "Still adding streets and buildings…" pill).

## Caching

A diorama's map data (elevation, map features, land cover and bridge parts) is saved in the browser's IndexedDB once it has fully loaded, keyed by run, surroundings and route, for 30 days. The next visit reads it back and skips every network load except Google's tiles. `VERSION` in `scene-cache.ts` is bumped whenever the stored shape or the way map data is read changes, so stale entries are ignored. Google's scan measurements are not stored (Google's terms don't allow it); they are kept in memory for the visit only (the last four squares), so switching back to a run skips the sculpting step and the tile load. The last run list and map key are kept in the same database (`config`) so the page can start before Strava answers.

## Error Handling

- Elevation failure: the ground is flat.
- Overture failure (timeout, missing release, no data): Overpass is asked instead.
- Land cover or weather failure: the map draws without it; the sky is a clear noon.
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
- `overture.ts` — Overture PMTiles reading, tile clipping and tag mapping.
- `osm.ts` — Overpass query and parsing into clipped local features (used for both sources).
- `landcover.ts`, `app/api/run-diorama/landcover/route.ts` — WorldCover grid for the square.
- `sky.ts` — sun position and run-hour weather; `weather-fx.ts` — clouds, rain and snow.
- `scene-data.ts` — loads and caches SceneData per run and size.
- `reel.ts`, `reel-player.tsx` — the city reel: picking and naming cities, title typography, camera timeline and recording.
- `scene-cache.ts` — keeps finished map data in IndexedDB (30 days, versioned) and Google's scan measurements in memory for the visit.
- `tunnels.ts` — tunnel portals.
- `map-texture.ts` — paints the top-down map texture and the tree mask.
- `building-tags.ts` — turns building tags into heights, roof shape and colours.
- `building-geometry.ts` — walls, roofs and window UVs for all buildings.
- `facade.ts` — `makeLook`, one building's facade design from its scan.
- `google-tiles.ts` — Google photoreal tiles: loading, clipping, alignment, credits.
- `diorama-scene.ts` — three.js scene: terrain, sides, buildings, trees, route.
- `bridges.ts`, `piers.ts`, `live-water.ts`, `traffic.ts` — bridges, piers, water and cars.
- `strava-bar.tsx` — Strava connect button, "View on Strava" link and sign-out.
- `diorama-loader.tsx` — the cover shown while the diorama builds.
- `light-wall.ts` — the glowing curtain of light rising from the route (the route's colour, semi-transparent, fades with height, drifting bands and sparks, follows the route as it draws).
- `diorama-view.tsx`, `diorama-controls.tsx`, `run-carousel.tsx` — UI.
- `metadata.json` — gallery entry.
