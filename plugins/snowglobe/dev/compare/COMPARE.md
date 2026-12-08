# Snowglobe vs Apple SHARP: single-photo comparison

Machine: Apple M5 Pro, 48 GB. Snowglobe at `prototype/snowglobe-mac` (merged with `prototype/snowglobe` at 487e4c0), quality tier `max` on MPS.

## Status

| engine | status |
|---|---|
| Snowglobe (current pipeline) | done: all 5 samples, timings and screenshots below |
| Apple SHARP (`apple/ml-sharp` @ main, `sharp predict --device mps`) | done: all 5 samples, timings and screenshots below |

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

## SHARP timings (per photo, MPS)

| scene | process total | inference | gaussians |
|---|---|---|---|
| kitchen | 17.0 s | 4.5 s | 1,179,648 |
| bedroom | 16.9 s | 4.4 s | 1,179,648 |
| lab | 16.9 s | 4.4 s | 1,179,648 |
| dining | 17.2 s | 4.5 s | 1,179,648 |
| living | 17.2 s | 4.4 s | 1,179,648 |

The process total includes about 5 s of model load, about 5 s of imports, and pre/post-processing. The first run also downloaded the checkpoint (about 2.6 GB) from Apple's CDN.
SHARP always emits the same fixed number of gaussians (1,179,648). There is no EXIF focal length in the samples, so it assumed 30 mm.

## Screenshots

`ours-<scene>-left15.jpg`, `-right15.jpg`: orbit 15° left/right (yaw ±0.26 rad around the focus point).
`ours-<scene>-dolly.jpg`: dolly in to 55% of the median scene depth.
`sharp-<scene>-*.jpg`: the same three views of SHARP's PLY, shown in our viewer's new 3DGS scene type (camera at SHARP's input camera).
`side-by-side-1.jpg` (kitchen, bedroom, lab) and `side-by-side-2.jpg` (dining, living): each scene has a Snowglobe row, then a SHARP row. Columns are left 15°, right 15°, dolly.
Captured with headed Chrome (Metal/ANGLE) at 1280×800.

## Read on Snowglobe (honest)

- **Works well:** furniture with clear silhouettes (bedroom, living, dining). Orbiting ±15° shows convincing parallax, and walls and floors stay planar.
- **Breaks:**
  - Kitchen: the window mullions bend into wavy curves. Depth is unsure about the glass and the view through it.
  - Lab: the near bench top smears into grey streaks on the dolly. The hidden-surface layer under the bench edge is stretched.
  - Kitchen island: the side that faces away is an extrapolated slab with no texture detail.
- **Look:** at the home view it is photo-exact, since it is the photo. The cost is a dense ~5M-gaussian scene (300+ MB PLY).

## Read on SHARP vs Snowglobe

**Verdict: SHARP is not clearly better, so I did not add `--engine sharp`.** Each engine wins somewhere:

- **SHARP wins on geometry.** Straight lines stay straight: the kitchen window mullions are clean in SHARP and wavy in ours. Furniture keeps crisper 3D shapes when orbiting, and its occlusion edges are cleaner. It is also faster: 4.5 s of inference, 17 s per process against our 26–32 s. Its PLY is 4–5x smaller.
- **SHARP loses on detail and off-axis views:**
  - It is noticeably softer. Our pipeline upscales with ESRGAN and places one gaussian per pixel on a 1800 px grid, so it keeps texture, such as marble veining, plates and fabric.
  - At ±15° orbits (the eye moves roughly 1 m sideways) **SHARP shows large grey smoke-like floaters**: lab left/right, dining right, living left/right. These are its guesses for hidden surfaces, made of many small grey gaussians, not a few huge ones; I checked, and no gaussian is larger than 0.8% of its depth. SHARP is built for small head movements, and our background layer plus LaMa inpainting holds up better at this range.
- **Our pipeline loses on:** wavy straight lines where depth is uncertain (the kitchen window), stretched hidden-surface smears up close (the lab bench on dolly), and the large file size.
- **Best next step:** a hybrid. Use SHARP's geometry, or its depth, as the depth prior, keep our full-resolution colour layer and inpainted hidden layer, or cap the orbit at about ±8° when SHARP is used. SHARP's licence (below) rules it out as a default anyway.

## SHARP licence (from `LICENSE_MODEL` in apple/ml-sharp)

The code is under Apple's sample-code licence. The **model weights** are an "Apple Machine Learning Research Model", licensed **for non-commercial research only**:
"Research Purposes" excludes "commercial exploitation, product development or use in any commercial product or service", and model derivatives carry the same restriction.
So SHARP can only be an optional engine that the user installs and opts into. It can't be the default or ship bundled.
