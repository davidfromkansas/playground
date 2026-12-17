# Borrowed Noon

## What It Does

Watch a planet orbit under three suns, or leave the guided camera and explore. This original, spoiler-free interpretation of stable and chaotic eras uses choreography, not an orbital or climate solver. Temperatures, distances and apparent sizes are illustrative.

## Architecture

```text
Blender bake.py -> world.png --------------------> GLSL materials
                                                      |
clock / seek -> sample(day) -> positions + camera -> Three.js canvas
                    |
                    +-> era + temperature -> readout and timeline
```

## Frontend / API

`Observatory` owns the live clock and camera mode. The 450-day loop runs at 6 simulated days per second by default. Playback speed cycles through 2, 6 and 18. Dragging the timeline pauses; use arrow keys on it for fine steps, Home/End for endpoints. Chapter buttons jump to boundaries. Drag or pinch the scene for free orbit and zoom; Return to tour restores the current shot without rewinding. The camera follows the planet even in free orbit. Reduced motion starts paused. Hidden tabs do not advance time. No storage, server operations or model calls.

| Days | Choreography |
| --- | --- |
| 0–89 | One sun holds close as the camera approaches the temperate world. |
| 90–269 | All three retreat. The camera pulls back as ice reaches the equator. |
| 270–359 | Three close passes overlap. The camera closes in as the surface peaks at 154°C. |
| 360–450 | Two stars recede and water returns. The positions and spin meet the opening frame. |

The narrow layout shortens chapter labels and widens the vertical field of view. PostHog records completed seeks and the first switch by gesture into free exploration.

## AI Usage

None.

## Key Dependencies

Three.js, OrbitControls, React, shared Button and Slider, Lucide and PostHog. Blender is only needed to recreate the packed relief, weather and granulation texture: run `blender -b --factory-startup --python app/prototypes/borrowed-noon/bake.py` from the root.

## Component Tree

```text
Page
  Observatory
    canvas
    Timeline
      Button / Slider
```

## Error Handling

Loading blocks playback and thumbnail capture until the first draw. Texture failures, unavailable WebGL and context loss stop playback, report to PostHog and show recovery instructions. Unmount releases GPU resources, handlers and animation frames.

## File Structure

`page.tsx` mounts `Observatory.tsx`; `Timeline.tsx` holds transport controls. `data.ts` defines chapters and keys; `orbit.ts` interpolates them. `scene.ts` manages rendering, `shaders.ts` shades the world and suns using `world.png` from `bake.py`. `metadata.json` registers the private gallery entry.
