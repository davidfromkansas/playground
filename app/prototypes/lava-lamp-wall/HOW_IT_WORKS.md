# Wall of Entropy

## What It Does

A 3D recreation of Cloudflare's lobby wall of about 100 lava lamps (LavaRand). A fixed "lobby camera" photographs the wall every few seconds; each photo is hashed and mixed into a seed that drives a cryptographically secure generator, which makes real 256-bit keys, passwords and AES-GCM encrypted messages.

Sources read: Cloudflare's "How do lava lamps help with Internet encryption?", "LavaRand in Production: The Nitty-Gritty Technical Details", and "Harnessing chaos in Cloudflare offices". The mix follows the published design: `seed = KDF(new image || previous seed || system randomness)`, then a CSPRNG seeded with it.

## Architecture

```
 LavaSim (blob physics, 100 lamps)
        │  Float32 texture: x,y,z,r per blob
        ▼
 WallScene (three.js) ── main camera ─► screen (orbit + stir)
        │
        └─ lobby camera ─► 160×120 render target ─► RGBA pixels
                                                    │
 pointer timings (Float64: t,x,y) ──────────────────┤
 crypto.getRandomValues(32) ────────────────────────┤
 previous seed ─────────────────────────────────────┤
                                                    ▼
                    SHA-256(photo) ‖ prev ‖ system ‖ pointer
                                   │ HKDF-SHA-256 (salt = prev seed)
                                   ▼
                              new 256-bit seed
                                   │ AES-256-CTR keystream (CSPRNG)
                                   ▼
                 key (hex/base64) · password · AES-GCM nonce
```

## Frontend / API

- `page.tsx` owns `Settings` (saved in localStorage under `playground:lava-lamp-wall:v1`, validated on load, in-memory fallback).
- `use-lavarand.ts` owns the generator, the latest photo and capture info, and the Live toggle. While Live it photographs every `interval` seconds; "Take photo" does it on demand.
- `WallScene` owns all three.js state. Drag to orbit (limited angles, no pan). Moving the pointer across the lamps stirs the wax in the lamps under it, like people walking past the real wall, and the pointer timings are mixed into the next seed.
- Under `prefers-reduced-motion` the wall does not animate; it renders on demand and advances the wax a little each photo or stir.
- Desktop: controls beside the wall. ≤720px: controls in a bottom sheet; panels stack.
- No server API. Nothing leaves the browser.

## AI Usage

None.

## Security notes

- The simulated lamps are deterministic graphics, so on their own they are not a strong entropy source. The browser's `crypto.getRandomValues` is always mixed in, so output is at least as strong as the browser's generator; the lamps and pointer only add to it (Cloudflare uses the lamps the same way: as an extra, independent source).
- Passwords use rejection sampling (no modulo bias). Encryption is AES-256-GCM with a 12-byte nonce from the stream, output `base64(nonce ‖ ciphertext)`.
- PostHog events (`lava-lamp-wall_key_generated`, `_password_generated`, `_message_encrypted`, `_message_decrypted`) carry no key material.

## Key Dependencies

- `three` (scene, OrbitControls, ShaderMaterial, instancing)
- Web Crypto (`SHA-256`, `HKDF`, `AES-CTR`, `AES-GCM`)
- components/ui: Button, Switch, Sheet, Tabs, Input, Textarea

## Component Tree

```
LavaLampWall (page.tsx)
├─ WallView ─ <canvas> ─ WallScene
├─ WallControls (panel / bottom sheet)
├─ EntropyPanel (photo preview, hash, seed, Live, Take photo)
└─ KeyTools (Tabs: Key · Password · Encrypt) ─ CopyField
```

## Error Handling

- No WebGL: a fallback message stays visible behind the canvas.
- No Web Crypto (non-secure context): message shown, outputs stay disabled.
- Capture failure: reported to PostHog, message shown.
- Decrypt with wrong key or damaged text: inline message. Bad key length: inline message.
- Clipboard blocked: values remain selectable.

## File Structure

```
lava-lamp-wall/
├─ page.tsx           thin page, settings persistence
├─ types.ts           Settings, Capture, Frame
├─ data.ts            wall size, controls schema, scene colours, glass shape
├─ lava-sim.ts        pure wax physics (heat, buoyancy, stirring)
├─ lamp-material.ts   ray-marched metaball lava shader + wall halos
├─ wall-scene.ts      three.js scene, lobby camera, capture
├─ entropy.ts         LavaRand: HKDF mix, AES-CTR stream, password, AES-GCM
├─ use-lavarand.ts    capture loop hook
├─ wall-view.tsx      canvas host
├─ wall-controls.tsx  sliders, Randomize, Reset
├─ entropy-panel.tsx  photo preview and seed info
├─ key-tools.tsx      key, password, encrypt/decrypt
└─ copy-field.tsx     value + copy button
```
