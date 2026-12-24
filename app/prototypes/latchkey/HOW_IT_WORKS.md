# Latchkey

## What It Does

Walk through a photorealistic 3D studio apartment. Tap the furniture to switch it on, open it or see its price, then zoom out through the window to the building and its street.

## Architecture

```text
Blender (rooms, items, baked light) -> public/latchkey/*.b64.json, light_*.jpg, tex/
                                                  |
/prototypes/latchkey -> Walkthrough -> iframe: public/latchkey/index.html
                             ^                    |
                             |                    +-> viewer.js  room, camera, walking
                             |                    +-> panel.js   item sheet, price tags, switches
                             |                    +-> astc.js    packs pictures on phones
                             |                    +-> city.js    street, loaded on first zoom out
                             +---- apartment:ready / apartment:pick events
```

The walkthrough is a finished standalone page, ported unchanged. It runs in a same-origin iframe because it owns its whole document: global styles, window events and a full reload to recover on phones. Its own colors stay as they are; the design tokens apply to the wrapper only.

## Frontend / API

`Walkthrough` owns one state, `busy`, which clears on `apartment:ready` and drives `aria-busy` for thumbnail capture. It moves focus into the frame so the keyboard works at once, and records `latchkey_item_tapped` with the item name in PostHog.

- **Look:** drag. **Walk:** arrow keys or WASD, or the on-screen stick on touch devices.
- **Rooms:** buttons along the bottom.
- **Items:** tap to switch on or off, open, raise or read the price. Escape or a downward swipe closes the sheet.
- **Outside:** the zoom button, scroll, pinch or `-` leaves; Escape or the same button returns.
- **Phones:** smaller pictures first (`m/`, `phone.json`), full detail only for what is in view.
- **Reduced motion:** no step motion, and idle frames are not redrawn.

The room opens from a light 2–3 MB set (`scene.json`, `start*.b64.json`), then `rest.b64.json`, then full detail. No server routes. The page keeps its phone recovery state in `sessionStorage` inside try/catch.

`items.json` holds names, prices, sold tags and links, and can be edited directly. The geometry and picture files are generated outside this repository; replace them together, never one by one.

Everything under `/latchkey/` sits behind the production login. To publish at `/p/latchkey`, the middleware must also let those files through.

## AI Usage

None.

## Key Dependencies

Three.js 0.160 as a local `three.min.js`, because the page relies on the global build that later versions removed. React and PostHog for the wrapper.

## Component Tree

```text
Page
  Walkthrough
    iframe (public/latchkey/index.html)
```

## Error Handling

The page shows a message when WebGL, the 3D library or the room files fail. If a phone drops the 3D view, the page reloads in the same spot and the wrapper attaches again. If the street cannot load, the visitor stays inside and sees a note.

## File Structure

- `page.tsx`, `walkthrough.tsx`, `types.ts`, `data.ts`: the wrapper
- `public/latchkey/`: the walkthrough page and its files (about 90 MB, excluded from ESLint)
- `public/thumbnails/latchkey.mp4` and `latchkey-poster.webp`: the gallery card's silent 33-second demo and its still. The source film is vertical, so it sits on a blurred copy of itself to fill the wide card. It is 1280px wide to keep the vertical picture sharp
