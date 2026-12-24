# Latchkey

## What It Does

Walk through a photorealistic 3D studio apartment. Tap the furniture to switch it on, open it or see its price, then zoom out through the window to the building and its street. Everyone else who is visiting right now shows up as a ghost.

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
                             |                    +-> ghosts.js  other visitors
                             |                          ^  own position, 10 a second at most
                             |                          v  everyone else's changes, every 100 ms
                             |                    /api/latchkey/visitors (WebSocket) -> Room, in memory
                             +---- apartment:ready / apartment:pick events
```

The walkthrough is a finished standalone page, ported unchanged except for `ghosts.js` and one helper (`barred`) that `viewer.js` now exposes to it. It runs in a same-origin iframe because it owns its whole document: global styles, window events and a full reload to recover on phones. Its own colors stay as they are; the design tokens apply to the wrapper only.

## Frontend / API

`Walkthrough` owns one state, `busy`, which clears on `apartment:ready` and drives `aria-busy` for thumbnail capture. It moves focus into the frame so the keyboard works at once, and records `latchkey_item_tapped` with the item name in PostHog.

- **Look:** drag. **Walk:** arrow keys or WASD, or the on-screen stick on touch devices.
- **Rooms:** buttons along the bottom.
- **Items:** tap to switch on or off, open, raise or read the price. Escape or a downward swipe closes the sheet.
- **Outside:** the zoom button, scroll, pinch or `-` leaves; Escape or the same button returns.
- **Phones:** smaller pictures first (`m/`, `phone.json`), full detail only for what is in view.
- **Reduced motion:** no step motion, and idle frames are not redrawn.

The room opens from a light 2–3 MB set (`scene.json`, `start*.b64.json`), then `rest.b64.json`, then full detail. The page keeps its phone recovery state in `sessionStorage` inside try/catch.

### Live visitors

`GET /api/latchkey/visitors` upgrades to a WebSocket with `upgradeWebSocket()` from `@vercel/functions`. It answers 426 without an upgrade, 403 from another site and 503 where the host cannot upgrade.

| Direction | Message | Meaning |
| --- | --- | --- |
| page to server | `[x, y, yaw, pitch]` | where I stand and look (metres, radians) |
| page to server | `null` | I am outside, looking at the building |
| server to page | `{"all": [[id, x, y, yaw, pitch], ...]}` | everyone, first message after connecting |
| server to page | `{"moved": [...], "gone": [id, ...]}` | what changed, your own moves left out |

- **Privacy:** no names, accounts or addresses are sent or stored. An id is a counter for one connection. Positions are only in memory.
- **Limits:** 60 visitors per server instance, 256 bytes and 40 messages a second per visitor. Positions outside the apartment are ignored.
- **Reconnects:** the connection ends after 300 seconds at most and the page reconnects. A page in the background for a minute disconnects until it is looked at again.
- **One instance:** visitors see the others on the same server instance. Vercel puts many connections on one instance, but does not promise it, and visitors on an old deployment do not meet those on a new one. Busy traffic needs a shared store such as Redis pub/sub.
- **Drawing:** ghosts fade when you stand inside them, have no reflection, never block taps, and are skipped behind walls. With reduced motion they do not bob or ripple.
- **On claude.ai:** the same `ghosts.js` runs on the original page, where it uses that page's own live room (`window.claude.use("room")`) instead of the WebSocket. That room admits only signed-in people the owner has invited.
- **Local:** `next dev` cannot upgrade connections, so there are no ghosts there. The rest of the page is unaffected.

`items.json` holds names, prices, sold tags and links, and can be edited directly. The geometry and picture files are generated outside this repository; replace them together, never one by one.

Everything under `/latchkey/` sits behind the production login. Setting `public` to true lets those files and the visitors route through (see `middleware.ts`).

## AI Usage

None.

## Key Dependencies

Three.js 0.160 as a local `three.min.js`, because the page relies on the global build that later versions removed. React and PostHog for the wrapper. `@vercel/functions` and `ws` for the visitors route.

## Component Tree

```text
Page
  Walkthrough
    iframe (public/latchkey/index.html)
```

## Error Handling

The page shows a message when WebGL, the 3D library or the room files fail. If a phone drops the 3D view, the page reloads in the same spot and the wrapper attaches again. If the street cannot load, the visitor stays inside and sees a note. If live visitors cannot connect, the page retries a few times and stays a single-visitor page.

## File Structure

- `page.tsx`, `walkthrough.tsx`, `types.ts`, `data.ts`: the wrapper
- `app/api/latchkey/visitors/`: `route.ts` (connection) and `room.ts` (who is here)
- `public/latchkey/ghosts.js`: draws the other visitors
- `public/latchkey/`: the walkthrough page and its files (about 90 MB, excluded from ESLint)
