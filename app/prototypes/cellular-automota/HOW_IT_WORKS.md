# Cellular Automota

## What It Does

Conway's Game of Life fills the whole screen as a 3D garden. Live squares are one of twenty-five realistic 3D flower species (sunflower, tulip, rose, lotus, orchid, daisy, poppy, lily, bird of paradise, iris, dahlia, peony, hibiscus, gerbera, protea, chrysanthemum, allium, hydrangea, passion flower, anemone, bleeding heart, fuchsia, calla lily, magnolia, gloriosa lily), chosen to be famous, easy to tell apart and never green enough to blend into the leaves, that grow up from the ground when born and wilt into the soil when they die. The ground is pixel art in a cozy farm-game style: empty squares are green lawn covered in swaying 3D grass blades, and the square under each living flower is smooth, dark tilled soil with no grass. Touching tilled squares join into one garden bed.

## Architecture

```text
Play / Step / Randomize / Clear / tap   Settings (speed, plot size, density, reseed, flowers)
              |                                  |            \
              v                                  v             v
        GardenScene  <---------------------------+        localStorage
          |   \
          |    Board (life.ts): wrapping grid, alive + species arrays
          |      step() -> births, deaths
          v
   bornAt / diedAt timestamps per cell
          |
          v
   per frame: grow/wilt progress per cell -> one InstancedMesh per species
          -> flower shader animates on the GPU -> three.js renderer
```

## Frontend / API

- `page.tsx` owns settings, the running flag and generation stats. Settings persist under `playground:cellular-automota:v1`.
- `GardenScene` owns the board and the three.js scene. React talks to it through `setSettings`, `setRunning`, `step`, `randomize`, `clear` and `paint`.
- Grid size comes from the screen: the camera looks down at 45° and each cell is stretched in depth so it shows as a square. Columns = width / plot size (rounded) and rows = height / cell width (rounded); the camera frame is set to exactly that many cells, so the visible grid is the whole board. The rules wrap around, so anything leaving one edge reappears on the opposite edge. Cells may be a few percent off square to fit exactly. Resizing keeps the overlapping part of the garden.
- Rules: a live cell with 2 or 3 neighbours survives, an empty cell with exactly 3 is born. A newborn takes the most common species among its three parents, with a 3% chance of a random species, so colonies keep their colour.
- Flowers checklist: every species can be switched on or off (at least one stays on); the choice is saved with the other settings. Seeding, reseeding, random mutation and tap-to-plant only pick switched-on species. Turning a species off changes its live plants into an allowed species (a neighbour's when possible) and they regrow, so the live pattern is untouched. By default 18 flowers are on; orchid, lily, bird of paradise, bleeding heart, fuchsia, calla lily and gloriosa lily start off. Saves from before the checklist, and saves with every flower on (from before this default existed), get the default list.
- When "Reseed when the garden stalls" is on, a repeating or nearly empty board for three generations gets a few random clusters sprinkled in.
- Tap or drag on empty soil to plant. Starting a drag on a plant removes plants instead. Letting go sends a pulse through the grid in the stroke's shape.
- Ground (`ground.ts`): one flat plane with a canvas texture, 16 × 16 pixels per square, shown with nearest-neighbour filtering so pixels stay crisp. Tiles are drawn in code from a seeded random generator (empty squares are green lawn with light and dark flecks; tilled squares are smooth soil with a few soft lumps; colours in `data.ts`), so the ground looks the same on every load. A square switches to tilled the moment a flower is planted and back to lawn once its flower has mostly wilted. Where a bed meets lawn, its edge is evenly rough on every side: it sits 1 px either side of the square's border in random two-pixel chunks (keyed to the shared border, so both squares agree), with a loose fringe of soil crumbs just outside, a dark band on the soil side and rounded outer corners. Sides between two tilled squares have no edge, so neighbouring beds merge. Only changed squares and their 8 neighbours are redrawn.
- Grass (`grass.ts`): one instanced mesh of tapered, curved blades (up to about 36,000 in total, 10 to 48 per square) with random height, lean and shade. A vertex shader bends them in rolling gusts plus a small flutter (still with reduced motion). When a square is tilled its blades are hidden by zeroing their instance matrices, and restored when it goes back to lawn. Flowers sway in the wind in their own shader.
- Grid lines: `grid-lines.ts` draws faint glowing cell borders on a transparent sheet floating just above the ground (shifted so it lines up with the ground cells under the 45° camera). Soft white. They only pulse after a touch: when a tap or drag ends, `pulse-field.ts` computes each cell's distance from the stroke (chamfer transform), uploads it as a small texture, and the shader sends a bright ring outward along that field at 9 cells per second, fading over 3 seconds. The ring therefore keeps the shape of what was drawn. No pulse with reduced motion.
- Birth (every frame, at display refresh rate): over 0.7 to 1.6 s (three generations' time), the whole plant rises out of the soil while its stem stretches to full height, leaves unfold from their joints, then the bloom opens outward from its centre. Growth continues across generations. Death (0.8 to 1.7 s): the flower browns from the top down while its stem bends over in a random direction, outer petals come loose and drift down onto the soil, then what is left shrinks and sinks into the soil.
- A small pill in the top-right corner shows the live flower count. Desktop shows a floating control card in the top-left. Under 720px it becomes a Play button and a bottom sheet. The garden is light mode only: the page sets the `light` class and `color-scheme: light` on its root, so its panels and daylight scene stay light even when the rest of the site is dark.
- No network requests, model calls or API routes.

**Public access:** published (`public: true`). Anyone can open it without signing in at `/p/cellular-automota`; it needs no API routes. Share media: `public/share/cellular-automota.jpg` and `.mp4`. The `/prototypes/cellular-automota` URL stays behind the site password. Gallery card: `public/thumbnails/cellular-automota.mp4` (960 px, muted, looping highlight demo) plays as the card hero in a video player (pause, scrub, full screen), with the light thumbnail as its poster; it starts paused under reduced motion. The Open prototype button links to the garden.

## Key Dependencies

three.js (WebGL rendering, instancing, shadows), shadcn Button, Switch and Sheet, Lucide icons.

## Component Tree

CellularAutomota renders GardenView (canvas + GardenScene), GardenControls (desktop card, mobile sheet) and FlowerCounter.

## Error Handling

Malformed or unavailable storage uses defaults and write failures keep settings in memory. If WebGL cannot start, a message stays visible instead of the canvas. Each flower model is built once and shared by every plant of that species (instancing), so large boards only add a small per-plant record.

## File Structure

- `page.tsx` owns state and persistence.
- `types.ts` and `data.ts` define settings, bounds, defaults and the scene palette.
- `life.ts` is the pure Game of Life board with species inheritance.
- `species.ts` builds the twenty-five flower models procedurally from smooth curved petal, leaf, stem and seed-head surfaces with colour gradients (about 1,000 to 4,000 triangles each). Colours live in `data.ts`.
- `flower-material.ts` is the flower material: lit, double-sided petals with a soft glow, plus a vertex shader that runs growth, wilting and wind per plant on the GPU.
- `grid-lines.ts` builds the grid-line shader and its stroke-distance texture.
- `pulse-field.ts` computes distances from a stroke for the pulse.
- `ground.ts` draws the pixel-art lawn and tilled beds.
- `grass.ts` holds the grass blade shape and its wind shader.
- `garden-scene.ts` builds the three.js scene, runs generations and animates plants.
- `garden-view.tsx` mounts the canvas and handles tap-to-plant.
- `flower-picker.tsx` renders the flower on/off checklist.
- `flower-counter.tsx` renders the top-right flower count.
- `garden-controls.tsx` renders the desktop card and mobile sheet.
- `metadata.json` describes the gallery entry.
