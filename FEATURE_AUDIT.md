# Studio feature audit

State of version 3.0.0 preview 1. **WORKING** means it was used in the running app and has tests. **PARTIAL** and **EXPERIMENTAL** features work with the limits listed.

| Area | Status | Evidence and limit |
| --- | --- | --- |
| Creator | PARTIAL | Upstream solver, fitted bodies, hair, wardrobe, posing and export remain. Body → Advanced starts new male or female studies from the neutral Creator solver. Native semantic target 28 uses ±1.71, aligned with the Petite reference. The result uses the shared 54,412-vertex topology. |
| Dedicated male assets | BLOCKED | No independently verified male-specific rig, skin and face set was found. Obtain rights-cleared matching topology, bind weights, facial controls and maps through the private package workflow. Validate deformation and garment fit before calling this production support. |
| Play and camera tools | PARTIAL | Camera, lighting, collisions, local props, secondary motion controls and keyboard sandbox. Every character stays in the scene when you change workspace. Only the active character can be steered. |
| Recorded video | WORKING | Body, hands, face and sound from an imported or recorded video, with overlays, corrections, trimming and playback on any character. MediaPipe or the optional RGB MoCap models. One performer at a time. Click a person to choose whom to follow. |
| Live Motion | EXPERIMENTAL | Webcam face and body tracking, also over a playing motion. Recordings can be trimmed and saved. The tongue is set by hand. |
| Toyxyz | BLOCKED | CLI bridge requires an independently installed runtime with authorized models. No real Toyxyz reconstruction has been tested. |
| Import | PARTIAL | Self-contained GLB, glTF, FBX, compatible BVH, UHMotion and UHTake. Multiple files and clips, local session only. Mapping requires compatible names and standing bind. |
| Scene Studio | WORKING | Several editable characters and GLB props with hierarchy, properties, transform tools, undo, own motions and one-click Amos. Only the active character uses the full editor. The others are captured copies, so some clothing detail is simplified. |
| Physics | EXPERIMENTAL | Characters and furniture touch by their real shape. Joints give way, skin and clothing dent, hands grip, hips can be pulled into a seat and mouths open around objects. No ragdoll, balance, stepping or getting up. |
| Timeline | PARTIAL | Several motions in a row per character with smooth changes, seek, pause and step. No keyframe curves or layers. |
| Amos Thorne | WORKING | Original character with aged face, beard, clothes, cigarette, smoke and motion. The cigarette and smoke are not part of exported files. His clothing has not had an independent review. |
| Clothing to measure | WORKING | T-shirts, tops, dresses, skirts, trousers and shorts drafted to the body and sewn in the browser. No live swing during playback. |
| Hair from a mesh | PARTIAL | Converts a 3D hair, beard or mustache mesh to editable strands. Results depend on the input mesh. |
| Expressions and motions | WORKING | 24 face presets, 51 added expressions, tongue controls, 45 loops and 28 tests. |

See [tests](TESTING.md) and [roadmap](MASTER_ROADMAP.md).
