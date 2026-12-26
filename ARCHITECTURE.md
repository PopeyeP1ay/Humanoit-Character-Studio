# Studio architecture

The editor owns one editable Creator project. Body → Advanced uses the existing new-project activation path. Scene Studio is a session layer on ctx.stage.scene. It does not add extra figures to the Creator's editable mesh.

- src/app/scene-studio/runtime.js loads self-contained GLB through the existing local import checks. SkeletonUtils clones nodes and skeletons. Each instance has its own mixer and materials. Geometry and textures are shared until the last instance goes away.
- panel.js uses the existing GLB export and consent flow for a posed Creator copy. Its shared clock advances in 1/120 second steps with a 100 ms wall-time cap. Stepping advances four ticks. An immovable cylinder represents the Creator at the origin. Embedded animation does not drive collider root motion.
- archive.js stores a versioned UTF-8 JSON header prefixed by a little-endian byte count, then one GLB per source. A replacement cast loads separately before swap. Save the editable Creator separately. Private scenes may contain entire input files.
- src/app/mocap/workspace.js owns media, URL and listeners. Rebuilding a visible panel reuses its owner. Leaving releases the video and cancels processing. Model package acquisition is managed separately. video.js seeks frames and sends transferable bitmaps through the existing MediaPipe worker. No automatic webcam activation.
- clip.js adapts recordings to the existing external clip bind and sampler interface. take.js validates versioned JSON motion recordings. Captures contain sensitive motion data even without video or audio.
- integrations/rgbmocap/runner.mjs calls an installed CLI boot script without a shell. No browser route executes user commands. It is separate from the built-in MediaPipe path. GPU, camera models, data licenses and runtime requirements vary by workflow.
