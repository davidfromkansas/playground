# Snowglobe

`/splat` turns a photo, several photos, or a video into a 3D Gaussian splat and a single web page to explore it. Everything runs on your own computer.

```
/splat ~/Pictures/living-room.jpg
/splat ~/Movies/walkthrough.mov
/splat shot1.jpg shot2.jpg shot3.jpg
```

You get a folder with `index.html` (open it, email it, or host it anywhere) and `scene.ply` (a standard 3D Gaussian Splatting file).

## Install

**Claude Code**

```
/plugin marketplace add davidfromkansas/playground
/plugin install snowglobe@playground
```

**Codex**

```
codex plugin marketplace add davidfromkansas/playground
```

Then install Snowglobe from the plugin list.

**Antigravity and other agents**

```
npx skills@latest add davidfromkansas/playground --skill splat -g
```

Or copy `plugins/snowglobe/skills/splat` into your agent's skills folder (Antigravity: `~/.gemini/config/skills/splat`).

**No agent at all**

```
bash plugins/snowglobe/skills/splat/scripts/splat.sh photo.jpg
```

## What it needs

- Python 3.10 or newer. The first run creates its own environment in `~/.cache/snowglobe` and downloads about 2 GB of models.
- Any computer works. It checks for an Apple Silicon GPU, an NVIDIA GPU and how much memory you have, then picks model sizes and splat density to match. Pass `--quality low|medium|high|max` to override.

## How it works

One photo: depth is estimated, walls and floors are snapped to planes, surfaces hidden behind furniture are filled in by an inpainting model, and small photos are sharpened first. Because one photo only shows one side of a room, the viewer keeps the camera inside the range where that holds up.

Video or several photos: camera positions are recovered and a full splat is trained from all the views, so you can move freely.

Models used: Depth Anything V2, LaMa, Real-ESRGAN.

### Optional: Apple's SHARP for depth (`--engine sharp`)

For a single photo you can swap the depth estimate for the one from Apple's [SHARP](https://github.com/apple/ml-sharp). Everything else (colour, layers, fill-in, viewer) is still Snowglobe's. On the five sample rooms it gives cleaner thin furniture (chair legs) and straighter box edges, but it tears large glossy surfaces (the lab countertops), and it adds about 6 s. Side-by-side renders are in `dev/compare/hybrid/`.

SHARP is not installed by default because **its model weights are for non-commercial research use only** (Apple's model licence). If that suits you:

```
VIRTUAL_ENV=~/.cache/snowglobe/venv uv pip install "git+https://github.com/apple/ml-sharp.git"
/splat photo.jpg --engine sharp
```

The first run downloads a 2.8 GB checkpoint. `--engine auto` uses SHARP when it is installed and Snowglobe's own depth otherwise. If SHARP is missing, `--engine sharp` prints the install command and carries on with the default. See `app/prototypes/snowglobe/HOW_IT_WORKS.md` for the details.
