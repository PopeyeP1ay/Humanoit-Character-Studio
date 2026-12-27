# Development notes

Read this first. It replaces a full repository scan. Update it whenever a task finishes.

Start with `humanoit.bat` on Windows or `npm run dev` elsewhere. See the [README](README.md) for requirements.

## Status

| Phase | State |
| --- | --- |
| 1 Repair | Done, tested in the running app |
| 2 Interface consolidation | Done, tested in the running app |
| 3 Character and rigging | Not started |
| 4 Animation | MoCap done and measured. Other animation work not started |
| 5 Clothing | Not started |
| 6 Hair | Started. 3D head to strands works. WebGPU rendering not started |
| 7 Physics | Character contact, yielding joints, grips and skin dents done. Ragdoll, balance and get-up not started |
| 8 Play and Simulation | Only the shared workspaces exist |
| 9 Finalization | Not started |

**Next:** Phase 3, starting with editing imported characters.

## Architecture

- **Editor**: plain JavaScript modules, Three.js, Vite. `ctx` (`window.humanoit` in development) holds the open project, stage and tools. `src/app/editor.js` builds it, `src/app/shell.js` draws the frame.
- **Workspaces**: `src/app/workspaces.js` maps Character, Scene, Animation, Simulation, Play and Export to the existing tool pages. Add a page there and nowhere else.
- **Scene**: one document for the whole session, in `src/app/scene-studio/`. `controller.js` owns selection, gizmo, undo, files and playback. `runtime.js` holds entities. `archive.js` reads and writes `.uhscene`. `native.js` captures a Humanoit character as an in-memory GLB.
- **Lead character**: only one character at a time uses the full Creator solver. The others are captured meshes with parked projects. *Edit this character* swaps them.
- **World or local**: in Scene the lead stands at its place in the scene. Elsewhere it stays at the origin and the scene moves around it, so sculpting and Play keep their coordinates.
- **Look**: tokens and all visual rules in `src/app/theme.css`, also used by the start screen. Layout in `src/app/studio-pro.css`. On wide screens there is one header row, and the pages of a workspace sit in an icon rail on the right. Below 1200 px, or with the layout button, the classic arrangement appears. Mint marks the current choice and the main action. Apricot marks the character being edited.

### Motion capture

| File | Job |
| --- | --- |
| `src/app/mocap/video.js` | Runs MediaPipe on every sampled frame. Finds the body, then enlarges the wrists and face for their own detectors. Returns only what was detected |
| `src/app/mocap/lift.js` | Corrects depth from limb length in the picture |
| `src/motion/landmarks.js` | Landmarks to joint rotations. Used by video and live capture |
| `src/app/mocap/performance.js` | Gaps, smoothing, jump and crouch height, travel, foot planting, expressions, corrections |
| `src/app/mocap/clip.js` | Plays a take on the open character |
| `src/app/mocap/characters.js` | Plays a take on any other rigged character. Bone name matching, BVH export |
| `src/app/mocap/workspace.js`, `monitor.js` | The MoCap page and its overlays |
| `src/app/mocap/take.js` | `.uhtake` format, version 2. Version 1 still opens |
| `src/app/mocap/sound.js` | Sound from the video, kept in step |

A take stores raw tracking. Settings and corrections sit beside it, so every edit can be undone and each character is solved from the original data.

## Bugs confirmed and fixed

- Extra characters disappeared when changing section. The scene belonged to one panel.
- The main character could not be selected or moved in the scene.
- Scene Studio, Play and the editor were separate places with their own transform controls and duplicate buttons.
- Imported skeletons were never drawn.
- MoCap reported success but showed nothing: picture landmarks were thrown away.
- Hips never turned and elbows, knees and palms had random roll: the old solver aimed bones and ignored their orientation.
- Raised arms pointed at the camera and bodies leaned forward: the tracker's depth guess was used as is.
- Crouches and jumps floated: no height or ground contact.
- No finger motion. Hands were too small in the picture to detect. Tracked frames rose from 0 to 90 of 90 in several test clips.
- Walking up to the camera made the character kneel and sink into the floor. Feet below the picture kept their last height while the body grew, which read as a crouch. Joints guessed outside the picture were used as if seen. Average hip height error on such a clip fell from 46 to 2 cm.
- The tracker sometimes took a front for a back for a few frames and spun the body. Those frames are dropped and bridged. Real spins stay.
- Production builds showed brown highlights, because another style sheet came later.
- In live capture the head could turn twice, once with the body and once with the face.

## Accuracy

Measured against eleven rendered clips with known motion, three seconds each. Mean error in degrees, aim / roll. `scripts/qa/mocap-render.mjs` makes the clips.

| Part | Previous solver | Now |
| --- | --- | --- |
| Torso | 2 / 14 | 7 / 4 |
| Head | 12 / 15 | 2 / 2 |
| Upper arm | 17 / 26 | 15 / 11 |
| Forearm | 13 / 23 | 13 / 11 |
| Hand | 16 / 23 | 12 / 20 |
| Fingers | 18 / 23 | 22 / 19 |
| Thigh | 11 / 16 | 11 / 6 |
| Calf | 13 / 15 | 10 / 6 |
| Foot | 14 / 9 | 8 / 4 |
| Hip height error | 4.1 cm | 1.6 cm |
| Planted foot slide | 42 cm/s | 8 cm/s |

The torso and finger direction are slightly worse on average than before. Everything else is equal or better. The new solver follows real hips and palms where the old one left them unturned.

Face, against known expressions: correlation 0.98 to 1.00 for jaw, blinks, smile and head turn. Jaw and blink peaks come back 30 to 40 percent weaker. *Expression strength* corrects that.

**Known limits.** One camera cannot measure depth. A performer who walks up to the camera stops walking once the legs leave the picture. A walk filmed from the front loses most of its stride, so the character barely travels. Filming at about 35 degrees recovers most of it. Raised arms still have the largest error. The clips show this app's own character, not people, so expect different numbers on real footage.

## Speed

RTX 4060 Ti, Chrome, 1600 by 950, Scene playback with every character performing a take.

| Characters | 1 | 2 | 4 | 8 |
| --- | --- | --- | --- | --- |
| Frames per second | 23 | 22 | 21 | 19 |

The open character's full body solver costs about 43 ms per frame. Each further character costs about 1 ms. Video tracking takes 0.12 to 0.25 seconds per frame with body, hands and face.

## Tests

Last run 2026-12-26, after the redesign.

| Check | Result |
| --- | --- |
| Automated suite | 2035 pass, 105 fail. No new failures against the project before this work |
| `npm run build` | Passes |
| Package audit (source), licence check | Pass |
| Scene in the browser | 15 of 15 |
| MoCap page | 11 of 11 |
| One take on three skeletons | 8 of 8 |
| Camera recording and Live Motion, stand-in stream | 6 of 6 |
| Tracking workers on the site `humanoit.bat` serves | Body, face and hands start and process a frame |

The 105 failures also occur in the untouched project. They need Epic files that are not installed here. The companion group stops at its 300 second limit, before and after these changes.

To test a production bundle, set `HUMANOIT_URL` to it and `HUMANOIT_API` to a development editor that lends it the character files.

Browser checks need the development editor and a Chrome with a debugging port. Set `HUMANOIT_CDP`, `HUMANOIT_URL` and, if the hand package is not installed, `HUMANOIT_HAND_MODEL`.

| Script | Checks |
| --- | --- |
| `scripts/qa/scene.mjs` | Selection, transforms, undo, workspaces, several characters, scene files |
| `scripts/qa/mocap.mjs` | Import, tracking, overlays, playback, corrections, saving |
| `scripts/qa/mocap-scene.mjs` | One take on three different skeletons, scene file, BVH |
| `scripts/qa/mocap-camera.mjs` | Camera recording and Live Motion with a stand-in stream |
| `scripts/qa/mocap-face.mjs` | Expressions against known values |
| `scripts/qa/scene-speed.mjs` | Frame rate with 1, 2, 4 and 8 characters |

Contact tests: `tests/platform/scene-contact.test.mjs`. The companion test group was split by file on 2026-12-27, because one file waits longer than the limit.

**Not tested:** real webcams and real people, the full MoCap page through a paired Companion, the save dialogs behind the character terms, very long videos, Firefox and Safari.

## Decisions

- **One scene, one full solver.** Running the Creator solver for every character would cost 43 ms each.
- **MediaPipe stays.** It is already installed, local and free. The heavier pose model was tried: no better on these clips and twice as slow, so it was not added.
- **Hand model is a package.** Users download it in Settings → Packages. Without it body and face still work.
- **No invented motion.** Gaps under half a second are bridged and marked. Longer ones ease back to the pose and show as lost. Hands read inside out are dropped. Legs out of the picture stand still, unseen arms hang down, and hips below the picture face with the shoulders.
- **RGB MoCap is inside, through its real-time model.** The desktop program of Toyxyz handles saved videos only and needs about 40 GB with mostly noncommercial models. Its author moved real-time tracking to RGB MoCap Live. Of the models there, InstantHMR `medium-commercial` is the one that allows commercial use and runs in a browser. `src/app/mocap/instant*.js` runs it with WebGPU as an optional package.
- **One tracker at a time, by the user's choice.** RGB MoCap or MediaPipe reads the body, never both. RGB MoCap finds people itself: it reads a place twice, the second time mirrored and from a view moved aside. The model imagines a person in the middle of any view, and that figure moves with it. A real person stays. Mean aim error on 11 clips with known motion, RGB MoCap and MediaPipe: trunk 9° and 7°, upper arm 18° and 14°, forearm 13° and 13°, thigh 9° and 10°, calf 10° and 8°. RGB MoCap wins on crawling and on covered limbs, which those clips do not contain. Live it reads about 22 times a second here, MediaPipe 15. Its finger points were further off than resting fingers (28° and 17°), so they are not used. Expressions always come from MediaPipe's face detector.
- **A finer model, as a marked choice.** InstantHMR `medium` has the same size and speed and about half the error on limbs: forearm 8°, thigh 6°, calf 5° on the same clips. It is noncommercial, so it is a package of its own (`instantFine`) and never the default. SAM 3D Body was measured too: upper arm 11° instead of 14° and forearm 6° instead of 8°, but 1.2 s per reading and 1.4 GB in the browser. It is not included. Brightening dark pictures before reading them did not help and is not done.
- **Video views draw over the video.** `figure.js` turns the model's body mesh into one small map of body parts per picture. The parts come from the model's own neutral pose at run time, so no model data is in the source. The maps stay in memory and are not saved with a take. MediaPipe has no mesh and gets plain limbs around its landmarks.
- **A click names the performer.** Tracking starts on the clicked picture, runs to the end, then from there back to the beginning. After losing them it takes only somebody close to that place, never a neighbour.
- **The tongue is carried past the teeth by `tongueReach` in `src/head/tongue-fit.js`.** The rig's own tongue controls stop there. It reads the same rig controls, so presets, sliders, Live Motion, takes and exported shapes agree. The path is fixed to the lower jaw and does not feel the lips, so a very full lower lip can show through.
- **Library loops and tests are written, not recorded.** `src/motion/studio.js` lists them as poses over time, `src/motion/moves.js` turns a pose into joints of any character, with feet and hands placed by reach. They use the clip interface of imported animations, so baking, playback and Keep this frame need nothing extra. Add a motion with one `loop(...)` line. `tests/motion/studio.test.mjs` checks floor contact, seams and speed for each clip.
- `integrations/rgbmocap/` still calls the full desktop program if someone has it. It was not tested here.
- **Contact is a small solver of its own**, `src/app/scene-studio/contact.js`. Each body part is a capsule. Joints carry a spring offset on top of the animated pose, so the motion goes on while the body gives way. Contacts, grips and the mouse are distance limits. Only a fresh contact counts as a blow, or a paused scene would never rest. It takes about 0.5 ms per frame for two characters.
- **A pulled joint is a rest pose, not a pin.** `a.pose` keeps bends in the character's own directions. The springs pull towards it instead of towards the plain motion, so motions, blows and turning still work on top. `poseOf` reads it from the solver when the mouse lets go.
- **Objects collide by a distance grid**, `field.js`: 44 cells along the longest side, trilinear, built on import in under 0.2 s. Flood fill finds the inside, so open and overlapping meshes work. Sheets thinner than a cell are shells and very fast limbs can pass them. Furniture is fixed unless **Can be pushed** is on, and things under 15 kg start pushable.
- **Mouths**, `mouth.js`: the solver looks at an object's distance grid in slices around the lips and asks for a jaw and lip shape that clears it. The open character uses its own face controls. The others carry two face shapes, `Mouth open` and `Mouth round`, written when a character is captured. `a.bite` is the place of an object between the lips.
- **Hips**, `contact.js`: a pull on the hips moves `hit.shift`, an offset of the pelvis, while two-bone legs keep the feet at `hit.plant`. Feet blocked by an object stay, and the hips then swing around them, which lowers them onto a seat. `a.hips` keeps the offset in body space, in units of the height.
- **Soft regions**, `softness.js`: feeds the finished pose into the existing `cageMotion` solver. The open character moves its vertices, the others use a weight attribute and four offsets in the shader. The player skips its own soft pass while the scene does this.
- **Sequences**, `src/motion/sequence.js`: library clips as one clip that mixes joint channels. `a.then` holds the later steps. Live Motion uses the same mixer in `live-body.js`.
- Not started: stepping to regain balance, falling and getting up, and hair that reacts to other bodies. Garments follow the soft regions but are not simulated against other characters in Scene.
- **Automatic physics measures the mesh**, `measure.js`: volume for weight, distances to the bones for limb thickness.
- **Dents are drawn, not solved.** `press.js` pushes the surface in where the solver found contact: in the shader for captured characters, on the points for the open one. Hair and clothes of a character move with its joints.
- **Garments of a captured character bind by the cloth, not only by the nearest skin.** A sleeve beside the hip is closest to the hip. `src/clothing/export.js` follows the fabric to decide between arm and trunk, and stitches follow the cloth they are sewn to. On the Washed outfit overstretched edges fell from about 1,880 to 180. A faint seam line can remain.
- **No donation button.** Removed from the editor on request. The upstream server routes in `deploy/coffee.mjs` remain and are off without a Stripe key.
- **BVH holds bone lengths of the character**, so its export asks for the character terms.

- Amos is written as numbers in `src/content/amos.js`. His beard is grown on opening by `src/hair-studio/whiskers.js`, so no hair file ships. Clothing review status: UNVERIFIED, no independent review was done.
- `src/motion/smoking.js` holds the timing that the smoking motion and `src/app/scene-studio/cigarette.js` share. The open character keeps its cigarette in `look.smoke`, the others in their scene record.
- The body solver returns shared arrays. Working out a second body while one is on screen has to restore them (`growAmosHair`).

## Remaining in finished phases

- Faces of characters that are not open do not animate: their captured mesh has no expression targets. Imported characters with ARKit targets do.
- Tongue is not tracked. Gaze works through face controls, not eye bones on imported rigs.
- Sound can be extracted, shifted and played. There is no lip sync from sound inside MoCap. The Voice page has its own.
- Manual bone mapping for rigs with unusual names. Automatic matching covers Humanoit, Mixamo, VRM, Biped and common names.
- Finger, face and hand settings are per take, not per character.
- Correction keys use one easing. There is no curve editor and no blending between two takes.
- GLB and FBX animation export of a take. BVH works.
- Take performances with worn clothing and hair were not checked closely.
- Older scripts in `scripts/qa/` such as `workspace.mjs` still use the previous navigation names.
- `patch-scene-*.mjs` and `panel.js.before-*.bak` are earlier leftovers. They are not used. Originals of every changed file are in `E:\Humanoit-Backups\2026-12-26-phase1`, and the state before the redesign in `2026-12-26-design`.

## Roadmap

### Phase 3: Character and rigging

- Customize imported characters: materials, proportions, morphs and attachments where the file supports them.
- Better male and female starting bodies through the existing body solver.
- Skeleton view with bone names, selection, joint limits, FK and IK for every rigged character.
- Rig checks for imports: missing bones, weights, scale and facing, with manual bone mapping.

### Phase 4: Animation (rest)

- Timeline with several tracks per character, blending, transitions, offsets, curves and keyframes.
- Clip library with folders, favorites and search that survives a restart.
- Paired and group animation, contact targets between characters.
- Blend takes, replace the hands or face of one take with another.
- Several performers in one video. InstantHMR reads one crop per person, so this needs a person detector and one track per person.

### Phase 5: Clothing

- Read `skills/humanoit-clothing/SKILL.md` first.
- Fix clipping and the male fit. Grow the library with project-made garments.
- Done 2026-12-27: made-to-measure garments inside Humanoit. No FashionCraft link, companion program or solver install.
  - `src/clothing/tailor.js` measures the body and drafts 7 cuts in 3 fits. `tailor-wrap.js` places the pieces, `sew.js` sews and settles them in a worker, `sewing-frame.js` and `hang.js` carry the result into poses and motion. The panel is **Clothing → Library → Made to measure**.
  - Checked in the app: make, layer order, refit, wider body, undo, Save fit, reload of a saved fit, held poses (relaxed, stride, squat, reach) and Dynamic. One garment takes about 6 s, two about 13 s.
  - Not checked: export, a real walk or run clip, Play, Scene and MoCap characters.
  - Open: hems crumple in a deep squat, armhole seams look rough on loose sleeves and wider bodies, and motion has no live swing. These are drafts, not approved Library garments.
- Dynamic cloth in Play, Scene and MoCap for every character that can support it.

### Phase 6: Hair

- Done: `vibegameengine/mesh-2-hair` (MIT, revision 7024f03) converts green-skin GLB heads in **Hair → Generate → From a 3D model**. Its nine conversion files sit unmodified in `src/hair-studio/mesh-2-hair/`. `mesh-strands.js` fits the result to our head and turns it into a normal editable style. Its viewer, brushes, physics and exporters were left out because Hair Studio has its own.
  - Against the earlier converter on the same two sample heads: natural size and color instead of an oversized gray wig, and a mustache on the lip instead of on the chest. 7 to 27 seconds.
  - Limits: green skin only. Painted stubble came out in patches, so it is skipped. Some scalp shows in short cuts close up. Beards were checked on one homemade test head only. Facial hair in talking or smiling takes was not checked.
  - Check with `node scripts/qa/hair-mesh.mjs <head.glb>`.
  - Open decision: the export label treats converted hair as SAFE-Hair research-only (`export-terms.js`). Left strict on purpose. Project file save and reopen was not tested because it asks to accept those terms. Library save and reload works.
- Strand rendering with WebGPU and a working fallback. The same groom in every workspace.

### Phase 7: Physics

- Ragdoll, falling, balance, get-up and lifting.
- Hair strands and loose cloth that react to another character. Legs against the own body. Thumbs in a grip.

### Phase 8: Play and Simulation

- Play any character in the scene, switch between them, use props and environments.
- Simulation Lab: gravity, wind, materials, impulses, recording, replay and comparison.
- Scene objects, lights, cameras and environments as normal entities.

### Phase 9: Finalization

- Bridges for Blender, DAZ, Godot, Unreal and Unity. Claim one only after a real round trip.
- A provider interface for later video services such as MiniMax H3. No calls until terms and cost are agreed.
- Speed: solve or cache the open character off the main thread. Measure 1, 2, 4 and 8 characters again.
- Full regression list, documentation, licenses and package audit, release build.

## Rules

- E: for downloads, caches and temporary files. Nothing large on C:.
- Do not push, publish or accept third-party terms without the owner's approval.
- Keep models, rigs and textures with unclear rights out of Git, the web build and the installer. See `AGENTS.md`.
