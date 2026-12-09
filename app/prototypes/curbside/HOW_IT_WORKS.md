# Curbside

## What It Does

A public moving-sale page for David's furniture, lamps, mattress and monitor. Each item shows a large studio render, a spinnable 3D model, the asking price beside the original price, and a link to the original store page.

## Architecture

```text
data.ts (8 items) ──► page.tsx ──► SaleHeader (count, totals via pricing.ts)
                          │
                          └─► ItemCard × 8
                                 ├─ prices, % off, specs, store link
                                 └─ ItemVisual ── Photo ──► renderStill(id)
                                        │                    │
                                        │        one shared offscreen WebGLRenderer
                                        │        buildModel(id) → studio → PNG blob URL
                                        │
                                        └──── 3D ──► ModelViewer (own WebGL context,
                                                      mounted only while 3D is on)
```

## Frontend / API

- **State.** `ItemVisual` owns the Photo | 3D choice, the still URL and its load state for one item. Everything else is static data. No settings, persistence or server routes.
- **Stills.** `studio.ts` renders each model once, in sequence, with one shared offscreen renderer (1440×1080, transparent background) and caches the PNG blob URL per item. The page therefore holds one WebGL context for all eight photos. The visual is `aria-busy` until its still has loaded; the first item's visual carries `data-thumbnail`.
- **Models.** Each item is built in code to match the real product: published dimensions, part shapes from the makers' product photos and drawings, and the finish David owns (Onyx Aeron, white Jarvis frame, brass Logan lamp, dark bronze Trilage lamp, full-size mattress). Herman Miller's downloadable Aeron files are not used, because their terms allow only personal, non-commercial use. The Beautyrest cover colors follow the usual BR800 styling, because the store page could not be checked.
- **Studio.** RoomEnvironment through PMREM for soft reflections, a shadow-casting key light, a fill light, and a rim light behind the model so the black Aeron and monitor bezel keep an outline on the dark theme. A ShadowMaterial floor shows only the contact shadow, so the theme's `bg-muted` shows through. ACES tone mapping and sRGB output. The camera fits every corner of the model's bounding box from a three-quarter view.
- **3D viewer.** OrbitControls with drag to turn, zoom and pan off (the wheel and pinch keep scrolling the page), and a floor limit so the view never goes underneath. A gentle auto-rotate runs only while the canvas is on screen (IntersectionObserver). Under `prefers-reduced-motion` there is no auto-rotate, no damping and no render loop; it draws only when dragged or resized. Everything is disposed on unmount and the context is released.
- **Responsive.** One centered `max-w-2xl` column. Below `sm` the toggle shows icon-only 44×44 buttons with labels for screen readers, and the store button is full width and 44px tall.
- **Links.** "View original at {store}" opens in a new tab with `rel="noopener noreferrer"`.
- **Analytics.** `curbside_3d_opened` with `{ item }` when a 3D view is opened. Handled errors go to `posthog.captureException`.
- **Public routes.** `/p/curbside` only. The page makes no API calls.

## AI Usage

None. The page makes no model calls.

## Key Dependencies

three (WebGLRenderer, RoomEnvironment, OrbitControls, RoundedBoxGeometry), components/ui ToggleGroup, Button and Badge, lucide-react icons, posthog-js.

## Component Tree

```text
Curbside (page.tsx)
├─ SaleHeader
└─ ItemCard × 8
   └─ ItemVisual
      ├─ <img> still  (Photo)
      ├─ ModelViewer  (3D)
      └─ ToggleGroup Photo | 3D
```

## Error Handling

- If WebGL is unavailable the still fails, the visual says "Preview unavailable", the 3D toggle is disabled, and the error is captured.
- If the 3D viewer cannot create a context it falls back to the photo and captures the error.
- Prices with no original price show 0% off instead of dividing by zero.

## File Structure

- `page.tsx`: the column of header and cards.
- `metadata.json`: gallery entry (public).
- `types.ts`: `ModelId` and `SaleItem`.
- `data.ts`: the eight items, prices, stores, links and specs. The PDF linked the Aeron and the Dell monitor to the wrong pages, so those two point at the makers' product pages.
- `pricing.ts`: money formatting, percent off and totals.
- `model-kit.ts`: primitive helpers (boxes, cylinders, tubes, tapered bars, canvas textures, profiles).
- `models.ts`: maps each item to its builder (`buildModel`, `disposeModel`).
- `model-desk.ts`: Jarvis bamboo desk, 60 × 30 in, white 3-stage frame.
- `model-chair.ts`: Herman Miller Aeron, size B, Onyx.
- `model-dining.ts`: IKEA HÄGERNÄS table and 4 chairs.
- `model-lamps.ts`: Brightech Logan and Trilage arc lamps.
- `model-home.ts`: simplehuman 60 L can, Beautyrest BR800 full mattress, Dell U3225QE monitor.
- `studio.ts`: lights, floor, camera fitting and the shared still renderer.
- `sale-header.tsx`, `item-card.tsx`, `item-visual.tsx`, `model-viewer.tsx`: UI components.
