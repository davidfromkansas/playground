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
             thin soil-strata sides (floor 2.5% of the square below the rim's lowest point), buildings (walls + windows + roofs),
             instanced trees,
             route tube + runner, start/finish flags (the tube thins as you zoom in, so it stays a line on screen)
```

## Frontend / API

- The page is one immersive, full-screen view (fixed over the site header, page scroll locked): the clay globe. A pin opens its place: one run goes straight to its diorama, several open the Gallery first. The diorama opens over the globe in the same view, with Back (or Escape) to the globe or the gallery it came from, a card headed by the place ("City, Country") with the run's name, day and start time, then its figures (distance, moving time, pace, elapsed time when stops added over a minute, climb, average heart rate; only those Strava has) and "View on Strava" (`run-card.tsx`, `run-stats.ts`), and previous/next (buttons or arrow keys) through the runs in that place. There are no other controls: every diorama uses the defaults in `data.ts` (David's call, Nov 30).
- `use-runs.ts` owns the run list, Google key and Strava state; `run-globe.tsx` owns which place and run are open.
- `DioramaView` fills the whole screen. Over it, kept to the corners: the run badge bottom right (`caption`: place, day and start time, distance, moving time, pace, climb, View on Strava), and bottom left any retry notice plus one small line with the start weather and Google's credit. It creates the scene once, then rebuilds the model when the run changes.
- Drag to orbit, scroll or pinch to zoom toward the cursor. Panning is off so the model stays centred.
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
   and street trees, tunnels (`tunnels.ts`: OSM `tunnel=*` roads and rails, and Overture's `is_tunnel` segments, are hidden and carry no cars; where one meets a surface street a concrete headwall with a dark mouth marks the portal; `building_passage` stays on the street), cars (`traffic.ts`), bridges (`bridges.ts` and `bridge-parts.ts`: map pieces that share an end are joined into one network, so every piece agrees on the deck height at the joins; decks climb at a 4.5% grade from each landing to a clearance that grows with the bridge's length, then Google's scan nudges the profile where its deck is within 12 m; each deck is drawn like a ground street: asphalt, raised sidewalks, a dashed yellow centre line on roads 8 m or wider, low concrete railings (left out where they face a twin deck or stand on another deck at the same level); towers, anchorages and piers come from OpenStreetMap's `bridge:support` ways (pylon, abutment, pier) with their mapped height and colour, fetched by Overpass over the square plus 0.012° so towers just outside still anchor the cables (20 s limit); tall towers 150–1300 m apart and in line carry parabolic main cables, side spans (ending where they come down to the deck) and hangers every 8 m, with any cable or hanger piece that would pass through another deck left out, the deck between them is set from the towers' height, and piers are left out where cables carry it, over water, or where another deck passes beneath; map buildings standing inside a support's outline are dropped; when the map has no support pieces, towers are found in the scan instead, by clustering whatever stands 12 m or more above the deck), piers (`piers.ts`: a light 0.9 m deck standing 1.8 m above the water on a dark body ringed with pilings every 5 m, only where it stands inside the square, cut out of the water mask so the foam wraps them), and rolling water (`live-water.ts`: a dozen long, soft Gerstner swells with little horizontal pull, moved on a 288² grid; per pixel the swells' exact slopes plus three octaves of wind-aligned flowing gradient noise for fine ripples, faded below pixel size; deep teal body lifting to turquoise on crests with wrapped sun diffuse; a planar reflection renders the scene from a camera mirrored under the water each frame at half resolution, wobbled by the waves, with the sky gradient where nothing is reflected; long sun streaks; a lapping foam line at the shore; dry grid points are held at or below the water level so steep shores don't make spikes; streams that run in culverts or underground are not drawn). Wind from the run's weather sets the ripple direction and roughness; cloud cover greys the reflected sky. Lighting is neutral tone-mapped, with no shadows or ambient occlusion (David's call: lighter and faster), plus soft studio reflections (a RoomEnvironment map at low strength) so glass and metal catch highlights. From sunset on, a random share of windows light up warm or cool, and a soft bloom makes them, the route and headlights glow.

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

## A living city

Every diorama comes alive on its own, SimCity style, placed from the map data so no city needs hand work (`life.ts`, one instanced mesh per model, moved on the CPU each frame; about 0.15 ms per frame in total; paused under reduced motion).

The models are playful, game-style toys built in Blender (`landmarks-src/props.py`, run with the same `bpy` venv as the landmarks) into one file, `public/run-diorama/props.glb` (21 models, about 1 MB): sedan, hatchback, SUV, taxi, pickup, van, city bus and box truck; speedboat, sailboat, yacht, tugboat and ferry; a train cab and carriage; a person (body and legs, so the legs can step); a gull; an airliner; a hot-air balloon; a factory chimney. `props.ts` loads it once (the scene starts the fetch as it opens) and bakes each model into one geometry with per-vertex colour plus three flags: `paint` (Blender material "paint": tinted by each instance's colour, so a red car keeps black tyres), `glow` (materials named `glow_*`: lamps and windows that light up after dark through a shared `nightGlow` uniform, which the bloom picks up) and `flap` (the gull's wings). All props share one material (`propMaterial`), and `Fleet` keeps one instanced mesh per variant. If the map is ready before the models, the moving life joins a moment later.


- **Boats** (up to 26, 14 on phones) on open water found in the water mask: motorboats, sailboats and, on wide water, ferries. Each looks ahead and steers toward open water when land is coming, bobs and rolls, and trails a soft white wake.
- **Trains** on rail lines: rail pieces inside the square are joined end to end, and the longest (up to 6) each carry a 3–6 carriage train with a cab at both ends. It rides bridge decks at their height, stops at the end of the line for 3 s and heads back.
- **People** (up to 320, 160 on phones) walking footpaths and the sidewalks of ordinary streets with a stepping gait; on bridges they walk the deck. At night 70% go home.
- **Birds**: 2–3 flocks circling and banking, wings flapping in the vertex shader; white gulls when a flock flies over water, dark birds inland. They roost at night.
- **Factory chimneys**: the largest industrial areas (up to 6) get a banded brick chimney puffing steam that rises, swells and leans downwind with the run's wind.
- **Sky**: an airliner crosses every 45 s (blinking light at night), and on calm days a striped hot-air balloon drifts downwind across the square.
- **Cars** (`traffic.ts`) are a weighted mix of the eight vehicles (buses and trucks only on roads 8 m and wider), with headlights and tail lights that glow after dark.
- **Trees sway**: the crown material bends each tree downwind in rolling gusts (phase follows position along the wind, so neighbours move together); strength follows the run-hour wind speed.

## Ambient sound

`ambience.ts` synthesises the soundscape live with Web Audio (no audio files): a low city hum and drifting traffic swish scaled by buildings per km², surf swells rolling in by the water share, wind through a moving band filter, rain hiss, songbirds by day (more with more trees), gulls over water, crickets at night, and now and then a car horn, a train clacking past with its horn, or a ship's horn when boats are out. The scene reports the mix (`onSoundscape`) after each build and weather change. `use-ambience.ts` turns it on with the first tap or key press (browsers block sound before one), remembers mute per browser (`localStorage` `run-diorama:sound`), and fades out and suspends the audio when the diorama is scrolled away or the tab is hidden. `sound-toggle.tsx` is the mute button under the top-right controls.

## Sun and weather

- `sky.ts` computes the sun's compass bearing and height for the run's start (a low-precision solar ephemeris) and reads that hour's weather from Open-Meteo. Without `start`, noon is assumed; without weather, a clear day.
- `DioramaScene.setSky` points the sun from its true bearing (height clamped to at least 22° so the model never goes dim), warms it near sunrise and sunset, dims it and greys the sky light with cloud cover, switches to blue moonlight after dark, and adds fog for WMO fog codes. The water's glint follows the same sun.
- `weather-fx.ts` adds toy weather in world units: up to ten puffy clouds (cloud cover × 9) that drift with the wind, rain as slanted streaks or snow as wobbling flakes, at a density set by the rain or snow rate. Paused under reduced motion.
- The caption under the diorama reads like "Started 11:30 AM · Partly cloudy · 12°C".

## Land cover

ESA WorldCover is painted as the base layer of the map texture (blurred to soften its 10 m cells): trees, grass and shrubs, crops, built-up ground in a paved tone, bare ground, snow and wetland. Mapped areas draw on top; residential areas are painted a lawn green, since yards show between houses. Tree-cover cells also plant trees every 13 m (75% kept) where nothing blocks them, which fills in back gardens and street canopy the map doesn't list.

## AI Usage

None at runtime.

## Key Dependencies

three (WebGL, OrbitControls, DRACOLoader), world-atlas + topojson-client (globe land), 3d-tiles-renderer 0.5.4, pmtiles + @mapbox/vector-tile + pbf (Overture tiles), geotiff (WorldCover, server only), shadcn Button, NativeSelect, Switch, Sheet, Spinner, date-fns, Lucide icons.

## Component Tree

RunDiorama (useRuns) → RunGlobe (full-screen claymation Earth with a pin per place; StravaCorner: a small official Connect with Strava button, lower right, only while this browser isn't connected) → Gallery (ring of run cards) and Diorama (DioramaView full screen; RunCard badge bottom right; Back and previous/next in the top corners).

## Clay globe

`run-globe.tsx` and `clay-globe.ts`: a full-screen claymation Earth with a pin in every place David has run (from `cityGroups` in `reel.ts`: runs grouped on a 0.1° grid; every group gets a pin at once, and groups merge as Nominatim names them, one a second, cached in localStorage). Pins sit where three.js's sphere puts that latitude and longitude on the map texture (`toVector`; it was 90° of longitude off before Nov 30, which put pins in the ocean). The look follows how claymation is built and lit: Natural Earth land (world-atlas `land-110m`, drawn to an equirectangular mask, unwrapped across the date line and closed over the pole for Antarctica) is blurred so continents swell up like pressed-on clay; big fbm lumps squeeze the ball out of round; a bump map of fingerprint whorls and soft dents; colours in hand-mixed patches (greens, dry subtropics, ice caps, lighter shallows); a matte physical material with a wide, dim sheen and a little emissive "glow through the clay"; warm key, cool fill and rim light; clay cloud puffs. It turns in held steps 12 times a second (stop motion, "on twos") with a slight fingerprint boil; reduced motion stops both. Pins are hand-rolled clay balls on short stems, a little wonky. Hover shows the city and run count; a city with one run opens its diorama, several open the Gallery: a CSS 3D ring of up to 36 clay cards (route as a clay snake, name, date, distance; drag, scroll, arrow keys, Enter, Escape; Newer/Older for more). The globe stops drawing while a diorama covers it. Screen readers get a list of the places as buttons.

## Loading speed

Target: a diorama in under 5 seconds. The square fits the run's longest side plus 8% each way (the old 30% built about 2.5 times the area). The page starts from the run list saved in IndexedDB on the last visit (`savedConfig`) rather than waiting about 5 s for Strava; the fresh list replaces it, reusing unchanged run objects so the diorama doesn't restart. Google's scan starts with the bare-ground build and the same `GoogleCity` is kept for the full build of that square, so it loads alongside the map data. The tile library advances its queues once per animation frame, which crawled on busy or throttled pages, so the probe drives `update()` and the queues on a 30 ms timer until its capture is done; queues are widened (64 downloads per origin, 12 parses) and the tile cache raised to 0.9 GB so a dense square isn't refused. A capture is taken only once loading has fully settled (checked again just before capturing), and the city is shown once a capture measures most buildings. Mapped bridge towers (slow Overpass) get 1.5 s; if later, the model shows without them and is rebuilt when they arrive (`SceneJob.later`). After a reveal, the next run in that place loads its map data in the background. A saved scene is built once (not as base and full). Timings are logged to the console ("ground ready", "map data ready", "shown after").

## Arrow keys

On desktop, the arrow keys slide the view across the city (left/right along the screen, up/down into and out of the scene), about half the view per second at any zoom, keeping the centre over the diorama. A key press also skips the opening shot. Ignored while typing in a field or with a modifier held.

## Route emphasis

So the run never gets lost in the city (David, Nov 30). The city fade around the route was tried and removed at his request:

- The line is Strava orange (`palette.route`, #fc4c02, David Dec 1; was hot pink) matte clay (emissive 0.35, as in the first version; David asked for it back Dec 1), drawn over everything (no depth test, render order 10–12, in the see-through pass so the water can't cover it either) so buildings never hide it (David, Dec 1). During the opening shot the line and ball trace the run resting on the ground, and it stays there until the opening shot (pull-back included) is over; then the line eases up (1.1 s, `routeLift` in the tube shader) to ride along the top edge of the light wall, and every later redraw stays up there with the ball (David, Dec 1). It keeps its dark rim (`palette.routeEdge`, a back-face copy pushed out along the normals).
- Its shadow is faked, since the scene has no shadow map: a soft dark ribbon (`routeShadowMesh`) on the ground along the wall's foot, marking where the run went, pushed away from the sun (about 3.5× further than true so it reads at the overview zoom), thinning and drawing along with the tube. Render order 9, after the ground's see-through layers.
- The light wall is a fairly solid ribbon with a bright top edge, and a white pulse runs its length every 2.3 s, and it stands 0.1875 × the square's width tall (David, Dec 1: 3× the pulses, 2.5× the height).

## Landmarks

Hand-built models of landmarks David runs past (he approved the list, Nov 30). Each is made in Blender's Python module from published dimensions (`landmarks-src/`, see its README), saved as a meshopt-compressed .glb in `public/run-diorama/landmarks/`, and listed with its coordinates, heading and footprint in `landmarks.ts`. So far: Brooklyn Heights and DUMBO (5) and the rest of New York, Williamsburg and the Hudson County shore (22).

When a diorama's square reaches a landmark, `landmarks.ts` lines it up with the map (a bridge on its mapped towers, a building on the mapped outline nearest the stored spot, turned to its walls; parks, piers and plazas marked `fixed` keep their stored spot), takes the city's own version off the map data (buildings in the footprint; a bridge's mapped deck, towers and anchorages), and the scene loads the model (once per visit), stands it on the lowest ground under it and clips it at the square's edges. Models show even when the map data fails to load.

## Opening shot

When a run is shown (`DioramaView` reveal → `scene.playIntro()`), the camera rides just behind the ball, low and close (zoom 5.5), while the route draws over 8 s; it faces along the route using a short look-ahead and turns smoothly so GPS wiggles don't swing it. Then it eases back over 2.2 s to the usual corner overview and hands control to the viewer. The wall and flags are hidden close up and return during the pull-back. Any tap, click or scroll skips to the overview. Skipped under reduced motion.

## Phones

Mobile browsers (iOS Safari most of all) close a tab that holds too much image or GPU memory. `device.ts` flags phones and small-memory devices (`lowMemory`), and those get: a 2048 map instead of 4096, a 0.15–0.25 GB scan cache instead of 0.6–0.9 GB, 1.5× pixel ratio, a lower-poly globe, and only the next run prefetched. Painted map canvases are shrunk to 1×1 once uploaded to the GPU (`freeAfterUpload`), the in-memory scene cache keeps only recent runs (3 on phones, 10 elsewhere), and the diorama stops drawing while off screen.

## Live Strava runs

`/api/run-diorama/runs` returns every outdoor run (with moving and elapsed time, climb and average heart rate) (Run or TrailRun with a GPS track, skipping any with a top speed over 12 m/s, which means a drive) straight from the Strava API, merged with any saved in `RUN_DIORAMA_RUNS`, newest first. Setup: a Strava API application whose client ID and secret are in `STRAVA_CLIENT_ID` / `STRAVA_CLIENT_SECRET` (Vercel env), with its callback domain set to the site's host. The globe then shows a small "Connect with Strava" button in the lower-right corner (until connected; a browser that isn't connected only sees `RUN_DIORAMA_RUNS`): `/api/run-diorama/strava/connect` sends the owner to Strava (scope `activity:read_all`, CSRF state cookie), and `/strava/callback` keeps the tokens in an AES-GCM encrypted, http-only cookie (keyed by the client secret, path `/api/run-diorama`, one year). No database; GPS tracks are never stored. Optional `STRAVA_REFRESH_TOKEN` serves browsers that haven't connected. Each server instance caches the list for 2 minutes; the page re-checks when it comes back into view (at most every 2 minutes) and every 10 minutes, so new runs appear on their own. All routes require the playground sign-in.

### Public page (David's runs, home spots hidden)

Published Dec 2 2026 at `/p/run-diorama` (linked from davidfromkansas.com/playground/run-diorama). A visitor who isn't signed in to the playground gets David's saved and archived runs (`RUN_DIORAMA_RUNS` plus the Blob archive; no live Strava, since no shared refresh token is set) after `app/api/run-diorama/privacy.ts` cuts out the places he runs from most: any spot where 4 or more runs start or end within 400 m becomes a 900 m circle, its centre shifted up to 350 m in a direction derived from a server secret, and each route keeps only its longest stretch outside every circle (runs left under 1 km are dropped). Heart rate is left off. No address is typed or stored anywhere. The result is computed in memory once per archive reload. Land cover is open to these visitors; the Google key is handed to them only if `RUN_DIORAMA_GUEST_TILES=1` (Google bills per tile load), otherwise their dioramas use the OpenStreetMap models.

### Other people (Login with Strava)

Off unless `RUN_DIORAMA_GUEST_STRAVA=1` (Strava allows one athlete until it approves a capacity increase); until then visitors see the public page above. `app/api/run-diorama/access.ts` decides who is asking: the playground owner (password session, or local dev) or, only once `run-diorama` is published (metadata `public`, which puts it in `lib/public-slugs.generated.json`), a guest. The middleware then lets `/api/run-diorama/*` through and each route checks for itself. Guests see only the runs of the Strava account they connected in their own browser: never `RUN_DIORAMA_RUNS`, never `STRAVA_REFRESH_TOKEN`, and the Google key only if `RUN_DIORAMA_GUEST_TILES=1`. With it on, land cover needs a Strava sign-in for guests. `strava-bar.tsx` (`StravaCorner`) shows Strava's official, unmodified button, small, only while not connected; the diorama's top bar links "View on Strava" for the run on show (Strava brand guidelines). Connect and callback remember which page to return to (`/prototypes/run-diorama` or `/p/run-diorama`). New Strava API apps allow one athlete until Strava approves a capacity increase.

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

## File Structure

- `page.tsx` — renders the globe; `use-runs.ts` — the run list (saved copy first, then Strava), Google key and Strava state.
- `load-runs.ts`, `run-schema.ts` — fetch and validate runs from the API route.
- `app/api/run-diorama/runs/route.ts` — serves runs from the environment variable.
- `app/api/run-diorama/privacy.ts` — cuts frequent start/end spots out of the runs shown on the public page.
- `types.ts` — runs, settings, geometry and scene data types.
- `data.ts` — sample run, defaults, model palette.
- `geo.ts` — polyline codec, square framing, projection, ring clipping, hashing.
- `elevation.ts` — Terrarium tile loading and height sampling.
- `overture.ts` — Overture PMTiles reading, tile clipping and tag mapping.
- `osm.ts` — Overpass query and parsing into clipped local features (used for both sources).
- `landcover.ts`, `app/api/run-diorama/landcover/route.ts` — WorldCover grid for the square.
- `sky.ts` — sun position and run-hour weather; `weather-fx.ts` — clouds, rain and snow.
- `scene-data.ts` — loads and caches SceneData per run and size.
- `reel.ts` — groups runs into named places (`cityGroups`); also holds the camera and title code from the retired city reel.
- `scene-cache.ts` — keeps finished map data in IndexedDB (30 days, versioned) and Google's scan measurements in memory for the visit.
- `tunnels.ts` — tunnel portals.
- `map-texture.ts` — paints the top-down map texture and the tree mask.
- `building-tags.ts` — turns building tags into heights, roof shape and colours.
- `building-geometry.ts` — walls, roofs and window UVs for all buildings.
- `facade.ts` — `makeLook`, one building's facade design from its scan.
- `google-tiles.ts` — Google photoreal tiles: loading, clipping, alignment, credits.
- `diorama-scene.ts` — three.js scene: terrain, sides, buildings, trees, route.
- `bridges.ts`, `piers.ts`, `live-water.ts`, `traffic.ts` — bridges, piers, water and cars.
- `life.ts` — boats, trains, people, birds, chimneys, plane and balloon.
- `props.ts` — loads the Blender-made models (`public/run-diorama/props.glb`, built by `landmarks-src/props.py`), their shared material and `Fleet`.
- `ambience.ts`, `use-ambience.ts`, `sound-toggle.tsx` — ambient sound and its mute button.
- `strava-bar.tsx` — the small Strava connect button.
- `diorama-loader.tsx` — the cover shown while the diorama builds.
- `light-wall.ts` — the glowing curtain of light rising from the route (7.5% of the square tall, the route's colour, semi-transparent, fades with height, drifting bands and sparks, follows the route as it draws).
- `run-globe.tsx`, `clay-globe.ts` — the full-screen globe, gallery and diorama view; `diorama-view.tsx` — the diorama canvas and its notes; `run-carousel.tsx` — `routePath` for the loader.
- `device.ts` — phone detection and freeing canvases after upload.
- `metadata.json` — gallery entry.

## Demo video

Add `?demo` to the address to get a "Record demo video" button. It asks
Chrome to film this tab, then drives the real page: a New York run's
opening shot, back to the globe, Amsterdam, San Francisco and Kyoto (each
picked from its pin and gallery), with a slow push in on the busiest
buildings after each opening shot (`detailShot`). Recording pauses while
each diorama loads, and the MP4 downloads at the end (about 29 s). Stops,
favourite runs and shot lengths are at the top of `demo.tsx`.
`?demo=dry` plays the tour without filming.
