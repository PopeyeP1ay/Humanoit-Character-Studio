# Validation record

Local Windows x64, Node and existing lockfile dependencies. No new libraries installed. Use E: for all temporary paths and caches.

| Check | Result |
| --- | --- |
| npm run test:public | 280 passed, 13 skipped, 0 failed |
| Motion suite plus live and navigation tests | 134 passed, 0 failed. Overlaps the public suite. Requires private runtime data. |
| npm run licenses:check | Passed |
| Vite web build with output redirected to E: | Passed with bundler warnings including mixed JSON import attributes and chunk sizes |
| Native body evaluation | 54,412 finite vertices for each target. Solved values approximately −1.691 and +1.691. This checks the fitted geometry, not anatomy or authoring workflow. |
| Isolated Edge panel test | Local one-second video, real worker files and local MediaPipe packages with test package loading. Cancel, retry, 15 samples, 52 facial scores, disposal. No webcam activation. |
| Scene tests | Synthetic GLB duplication and playback, archive round trip, malformed input, independent materials, shared geometry, locked and hidden actors, ground and collision separation at 2, 4 and 8 moving actors plus an anchor. |
| Edge UI fixture | Added a synthetic GLB, duplicated to eight, showed cylinders, applied push and paused. Renderer was stubbed for this UI test. |

## Isolated graphics benchmark

Edge WebGL via ANGLE D3D11 on RTX 4060 Ti, 1280 × 720, 88,000 triangles per synthetic actor, simple lighting, one looping rotation per actor. Five warm-up frames and 35 timed frame intervals. Two physics ticks per rendered frame. Values are short samples close to the refresh ceiling. Working sets may double-count shared pages. GPU memory is system-wide at sampling time.

| Actors | FPS | ms per frame | Edge working sets MiB | GPU used MiB |
| --- | --- | --- | --- | --- |
| 1 | 120.2 | 8.32 | 445 | 1339 |
| 2 | 120.0 | 8.33 | 478 | 1335 |
| 4 | 120.0 | 8.33 | 477 | 1335 |
| 8 | 119.7 | 8.35 | 479 | 1301 |

Do not extrapolate to skinning, expensive shaders, detailed hair, cloth, camera inference or the full editor. No real webcam, production cast, custom male-specific asset, Toyxyz reconstruction or full saved-project migration was performed for this milestone.

Isolated launch with a private test home and a copy of the dependencies passed. Both local services returned HTTP 200, the launcher requested browser opening and Edge displayed Companion is running. Testing stopped before pairing. The snapshot asset audit checked 2,257 source candidates and 547 built entries. No catalogued private assets were found.
