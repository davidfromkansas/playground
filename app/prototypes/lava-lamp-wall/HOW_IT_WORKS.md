# Wall of Entropy

## What It Does

A 3D recreation of Cloudflare's lava lamp wall (LavaRand), set in South Park Commons' NYC room at 650 Broadway (5th floor), with windows on all four sides showing the real sun position and live weather. The wax is a small physics simulation. A fixed "lobby camera" photographs the wall every few seconds; each photo is hashed and mixed into a seed for a cryptographically secure generator that makes real keys, passwords and AES-GCM encrypted messages.

Sources read: Cloudflare's "How do lava lamps help with Internet encryption?", "LavaRand in Production: The Nitty-Gritty Technical Details", and "Harnessing chaos in Cloudflare offices". The mix follows the published design: `seed = KDF(new image || previous seed || system randomness)`, then a CSPRNG seeded with it.

## Architecture

```
 fluid.worker.ts ── FluidSim (100 lamps × up to 64 wax particles)
        │  heat from bulb, buoyancy, cohesion, viscosity, conduction
        │  splat → 240×160×12 density atlas, ~20×/s (transferred)
        ▼
 WallScene (three.js)
   ├─ lamps.ts    shelving + glass that ray-marches the density volume
   ├─ room.ts     floor, ceiling lights, 4 window walls (rain on glass)
   ├─ skyline.ts  NoHo blocks on the street grid, ESB + One WTC
   ├─ sky-dome.ts physical sky + cloud deck + city glow
   └─ precipitation.ts rain streaks / snow
        │ main camera ─► RenderPass ─► Bloom ─► OutputPass ─► screen
        └ lobby camera ─► 160×120 HDR ─► OutputPass ─► RGBA pixels
                                                       │
 pointer timings, crypto.getRandomValues(32), prev seed┤
                                                       ▼
            SHA-256(photo) ‖ prev ‖ system ‖ pointer ─► HKDF-SHA-256
                                                       ▼
                         AES-256-CTR keystream (CSPRNG) ─► key · password · nonce

 /api/lava-lamp-wall/weather ─► Open-Meteo (cached 10 min)
 sun.ts (NOAA solar position) ─┐
                               ├─► weather.ts conditions() ─► WallScene.setConditions
 use-manhattan.ts (30 s clock) ┘
```

## Realism notes

- **Wax physics:** heat flows into wax near the bulb and out to cooler liquid above; warm wax is buoyant, cool wax sinks; cohesion holds blobs together, and wax at very different temperatures stops sticking so hot blobs tear off the pool. Constants were chosen by simulation sweeps so a pool rests on the bulb while one or two blobs rise, pinch off and sink. Each bulb differs slightly; lamps start at different phases.
- **Rendering:** the view ray refracts into the glass, marches the density volume, collects bulb-lit haze in the liquid, and shades wax with bottom-up bulb light, translucent edges and window light. Glass reflects a window band and the sun. Bloom adds glow.
- **Place and time:** room aligned to the Manhattan grid (29° east of north). Sun from the NOAA equations at 40.7262, −73.996. Mullions and ceiling cast real sun shadows. Weather sets clouds, haze from visibility, rain/snow, wet streets, and lightning for storms. At night, ~40% of neighbouring windows are lit and clouds take on an orange city glow.
- **Preview:** `?weather=clear|cloudy|fog|rain|snow|storm` and `?hour=0–23.99` (New York time) override live conditions; the chip says "preview".

## Frontend / API

- `page.tsx` owns `Settings` (localStorage `playground:lava-lamp-wall:v2`, validated, in-memory fallback).
- `use-lavarand.ts` owns the generator, latest photo and the Live toggle; photos start after the wax has warmed up.
- `use-manhattan.ts` owns weather (fetched every 10 min) and the clock (30 s), and returns memoised `Conditions`.
- `WallScene` owns all three.js state and the worker. Drag to orbit (full circle, no pan, stays inside the room). Moving across the lamps stirs them; pointer timings feed the next seed.
- `GET /api/lava-lamp-wall/weather` → `{temperatureF, cloudCover, code, precipitationMm, snowfallCm, windMph, windFrom, visibilityM, fetchedAt}`, or 502 `{error}`. Server-cached 10 min. Behind the playground login like other private APIs.
- Under `prefers-reduced-motion` nothing animates: the worker steps only on photos and stirs, frames render on demand, and the scene stays hidden until the wax is in place (this is also what lets thumbnail capture wait for it).
- Desktop: controls beside the scene. ≤720px: bottom sheet; panels stack.

## AI Usage

None.

## Security notes

- The simulation is deterministic graphics, so on its own it is not a strong entropy source; the browser's `crypto.getRandomValues` is always mixed in, so output is at least as strong as the browser's generator. Live weather and pointer motion only add to it.
- Passwords use rejection sampling. Encryption is AES-256-GCM, `base64(nonce ‖ ciphertext)`.
- PostHog events carry no key material.

## Key Dependencies

- `three` (InstancedMesh, Data3DTexture, ShaderMaterial, Sky, OrbitControls, EffectComposer, UnrealBloomPass, OutputPass, PMREMGenerator)
- Web Crypto (`SHA-256`, `HKDF`, `AES-CTR`, `AES-GCM`), Web Worker
- Open-Meteo forecast API (no key)
- components/ui: Button, Switch, Sheet, Tabs, Input, Textarea

## Component Tree

```
LavaLampWall (page.tsx)
├─ WallView ─ <canvas> ─ WallScene (+ fluid.worker)
│  └─ LocationChip
├─ WallControls (panel / bottom sheet)
├─ EntropyPanel (photo, hash, seed, Live, Take photo)
└─ KeyTools (Key · Password · Encrypt) ─ CopyField
```

## Error Handling

- No WebGL: fallback message. No Web Crypto: message, outputs disabled.
- Weather route failure: 502; the chip drops the weather label and the scene uses mild defaults with the real sun.
- Capture failure: PostHog + message. Decrypt with a wrong key or damaged text: inline message.

## File Structure

```
lava-lamp-wall/
├─ page.tsx · types.ts · data.ts
├─ fluid-sim.ts       wax physics + density splat (pure)
├─ fluid.worker.ts    runs the sim off the main thread
├─ lamp-material.ts   volume ray-march shader
├─ lamps.ts           shelving, lamps, shelf glow lights
├─ room.ts            room, mullions, window glass with rain
├─ skyline.ts         NoHo buildings, landmarks, facade shader
├─ sky-dome.ts        sky + clouds
├─ precipitation.ts   rain / snow
├─ sun.ts             NOAA solar position, compass → scene
├─ weather.ts         WMO codes, conditions(), preview params
├─ wall-scene.ts      scene, lighting, bloom, lobby camera capture
├─ entropy.ts         LavaRand: HKDF, AES-CTR, password, AES-GCM
├─ use-lavarand.ts · use-manhattan.ts
└─ wall-view.tsx · location-chip.tsx · wall-controls.tsx · entropy-panel.tsx · key-tools.tsx · copy-field.tsx
app/api/lava-lamp-wall/weather/route.ts
```
