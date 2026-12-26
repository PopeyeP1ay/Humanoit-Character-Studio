# Studio feature audit

Local baseline 27af3d5, feature/rgbmocap-integration. The local motion.js, shell.js, workspace.js and workspace.css edits were absent from the remote branch list. No runtime files existed under companion/mocap or integrations/rgbmocap. The original panel recreated its video for every panel refresh and discarded the disposer. It also offered unavailable workflow choices. The original advanced panel described a bundled Male-Starter.obj that was absent from the source inventory.

| Area | Status | Evidence and limit |
| --- | --- | --- |
| Creator | PARTIAL | Upstream solver, fitted bodies, hair, wardrobe, posing and export remain. Body → Advanced starts new male or female studies from the neutral Creator solver. Native semantic target 28 uses ±1.71, aligned with the Petite reference. The result uses the shared 54,412-vertex topology. |
| Dedicated male assets | BLOCKED | No independently verified male-specific rig, skin and face set was found. Obtain rights-cleared matching topology, bind weights, facial controls and maps through the private package workflow. Validate deformation and garment fit before calling this production support. |
| Play and camera tools | PARTIAL | Fork-specific camera, lighting, collisions, local props, secondary motion controls and keyboard sandbox. No seamless handoff between cast and Play. |
| Recorded video | EXPERIMENTAL | Local MediaPipe workers, body and/or face. Single performer, 120 seconds maximum. Detection counts describe frames with data. No finger solving, root path or contact extraction. |
| Live Motion | EXPERIMENTAL | Existing webcam tracking plus preferred size and explicit recording. Session clips can be trimmed and saved. No automatic tongue estimation. |
| Toyxyz | BLOCKED | CLI bridge requires an independently installed runtime with authorized models. No real Toyxyz reconstruction has been tested. |
| Import | PARTIAL | Self-contained GLB, glTF, FBX, compatible BVH, UHMotion and UHTake. Multiple files and clips, local session only. Mapping requires compatible names and standing bind. |
| Scene Studio | EXPERIMENTAL | Creator at origin plus GLB copies or imported actors. Per-actor selection, duplicate, remove, rename, visibility, lock, position, yaw, height, animation and speed. The cast archive excludes the editable Creator project, studio lights and cameras. |
| Physics | EXPERIMENTAL | Fixed step ground and upright cylinder contacts, height-based mass, impulses and debug geometry. No mesh contacts, joint damage or ragdoll. |
| Timeline | PARTIAL | Shared time, seek, pause and step. No keyframe curves, layered clips or synchronized recording of physics. |

See [tests](TESTING.md) and [roadmap](MASTER_ROADMAP.md).
