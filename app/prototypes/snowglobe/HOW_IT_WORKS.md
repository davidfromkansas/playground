# Snowglobe

## What It Does

Turns one photo (or several photos, or a video) into a 3D Gaussian splat you can orbit and step into, and writes a single self-contained web page to explore it. The generator ships as the `/splat` plugin and runs on the user's own machine; this page shows five sample rooms made from one photo each.

## Architecture

```text
/splat <photo>
   |
   v
plugins/snowglobe/skills/splat/scripts/splat.sh   (creates its own Python venv once)
   |
   v
splat.py
   photo -> Real-ESRGAN x4 (if small) -> Depth Anything V2 (disparity)
         -> auto field of view + depth shift (pick the pair that makes the room most box-like)
         -> seat windows on their wall, align depth edges to colour edges, cut "rubber sheets"
         -> outpaint a border (LaMa) so orbiting does not reveal the photo's edge
         -> hidden-surface layer: extend the far surface under each occluder (linear in
            disparity = planar), colour it with LaMa inpainting
         -> two RGB + depth + alpha layers, base64 in index.html   (+ scene.ply, standard 3DGS)
   |
   v
viewer.html (WebGL2)
   layers -> one surface-aligned gaussian per pixel -> sorted in a worker -> alpha-blended quads

Playground page:  public/snowglobe/<scene>/index.html  <-- iframe --  app/prototypes/snowglobe
```

Video and multi-photo input recover camera poses and train a real multi-view splat (Metal on Apple Silicon, CUDA elsewhere); see the plugin's `SKILL.md`.

## Frontend / API

- `page.tsx` owns the selected scene and saves it under `playground:snowglobe:v1`. Tabs pick the scene; the viewer is an iframe of the exact page `/splat` writes.
- The viewer posts `{ snowglobe: "ready", name }` to its parent when the splat is drawn; `scene-viewer.tsx` keeps `aria-busy` until then so thumbnails wait.
- Viewer controls: drag to orbit, right-drag / Shift-drag / two fingers to pan, wheel or pinch to zoom, WASD or arrows to move, R to reset, M to toggle the gentle sway (off under `prefers-reduced-motion`). Frames are only drawn when the camera changes.
- The camera is kept inside the part of the room the photo saw; at that limit orbiting turns into looking around. Surfaces are hidden when seen from behind or edge-on, because a single photo only knows their front.
- No API routes and no network requests: the scene data is embedded in each page.
- PostHog: `snowglobe_scene_opened { scene }`.

## AI Usage

No hosted model calls. The generator runs three open models locally, downloaded once from their GitHub releases into `~/.cache/snowglobe`:

| Model | Why | Where |
| --- | --- | --- |
| Depth Anything V2 (ViT-S/B/L by hardware tier) | relative depth from one photo | `estimate_disparity` in `splat.py` |
| LaMa (big-lama) | fills hidden surfaces and the outpainted border | `Inpainter` |
| Real-ESRGAN x4plus | sharpens small photos before splatting | `ai_upscale`, `esrgan.py` |

Quality tiers (`--quality auto|low|medium|high|max`) pick model size, splat density and inpainting resolution from RAM and GPU (Apple Silicon MPS, CUDA, or CPU).

Quality was tuned with a separate LLM judge: every round it was shown the input photo and six rendered views per scene and scored fidelity, geometry, artifacts and completeness without seeing the code.

## Key Dependencies

Page: React, shadcn Tabs, posthog-js. Generator: numpy, scipy, Pillow, onnxruntime, PyTorch. Viewer: none (plain WebGL2 and a worker).

## Component Tree

`Snowglobe` (page) renders `Tabs`, `SceneViewer` (iframe) and `InstallGuide`.

## Error Handling

- Page: unknown or unreadable saved scene falls back to the first one; storage failures keep the choice in memory.
- Viewer: missing WebGL2 or scene data shows a message instead of a blank canvas.
- Generator: every accelerator falls back to CPU; without PyTorch it still produces a depth-only splat; model downloads are resumable by rerunning.

## File Structure

- `page.tsx` scene state and layout; `data.ts` scenes, storage key, install steps; `types.ts`.
- `scene-viewer.tsx` the iframe and ready signal; `install-guide.tsx` how to get `/splat`.
- `public/snowglobe/<scene>/index.html` the generated sample viewers.
- `plugins/snowglobe/` the plugin: manifests for Claude Code and Codex, `skills/splat/SKILL.md`, and `skills/splat/scripts/` (`splat.sh`, `splat.py`, `esrgan.py`, `viewer.html`, `requirements.txt`).
- `skills/splat` links to the plugin's skill so `npx skills add` finds it.
