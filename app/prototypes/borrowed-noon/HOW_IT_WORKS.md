# Borrowed Noon

## What It Does

Follow a planet under three suns from the system view to a mountain basin over 4,500 years. This spoiler-free tour uses original choreography rather than an orbital or climate solver; time, temperature, relative flux, sizes and distances are illustrative.

## Architecture

```text
Blender -> world.png + valley.png -> GLSL terrain, atmosphere and suns
                                            |
clock / seek -> sample(decade) -> camera + scene -> HDR bloom -> canvas
                     |                  |
                     |                  +-> stereo placement -> Web Audio
                     +-> delayed climate, temperature and flux -> timeline
```

## Frontend / API

`Observatory` owns the clock, shot and optional audio context. The 450-decade loop starts at 20 years per second. Cycle through 2, 20, 80 and 400 years per second, reverse direction or pause. Scrubbing pauses; use slider arrows for one year and Home/End for endpoints. Era buttons jump to boundaries. Event buttons recall the director's shot. The graph overlays surface temperature (solid, -100 to 160°C) and relative irradiance (dashed, 0 to 6 times reference flux); the shaded bands distinguish stable and chaotic eras.

Drag or pinch to explore. The camera follows the planet through system, orbit, cloud and surface distances. At low altitude it converges on one detailed basin, not an arbitrary landing site. These view changes ease over 1.8 seconds in log altitude and can be interrupted by dragging. Return to tour rejoins at the current time. Reduced motion starts paused and skips preset transitions. Hidden tabs do not advance time.

Choose **Camera views → Celestial** for a direct cut to a fixed elevated angle. `celestial.ts` fits the four world positions in camera space, leaving room for the toolbar, captions and projected labels. Unlike System, the view does not rotate with the planet. Fading trails sample roughly 475 years behind the playhead in the current playback direction, including across the loop. Event buttons keep this shot while jumping to the event; other cameras still recall the director's shot.

| Years     | Choreography                                                                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0–899     | A mild orbit gives way to a valley descent. At 550 the three suns align behind a transiting moon.                                                 |
| 900–2699  | Eternal night at 1250 freezes the basin. False spring at 1870 briefly thaws it; the camera rises to trace the slingshot at 2410.                  |
| 2700–3599 | Three suns rise successively over the ridges by 2840. Surface temperature peaks at 154°C at 3150. Tidal deformation drives a wave inland at 3510. |
| 3600–4500 | Two stars retreat. Clouds thin and life recovers before orbit and spin return to the opening frame.                                               |

Climate combines current temperature with a sample 190 years earlier so glaciers, vegetation and night lights retain history even in reverse. Relative radiation sums weighted inverse-square contributions, dimmed by the eclipse. Colored shadow rays sample the displaced height field separately for each sun. A twelve-step atmospheric volume combines scattering and moving cloud density. Orbit trails resample the last 256 years. The opt-in six-voice score follows climate, eclipse and projected stellar positions with stereo panning, not a prerecorded track. No server operations, storage or model calls.

The narrow layout shortens chapter labels and widens the vertical field of view. PostHog records completed seeks and switches by gesture into free exploration.

## AI Usage

None.

## Key Dependencies

Three.js, OrbitControls, EffectComposer, UnrealBloomPass, Web Audio, React, shared Button, DropdownMenu and Slider, Lucide and PostHog. To regenerate the textures, run `blender -b --factory-startup --python app/prototypes/borrowed-noon/bake.py` from the root, then repeat with `valley.py` for the glacial height field.

## Component Tree

```text
Page
  Observatory
    canvas / camera menu / score toggle
    Timeline
      Button / Slider
```

## Error Handling

Loading blocks playback and thumbnail capture until the first draw. Texture failures, unavailable WebGL and context loss stop playback, report to PostHog and show recovery instructions. Devices without floating-point render targets use direct rendering without HDR bloom. Audio failure leaves the visuals usable and reports an error. Unmount releases audio, GPU resources, handlers and animation frames.

## File Structure

`/p/borrowed-noon` uses the same component as the private route and requires no public API. The public share card uses `public/share/borrowed-noon.jpg` and `public/share/borrowed-noon.mp4` (29 seconds, 1080p H.264 with original stereo audio). The gated gallery uses a silent 960px loop and a three-era poster in `public/thumbnails/`. The film opens in orbit, compares the same valley under mild, frozen and three-sun conditions in three synchronized columns, then reunites them in recovery. It uses 30 fps scene samples with separate year counters and burned-in captions for muted playback.

`page.tsx` mounts `Observatory.tsx`; `Timeline.tsx` holds transport controls. `types.ts` defines playback state. `data.ts` defines chapters and keys; `orbit.ts` interpolates them. `scene.ts` manages rendering, `shaders.ts` shades the world and suns using `world.png` from `bake.py`, and `landscape.ts` draws the atmosphere and terrain using `valley.png` from `valley.py`. `score.ts` synthesizes music. `metadata.json` registers the private gallery entry.
