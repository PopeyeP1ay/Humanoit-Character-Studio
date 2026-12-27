# Studio architecture

Start with [DEVELOPMENT.md](DEVELOPMENT.md) for the current modules and file list. In short:

- **One lead character** uses the full Creator solver. The others in a scene are captured meshes with their projects parked beside them. *Edit this character* swaps them.
- **src/app/scene-studio** holds the scene. `controller.js` owns selection, undo, files and playback, `runtime.js` the entities, `contact.js`, `softness.js`, `press.js` and `mouth.js` the physics, `timeline.js` and `tracks.js` the motions, `cigarette.js` the cigarette and smoke.
- **src/app/mocap** holds video capture. `video.js` tracks, `performance.js` cleans up, `clip.js` and `characters.js` play it back and `take.js` stores it.
- **src/motion/studio.js** and **moves.js** hold the built-in loops and tests. `smoking.js` is Amos's motion.
- **src/content** holds character designs and presets, including `amos.js`.
- **src/clothing/tailor.js** drafts garments and `sew.js` sews them.
- **archive.js** stores a versioned JSON header followed by one GLB per source. Scenes may contain entire input files, so keep them private. Capture recordings are sensitive even without video or audio.
- **integrations/rgbmocap/runner.mjs** calls an installed command-line tool without a shell. It is separate from the tracking built into the editor.
