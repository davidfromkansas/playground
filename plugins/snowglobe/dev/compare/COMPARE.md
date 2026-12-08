# Snowglobe vs Apple SHARP: single-photo comparison

Machine: Apple M5 Pro, 48 GB. Snowglobe at `prototype/snowglobe-mac` (merged with `prototype/snowglobe` at 487e4c0), quality tier `max` on MPS.

## Status

| engine | status |
|---|---|
| Snowglobe (current pipeline) | done: all 5 samples, timings and screenshots below |
| Apple SHARP (`apple/ml-sharp`) | **not run yet.** Installing it from GitHub into the venv needs David's explicit go-ahead, and the Mac's safety check blocked it. Once he OKs it, the SHARP column and screenshots get filled in here. |

## Snowglobe timings (per photo, warm model cache)

| scene | total | upscale | depth | inpaint | border | hidden | encode | ply | gaussians |
|---|---|---|---|---|---|---|---|---|---|
| kitchen | 29 s | 1.7 | 7.9 | 3.5 | 2.5 | 2.2 | 1.2 | 7.1 | 5,026,071 |
| bedroom | 26 s | 0.9 | 6.5 | 4.4 | 3.0 | 2.2 | 0.8 | 7.5 | 5,324,480 |
| lab | 32 s | 1.3 | 8.0 | 3.9 | 2.7 | 2.5 | 1.2 | 9.4 | 6,498,039 |
| dining | 28 s | 0.9 | 6.9 | 3.3 | 2.3 | 2.0 | 1.1 | 8.6 | 5,684,816 |
| living | 28 s | 1.1 | 7.8 | 4.0 | 2.6 | 2.3 | 1.0 | 7.4 | 4,934,203 |

Depth includes about 3 s of model load. Writing the PLY (eigendecomposition of about 5M covariances in numpy) is now the slowest single stage.
The rest of each run's total is Python and torch start-up plus imports.

## Screenshots

`ours-<scene>-left15.jpg`, `-right15.jpg`: orbit 15° left/right (yaw ±0.26 rad around the focus point).
`ours-<scene>-dolly.jpg`: dolly in to 55% of the median scene depth.
Captured with headed Chrome (Metal/ANGLE) at 1280×800.

## Read on Snowglobe (honest)

- **Works well:** furniture with clear silhouettes (bedroom, living, dining). Orbiting ±15° shows convincing parallax, and walls and floors stay planar.
- **Breaks:**
  - Kitchen: the window mullions bend into wavy curves. Depth is unsure about the glass and the view through it.
  - Lab: the near bench top smears into grey streaks on the dolly. The hidden-surface layer under the bench edge is stretched.
  - Kitchen island: the side that faces away is an extrapolated slab with no texture detail.
- **Look:** at the home view it is photo-exact, since it is the photo. The cost is a dense ~5M-gaussian scene (300+ MB PLY).

## SHARP licence (from `LICENSE_MODEL` in apple/ml-sharp)

The code is under Apple's sample-code licence. The **model weights** are an "Apple Machine Learning Research Model", licensed **for non-commercial research only**:
"Research Purposes" excludes "commercial exploitation, product development or use in any commercial product or service", and model derivatives carry the same restriction.
So SHARP can only be an optional engine that the user installs and opts into. It can't be the default or ship bundled.
