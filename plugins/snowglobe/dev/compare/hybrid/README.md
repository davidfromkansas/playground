# Hybrid engine (`--engine sharp`) vs default

`--engine sharp` takes depth from Apple's SHARP (the front layer of its gaussians, wherever that layer is opaque, otherwise the back layer) and its field of view. Everything else is Snowglobe's own pipeline: colour, planes, fill-in, layers, viewer. Each grid has the default on the top row and the hybrid underneath. The six views are home, yaw −0.2, yaw +0.2, pitch 0.15 / yaw 0.08, dolly-in 0.65, and walk left.

| Scene | Default | Hybrid | Read |
|---|---|---|---|
| kitchen | 22 s | 26 s | Hybrid is better. The island's front edge stays straight and the box keeps its shape at the pitch view, where the default bows it into a wedge (`crop-kitchen-pitch.jpg`). Both show saw-tooth on the far edge of the island top. |
| bedroom | 20 s | 26 s | Essentially identical. |
| lab | 23 s | 30 s | Hybrid is worse. The big glossy countertops tear into grey shards at yaw, pitch and dolly-in (`crop-lab-pitch.jpg`). SHARP's depth is noisy on reflective flats, and our planarizer does not fully flatten it. |
| dining | 21 s | 27 s | Hybrid is clearly better on chair legs: a crisp silhouette with very little saw-tooth fringe, where the default has heavy jagged fringe at dolly-in (`crop-dining-dolly.jpg`). |
| living | 20 s | 27 s | About even. Both smear the tree trunk outside the window at yaw/walk, and the hybrid's is a little stronger. |

**Straight lines:** the hybrid is equal or better on furniture boxes and worse on large reflective planes.
**Border slabs:** the same in both, since they come from our padding and backdrop and not from depth.
**Cost:** about 10 s for SHARP depth (about 4 s to load the model, about 5 s to run on MPS), against 5–8 s for Depth Anything V2. That is +5–7 s per photo, plus a one-time 2.8 GB download.

**Verdict:** worth having as an opt-in for furniture-heavy rooms. It is not a better default, because of the lab regression and because the weights are research-only.
