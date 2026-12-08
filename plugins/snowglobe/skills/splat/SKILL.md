---
name: splat
description: Turn a photo, several photos, or a video into a navigable 3D Gaussian splat and a self-contained web viewer. Use when the user types /splat or asks to make a 3D scene, splat or walkable view from images or video.
---

# /splat <image | images… | video>

Runs locally on the user's own hardware. Apple Silicon (Metal), NVIDIA (CUDA) and plain CPUs all work; stronger machines get bigger models and denser splats automatically.

## Steps

1. Resolve the input paths the user gave (expand `~`, accept quotes and drag-and-dropped paths). If none were given, ask for one in a single short question.
2. Run the bundled script with every input path. It creates its own Python environment on first use (a few minutes, plus a one-time model download of about 2 GB):

   ```bash
   bash "<this skill's folder>/scripts/splat.sh" <input> [<input> …] [-o <out-folder>]
   ```

   - One photo: depth estimation + AI fill-in of hidden surfaces + AI upscaling.
   - A video or several photos of the same place: camera poses are recovered and a real multi-view splat is trained. If poses can't be recovered it falls back to the sharpest single image.
   - Useful flags: `--quality low|medium|high|max` (default `auto`), `--no-ply`, `--fov <deg>` if the auto field of view looks wrong.
   - `--engine sharp` (single photo only) uses Apple's SHARP for depth. It is an optional install, and its weights are licensed for non-commercial research only, so use it only when the user asks for it. If it is not installed the script prints the install command and uses the default engine.
   - Run `splat.sh --help` for everything else instead of reading the source.
3. The script prints the path of `index.html` last. Tell the user where it is and open it (`open` on macOS, `xdg-open` on Linux, `start` on Windows). The page is self-contained, so it can be double-clicked, emailed or hosted anywhere. `scene.ply` next to it is a standard 3D Gaussian Splatting file for other tools.
4. Reply in two or three plain lines: where the viewer is, how long it took, and how to move around (drag to orbit, right-drag or two fingers to pan, scroll or pinch to zoom, WASD to move, P to switch to a point-cloud view, R to reset).

## If something fails

- `python3` missing: ask the user to install Python 3.10+ (on macOS: `brew install python`).
- Download blocked: the models come from GitHub release pages; say which URL failed.
- Out of memory: rerun with `--quality medium` or `--quality low`.
