# FarmSim

## What It Does

A front page for RoboFarm One, the robot indoor-farm simulation from `davidfromkansas/robofarmsim`. Its one button opens the real simulation, live, running on a Modal server and streamed to the visitor's browser through MuJoCo Studio's web viewer.

## Architecture

```
 visitor browser                         Modal container "robofarm-one" (1 max, sleeps after 5 min idle)
 ───────────────                         ─────────────────────────────────────────────────────────────
 /p/farmsim (this page, Vercel)
   │ "Enter the live farm"
   ▼
 https://davidfromkansas--robofarm-one-farm.us-east.modal.run
   │  GET /            ─────────────►  front_proxy.py :8000 (aiohttp)
   │  GET /model?...   ─────────────►    · "waking up" page until Studio answers
   │  WS  /ui, /state  ◄────────────►    · gzips each 64 MiB scene chunk once, cacheable by crc32
   │  WS  /drop        ──────╳ 403       · blocks model uploads
   │                                         │ loopback
   │                                         ▼
   │                                    farm_server.py serve :8001 (MuJoCo Studio web viewer)
   │                                      · loads farm.mjb + farm_meta.pkl baked into the image
   │                                      · SimPlugin + FarmController step the physics and robots
   │                                      · streams state ~60 Hz; one controller, the rest spectators
   ▼
 browser WASM renders the farm locally from /model + /state
```

The image build clones robofarmsim at a pinned commit (`ROBOFARM_COMMIT` in `server/modal_app.py`) and MuJoCo Menagerie robots, then runs `farm_server.py prebuild` so a cold start only loads the compiled farm (about 40 s instead of about 3 minutes).

## Frontend / API

- `page.tsx` is static: title, a still from the live farm (`public/farmsim/preview.jpg`, captured from the real web viewer), the enter button and the list of stages.
- No state, no storage, no API routes in this repo. The button links to `FARM_URL` in `data.ts` and opens a new tab (the viewer needs cross-origin isolation, so it can't be embedded in an iframe here).
- Responsive: one column, `max-w-2xl`; the button is full width below `sm`.
- Analytics: `farmsim_farm_opened` when the button is pressed.

### Hosted-server choices (server/farm_server.py)

- One shared farm: everyone watches the same running sim. Studio's own session roster gives one visitor the controls at a time; others are spectators and can queue.
- The farm resets itself every `ROBOFARM_LOOP_S` (380 s) so the full seed-to-shelf story plays before it starts over (the desktop default is 54 s).
- Opens on an overview inside the dome; the Inspector is hidden and the Control Center starts folded. The Control Center can't be closed for good, since that would remove it for every later visitor.
- Telemetry fields the viewer doesn't know yet are dropped instead of crashing the sim.

## AI Usage

None.

## Key Dependencies

- Page: Next.js, `components/ui/button`, `lucide-react`, `posthog-js`.
- Server (Modal image): `mujoco==4.1.0`, `mujoco-studio==4.1.0` (web viewer + WASM client), `numpy`, `scipy`, `pillow`, `trimesh`, `aiohttp`, mesa EGL for the station cameras' software rendering.

## Component Tree

```
FarmSim (page.tsx)
├── FarmPreview   (farm-preview.tsx)
├── EnterFarm     (enter-farm.tsx)
└── StageList     (stage-list.tsx)
```

## Error Handling

- While the container starts, the proxy serves a "The farm is waking up" page that refreshes every 3 s, and `/healthz` returns 503.
- Studio's client shows its own "disconnected" notice and reconnects if the server restarts.
- Uploads to `/drop` get 403.

## Deploying

```bash
modal deploy app/prototypes/farmsim/server/modal_app.py
```

Costs accrue only while the container runs (someone connected, plus 5 idle minutes): 4 CPU cores and 6 GiB.

## File Structure

```
app/prototypes/farmsim/
├── page.tsx, data.ts, farm-preview.tsx, enter-farm.tsx, stage-list.tsx, metadata.json
└── server/
    ├── modal_app.py     Modal image + web_server function
    ├── farm_server.py   prebuild / serve the farm in Studio's web viewer
    └── front_proxy.py   public proxy (gzip, upload block, waking page)
public/farmsim/preview.jpg
```
