# Afterglow

## What It Does

Explore ten MRI-derived structures and replay a chat answer in a 3D atlas. Edit one question with its previous context held fixed and compare the wording and sequence of region labels.

## Architecture

```
MRI surfaces -> Blender visibility bake -> atlas.bin -> private GET -> Three.js
Question + prior turns -> private POST -> OpenAI -> activation calls + text
                                                  |
Chat history <- timestamped chunks + cues <--------+
                        |
                 playhead -> atlas shader + visible answer
```

## Frontend / API

The page owns an in-memory tree of turns, playback time and region override. Reload clears the conversation. Chat owns the draft. Enter sends, Shift+Enter inserts a newline. Select a turn to continue its branch, or use Edit and compare to reuse its parent. The difference readout compares words including punctuation. The sample is scripted and excluded from model context. Changing a prompt can also change tool choices and sampling. A single pair does not establish causality.

Drag to orbit, pinch or scroll to zoom, tap a mesh or use the region picker. Reset restores camera and playback selection. Shuffle picks another region. These are transient navigation actions. Play, pause, rewind, region jumps and the keyboard-accessible slider share a millisecond playhead. Bar height counts received text chunks per time bin. The chat stacks under the atlas on small screens. Reduced motion freezes shader travel.

GET /api/afterglow returns the packed mesh. POST accepts an array of user and assistant messages ending in a user message, at most 12 with up to 6,000 characters each. The UI includes at most five prior exchanges. The API mode streams newline-delimited JSON events with region and label, text and optional token probabilities, error or done. Browser arrival time includes network buffering. Calls can arrive together. The frontal cue at first output is assigned by the app. The model supplies the earlier region calls. Probability describes the generated token given its prefix, not factual accuracy.

## AI Usage

The private server route calls OpenAI directly with the server's OPENAI_API_KEY. GPT-4.1 mini supports streaming, function calls and log probabilities at conversational latency. Temperature zero, 300 completion tokens for required activate_region calls followed by 650 for the answer. The system prompt requests short plain text and metaphorical region choices, never hidden reasoning. The server validates region names and returns tool receipts. PostHog wraps both calls in production with posthogProperties.prototype set to afterglow and privacy mode enabled. Chat is masked from replay. Client analytics record completion without text.

The [Stanford behavioral analysis notebook](https://cs221m.github.io/notebooks/behavioral-analysis) motivates the controlled edits. This is behavioral inspection. Neither the heat map nor the model’s own labels measure internal computation. Probing and intervention experiments require separate activation access.

## Key Dependencies

Three.js, OrbitControls, React, shared Radix controls, OpenAI and PostHog. [Johns Hopkins anatomy overview](https://www.hopkinsmedicine.org/health/conditions-and-diseases/anatomy-of-the-brain) informs the broad functional labels. This is an educational subset, unsuitable for clinical use.

Geometry from [Brain Explorer](https://github.com/StarKnightt/brain-explorer/blob/master/THIRD_PARTY_NOTICES.md), based on [OpenNeuro ds006128, version 1.0.11](https://doi.org/10.18112/openneuro.ds006128.v1.0.11), subject sub-01, CC0. In Blender 5.2, omitted hit proxies and duplicate cortex, baked 40-direction ambient occlusion, quantized positions and normals and preserved the ten named groups. Each record has a 32-byte name, two uint32 counts, 10 bytes per vertex (xyz int16 divided by 250, normal int8 divided by 127, occlusion uint8), and three uint32 indices per triangle, little endian.

## Component Tree

Afterglow renders Brain, Timeline and Chat. Only Brain owns the renderer, camera and GPU resources.

## Error Handling

Invalid messages return 400, absent credentials 503, provider errors 502 or a stream error. Partial turns remain inspectable and the draft is restored for retry. WebGL or asset failures leave text and playback controls usable. The production gate covers both routes. No public endpoints are required.

## File Structure

- page.tsx, Brain.tsx, Timeline.tsx, Chat.tsx and style.css implement the interface.
- data.ts and types.ts hold the sample, labels and recording types.
- atlas.ts decodes atlas.bin and defines region-specific pulse patterns.
- app/api/afterglow/route.ts handles mesh reads and inference.
- metadata.json registers this private prototype.

## Local ChatGPT session

On the owner's Mac, run `AFTERGLOW_LOCAL=1 npm run dev -- -H 127.0.0.1 -p 3417` and open http://127.0.0.1:3417/prototypes/afterglow. Development only, opt-in, same-origin IPv4 loopback, JSON POST. The local.ts adapter starts an ephemeral Codex CLI process with existing ChatGPT authentication and the default local model. It sends the current prompt and up to five previous exchanges to OpenAI. Shell tools, web search, apps, memories and subagents are disabled. It requests 2–4 region-tagged paragraphs and accepts only final message text, defaulting untagged text to the frontal cue. The JSON response carries parts and measured latency. Playback assigns 105 ms per word plus 350 ms between sections. CLI replay is a dramatization with no log probabilities. The hosted app cannot use a local login.
